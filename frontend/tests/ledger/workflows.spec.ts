import { test, expect, Page } from "@playwright/test";
// Browser-only regression fixtures. Product screens still call their normal APIs.
// Financial data and authorization are separately verified against PostgreSQL integration tests.
async function setup(page:Page,role="ACCOUNTANT",historyError=false){
 const token=`fixture.${Buffer.from(JSON.stringify({sub:"ui-fixture",exp:4102444800})).toString("base64url")}.fixture`;
 await page.context().addCookies([{name:"access_token",value:token,url:"http://127.0.0.1:3100"}]);
 await page.addInitScript(({token,role})=>{localStorage.setItem("access_token",token);localStorage.setItem("user_info",JSON.stringify({id:1,fullName:"UI regression fixture",email:"ui@integration.invalid",role,isFirstLogin:false,status:"ACTIVE"}));},{token,role});
 const seen:URL[]=[];
 await page.route("**/api/**",async route=>{
  const u=new URL(route.request().url());seen.push(u);let data:unknown={};
  if(u.pathname.endsWith("/notifications/stream"))return route.fulfill({contentType:"text/event-stream",body:": fixture\n\n"});
  if(u.pathname==="/api/v1/spreadsheets")data=[{code:"journals",label:"Nhật ký",importEnabled:false,supportsDateFilter:true,scopeLabel:null,columns:[]},{code:"bank-statements",label:"Sao kê",importEnabled:true,supportsDateFilter:true,scopeLabel:null,columns:[]},{code:"category-budgets",label:"Hạn mức",importEnabled:true,supportsDateFilter:false,scopeLabel:"Dự án",columns:[]}];
  else if(u.pathname.endsWith("/scopes"))data=u.pathname.includes("category-budgets")?[{id:7,label:"PRJ-7 · Dự án"}]:[];
  else if(u.pathname.endsWith("/exports/history")){if(historyError)return route.fulfill({status:500,json:{success:false,message:"Không tải được lịch sử xuất."}});data=[];}
  else if(u.pathname.endsWith("/audit-history/export"))return route.fulfill({contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",body:Buffer.from("isolated-browser-download-fixture")});
  else if(u.pathname.endsWith("/admin/audit"))data={items:[],page:1,size:20,total:0,totalPages:0};
  else if(u.pathname.endsWith("/budget-exposure")){const n=Number(u.searchParams.get("page")||1);data={items:Array.from({length:n===1?20:1},(_,i)=>({projectId:(n-1)*20+i+1,projectCode:`PRJ-${(n-1)*20+i+1}`,projectName:`Dự án ${(n-1)*20+i+1}`,totalBudget:0,projectFundBalance:0,recognizedExpense:0,lockedForRequests:0,openAdvance:0,phases:[]})),total:21,page:n,size:20,totalPages:2};}
  else if(u.pathname.includes("/lookups/"))data={items:[{id:9,label:"EMP-9 · Nhân viên tham chiếu"}],total:1,page:1,size:20,totalPages:1};
  else if(u.pathname.endsWith("/journals")||u.pathname.endsWith("/wallet-transactions"))data={items:[],total:0,page:1,size:20,totalPages:0};
  else if(u.pathname.endsWith("/summary"))data={currentBalance:0,totalInflow:0,totalOutflow:0,transactionCount:0};
  else if(u.pathname.includes("unread"))data=0;
  return route.fulfill({json:{success:true,data}});
 });return seen;
}
test("Excel restores dataset dates scope and reload without erasing the deep link",async({page})=>{
 await setup(page);await page.goto("/data-exchange?dataset=bank-statements&from=2026-10-01&to=2026-10-20");
 await expect(page.getByRole("combobox",{name:/^Bộ dữ liệu/})).toHaveValue("bank-statements");await expect(page.getByLabel("Từ ngày",{exact:true})).toHaveValue("2026-10-01");await expect(page.getByLabel("Đến ngày",{exact:true})).toHaveValue("2026-10-20");
 await page.reload();await expect(page.getByRole("combobox",{name:/^Bộ dữ liệu/})).toHaveValue("bank-statements");
 await page.goto("/data-exchange?dataset=category-budgets&scope=7");await expect(page.getByRole("combobox",{name:/^Dự án/})).toHaveValue("7");await expect(page).toHaveURL(/scope=7/);
 await page.goBack();await expect(page.getByRole("combobox",{name:/^Bộ dữ liệu/})).toHaveValue("bank-statements");await expect(page.getByLabel("Từ ngày",{exact:true})).toHaveValue("2026-10-01");
});
test("Export history failure is an error, never a fabricated empty result",async({page})=>{
 await setup(page,"ACCOUNTANT",true);await page.goto("/data-exchange?dataset=journals");await expect(page.getByRole("alert").filter({hasText:"Hệ thống đang gặp sự cố."})).toBeVisible();await expect(page.getByText("Chưa có file nào được xuất.")).toHaveCount(0);
});
test("Audit list and full XLSX export preserve the same filters",async({page})=>{
 const seen=await setup(page,"ADMIN");await page.goto("/admin/audit-logs?actor=An&action=UPDATE&startDate=2026-10-01&endDate=2026-10-20");
 await expect.poll(()=>seen.some(u=>u.pathname.endsWith("/admin/audit")&&u.searchParams.get("from")==="2026-10-01")).toBeTruthy();
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"Xuất Excel theo bộ lọc"}).click();expect((await download).suggestedFilename()).toBe("ifms-audit-history.xlsx");
 const u=seen.find(u=>u.pathname.endsWith("/audit-history/export"))!;expect(u.searchParams.get("actor")).toBe("An");expect(u.searchParams.get("action")).toBe("UPDATE");expect(u.searchParams.get("to")).toBe("2026-10-20");expect(u.searchParams.has("page")).toBeFalsy();
});
test("Budget page requests server pages instead of downloading every project",async({page})=>{
 const seen=await setup(page);await page.goto("/accountant/ledger?tab=budget&page=1");await expect(page.getByText("PRJ-1",{exact:true})).toBeVisible();await page.getByRole("button",{name:"Sau",exact:true}).click();await expect(page.getByText("PRJ-21",{exact:true})).toBeVisible();await expect(page.getByText("PRJ-1",{exact:true})).toHaveCount(0);expect(seen.some(u=>u.pathname.endsWith("/budget-exposure")&&u.searchParams.get("page")==="2")).toBeTruthy();
});
test("Mobile journal picker selects a named reference and sends its ID",async({page})=>{
 await page.setViewportSize({width:390,height:844});const seen=await setup(page);await page.goto("/accountant/ledger?tab=journal");const input=page.getByRole("combobox",{name:"Nhân viên",exact:true});await input.fill("An");await page.getByRole("option",{name:"EMP-9 · Nhân viên tham chiếu"}).click();await expect.poll(()=>seen.some(u=>u.pathname.endsWith("/journals")&&u.searchParams.get("employeeId")==="9")).toBeTruthy();await expect(input).toHaveValue("EMP-9 · Nhân viên tham chiếu");
});

