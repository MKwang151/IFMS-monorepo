import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { formatExactCurrency } from "../../lib/format";
import { api, assignedProject, attach, authFile, day, pin, reply, responseData, rolePage } from "./acceptance-fixtures";

test.skip(!authFile,"Requires the local IFMS fixture");

test("Browser acceptance completes expense from Employee form through review, verification and payment",async({browser,baseURL},info)=>{
  test.slow();
  const [employee,leader,accountant]=await Promise.all((["EMPLOYEE","TEAM_LEADER","ACCOUNTANT"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const {project,phaseId,categoryId}=await assignedProject();
    const suffix=randomUUID().slice(0,8).toUpperCase();
    const amount=1350;
    const date=day();
    const wallet=async()=>(await api<{balance:number}>("EMPLOYEE","/wallet")).balance;
    const budget=()=>api<{availableBudget:number;totalSpent:number}>("MANAGER",`/manager/projects/${project.id}`);
    const before={wallet:await wallet(),project:await budget()};
    await employee.route("https://api.cloudinary.com/v1_1/*/auto/upload",route=>route.fulfill({
      headers:{"Access-Control-Allow-Origin":new URL(baseURL!).origin},
      json:{public_id:`uat/expense-${suffix}`,secure_url:`https://integration.invalid/expense-${suffix}.pdf`,resource_type:"raw",format:"pdf"},
    }));
    await employee.goto("/requests/new");
    await employee.getByRole("button",{name:/^Hoàn chi nhân viên/}).click();
    for(const [label,id] of [["Chọn dự án",project.id],["Chọn giai đoạn",phaseId],["Chọn hạng mục",categoryId]] as const){
      await employee.locator("form select").filter({has:employee.getByRole("option",{name:label,exact:true})}).selectOption(String(id));
    }
    await employee.getByPlaceholder("Nhập số tiền").fill(String(amount));
    await employee.locator("form input[type=date]").fill(date);
    await employee.getByPlaceholder("Ví dụ: Tạm ứng công tác tháng 4").fill(`Hoàn chi thử ${suffix}`);
    await employee.getByPlaceholder("Mô tả nội dung chi tiêu...").fill("Nhân viên tự chi và gửi chứng từ thử.");
    await employee.locator("form input[type=file]").setInputFiles({name:"expense-ui.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n%%EOF")});
    const pending=reply(employee,"/requests");
    await employee.getByRole("button",{name:"Gửi yêu cầu",exact:true}).click();
    type Claim={id:number;requestCode:string;status:string;amount:number;approvedAmount:number;attachments:{fileId:number}[]};
    const source=await responseData<Claim>(await pending);
    expect(source).toMatchObject({status:"PENDING",amount});
    expect(source.attachments).toHaveLength(1);
    await expect(employee).toHaveURL(url=>url.pathname===`/requests/${source.id}`);
    const readQueueStep = async (step: string) => {
      await employee.goto(`/requests?search=${encodeURIComponent(source.requestCode)}`);
      const row = employee.getByRole("row").filter({ hasText: source.requestCode });
      await expect(row.getByText(step, { exact: true })).toBeVisible();
    };
    await readQueueStep("Chờ Trưởng nhóm duyệt");
    const leaderPath=`/team-leader/approvals/${source.id}`;
    await leader.goto(leaderPath);
    await expect(leader.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await leader.getByRole("button",{name:"Duyệt",exact:true}).click();
    await leader.locator("textarea:visible").fill("Duyệt hoàn chi chứng từ thử");
    const approval=reply(leader,`${leaderPath}/approve`);
    await leader.getByRole("button",{name:"Xác nhận duyệt",exact:true}).click();
    await responseData(await approval);
    const read=()=>api<Claim>("EMPLOYEE",`/requests/${source.id}`);
    expect(await read()).toMatchObject({status:"APPROVED_BY_TEAM_LEADER",approvedAmount:amount});
    await readQueueStep("Chờ Kế toán xác nhận chứng từ");
    expect(await wallet()).toBe(before.wallet);
    type Journal={id:number;journalCode:string;eventType:string;totalAmount:number};
    const journals=async()=>(await api<{items:Journal[]}>("ACCOUNTANT",`/accountant/ledger/journals?requestId=${source.id}`)).items;
    expect(await journals()).toEqual([]);
    const path=`/accountant/disbursements/${source.id}`;
    await accountant.goto(path);
    await expect(accountant.getByRole("heading",{name:source.requestCode})).toBeVisible();
    await accountant.getByLabel("Mã nhà cung cấp / MST",{exact:true}).fill("UAT");
    await accountant.getByLabel("Số chứng từ",{exact:true}).fill(`UAT-EX-${suffix}`);
    await accountant.getByLabel("Ngày chứng từ",{exact:true}).fill(date);
    await accountant.getByLabel(/Tổng tiền chứng từ/).fill(String(amount));
    await accountant.getByLabel(/Số tiền dùng cho yêu cầu này/).fill(String(amount));
    await accountant.getByPlaceholder("•••••").fill(pin!);
    const verification=reply(accountant,`${path}/disburse`);
    await accountant.getByRole("button",{name:/^Xác nhận chứng từ/}).click();
    await responseData(await verification);
    expect(await read()).toMatchObject({status:"ACCOUNTANT_VERIFIED"});
    await readQueueStep("Chờ Kế toán thanh toán hoàn chi");
    expect(await wallet()).toBe(before.wallet);
    const recognized=await budget();
    expect(recognized.totalSpent).toBe(before.project.totalSpent+amount);
    const verified=await journals();
    expect(verified).toEqual([expect.objectContaining({eventType:"EXPENSE_VERIFIED",totalAmount:amount})]);
    await accountant.goto(path);
    await accountant.getByPlaceholder("•••••").fill(pin!);
    const payment=reply(accountant,`${path}/pay`);
    await accountant.getByRole("button",{name:/^Thanh toán/}).click();
    await responseData(await payment);
    expect(await read()).toMatchObject({status:"PAID"});
    const walletAfter=await wallet();
    const budgetAfter=await budget();
    expect(walletAfter).toBe(before.wallet+amount);
    expect(budgetAfter.totalSpent).toBe(recognized.totalSpent);
    const posted=await journals();
    expect(posted.map(row=>row.eventType).sort()).toEqual(["EXPENSE_PAID","EXPENSE_VERIFIED"]);
    for(const journal of posted){
      expect(await api("ACCOUNTANT",`/accountant/ledger/journals/${journal.id}`)).toMatchObject({totalDebit:amount,totalCredit:amount,requestId:source.id});
    }
    await employee.goto(`/requests/${source.id}`);
    await expect(employee.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await expect(employee.getByText("Yêu cầu đã xử lý đầy đủ",{exact:true})).toBeVisible();
    await accountant.setViewportSize({ width: 1440, height: 900 });
    await accountant.goto(`/accountant/ledger?tab=journal&requestId=${source.id}`);
    await accountant.getByRole("button",{name:`Xem nhanh bút toán ${verified[0].journalCode}`}).click();
    const quickView = accountant.locator("#journal-quick-view");
    await expect(quickView.getByRole("table", { name: "Tài khoản và phát sinh" })).toBeVisible();
    await expect(quickView.locator("dl dd")).toHaveText([formatExactCurrency(amount), formatExactCurrency(amount)]);
    await expect(quickView.getByRole("link", { name: `Yêu cầu nguồn #${source.id}` })).toBeVisible();
    await quickView.getByRole("link", { name: "Mở chi tiết bút toán" }).click();
    await accountant.getByRole("link",{name:/Yêu cầu nguồn/}).click();
    await expect(accountant.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await attach(info,"browser-expense",{id:source.id,code:source.requestCode,project:project.id,phaseId,categoryId,status:"PAID",posted,
      walletBefore:before.wallet,walletAfter,spentBefore:before.project.totalSpent,spentVerified:recognized.totalSpent,spentPaid:budgetAfter.totalSpent});
  } finally { await Promise.all([employee.close(),leader.close(),accountant.close()]); }
});
