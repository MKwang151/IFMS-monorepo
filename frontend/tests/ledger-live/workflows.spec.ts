import { test, expect, Page } from "@playwright/test";
import fs from "node:fs";
import { assignedProject } from "./acceptance-fixtures";
// Real API only: no page.route(), no fabricated responses. Run against an isolated DB clone.
const authPath=process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authPath,"Set IFMS_LIVE_AUTH_FILE to temporary credentials for the isolated backend at localhost:8080");
type Auth={accessToken:string;refreshToken:string;user:unknown};
function auth(role="ACCOUNTANT"):Auth{return JSON.parse(fs.readFileSync(authPath!,"utf8"))[role];}
function fixtureSuffix() {
  return (auth("EMPLOYEE").user as {email:string}).email.split(".")[1].split("@")[0];
}
async function get(path:string,role="ACCOUNTANT") {const r=await fetch(`http://127.0.0.1:8080/api/v1${path}`,{headers:{Authorization:`Bearer ${auth(role).accessToken}`}});expect(r.status,path).toBe(200);return (await r.json()).data;}
async function login(page:Page,role="ACCOUNTANT") {const a=auth(role);await page.context().addCookies([{name:"access_token",value:a.accessToken,url:"http://127.0.0.1:3100"}]);await page.addInitScript(a=>{localStorage.setItem("access_token",a.accessToken);localStorage.setItem("refresh_token",a.refreshToken);localStorage.setItem("user_info",JSON.stringify(a.user));},a);}
for(const [role,path] of [
 ["ADMIN","/admin/users"],
 ["CFO","/cfo/system-fund"],
 ["ACCOUNTANT","/accountant/ledger?tab=wallet"],
 ["MANAGER","/manager/projects"],
 ["TEAM_LEADER","/team-leader/projects"],
 ["EMPLOYEE","/requests"],
] as const) {
 test(`${role} opens its financial page with the real API`,async({page})=>{
  const pageErrors:string[]=[];const apiStatuses:number[]=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  page.on("response",response=>{if(response.url().includes("/api/v1/"))apiStatuses.push(response.status());});
  await login(page,role);await page.goto(path);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect.poll(()=>apiStatuses.length,{timeout:10000}).toBeGreaterThan(0);
  expect(apiStatuses.filter(status=>status>=400),`${role} API statuses`).toEqual([]);
  expect(pageErrors,`${role} browser errors`).toEqual([]);
 });
}
for(const [kind,label,prefix] of [["REQUEST","Xem yêu cầu","/accountant/ledger/sources/requests/"],["PAYSLIP","Xem phiếu lương","/accountant/payslips/"]]) {
 test(`Wallet ${kind} opens the accountant source belonging to another employee`,async({page})=>{
  const a=auth() as Auth&{user:{id:number}};const list=await get("/accountant/ledger/wallet-transactions?limit=100");let tx: { id: number; referenceId: number } | undefined;
  for(const row of list.items){const detail=await get(`/accountant/ledger/${row.id}`);if(detail.referenceType===kind){if(kind==="PAYSLIP"){const slip=await get(`/accountant/payslips/${detail.referenceId}`);if(slip.userId===a.user.id)continue;}tx=detail;break;}}
  if (!tx) throw new Error(`Seed ${kind} source in the isolated clone`);
  const { referenceId } = tx;
  await login(page);await page.goto(`/accountant/ledger/${tx.id}`);
  const link=page.getByRole("link",{name:`${label} #${tx.referenceId}`,exact:true});
  await expect(link).toHaveAttribute("href",new RegExp(`^${prefix}${tx.referenceId}([?]|$)`));
  await link.click();
  await expect(page).toHaveURL(url=>url.pathname===`${prefix}${referenceId}`);
  expect(new URL(page.url()).searchParams.get("returnTo")).toContain(`/accountant/ledger/${tx.id}`);
  await expect(page.getByRole("heading",{name:/Không tìm thấy/})).toHaveCount(0);await expect(page.locator('[role="alert"]').filter({hasText:/Không tìm|Không thể tải|Không tải được/})).toHaveCount(0);
  if(kind==="REQUEST"){await expect(page.getByText("Số tiền được duyệt",{exact:true})).toBeVisible();await expect(page.getByRole("link",{name:"Xem các bút toán của yêu cầu"})).toHaveAttribute("href",`/accountant/ledger?tab=journal&requestId=${tx.referenceId}`);}
 });
}
test("Ledger and financial branches load with real authenticated APIs",async({page})=>{
 await login(page);const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 for(const path of ["/accountant/ledger?tab=wallet","/accountant/ledger?tab=journal","/accountant/ledger?tab=advances","/accountant/ledger?tab=budget","/accountant/ledger/accounts","/accountant/system-fund","/accountant/ledger/reconciliation","/accountant/ledger/cost-reconciliation","/accountant/ledger/history","/accountant/ledger/periods","/data-exchange"]){
  const api=page.waitForResponse(r=>r.url().includes("/api/v1/")&&!r.url().includes("notifications"));await page.goto(path);expect((await api).status(),path).toBe(200);await expect(page.getByRole("heading").first()).toBeVisible();}
 expect(errors).toEqual([]);
});
test("Journal account totals match real server reports",async({page})=>{
 const report=await get("/accountant/ledger/accounts");expect(report.totalDebit).toBe(report.totalCredit);const journals=await get("/accountant/ledger/journals");expect(journals.items.length,"Create journals through the financial workflow before this test").toBeGreaterThan(0);
 const journal=await get(`/accountant/ledger/journals/${journals.items[0].id}`);expect(journal.totalDebit).toBe(journal.totalCredit);expect(journal.balanced).toBe(true);await login(page);await page.goto(`/accountant/ledger/journals/${journal.id}`);await expect(page.getByText("Hai phía cân bằng",{exact:true})).toBeVisible();
});
test("Excel exports respect each role with real binary workbooks",async()=>{
 let count=0;for(const role of ["ACCOUNTANT","CFO","MANAGER","TEAM_LEADER","EMPLOYEE","ADMIN"]){for(const ds of await get("/spreadsheets",role)){
 let query="";if(ds.scopeLabel){const scopes=await get(`/spreadsheets/${ds.code}/scopes`,role);if(!scopes.length)continue;query=`?scope=${scopes[0].id}`;}
 const r=await fetch(`http://127.0.0.1:8080/api/v1/spreadsheets/${ds.code}/export${query}`,{headers:{Authorization:`Bearer ${auth(role).accessToken}`}});expect(r.status,`${role}/${ds.code}`).toBe(200);expect(r.headers.get("content-type")).toContain("spreadsheetml");const bytes=new Uint8Array(await r.arrayBuffer());expect(Array.from(bytes.slice(0,2))).toEqual([80,75]);count++;}}
 expect(count).toBeGreaterThan(50);
});