test("Changing cost project clears its evidence confirmation, reason and PIN",async({page})=>{
 await setup(page);
 await page.route("**/api/v1/spreadsheets/lookups/project?*",r=>{const id=new URL(r.request().url()).searchParams.get("id");return r.fulfill({json:{success:true,data:{items:id?[{id:Number(id),label:`PRJ-${id}`}]:[{id:1,label:"PRJ-1"},{id:2,label:"PRJ-2"}],totalPages:1}}});});
 await page.route("**/api/v1/accountant/ledger/cost-reconciliation/*",r=>{const id=Number(r.request().url().split("/").pop());return r.fulfill({json:{success:true,data:{projectId:id,current:{projectCost:100,phaseCosts:{},categoryCosts:{},scopeLabels:{}},verifiedCost:50,journalCost:50,sourceCount:1,phaseCosts:{},categoryCosts:{},errors:[],eligible:true}}});});
 await page.goto("/accountant/ledger/cost-reconciliation");const picker=page.getByRole("combobox",{name:"Dự án",exact:true});await picker.click();await page.getByRole("option",{name:"PRJ-1",exact:true}).click();
 const reason=page.getByPlaceholder("Lý do điều chỉnh và mã biên bản đối chiếu"),pin=page.getByPlaceholder("PIN giao dịch");await reason.fill("Reviewed first project evidence");await pin.fill("12345");await page.getByRole("checkbox").check();await expect(page.getByRole("button",{name:"Cập nhật bộ đếm có biên bản"})).toBeEnabled();
 await picker.click();await page.getByRole("option",{name:"PRJ-2",exact:true}).click();await expect(reason).toHaveValue("");await expect(pin).toHaveValue("");await expect(page.getByRole("checkbox")).not.toBeChecked();await expect(page.getByRole("button",{name:"Cập nhật bộ đếm có biên bản"})).toBeDisabled();
});
function journalFixture(id: number, links = {}) {
 return {id,journalCode:`JRN-TEST-${id}`,eventType:"EXPENSE_VERIFIED",totalAmount:1100,totalDebit:1100,totalCredit:1100,
  balanced:true,postingDate:"2026-10-31",postingPeriod:"2026-10",sourceType:"REQUEST",sourceId:"86",lines:[],...links};
}

