import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { formatCurrency } from "../../lib/format";

const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile,"Requires the isolated six-role IFMS fixture");
const apiBase = "http://127.0.0.1:8080/api/v1";
type Role = "ADMIN" | "CFO" | "ACCOUNTANT" | "MANAGER" | "TEAM_LEADER" | "EMPLOYEE";
type Identity = { accessToken:string; refreshToken:string; user:{id:number;email:string} };
type Settings = {items:{key:string;value:string;readOnly?:boolean}[]};
const fixtures = () => JSON.parse(readFileSync(authFile!,"utf8")) as Record<Role,Identity> &
  {ONBOARDING:{temporaryPassword:string}};

function request(role:Role,path:string,method="GET",body?:object) {
  return fetch(apiBase+path,{method,headers:{Authorization:"Bearer "+fixtures()[role].accessToken,
    "Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
}

async function data<T>(role:Role,path:string,method="GET",body?:object):Promise<T> {
  const response=await request(role,path,method,body);
  expect(response.ok,method+" "+path+" "+response.status).toBe(true);
  return (await response.json()).data;
}

async function rolePage(browser:Browser,baseURL:string,role:Role) {
  const page=await browser.newPage({baseURL});
  const identity=fixtures()[role];
  await page.context().addCookies([{name:"access_token",value:identity.accessToken,url:baseURL}]);
  await page.addInitScript(value=>{
    localStorage.setItem("access_token",value.accessToken);
    localStorage.setItem("refresh_token",value.refreshToken);
    localStorage.setItem("user_info",JSON.stringify(value.user));
  },identity);
  return page;
}

const card=(page:Page,label:string)=>page.getByText(label,{exact:true}).locator("..");

test("Addendum Admin dashboard preserves the personal-wallet meaning during failure and retry",async({browser,baseURL},info)=>{
  const page=await rolePage(browser,baseURL!,"ADMIN");
  try {
    const source=await data<{totalWalletBalance:number;totalUsers:number;totalDepartments:number}>("ADMIN","/dashboard/admin");
    const company=await data<{currentWalletBalance:number}>("CFO","/company-fund");
    expect(source.totalWalletBalance).not.toBe(company.currentWalletBalance);
    expect((await request("ADMIN","/company-fund")).status).toBe(403);
    await page.goto("/dashboard");
    const balance=card(page,"Tổng số dư ví cá nhân");
    await expect(balance).toContainText(formatCurrency(source.totalWalletBalance));
    const fundRequests:string[]=[];
    page.on("request", req=>{if(new URL(req.url()).pathname==="/api/v1/company-fund") fundRequests.push(req.url());});
    const failed="**/api/v1/dashboard/admin";
    await page.route(failed,route=>route.fulfill({status:500,json:{success:false,message:"Lỗi dashboard fixture"}}));
    await page.reload();
    await expect(balance).toContainText("Chưa tải được");
    await expect(card(page,"Tài khoản đang hoạt động")).toContainText(String(source.totalUsers));
    await expect(card(page,"Tổng phòng ban")).toContainText(String(source.totalDepartments));
    await page.unroute(failed);
    await page.getByRole("alert").getByRole("button",{name:"Thử lại",exact:true}).click();
    await expect(balance).toContainText(formatCurrency(source.totalWalletBalance));
    expect(fundRequests).toEqual([]);
    await info.attach("admin-dashboard.json",{contentType:"application/json",body:JSON.stringify({
      personalWalletTotal:source.totalWalletBalance,companyFund:company.currentWalletBalance,adminCompanyFundStatus:403,
    })});
  } finally {await page.close();}
});

test("Addendum Employee and Team Leader dashboard wallet cards match their own wallets",async({browser,baseURL})=>{
  for(const [role,label,key] of [["EMPLOYEE","Số dư khả dụng","availableBalance"],["TEAM_LEADER","Số dư ví","balance"]] as const){
    const page=await rolePage(browser,baseURL!,role);
    try {
      const wallet=await data<{availableBalance:number;balance:number}>(role,"/wallet");
      await page.goto("/dashboard");
      await expect(card(page,label)).toContainText(formatCurrency(wallet[key]));
    } finally {await page.close();}
  }
});

test("Addendum Admin file limits appear on Employee request and deployment settings are read-only",async({browser,baseURL})=>{
  const admin=await rolePage(browser,baseURL!,"ADMIN");
  const employee=await rolePage(browser,baseURL!,"EMPLOYEE");
  const settings=await data<Settings>("ADMIN","/admin/settings");
  const attachmentKeys=["MAX_ATTACHMENT_COUNT","MAX_ATTACHMENT_SIZE_MB"];
  const originals=settings.items.filter(item=>attachmentKeys.includes(item.key)).map(({key,value})=>({key,value}));
  try {
    await admin.goto("/admin/settings");
    for(const [key,label] of [["PIN_MAX_RETRY","Số lần nhập sai PIN tối đa"],["PIN_LOCK_MINUTES","Thời gian khóa PIN"],
      ["JWT_REFRESH_EXPIRY_DAYS","Thời hạn phiên đăng nhập"],["DEFAULT_CURRENCY","Đơn vị tiền tệ"]]){
      const setting=settings.items.find(item=>item.key===key)!;
      expect(setting.readOnly).toBe(true);
      const row=admin.getByText(label,{exact:true}).locator("../..");
      await expect(row.getByText("Chỉ đọc",{exact:true})).toBeVisible();
      await expect(row.getByLabel(label,{exact:true})).toHaveText(setting.value);
      await expect(row.getByRole("button",{name:"Lưu",exact:true})).toHaveCount(0);
    }
    for(const label of ["Số tệp đính kèm tối đa","Dung lượng tối đa mỗi tệp đính kèm"]){
      const row=admin.getByText(label,{exact:true}).locator("../..");
      await row.getByRole("textbox").fill("1");
      const response=admin.waitForResponse(r=>r.url().endsWith("/api/v1/admin/settings") && r.request().method()==="PUT");
      await row.getByRole("button",{name:"Lưu",exact:true}).click();
      expect((await response).status()).toBe(200);
      await expect(row.getByRole("button",{name:"Lưu",exact:true})).toBeEnabled();
    }
    await employee.goto("/requests/new");
    await expect(employee.getByText(/Tối đa 1 tệp, 1 MB mỗi tệp/)).toBeVisible();
    const picker=employee.locator("input[type=file]");
    const pdf={mimeType:"application/pdf",buffer:Buffer.from("%PDF-fixture")};
    await picker.setInputFiles([{...pdf,name:"one.pdf"},{...pdf,name:"two.pdf"}]);
    await expect(employee.getByText("Mỗi yêu cầu được đính kèm tối đa 1 tệp.",{exact:true})).toBeVisible();
    await picker.setInputFiles([{...pdf,name:"large.pdf",buffer:Buffer.alloc(1_048_577)}]);
    await expect(employee.getByText("Mỗi tệp đính kèm được tối đa 1 MB.",{exact:true})).toBeVisible();
  } finally {
    await data("ADMIN","/admin/settings","PUT",{configs:originals});
    await Promise.all([employee.close(),admin.close()]);
  }
});

test("Addendum Admin locks and unlocks a fixture employee through normal login and preserves assignment",async({browser,baseURL},info)=>{
  const admin=await rolePage(browser,baseURL!,"ADMIN");
  const employee=await browser.newPage({baseURL});
  const {id,email}=fixtures().EMPLOYEE.user;
  const path="/admin/users/"+id;
  type Assignment = {assignedProjects:{projectId:number}[]};
  const member=()=>data<Assignment>("MANAGER","/manager/department/members/"+id);
  const assignment=(await member()).assignedProjects.map(p=>p.projectId).sort();
  expect(assignment.length).toBeGreaterThan(0);
  const signIn=async()=>{
    await employee.getByPlaceholder("your.name@ifms.vn").fill(email);
    await employee.getByPlaceholder("Nhập mật khẩu").fill(fixtures().ONBOARDING.temporaryPassword);
    const response=employee.waitForResponse(r=>r.url().endsWith("/api/v1/auth/login")&&r.request().method()==="POST");
    await employee.getByRole("button",{name:"Đăng nhập",exact:true}).click();
    return response;
  };
  const toggle=async (label:string,action:string)=>{
    await admin.getByRole("button",{name:label,exact:true}).click();
    const response=admin.waitForResponse(r=>r.url().endsWith("/api/v1"+path+"/"+action)&&r.request().method()==="POST");
    await admin.getByRole("button",{name:"Xác nhận",exact:true}).click();
    expect((await response).ok()).toBe(true);
  };
  try {
    await admin.goto(path);
    await toggle("Khóa tài khoản","lock");
    await employee.goto("/login");
    const locked=await signIn();
    expect(locked.ok()).toBe(false);
    await expect(employee).toHaveURL(/\/login$/);
    expect((await request("EMPLOYEE","/wallet")).ok).toBe(false);
    expect((await member()).assignedProjects.map(p=>p.projectId).sort()).toEqual(assignment);
    await toggle("Mở khóa","unlock");
    expect((await signIn()).ok()).toBe(true);
    await expect(employee).toHaveURL(/\/dashboard$/);
    await expect(card(employee,"Số dư khả dụng")).toBeVisible();
    expect((await member()).assignedProjects.map(p=>p.projectId).sort()).toEqual(assignment);
    await info.attach("account-state.json",{contentType:"application/json",body:JSON.stringify({
      userId:id,lockedLoginStatus:locked.status(),assignment,
    })});
  } finally {
    if ((await data<{status:string}>("ADMIN",path)).status==="LOCKED") await data("ADMIN",path+"/unlock","POST",{});
    await Promise.all([employee.close(),admin.close()]);
  }
});