test("R1 persisted historical payroll allocations display in the live journal after reload",async({page},testInfo)=>{
  const list=await get("/accountant/ledger/journals?event=PAYROLL_SETTLEMENT&limit=100");
  let journal: {id:number; journalCode:string} | undefined;
  let allocations: {requestCode:string; amount:number; evidenceRef:string}[] = [];
  for (const row of list.items) {
    const detail=await get(`/accountant/ledger/journals/${row.id}`);
    const saved=JSON.parse(detail.sourceSnapshot ?? "{}").payrollAllocations;
    if (saved?.length===2 && saved[0].evidenceRef==="Evidence item A" && saved[1].evidenceRef==="Evidence item B") {
      journal=detail;
      allocations=saved;
      break;
    }
  }
  if (!journal) throw new Error("Seed the historical payroll journal with two allocations");
  expect(new Set(allocations.map(row=>row.requestCode)).size).toBe(2);
  expect(allocations.map(row=>row.amount)).toEqual([500,500]);
  await login(page);
  await page.goto(`/accountant/ledger/journals/${journal.id}`);
  await page.reload();
  const section=page.getByRole("region",{name:"Căn cứ khấu trừ tạm ứng"});
  await expect(section.getByRole("listitem")).toHaveCount(2);
  for (const allocation of allocations) {
    const row=section.getByRole("listitem").filter({hasText:allocation.requestCode});
    await expect(row).toContainText(allocation.evidenceRef);
    await expect(row).toContainText("500");
  }
  await testInfo.attach("R1-journal.json",{contentType:"application/json",body:JSON.stringify({
    journalId:journal.id, journalCode:journal.journalCode, allocations,
  })});
});

