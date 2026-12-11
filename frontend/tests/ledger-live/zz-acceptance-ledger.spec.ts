import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { api, assignedProject, attach, authFile, day, fixtureSql, pin, reply, responseData, rolePage, session } from "./acceptance-fixtures";
import { formatCurrency } from "../../lib/format";

test.skip(!authFile,"Requires the local IFMS fixture");

const ledger="/accountant/ledger";
type Journal={id:number;journalCode:string;sourceId:string;totalDebit:number;totalCredit:number;sourceSnapshot:string};
type Opening={kind:string;sourceId:number;difference:number;recordedBalance:number;sourceBalance:number;existingJournalId:number|null};

async function newProject(name:string) {
  return api<{id:number;projectCode:string;name:string}>("MANAGER","/manager/projects","POST",{
    name:name+" "+randomUUID().slice(0,8),totalBudget:20000,teamLeaderId:session("TEAM_LEADER").user.id,
  });
}

test("Browser ledger Accountant commits one evidenced opening and keeps the source balance",async({browser,baseURL},info)=>{
  const page=await rolePage(browser,baseURL!,"ACCOUNTANT");
  const opening=`${ledger}/opening`;
  try {
    const {id}=await newProject("Mở sổ số dư lịch sử fixture");
    // Prepare a historic split of corporate cash, without any journal for the project.
    fixtureSql(`UPDATE wallets SET balance=balance+CASE WHEN owner_type='PROJECT' THEN 1350 ELSE -1350 END
      WHERE (owner_type='PROJECT' AND owner_id=${Number(id)}) OR (owner_type='COMPANY_FUND' AND owner_id=1)`);
    const path=`${opening}/preview?kind=PROJECT&sourceId=${id}`;
    const scope=await api<Opening>("ACCOUNTANT",path);
    expect(scope).toMatchObject({sourceBalance:1350,recordedBalance:0,difference:1350});
    expect(scope.existingJournalId??null).toBeNull();
    const reason=`Biên bản mở sổ thử ${randomUUID().slice(0,8)}`;
    await page.goto(`${ledger}/history?tab=opening`);
    await page.locator("select").filter({has:page.locator(`option[value="${scope.kind}:${scope.sourceId}"]`)}).selectOption(`${scope.kind}:${scope.sourceId}`);
    await expect(page.getByText("Chênh lệch cần mở sổ",{exact:true}).locator("..")).toContainText(formatCurrency(scope.difference));
    await page.getByPlaceholder("Biên bản xác nhận số dư, ngày và người đối chiếu (tối thiểu 10 ký tự)").fill(reason);
    await page.getByRole("checkbox").check();
    await page.getByPlaceholder("PIN giao dịch").fill(pin!);
    const posted=reply(page,opening);
    await page.getByRole("button",{name:"Xác nhận mở sổ",exact:true}).click();
    const journal=await responseData<Journal>(await posted);
    const amount=Math.abs(scope.difference);
    expect(journal).toMatchObject({sourceId:`${scope.kind}:${scope.sourceId}`,totalDebit:amount,totalCredit:amount});
    expect(JSON.parse(journal.sourceSnapshot)).toMatchObject({evidenceRef:reason});
    await page.reload();
    await page.getByRole("link",{name:/Xem bút toán mở sổ đã ghi/}).click();
    await expect(page.getByRole("heading",{name:journal.journalCode})).toBeVisible();
    const after=await api<Opening>("ACCOUNTANT",path);
    expect(after).toMatchObject({existingJournalId:journal.id,difference:0,sourceBalance:scope.sourceBalance,recordedBalance:scope.sourceBalance});
    await attach(info,"opening-browser",{before:scope,after,journalId:journal.id,code:journal.journalCode,debit:journal.totalDebit,credit:journal.totalCredit});
  } finally {await page.close();}
});