for(const path of ["journals/999","999"]){test(`Detail ${path} distinguishes HTTP 500 from missing data and retries`,async({page})=>{
 await setup(page);
 const journal=path.startsWith("journals");
 const returnTo="/accountant/ledger?tab=journal&requestId=86&page=2";
 let count=0;
 await page.route(`**/api/v1/accountant/ledger/${path}`,route=>{
  count++;
  if(journal&&count===3)return route.fulfill({json:{success:true,data:journalFixture(999)}});
  return route.fulfill({status:count===1?500:404,json:{success:false,message:count===1?"Service unavailable":"Missing record"}});
 });
 const returnQuery=journal?`?returnTo=${encodeURIComponent(returnTo)}`:"";
 await page.goto(`/accountant/ledger/${path}${returnQuery}`);
 const retry=page.getByRole("button",{name:"Thử lại",exact:true});
 const errorAlert=page.getByRole("alert").filter({has:retry});
 const missing=journal?"Không tìm thấy bút toán.":"Không tìm thấy giao dịch.";
 await expect(errorAlert).toBeVisible();
 await expect(errorAlert).not.toContainText(missing);
 await retry.click();
 await expect(errorAlert).toContainText(missing);
 expect(count).toBe(2);
 if(journal){
  await expect(errorAlert.getByRole("link",{name:"Về danh sách"})).toHaveAttribute("href",returnTo);
  await retry.click();
  await expect(page.getByRole("heading",{name:"JRN-TEST-999"})).toBeVisible();
  await expect(errorAlert).toHaveCount(0);
  await expect(page.getByRole("link",{name:/Quay lại màn hình trước/})).toHaveAttribute("href",returnTo);
  expect(count).toBe(3);
 }
});}

test("Journal navigation discards a delayed journal and keeps the return period", async ({page}) => {
 await setup(page);
 const period="/accountant/ledger/periods?period=2026-10";
 const first=`/accountant/ledger/journals/41?returnTo=${encodeURIComponent(period)}`;
 const slow=Promise.withResolvers<void>();
 let attempts=0;
 await page.route("**/api/v1/accountant/ledger/journals/41",route=>route.fulfill({json:{success:true,data:journalFixture(41,{reversalJournalId:42})}}));
 await page.route("**/api/v1/accountant/ledger/journals/42",async route=>{
  if(++attempts===1)await slow.promise;
  return route.fulfill({json:{success:true,data:journalFixture(42,{eventType:"REVERSAL",originalJournalId:41})}});
 });
 const original=page.getByRole("heading",{name:"JRN-TEST-41"});
 const reversal=page.getByRole("heading",{name:"JRN-TEST-42"});
 const openReversal=page.getByRole("link",{name:/Bút toán đảo/});
 const back=page.getByRole("link",{name:/Quay lại màn hình trước/});
 await page.goto(first);
 await expect(original).toBeVisible();
 try {
  const pending=page.waitForRequest("**/api/v1/accountant/ledger/journals/42");
  await openReversal.click();
  await pending;
  await expect(original).toHaveCount(0);
  await expect(reversal).toHaveCount(0);
  await page.goBack();
  await expect(original).toBeVisible();
  const late=page.waitForResponse("**/api/v1/accountant/ledger/journals/42");
  slow.resolve();
  await late;
  await expect(original).toBeVisible();
  await expect(reversal).toHaveCount(0);
 } finally { slow.resolve(); }
 await openReversal.click();
 await expect(reversal).toBeVisible();
 await expect(original).toHaveCount(0);
 await back.click();
 await expect(original).toBeVisible();
 await back.click();
 await expect(page).toHaveURL(url=>url.pathname+url.search===period);
});
test("Bank API failure shows retry without fake configuration or empty statements",async({page})=>{
 await setup(page);let count=0;await page.route("**/api/v1/company-fund",r=>{count++;return r.fulfill({status:500,json:{success:false,message:"Service unavailable"}});});await page.goto("/accountant/ledger/reconciliation");await expect(page.getByRole("alert")).toBeVisible();await expect(page.getByRole("heading",{name:"Xác nhận phạm vi tài khoản"})).toHaveCount(0);await expect(page.getByText("Chưa có dòng sao kê trong khoảng đã chọn.")).toHaveCount(0);await page.getByRole("button",{name:"Thử lại",exact:true}).click();await expect.poll(()=>count).toBe(2);
});
test("Dimension filtered ledger does not label partial journal lines unbalanced",async({page})=>{
 await setup(page);await page.route("**/api/v1/accountant/ledger/accounts?*",r=>r.fulfill({json:{success:true,data:{from:"2026-10-01",to:"2026-10-23",generatedAt:"2026-10-23T00:00:00Z",accounts:[],balanced:false,entries:{items:[],total:0,totalPages:0}}}}));await page.goto("/accountant/ledger/accounts?projectId=9");await expect(page.getByText("Tổng phát sinh trong phạm vi lọc; xem bút toán đầy đủ để kiểm tra cân bằng")).toBeVisible();await expect(page.getByText("Tổng hai phía chưa cân bằng",{exact:true})).toHaveCount(0);
});
test("Bank matching picker pages and searches on the server",async({page})=>{
 await setup(page);const seen:URL[]=[];
 await page.route("**/api/v1/company-fund",r=>r.fulfill({json:{success:true,data:{bankAccount:"TEST",bankScopeConfirmed:true}}}));await page.route("**/api/v1/company-fund/reconciliation",r=>r.fulfill({json:{success:true,data:{}}}));
 await page.route("**/api/v1/accountant/ledger/bank-evidence/lines?*",r=>r.fulfill({json:{success:true,data:{items:[{id:1,bankReference:"BANK-1",amount:10,bookingDate:"2026-10-01",direction:"IN",state:"BOOKED",transactionId:null}],total:1,totalPages:1}}}));
 await page.route("**/api/v1/accountant/ledger/bank-evidence/1/candidates?*",r=>{const u=new URL(r.request().url());seen.push(u);const second=u.searchParams.get("page")==="2";return r.fulfill({json:{success:true,data:{items:[{id:second?21:1,label:second?"TXN-21":"TXN-1"}],total:21,totalPages:2}}});});
 await page.goto("/accountant/ledger/reconciliation");await page.getByRole("button",{name:"Đối chiếu",exact:true}).click();await expect(page.getByRole("option",{name:"TXN-1",exact:true})).toBeVisible();await page.getByRole("button",{name:"Sau",exact:true}).click();await expect(page.getByRole("option",{name:"TXN-21",exact:true})).toBeVisible();await page.getByRole("option",{name:"TXN-21",exact:true}).click();await page.getByLabel("Tìm mã chứng từ hoặc giao dịch").fill("old-code");await page.getByLabel("Từ ngày ứng viên").fill("2020-01-01");await expect.poll(()=>seen.some(u=>u.searchParams.get("search")==="old-code"&&u.searchParams.get("from")==="2020-01-01"&&u.searchParams.get("page")==="1")).toBeTruthy();await expect(page.getByText("Đã chọn: TXN-21")).toBeVisible();
});