test("R4 close preview opens ST-1 at October cutoff and downloads the real filtered workbook",async({page},testInfo)=>{
  await login(page);
  await page.goto("/accountant/ledger/periods?period=2005-10");
  await expect(page.getByLabel("Kỳ cần đóng")).toHaveValue("2005-10");
  await page.getByLabel("Lý do / căn cứ đối chiếu").fill("Đối chiếu sao kê ST-1 trong kỳ");
  await page.getByRole("button",{name:"Kiểm tra trước khi đóng"}).click();
  await page.getByRole("link",{name:"Xem sao kê chờ tại ngày chốt"}).click();
  const ref=page.getByRole("button",{name:/^ST-1-/});
  await ref.click();
  const code=await ref.textContent();
  await expect(page.getByRole("heading",{name:"Chi tiết dòng sao kê"})).toBeVisible();
  await expect(page.getByText("Original ST-1",{exact:true})).toBeVisible();
  await page.goto("/accountant/ledger/reconciliation?from=2005-11-02&to=2005-11-02");
  await ref.click();
  await expect(page.getByText("Confirmed ST-1 in November",{exact:true})).toBeVisible();
  const selected=await get("/accountant/ledger/bank-evidence/lines?from=2005-11-02&to=2005-11-02");
  expect(selected.total).toBe(1);
  expect(selected.items[0]).toMatchObject({bankReference:code,originalBookingDate:"2005-10-31",
    confirmationBookingDate:"2005-11-02",filterDate:"2005-11-02",amount:153,state:"BOOKED"});
  await page.getByRole("button",{name:"Đóng",exact:true}).click();
  await page.getByRole("link",{name:"Xuất sao kê Excel"}).click();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Xuất Excel",exact:true}).click();
  expect((await download).suggestedFilename()).toBe("bank-statements-export.xlsx");
  await testInfo.attach("R4-statement.json",{contentType:"application/json",body:JSON.stringify(selected.items[0])});
});

test("R5 real payroll credits the wallet once and opens the persisted salary notification", async ({page},testInfo) => {
  const code=`R5-${fixtureSuffix()}`;
  const list=await get("/accountant/payroll?limit=100");
  const period=list.items.find((row:{periodCode:string})=>row.periodCode===code);
  expect(period).toBeTruthy();
  const entry=(await get(`/accountant/payroll/${period.id}`)).entries[0];
  const before=await get("/wallet","EMPLOYEE");
  await login(page,"EMPLOYEE");
  const connected=page.waitForResponse(response=>response.url().includes("/api/v1/users/stream")&&response.ok());
  await page.goto("/payroll");
  const bell=page.getByLabel("Thông báo",{exact:true});
  await expect(bell).toBeVisible();
  await connected;
  const post=(action: string)=>fetch(`http://127.0.0.1:8080/api/v1/accountant/payroll/${period.id}/${action}`,{
    method:"POST",headers:{Authorization:`Bearer ${auth().accessToken}`},
  });
  const netted=await post("auto-netting");
  expect(netted.status,await netted.text()).toBe(200);
  const run=await post("run");
  expect(run.status,await run.text()).toBe(200);
  const paid=(await get(`/accountant/payroll/${period.id}`)).entries[0];
  expect(paid).toMatchObject({id:entry.id,status:"PAID",baseSalary:10_000_000,advanceDeduct:5_000_000,finalNetSalary:5_000_000});
  const after=await get("/wallet","EMPLOYEE");
  expect(after.balance).toBe(before.balance+5_000_000);
  expect(after.lockedBalance).toBe(before.lockedBalance);
  expect((await post("run")).ok).toBe(false);
  expect((await get("/wallet","EMPLOYEE")).balance).toBe(after.balance);
  const journals=await get("/accountant/ledger/journals?event=PAYROLL_SETTLEMENT&limit=100");
  const payment=journals.items.filter((item:{sourceId:string})=>item.sourceId===String(entry.id));
  expect(payment).toHaveLength(1);
  expect(payment[0].walletTransactionId).toBeTruthy();
  const notices=async()=> (await get("/notifications?type=SALARY_PAID&limit=100","EMPLOYEE")).items
    .filter((row:{refId:number})=>row.refId===entry.id);
  await expect.poll(async()=> (await notices()).length,{timeout:15000}).toBe(1);
  const [notice]=await notices();
  expect(notice.referenceLink).toBe(`/payroll/${entry.id}`);
  const unread=await get("/notifications/unread-count","EMPLOYEE");
  await expect(bell.getByText(unread>99 ? "99+" : String(unread),{exact:true})).toBeVisible({timeout:25_000});
  await bell.click();
  const row=page.getByRole("button",{name:/Lương đã được thanh toán/}).filter({hasText:notice.message});
  await expect(row).toHaveCount(1);
  await page.reload();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/payroll/${entry.id}$`));
  await expect(page.getByText(code,{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(code,{exact:true}).first()).toBeVisible();
  await testInfo.attach("R5-payroll.json",{contentType:"application/json",body:JSON.stringify({
    period:period.id,payslip:entry.id,code,notification:notice.id,offset:paid.advanceDeduct,
    walletBefore:before.balance,walletAfter:after.balance,journalCode:payment[0].journalCode,
    transactionId:payment[0].walletTransactionId,
  })});
});

test("R5 Accountant opens the exact persisted pending withdrawal and the wallet remains unchanged",async({page},testInfo)=>{
  const code=`WD-R5-${fixtureSuffix()}`;
  const list=await get("/notifications?type=WITHDRAWAL_PENDING&limit=100");
  const notices=list.items.filter((row:{message:string})=>row.message.includes(code));
  expect(notices).toHaveLength(1);
  const [notice]=notices;
  const path=`/accountant/withdrawals/notifications/${notice.refId}`;
  expect(notice.referenceLink).toBe(path);
  const unauthorized=await fetch(`http://127.0.0.1:8080/api/v1/notifications/withdrawals/${notice.refId}`,{
    headers:{Authorization:`Bearer ${auth("EMPLOYEE").accessToken}`},
  });
  expect(unauthorized.status).toBe(403);
  const before=await get("/wallet","EMPLOYEE");
  await login(page);
  await page.goto("/accountant/ledger");
  await page.getByLabel("Thông báo",{exact:true}).click();
  await page.getByRole("button",{name:new RegExp(code)}).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole("heading",{name:"Chi tiết phiếu rút tiền"})).toBeVisible();
  await expect(page.getByText(code,{exact:true})).toBeVisible();
  await expect(page.getByText("Đang chờ xử lý",{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText(code,{exact:true})).toBeVisible();
  const after=await get("/wallet","EMPLOYEE");
  expect(after).toMatchObject({balance:before.balance,lockedBalance:100_000});
  expect(after.lockedBalance).toBe(before.lockedBalance);
  await testInfo.attach("R5-withdrawal-fixture.json",{contentType:"application/json",body:JSON.stringify({
    request:notice.refId,code,notification:notice.id,balance:after.balance,lockedBalance:after.lockedBalance,
  })});
});