type Cost={current:{projectCost:number;availableBudget:number};verifiedCost:number;journalCost:number;eligible:boolean;errors:string[]};
test("Browser ledger Accountant reconciles a mismatched cost counter with an existing journal",async({browser,baseURL},info)=>{
  test.slow();
  const [page,manager]=await Promise.all((["ACCOUNTANT","MANAGER"] as const).map(role=>rolePage(browser,baseURL!,role)));
  const reconcile=`${ledger}/cost-reconciliation`;
  try {
    const chosen=await newProject("Đối chiếu chi phí fixture");
    const id=Number(chosen.id);
    const projectPath=`/team-leader/projects/${id}`;
    await api("MANAGER",`/manager/projects/${id}`,"PUT",{status:"ACTIVE"});
    await api("TEAM_LEADER",`${projectPath}/members`,"POST",{userId:session("EMPLOYEE").user.id,position:"Nghiệm thu"});
    const phase=await api<{id:number}>("TEAM_LEADER",`${projectPath}/phases`,"POST",{name:"Giai đoạn đối chiếu",budgetLimit:10000,startDate:day(),endDate:day()});
    const {categoryId}=await assignedProject();
    await api("TEAM_LEADER",`${projectPath}/categories`,"PUT",{phaseId:phase.id,categoryId,budgetLimit:10000});
    const dept=await api<{id:number}>("MANAGER","/requests","POST",{type:"DEPARTMENT_TOPUP",amount:2000,description:"Chuẩn bị vốn cho ca đối chiếu"});
    await api("CFO",`/cfo/approvals/${dept.id}/approve`,"POST",{comment:"Duyệt vốn fixture"});
    const fund=await api<{id:number}>("TEAM_LEADER","/requests","POST",{type:"PROJECT_TOPUP",projectId:id,amount:2000,description:"Chuẩn bị dự án đối chiếu"});
    await api("MANAGER",`/manager/approvals/${fund.id}/approve`,"POST",{comment:"Duyệt vốn fixture"});
    const seed=randomUUID().slice(0,8).toUpperCase();
    const expense=await api<{id:number;attachments:{fileId:number}[]}>("EMPLOYEE","/requests","POST",{
      type:"EXPENSE",projectId:id,phaseId:phase.id,categoryId,amount:1100,description:"Chi phí nguồn fixture "+seed,
      attachments:[{fileName:"fixture.pdf",fileType:"application/pdf",cloudinaryPublicId:"uat/cost-"+seed,url:`https://integration.invalid/cost-${seed}.pdf`,size:100}],
    });
    await api("TEAM_LEADER",`/team-leader/approvals/${expense.id}/approve`,"POST",{comment:"Duyệt chứng từ fixture"});
    await api("ACCOUNTANT",`/accountant/disbursements/${expense.id}/disburse`,"POST",{pin,note:"Xác nhận chứng từ fixture",documents:[{
      fileId:expense.attachments[0].fileId,issuerCode:"UAT",documentNumber:"COST-"+seed,documentDate:day(),totalAmount:1100,allocatedAmount:1100,
    }]});
    fixtureSql(`UPDATE projects SET total_spent=total_spent+250,available_budget=available_budget-250 WHERE id=${id}`);
    const wallet=()=>fixtureSql<number>(`SELECT to_json(balance) FROM wallets WHERE owner_type='PROJECT' AND owner_id=${id}`);
    const before={preview:await api<Cost>("ACCOUNTANT",`${reconcile}/${id}`),wallet:wallet()};
    expect(before.preview).toMatchObject({eligible:true,journalCost:1100,verifiedCost:1100});
    expect(before.preview.current.projectCost).toBe(before.preview.journalCost+250);
    await page.goto(`${reconcile}?projectId=${id}`);
    await expect(page.getByText("Sổ chi phí",{exact:true}).locator("..")).toContainText(formatCurrency(before.preview.journalCost));
    await page.getByPlaceholder("Lý do điều chỉnh và mã biên bản đối chiếu").fill("Biên bản đối chiếu số đếm trên dữ liệu thử");
    await page.getByPlaceholder("PIN giao dịch").fill(pin!);
    await page.getByRole("checkbox").check();
    const posted=reply(page,reconcile);
    await page.getByRole("button",{name:"Cập nhật bộ đếm có biên bản"}).click();
    const result=await responseData<Cost>(await posted);
    expect(result.current.projectCost).toBe(before.preview.journalCost);
    expect(wallet()).toBe(before.wallet);
    await page.reload();
    await expect(page.getByText("Bộ đếm hiện tại",{exact:true}).locator("..")).toContainText(formatCurrency(before.preview.journalCost));
    await manager.goto(`/manager/projects/${id}`);
    await expect(manager.getByText("Chi phí đã xác nhận",{exact:true}).locator("..")).toContainText(formatCurrency(before.preview.journalCost));
    const auditId=fixtureSql<number>(`SELECT to_json(max(id)) FROM accounting_cost_reconciliations WHERE project_id=${id}`);
    expect(auditId).toBeGreaterThan(0);
    await attach(info,"cost-browser",{project:chosen.projectCode,id,expenseId:expense.id,before,after:{preview:result,wallet:wallet()},auditId});
  } finally {await Promise.all([page.close(),manager.close()]);}
});