test("Topup evidence picker finds old documents by code date and amount",async({page})=>{
 await setup(page);const seen:URL[]=[];await page.route("**/api/v1/company-fund",r=>r.fulfill({json:{success:true,data:{bankAccount:"TEST",bankScopeConfirmed:true}}}));await page.route("**/api/v1/company-fund/reconciliation",r=>r.fulfill({json:{success:true,data:{}}}));
 await page.route("**/api/v1/accountant/ledger/bank-evidence/topup-candidates?*",r=>{const u=new URL(r.request().url());seen.push(u);return r.fulfill({json:{success:true,data:{items:[{id:501,label:"BANK-OLD · 777 đ · 2020-01-02"}],total:501,totalPages:26}}});});
 await page.goto("/accountant/system-fund");await page.getByRole("button",{name:"Nạp tiền từ ngân hàng",exact:true}).click();await page.getByLabel("Tìm mã chứng từ hoặc giao dịch").fill("BANK-OLD");await page.getByLabel("Từ ngày ứng viên").fill("2020-01-01");await page.getByLabel("Lọc đúng số tiền chứng từ").fill("777");await expect.poll(()=>seen.some(u=>u.searchParams.get("search")==="BANK-OLD"&&u.searchParams.get("from")==="2020-01-01"&&u.searchParams.get("amount")==="777")).toBeTruthy();await page.getByRole("option",{name:"BANK-OLD · 777 đ · 2020-01-02"}).click();await expect(page.getByText("Đã chọn: BANK-OLD · 777 đ · 2020-01-02")).toBeVisible();
});

function payrollFixture(completed=false){const entry={id:1,payslipCode:"PS-1",userId:9,employeeCode:"EMP-1",fullName:"Payroll fixture",avatar:null,jobTitle:null,baseSalary:2000,bonus:0,allowance:0,deduction:0,advanceDeduct:1000,finalNetSalary:1000,status:completed?"REVERSED":"DRAFT"};return {id:1,name:"Payroll regression",periodCode:"PR-1",month:11,year:2026,status:completed?"COMPLETED":"DRAFT",nettingApplied:completed,employeeCount:1,totalNetPayroll:completed?1500:1000,entries:completed?[entry,{...entry,id:2,payslipCode:"PS-2",baseSalary:3000,advanceDeduct:1500,finalNetSalary:1500,status:"PAID"}]:[entry]};}
test("Rejected payroll edit preserves server figures and keeps the form open",async({page})=>{
 await setup(page);await page.route("**/api/v1/accountant/payroll/1",r=>r.fulfill({json:{success:true,data:payrollFixture()}}));await page.route("**/api/v1/accountant/payroll/1/entries/1",r=>r.fulfill({status:400,json:{success:false,message:"Payroll changed; review again"}}));
 await page.goto("/accountant/payroll/1");await page.getByRole("button",{name:"Sửa tiền",exact:true}).click();const modal=page.getByRole("heading",{name:"Sửa dòng lương - EMP-1"}).locator("..");await modal.locator("input").first().fill("3000");await modal.getByRole("button",{name:"Lưu thay đổi",exact:true}).click();await expect(modal.getByRole("alert")).toBeVisible();await expect(modal).toBeVisible();await expect(page.getByRole("row").filter({hasText:"EMP-1"})).toContainText("2.000");await expect(page.getByRole("row").filter({hasText:"EMP-1"})).not.toContainText("3.000");
});
test("Reversed payroll entries are history and do not inflate effective totals",async({page})=>{
 await setup(page);await page.route("**/api/v1/accountant/payroll/1",r=>r.fulfill({json:{success:true,data:payrollFixture(true)}}));await page.goto("/accountant/payroll/1");await expect(page.getByText("2 người",{exact:true})).toHaveCount(0);await expect(page.getByText(/2[.]500/)).toHaveCount(0);await expect(page.getByText(/1[.]500/).first()).toBeVisible();await page.getByRole("button",{name:/Rà soát.*Từng nhân viên/}).click();await expect(page.getByText("Đã đảo · chỉ lưu lịch sử",{exact:true})).toBeVisible();
});
test("Opening a different scope requires new evidence PIN and review",async({page})=>{
 await setup(page);await page.route("**/api/v1/accountant/ledger/opening/scopes",r=>r.fulfill({json:{success:true,data:[{kind:"PROJECT",id:1,balance:100},{kind:"PROJECT",id:2,balance:200}]}}));await page.route("**/api/v1/accountant/ledger/history/candidates?*",r=>r.fulfill({json:{success:true,data:[]}}));await page.route("**/api/v1/accountant/ledger/opening/preview?*",r=>{const id=Number(new URL(r.request().url()).searchParams.get("sourceId"));return r.fulfill({json:{success:true,data:{kind:"PROJECT",sourceId:id,sourceBalance:id*100,recordedBalance:0,difference:id*100}}});});
 await page.goto("/accountant/ledger/history");await page.getByRole("button",{name:"2. Xác nhận mở sổ",exact:true}).click();const select=page.getByRole("combobox");await select.selectOption("PROJECT:1");const evidence=page.getByPlaceholder("Biên bản xác nhận số dư, ngày và người đối chiếu (tối thiểu 10 ký tự)");await evidence.fill("Reviewed first opening scope");await page.getByPlaceholder("PIN giao dịch").fill("12345");await page.getByRole("checkbox").check();await expect(page.getByRole("button",{name:"Xác nhận mở sổ",exact:true})).toBeEnabled();await select.selectOption("PROJECT:2");await expect(evidence).toHaveValue("");await expect(page.getByPlaceholder("PIN giao dịch")).toHaveValue("");await expect(page.getByRole("checkbox")).not.toBeChecked();await expect(page.getByRole("button",{name:"Xác nhận mở sổ",exact:true})).toBeDisabled();
});