test("Payroll replacement displays only effective totals and marks reversed originals",async({page})=>{
 const list=await get("/accountant/payroll?limit=100");let period;for(const row of list.items){const detail=await get(`/accountant/payroll/${row.id}`);if(detail.entries.some((e:{status:string})=>e.status==="REVERSED")){period=detail;break;}}
 expect(period,"Prepare a payroll correction on the isolated clone").toBeTruthy();const effective=period.entries.filter((e:{status:string})=>e.status!=="REVERSED").reduce((n:number,e:{finalNetSalary:number})=>n+e.finalNetSalary,0);expect(period.totalNetPayroll).toBe(effective);await login(page);await page.goto(`/accountant/payroll/${period.id}`);await expect(page.getByText(`${period.employeeCount} người`,{exact:true}).first()).toBeVisible();const original=period.entries.find((e:{status:string})=>e.status==="REVERSED");await page.goto(`/accountant/payslips/${original.id}`);await expect(page.getByText("Đã đảo",{exact:true})).toBeVisible();await expect(page.getByRole("status").filter({hasText:"không được cộng"})).toBeVisible();
});




test("Live expense approval, recognition and payment agree with wallet and journal", async ({ page }, testInfo) => {
  const pin = process.env.IFMS_LIVE_FIXTURE_PIN;
  test.skip(!pin, "Set IFMS_LIVE_FIXTURE_PIN for the isolated Accountant");
  const post = async (path: string, role: string, body: object) => {
    const response = await fetch(`http://127.0.0.1:8080/api/v1${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth(role).accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    expect(response.ok, `${role} ${path}: ${result.message}`).toBe(true);
    return result.data;
  };
  const availableBefore = (await get("/dashboard/manager", "MANAGER")).departmentBudget.totalAvailableBalance;
  const fundBefore = (await get("/company-fund", "CFO")).currentWalletBalance;
  const allocation = await post("/requests", "MANAGER", {
    type: "DEPARTMENT_TOPUP", amount: 1_000, description: "Live department funding verification",
  });
  const forbidden = await fetch(`http://127.0.0.1:8080/api/v1/cfo/approvals/${allocation.id}/approve`, {
    method:"POST", headers:{Authorization:`Bearer ${auth("EMPLOYEE").accessToken}`, "Content-Type":"application/json"},
    body:JSON.stringify({comment:"Permission check"}),
  });
  expect(forbidden.status).toBe(403);
  await post(`/cfo/approvals/${allocation.id}/approve`, "CFO", {comment:"Approved in isolated UAT"});
  expect((await get("/dashboard/manager","MANAGER")).departmentBudget.totalAvailableBalance).toBe(availableBefore+1_000);
  expect((await get("/company-fund","CFO")).currentWalletBalance).toBe(fundBefore-1_000);
  const allocationJournal = (await get(`/accountant/ledger/journals?requestId=${allocation.id}`)).items[0];
  expect(allocationJournal.eventType).toBe("DEPARTMENT_ALLOCATION");
  await testInfo.attach("allocation-evidence.json", {contentType:"application/json",body:JSON.stringify({
    requestId:allocation.id, requestCode:allocation.requestCode, journalCode:allocationJournal.journalCode,
    availableBefore, availableAfter:availableBefore+1_000, fundBefore, fundAfter:fundBefore-1_000,
  })});

  const { project, phaseId, categoryId } = await assignedProject();
  const nonce = Date.now();
  const date = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Ho_Chi_Minh"}).format(new Date());
  const amount = 1_000;
  const walletBefore = await get("/wallet", "EMPLOYEE");
  const source = await post("/requests", "EMPLOYEE", {
    type:"EXPENSE", amount, description:`UAT paid expense ${nonce}`, projectId:project.id,
    phaseId, categoryId,
    attachments:[{fileName:"uat-receipt.pdf",cloudinaryPublicId:`uat/receipt-${nonce}`,
      url:"https://integration.invalid/uat-receipt.pdf",fileType:"application/pdf",size:100}],
  });
  await post(`/team-leader/approvals/${source.id}/approve`, "TEAM_LEADER", {comment:"UAT approved"});
  await post(`/accountant/disbursements/${source.id}/disburse`, "ACCOUNTANT", {
    pin,note:"UAT verified",documents:[{fileId:source.attachments[0].fileId,issuerCode:"UAT",
      documentNumber:`RC-${nonce}`,documentDate:date,totalAmount:amount,allocatedAmount:amount}],
  });
  const verified = await get(`/requests/${source.id}`, "EMPLOYEE");
  expect(verified.status).toBe("ACCOUNTANT_VERIFIED");
  const leaderHistory = await get(`/team-leader/approvals?status=APPROVED_BY_TEAM_LEADER&search=${source.requestCode}`, "TEAM_LEADER");
  expect(leaderHistory.items).toContainEqual(expect.objectContaining({ id: source.id, status: "ACCOUNTANT_VERIFIED" }));
  expect((await get("/wallet","EMPLOYEE")).balance).toBe(walletBefore.balance);
  await post(`/accountant/disbursements/${source.id}/pay`, "ACCOUNTANT", {pin,note:"UAT paid",documents:[]});
  expect((await get("/wallet","EMPLOYEE")).balance).toBe(walletBefore.balance + amount);
  const journals = (await get(`/accountant/ledger/journals?requestId=${source.id}`)).items;
  expect(journals.map((row:{eventType:string})=>row.eventType).sort()).toEqual(["EXPENSE_PAID","EXPENSE_VERIFIED"]);
  expect(journals.every((row:{totalAmount:number})=>row.totalAmount===amount)).toBe(true);
  const payment = journals.find((row:{eventType:string})=>row.eventType==="EXPENSE_PAID");
  const details = await get(`/accountant/ledger/journals/${payment.id}`);
  expect(details.walletTransactionId).toBeTruthy();
  await login(page, "EMPLOYEE");
  await page.goto(`/requests/${source.id}`);
  await expect(page.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
  await testInfo.attach("expense-evidence.json", {contentType:"application/json",body:JSON.stringify({
    requestId:source.id,requestCode:source.requestCode,walletBefore:walletBefore.balance,walletAfter:walletBefore.balance+amount,
    transactionId:details.walletTransactionId,journals:journals.map((item:{journalCode:string})=>item.journalCode), date,
  })});
});

test("Expense verification and payment notifications persist and open the source request",async({page})=>{
 const result=await get("/notifications?limit=100","EMPLOYEE");
 const paid=result.items.find((item:{type:string})=>item.type==="EXPENSE_PAID");
 const verified=result.items.find((item:{type:string;refId:number})=>item.type==="EXPENSE_VERIFIED"&&item.refId===paid?.refId);
 expect(paid,"Complete an expense on the isolated clone before this test").toBeTruthy();
 expect(verified).toBeTruthy();
 expect(paid.referenceLink).toBe(`/requests/${paid.refId}`);
 expect(verified.referenceLink).toBe(`/requests/${paid.refId}`);
 await login(page,"EMPLOYEE");await page.goto("/notifications");
 await expect(page.getByText("Khoản hoàn chi đã được thanh toán",{exact:true}).first()).toBeVisible();
});