type Fund={bankAccount:string;bankScopeConfirmed:boolean;currentWalletBalance:number;externalBankBalance:number};
test("Browser ledger Accountant declares the local account scope and CFO reads the statement cutoff",async({browser,baseURL},info)=>{
  test.slow();
  const [accountant,cfo]=await Promise.all((["ACCOUNTANT","CFO"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const original=await api<Fund>("ACCOUNTANT","/company-fund");
    if(original.bankScopeConfirmed)fixtureSql("UPDATE company_funds SET bank_scope_confirmed=false WHERE id=(SELECT min(id) FROM company_funds)");
    const note=`Căn cứ sao kê giả ${randomUUID().slice(0,8)}`;
    await accountant.goto(`${ledger}/reconciliation`);
    await accountant.getByLabel("Số tài khoản công ty",{exact:true}).fill(original.bankAccount);
    await accountant.getByLabel("Tên ngân hàng",{exact:true}).fill("Ngân hàng fixture IFMS");
    await accountant.getByLabel("Căn cứ tài khoản").fill(note);
    const confirmed=reply(accountant,`${ledger}/bank-evidence/account`);
    await accountant.getByRole("button",{name:"Xác nhận tài khoản tiền vận hành công ty"}).click();
    await responseData(await confirmed);
    expect(await api("CFO","/company-fund")).toMatchObject({bankAccount:original.bankAccount,bankScopeConfirmed:true});
    await accountant.goto("/accountant/system-fund");
    await accountant.getByRole("button",{name:"Cập nhật sao kê",exact:true}).click();
    const current=new Date(Date.now()-60_000);
    const cutoff=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short"}).format(current).replace(" ","T");
    await accountant.getByLabel("Thời điểm chốt sao kê").fill(cutoff);
    await accountant.getByLabel("Mã / tài liệu sao kê").fill(note);
    await accountant.getByPlaceholder("Nhập số dư",{exact:true}).fill("11223344");
    const posted=reply(accountant,"/company-fund/bank-statement","PUT");
    await accountant.getByRole("button",{name:"Lưu số dư",exact:true}).click();
    const updated=await responseData<Fund>(await posted);
    expect(updated).toMatchObject({externalBankBalance:11223344,currentWalletBalance:original.currentWalletBalance});
    await cfo.goto("/cfo/reconciliation");
    await cfo.reload();
    await expect(cfo.getByText(note,{exact:false}).first()).toBeVisible();
    await expect(cfo.getByText("Số dư ngân hàng đã khai báo",{exact:true}).locator("..")).toContainText(formatCurrency(11223344));
    const [left,right]=await Promise.all((["ACCOUNTANT","CFO"] as const).map(role=>api<{statementEvidenceRef:string;statementAsOf:string;externalBankBalance:number;bankDiscrepancy:number}>(role,"/company-fund/reconciliation")));
    expect(right).toMatchObject({statementEvidenceRef:note,statementAsOf:left.statementAsOf,externalBankBalance:11223344,bankDiscrepancy:left.bankDiscrepancy});
    await attach(info,"statement-browser",{account:original.bankAccount,evidence:note,before:original,after:updated,cutoff:left.statementAsOf,comparison:left.bankDiscrepancy});
  } finally {await Promise.all([accountant.close(),cfo.close()]);}
});