test("Close preview shows structured issues and fetches the next server page",async({page})=>{
 await setup(page);const requested:number[]=[];
 await page.route("**/api/v1/accountant/ledger/periods",r=>r.fulfill({json:{success:true,data:[]}}));
 await page.route("**/api/v1/accountant/ledger/periods/2026-10/close-preview?*",r=>{const u=new URL(r.request().url()),pageNo=Number(u.searchParams.get("issuePage")||1);requested.push(pageNo);return r.fulfill({json:{success:true,data:{period:"2026-10",eligible:false,journalCount:35,invalidJournalCount:1,missingSourceCount:1,unmatchedTopupCount:0,invalidSourceLinkCount:0,sourceAmountMismatchCount:0,invalidAdvanceBalanceCount:0,issueTotal:21,issuePage:pageNo,issueSize:20,issues:[{code:pageNo===1?"SOURCE_MISSING":"JOURNAL_UNBALANCED",severity:"BLOCKER",journalId:pageNo===1?41:42,journalCode:`JRN-${pageNo}`,eventType:"EXPENSE_VERIFIED",sourceType:"REQUEST",sourceId:String(pageNo),amount:1000,message:`Ngoại lệ trang ${pageNo}`,actionHint:"Kiểm tra hồ sơ nguồn"}],blockingIssues:["Còn ngoại lệ cần xử lý"],carryForwardNotes:["Tạm ứng còn mở được chuyển theo dõi sang kỳ sau"]}}});});
 await page.goto("/accountant/ledger/periods");await page.getByLabel("Kỳ cần đóng").fill("2026-10");await page.getByLabel("Lý do / căn cứ đối chiếu").fill("Đối chiếu hồ sơ trước khi đóng kỳ");await page.getByRole("button",{name:"Kiểm tra trước khi đóng"}).click();
 await expect(page.getByText("Ngoại lệ cần xử lý · 21")).toBeVisible();await expect(page.getByText("Ngoại lệ trang 1")).toBeVisible();await expect(page.getByRole("link",{name:"JRN-1"})).toHaveAttribute("href","/accountant/ledger/journals/41?returnTo=%2Faccountant%2Fledger%2Fperiods%3Fperiod%3D2026-10");await page.getByRole("button",{name:"Trang sau",exact:true}).click();await expect(page.getByText("Trang 2 / 2")).toBeVisible();await expect(page.getByText("Ngoại lệ trang 2")).toBeVisible();expect(requested).toEqual([1,2]);
});

test("Cost reconciliation restores project from URL and browser history",async({page})=>{
 await setup(page);let previews=0;
 await page.route("**/api/v1/spreadsheets/lookups/project?*",r=>{const u=new URL(r.request().url()),id=u.searchParams.get("id");return r.fulfill({json:{success:true,data:{items:id?[{id:Number(id),label:`PRJ-${id}`}]:[{id:1,label:"PRJ-1"},{id:2,label:"PRJ-2"}],total:2,page:1,size:20,totalPages:1}}});});
 await page.route("**/api/v1/accountant/ledger/cost-reconciliation/*",r=>{previews++;const id=Number(r.request().url().split("/").pop());return r.fulfill({json:{success:true,data:{projectId:id,current:{projectCost:100,availableBudget:900,plannedBudget:1000,phaseCosts:{},categoryCosts:{},scopeLabels:{}},verifiedCost:50,journalCost:50,sourceCount:1,phaseCosts:{},categoryCosts:{},errors:[],eligible:true}}});});
 await page.goto("/accountant/ledger/cost-reconciliation?projectId=1");const picker=page.getByRole("combobox",{name:"Dự án",exact:true});await expect(picker).toHaveValue("PRJ-1");await expect(page.getByText("1 yêu cầu đã xác nhận được kiểm tra.")).toBeVisible();await picker.click();await page.getByRole("option",{name:"PRJ-2",exact:true}).click();await expect(page).toHaveURL(/projectId=2/);await expect(page.getByText("1 yêu cầu đã xác nhận được kiểm tra.")).toBeVisible();await page.goBack();await expect(page).toHaveURL(/projectId=1/);await expect(picker).toHaveValue("PRJ-1");await expect.poll(()=>previews).toBeGreaterThanOrEqual(3);await page.reload();await expect(picker).toHaveValue("PRJ-1");
});

test("Bank reconciliation restores date filters from URL and browser history",async({page})=>{
 await setup(page);const seen:URL[]=[];await page.route("**/api/v1/company-fund",r=>r.fulfill({json:{success:true,data:{bankAccount:"TEST",bankName:"Fixture Bank",bankScopeConfirmed:true}}}));await page.route("**/api/v1/company-fund/reconciliation",r=>r.fulfill({json:{success:true,data:{}}}));await page.route("**/api/v1/accountant/ledger/bank-evidence/lines?*",r=>{seen.push(new URL(r.request().url()));return r.fulfill({json:{success:true,data:{items:[],total:0,totalPages:0}}});});
 await page.goto("/accountant/ledger/reconciliation?from=2026-10-01&to=2026-10-20");const from=page.getByLabel("Từ ngày sao kê"),to=page.getByLabel("Đến ngày sao kê");await expect(from).toHaveValue("2026-10-01");await expect(to).toHaveValue("2026-10-20");await expect.poll(()=>seen.some(u=>u.searchParams.get("from")==="2026-10-01"&&u.searchParams.get("to")==="2026-10-20")).toBeTruthy();await from.fill("2026-10-02");await expect(page).toHaveURL(/from=2026-10-02/);await page.goBack();await expect(from).toHaveValue("2026-10-01");await expect(page).toHaveURL(/from=2026-10-01/);
});

test("Opening scope deep link restores after reload without putting credentials in URL",async({page})=>{
 await setup(page);await page.route("**/api/v1/accountant/ledger/history/candidates?*",r=>r.fulfill({json:{success:true,data:[]}}));await page.route("**/api/v1/accountant/ledger/opening/scopes",r=>r.fulfill({json:{success:true,data:[{kind:"PROJECT",id:2,balance:200,label:"PRJ-2"}]}}));await page.route("**/api/v1/accountant/ledger/opening/preview?*",r=>r.fulfill({json:{success:true,data:{kind:"PROJECT",sourceId:2,accountCode:"PROJECT_CASH",label:"PRJ-2",sourceBalance:200,recordedBalance:0,difference:200,existingJournalId:null}}}));
 await page.goto("/accountant/ledger/history?tab=opening&scope=PROJECT%3A2");const scope=page.getByRole("combobox");await expect(scope).toHaveValue("PROJECT:2");await expect(page.getByText("Số dư nguồn",{exact:true})).toBeVisible();await page.getByPlaceholder("Biên bản xác nhận số dư, ngày và người đối chiếu (tối thiểu 10 ký tự)").fill("Reviewed opening evidence");await page.getByPlaceholder("PIN giao dịch").fill("12345");await expect(page).not.toHaveURL(/PIN|evidence|Reviewed/i);await page.reload();await expect(scope).toHaveValue("PROJECT:2");await expect(page).toHaveURL(/tab=opening/);await expect(page).toHaveURL(/scope=PROJECT%3A2|scope=PROJECT:2/);
});


test("Statement lines reach the 2001st same-day item and export the selected dates", async ({page}) => {
  await setup(page);
  await page.route("**/api/v1/company-fund",route=>route.fulfill({json:{success:true,data:{bankAccount:"TEST",bankScopeConfirmed:true}}}));
  await page.route("**/api/v1/company-fund/reconciliation",route=>route.fulfill({json:{success:true,data:{}}}));
  await page.route("**/api/v1/accountant/ledger/bank-evidence/lines?*",route=>{
    const query=new URL(route.request().url()).searchParams;
    const last=query.get("page")==="41";
    const id=last?2001:1951;
    return route.fulfill({json:{success:true,data:{total:2001,totalPages:41,items:[{
      id,bankReference:`BANK-${id}`,bookingDate:"2026-10-31",direction:"OUT",amount:42,state:"BOOKED",
      transactionId:null,matchingStatus:"UNMATCHED",
    }]}}});
  });
  await page.goto("/accountant/ledger/reconciliation?from=2026-10-31&to=2026-10-31&bankPage=40");
  await expect(page.getByText("BANK-1951")).toBeVisible();
  await page.getByRole("button",{name:"Trang sau",exact:true}).click();
  await expect(page.getByText("BANK-2001")).toBeVisible();
  await expect(page.getByRole("button",{name:"Đối chiếu",exact:true})).toBeEnabled();
  await expect(page.getByRole("link",{name:"Xuất sao kê Excel"})).toHaveAttribute(
    "href","/data-exchange?dataset=bank-statements&from=2026-10-31&to=2026-10-31",
  );
});

test("R1 journal shows the exact two saved payroll allocations after reload and handles an old snapshot", async ({page}) => {
  await setup(page);
  const allocations = [
    {advanceBalanceId:10, requestCode:"REQ-ADV-A", amount:1_234_000, evidenceRef:"Biên bản A / 01"},
    {advanceBalanceId:12, requestCode:"REQ-ADV-B", amount:2_765_000, evidenceRef:"Chứng từ B / 09"},
  ];
  await page.route("**/api/v1/accountant/ledger/journals/*", route => {
    const id = Number(new URL(route.request().url()).pathname.split("/").pop());
    return route.fulfill({json:{success:true,data:{
      id, journalCode:`JRN-PAY-${id}`, eventType:"PAYROLL_SETTLEMENT", totalAmount:10_000_000,
      totalDebit:10_000_000,totalCredit:10_000_000,balanced:true, postingDate:"2025-11-02",postingPeriod:"2025-11",
      sourceType:"PAYSLIP",sourceId:"4",lines:[],sourceSnapshot:JSON.stringify(id===70 ? {payrollAllocations:allocations} : {}),
    }}});
  });
  await page.goto("/accountant/ledger/journals/70");
  const section=page.getByRole("region",{name:"Căn cứ khấu trừ tạm ứng"});
  const verify=async () => {
    await expect(section.getByRole("listitem")).toHaveCount(2);
    for (const allocation of allocations) {
      const row=section.getByRole("listitem").filter({hasText:allocation.requestCode});
      await expect(row).toContainText(new Intl.NumberFormat("vi-VN").format(allocation.amount));
      await expect(row).toContainText(allocation.evidenceRef);
    }
  };
  await verify();
  await page.reload();
  await verify();
  await page.goto("/accountant/ledger/journals/71");
  await expect(section).toContainText("Bản chụp chưa lưu căn cứ theo từng khoản ứng.");
  await expect(section.getByRole("listitem")).toHaveCount(0);
});

function closeFixture(period: string, extras: object) {
  return {period,eligible:true,journalCount:1,invalidJournalCount:0,missingSourceCount:0,unmatchedTopupCount:0,
    invalidSourceLinkCount:0,sourceAmountMismatchCount:0,invalidAdvanceBalanceCount:0,
    issueTotal:0,issuePage:1,issueSize:20,issues:[],blockingIssues:[],carryForwardNotes:[],...extras};
}

test("R2 Accountant navigates from the close blocker to the exact repair and back to close", async ({page}) => {
  await setup(page);
  let repaired=false;
  const period="2025-10", date=`${period}-31`, code="REQ-R2-SOURCE", sourceId=86;
  const candidate={kind:"REQUEST",sourceId,code,event:"EXPENSE_VERIFIED",amount:110,documents:[]};
  await page.route("**/api/v1/accountant/ledger/periods",route=>route.fulfill({json:{success:true,data:[]}}));
  await page.route("**/api/v1/accountant/ledger/periods/*/close-preview?*",route=>route.fulfill({json:{success:true,data:
    closeFixture(period,repaired ? {} : {eligible:false,issueTotal:1,issues:[{code:"MISSING_JOURNAL",sourceType:"REQUEST",
      sourceId:String(sourceId),sourceCode:code,businessDate:date,eventType:candidate.event,amount:110,
      message:"Chưa ghi sổ nghiệp vụ",actionHint:"Kiểm tra chứng từ"}]})}}));
  await page.route("**/api/v1/accountant/ledger/opening/scopes",route=>route.fulfill({json:{success:true,data:[]}}));
  await page.route("**/api/v1/accountant/ledger/history/candidates?*",route=>route.fulfill({json:{success:true,data:
    !repaired && new URL(route.request().url()).searchParams.get("search")===code ? [candidate] : []}}));
  let commitBody: unknown;
  await page.route("**/api/v1/accountant/ledger/history/preview",route=>route.fulfill({json:{success:true,data:{eligible:true}}}));
  await page.route("**/api/v1/accountant/ledger/history/commit",route=>{
    repaired=true;
    commitBody=route.request().postDataJSON();
    return route.fulfill({json:{success:true,data:{eligible:true}}});
  });
  await page.goto(`/accountant/ledger/periods?period=${period}`);
  const check=async () => {
    await expect(page.getByLabel("Kỳ cần đóng")).toHaveValue(period);
    await page.getByLabel("Lý do / căn cứ đối chiếu").fill("Đối chiếu nguồn sau mở sổ");
    await page.getByRole("button",{name:"Kiểm tra trước khi đóng"}).click();
  };
  await check();
  await expect(page.getByRole("link",{name:code})).toHaveAttribute("href",
    `/accountant/ledger/sources/requests/${sourceId}?returnTo=${encodeURIComponent(`/accountant/ledger/periods?period=${period}`)}`);
  await page.getByRole("link",{name:"Ghi bổ sung nguồn này"}).click();
  await page.getByRole("row").filter({hasText:code}).getByRole("button",{name:"Chọn"}).click();
  await expect(page.getByLabel("Ngày nghiệp vụ đã đối chiếu")).toHaveValue(date);
  await expect(page.getByLabel("Ngày ghi sổ vào kỳ đang mở")).toHaveValue(date);
  await page.getByLabel("Căn cứ kiểm chứng nguồn và ý nghĩa nghiệp vụ").fill("Biên bản fixture R2 đã đối chiếu");
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"Kiểm tra toàn bộ lô"}).click();
  await page.getByRole("button",{name:"Xác nhận ghi bù"}).click();
  await expect(page.getByText(/Đã ghi bù toàn bộ lô/)).toBeVisible();
  expect(commitBody).toMatchObject({operations:[{event:candidate.event,sourceId,businessDate:date,postingDate:date,
    evidenceRef:"Biên bản fixture R2 đã đối chiếu"}]});
  await page.getByRole("link",{name:`Kiểm tra lại kỳ ${period}`}).click();
  await check();
  await expect(page.getByRole("button",{name:"Đóng kỳ đã kiểm tra"})).toBeEnabled();
});

for (const [role,pending] of [["EMPLOYEE",2],["TEAM_LEADER",3],["MANAGER",4]] as const) {
  test(`R6 ${role} cards report personal totals while the table filters, pages and reloads`,async ({page})=>{
    await setup(page,role);
    const rows = [
      ...Array.from({length:pending},(_,i)=>({requestCode:`REQ-PENDING-${i+1}`,status:"PENDING",date:"2025-10-04"})),
      ...Array.from({length:9},(_,i)=>({requestCode:`REQ-VERIFIED-${i+1}`,status:"ACCOUNTANT_VERIFIED",date:"2025-10-07"})),
      {requestCode:"REQ-REVERSED-1",status:"REVERSED",date:"2025-10-02"},
    ].map((row,i)=>({...row,id:i+1,type:"EXPENSE",amount:100,createdAt:`${row.date}T09:00:00`}));
    await page.route("**/api/v1/requests/summary",route=>route.fulfill({json:{success:true,data:{
      pendingApproval:pending,totalRequests:pending+10,totalVerified:9,totalReversed:1,
    }}}));
    await page.route("**/api/v1/requests?*",route=>{
      const q=new URL(route.request().url()).searchParams;
      const status=q.get("status"), from=q.get("from"), p=Number(q.get("page")||1), limit=Number(q.get("limit")||20);
      const filtered=rows.filter(row=>(!status||status===row.status)&&(!from||row.date>=from));
      return route.fulfill({json:{success:true,data:{items:filtered.slice((p-1)*limit,p*limit),
        total:filtered.length,totalPages:Math.max(1,Math.ceil(filtered.length/limit))}}});
    });
    await page.goto("/requests");
    const cards=async () => {
      await expect(page.getByText("Tổng yêu cầu",{exact:true}).locator("..")).toContainText(String(rows.length));
      await expect(page.getByText("Đang chờ",{exact:true}).locator("..").getByText(String(pending),{exact:true})).toBeVisible();
    };
    await cards();
    await expect(page.getByRole("row").filter({hasText:"REQ-PENDING-1"})).toBeVisible();
    await page.getByLabel("Trạng thái yêu cầu").selectOption("REVERSED");
    await expect(page.getByRole("row").filter({hasText:"REQ-REVERSED-1"})).toBeVisible();
    await page.getByLabel("Trạng thái yêu cầu").selectOption("ACCOUNTANT_VERIFIED");
    await expect(page).toHaveURL(url => url.searchParams.get("status") === "ACCOUNTANT_VERIFIED");
    await page.getByLabel("Yêu cầu từ ngày").fill("2025-10-06");
    await expect(page).toHaveURL(url => url.searchParams.get("from") === "2025-10-06");
    await expect(page.getByRole("row").filter({hasText:"REQ-VERIFIED-9"})).toHaveCount(0);
    await page.getByRole("button",{name:"Sau",exact:true}).click();
    await expect(page.getByRole("row").filter({hasText:"REQ-VERIFIED-9"})).toBeVisible();
    await cards();
    await expect(page).toHaveURL(url => url.searchParams.get("from") === "2025-10-06" && url.searchParams.get("page") === "2");
    await page.reload();
    await expect(page.getByLabel("Trạng thái yêu cầu")).toHaveValue("ACCOUNTANT_VERIFIED");
    await expect(page.getByLabel("Yêu cầu từ ngày")).toHaveValue("2025-10-06");
    await expect(page.getByRole("row").filter({hasText:"REQ-VERIFIED-9"})).toBeVisible();
    await cards();
  });
}
