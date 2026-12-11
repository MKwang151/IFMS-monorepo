import { expect, test, type Browser, type Page, type Response, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { formatCurrency } from "../../lib/format";

type Role = "ACCOUNTANT" | "EMPLOYEE" | "TEAM_LEADER" | "CFO" | "PAYROLL_EMPLOYEE";
type Session = { accessToken: string; refreshToken: string; user: { id: number } };
type Journal = { id: number; journalCode: string; sourceId: string; eventType: string; postingPeriod: string; businessDate: string; sourceSnapshot: string;
  walletTransactionId: number | null; originalJournalId: number | null; reversalJournalId: number | null;
  totalDebit: number; totalCredit: number; balanced: boolean };
type Slip = { id: number; payslipCode: string; status: string; finalNetSalary: number };
const ledger = "/accountant/ledger";
const bank = `${ledger}/bank-evidence`;
const origin = "http://127.0.0.1:8080/api/v1";
const pin = process.env.IFMS_LIVE_FIXTURE_PIN;
const authFile = process.env.IFMS_LIVE_AUTH_FILE;
const db = process.env.DATABASE_URL;
const jdbc = process.env.IFMS_LIVE_FIXTURE_DB_JAR;
const reader = process.env.IFMS_LIVE_FIXTURE_DB_READER;
const python = process.env.IFMS_TEST_PYTHON || "python";
test.skip(!authFile, "Requires localhost API sessions for the isolated ledger fixture");

function session(role: Role): Session {
  return JSON.parse(readFileSync(authFile!, "utf8"))[role];
}

function sql<T>(...statements: string[]): T {
  if (!db || !/^jdbc:postgresql:\/\/127\.0\.0\.1:55439\/ifms_ledger_review_run[a-f0-9]{8}$/.test(db) || !jdbc || !reader) {
    throw new Error("Run against a disposable IFMS PostgreSQL clone with the fixture JDBC helper configured.");
  }
  const java = process.env.JAVA_HOME ? `${process.env.JAVA_HOME}/bin/java.exe` : "java";
  const result = execFileSync(java, ["-cp", jdbc, reader, db, ...statements], { encoding: "utf8", timeout: 20_000 }).trim();
  return (result ? JSON.parse(result) : undefined) as T;
}

async function api<T>(role: Role, path: string, body?: object, expected?: number): Promise<T> {
  const response = await fetch(origin + path, { method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${session(role).accessToken}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await response.json();
  if (expected === undefined) expect(response.ok, `${role} ${path}: ${json.message}`).toBe(true);
  else expect(response.status, `${role} ${path}: ${json.message}`).toBe(expected);
  return (expected && expected >= 400 ? json : json.data) as T;
}

async function open(page: Page, role: Role) {
  const credentials = session(role);
  await page.context().addCookies([{ name: "access_token", value: credentials.accessToken, url: "http://127.0.0.1:3100" }]);
  await page.addInitScript(value => {
    localStorage.setItem("access_token", value.accessToken);
    localStorage.setItem("refresh_token", value.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(value.user));
  }, credentials);
}

async function otherPage(browser: Browser, baseURL: string, role: Role) {
  const page = await browser.newPage({ baseURL });
  await open(page, role);
  return page;
}

function postResponse(page: Page, path: string) {
  return page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v1" + path);
}

async function result<T>(response: Response): Promise<T> {
  const json = await response.json();
  expect(response.ok(), `${response.url()}: ${json.message}`).toBe(true);
  return json.data;
}

async function evidence(info: TestInfo, name: string, fields: object) {
  await info.attach(`${name}.json`, { body: JSON.stringify(fields), contentType: "application/json" });
}

function documentDay() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()); }
async function wallet(role: Role) { return (await api<{balance:number}>(role, "/wallet")).balance; }
async function companyFund() { return (await api<{currentWalletBalance:number}>("ACCOUNTANT", "/company-fund")).currentWalletBalance; }

async function journals(query: string) {
  return (await api<{items:Journal[]}>("ACCOUNTANT", `${ledger}/journals?limit=100&${query}`)).items;
}
async function readJournal(id: number) { return api<Journal>("ACCOUNTANT", `${ledger}/journals/${id}`); }
function journalRow(page: Page, code: string) {
  return page.getByRole("row").filter({has:page.getByText(code,{exact:true})});
}
async function balanced(id: number, amount: number) {
  const journal = await readJournal(id);
  expect(journal).toMatchObject({totalDebit:amount,totalCredit:amount,balanced:true});
  return journal;
}

async function approvedExpense(amount: number, suffix: string) {
  const projects = await api<{id:number;currentPhaseId:number;availableBudget:number}[]>("EMPLOYEE", "/projects?status=ACTIVE");
  const project = projects.find(row => row.currentPhaseId && row.availableBudget >= amount);
  if (!project) throw new Error("Seed a funded active project available to EMPLOYEE.");
  const phaseId = project.currentPhaseId;
  const categories = await api<{items:{id:number;remainingBudget?:number}[]}>("EMPLOYEE", `/projects/${phaseId}`);
  const categoryId = categories.items[0].id;
  const source = await api<{id:number;requestCode:string;attachments:{fileId:number}[]}>("EMPLOYEE", "/requests", {
    type:"EXPENSE",amount,projectId:project.id,phaseId,categoryId,description:`Chứng từ sổ cái ${suffix}`,
    attachments:[{fileName:"ledger-fixture.pdf",cloudinaryPublicId:`uat/ledger-${suffix}`,url:"https://integration.invalid/ledger-fixture.pdf",size:100,fileType:"application/pdf"}],
  });
  await api("TEAM_LEADER", `/team-leader/approvals/${source.id}/approve`, {comment:"Duyệt dữ liệu thử sổ cái"});
  return {id:source.id,requestCode:source.requestCode,projectId:project.id,phaseId,categoryId,
    attachments:source.attachments.map(({fileId})=>({fileId}))};
}

function expenseState(projectId: number, phaseId: number, categoryId: number) {
  return sql<{projectCost:number;phaseCost:number;categoryCost:number;availableBudget:number;projectBalance:number;employeeBalance:number}>(`
    SELECT json_build_object('projectCost',p.total_spent,'phaseCost',ph.current_spent,'categoryCost',c.current_spent,
      'availableBudget',p.available_budget,'projectBalance',w.balance,'employeeBalance',u.balance)
    FROM projects p JOIN project_phases ph ON ph.id=${Number(phaseId)}
    JOIN phase_category_budgets c ON c.phase_id=ph.id AND c.category_id=${Number(categoryId)}
    JOIN wallets w ON w.owner_type='PROJECT' AND w.owner_id=p.id
    JOIN wallets u ON u.owner_type='USER' AND u.owner_id=${Number(session("EMPLOYEE").user.id)}
    WHERE p.id=${Number(projectId)}`);
}

function receiptAllocations(requestId: number) {
  return sql<{id:number;originalId:number|null;number:string;date:string;amount:number}[]>(`
    SELECT COALESCE(json_agg(json_build_object('id',a.id,'originalId',a.original_allocation_id,
      'number',d.document_number,'date',d.document_date,'amount',a.amount) ORDER BY a.id),'[]'::json)
    FROM financial_document_allocations a JOIN financial_documents d ON d.id=a.document_id
    WHERE a.request_id=${Number(requestId)}`);
}

async function seededPayroll(month: number, amount: number, suffix: string) {
  const monthText = String(month).padStart(2,"0");
  const period = await api<{id:number;periodCode:string}>("ACCOUNTANT", "/accountant/payroll", {
    name:`Sổ cái ${suffix}`,month,year:2091,startDate:`2091-${monthText}-01`,endDate:`2091-${monthText}-28`,
  });
  const employeeId = Number(session("PAYROLL_EMPLOYEE").user.id);
  const { id } = sql<{id:number}>(`INSERT INTO payslips(created_at,updated_at,payslip_code,period_id,user_id,
    base_salary,bonus,allowance,deduction,advance_deduct,final_net_salary,status)
    VALUES(now(),now(),'PSL-LEDGER-${suffix}',${period.id},${employeeId},${amount},0,0,0,0,${amount},'DRAFT')
    RETURNING json_build_object('id',id)`);
  await api("ACCOUNTANT", `/accountant/payroll/${period.id}/auto-netting`, {});
  await api("ACCOUNTANT", `/accountant/payroll/${period.id}/run`, {});
  const original = await api<Slip>("ACCOUNTANT", `/accountant/payslips/${id}`);
  expect(original).toMatchObject({status:"PAID",finalNetSalary:amount});
  const entries = (await journals(`event=PAYROLL_SETTLEMENT&employeeId=${employeeId}`)).filter(j => j.sourceId === String(id));
  expect(entries).toHaveLength(1);
  return {period,original,journal:await balanced(entries[0].id,amount),employeeId};
}

async function checkWorkbook(page: Page, codes: string[], info: TestInfo, fileName: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name:"Xuất Excel",exact:true}).click();
  const file = info.outputPath(`${fileName}.xlsx`);
  await (await pending).saveAs(file);
  const extract = String.raw`
import json, re, sys, xml.etree.ElementTree as xml, zipfile
with zipfile.ZipFile(sys.argv[1]) as workbook:
    names = workbook.namelist()
    strings = []
    if 'xl/sharedStrings.xml' in names:
        strings = [''.join(item.itertext()) for item in xml.fromstring(workbook.read('xl/sharedStrings.xml'))]
    rows = []
    for name in names:
        if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml', name): continue
        for row in xml.fromstring(workbook.read(name)).findall('.//{*}row'):
            values = {}
            for cell in row.findall('{*}c'):
                value = cell.findtext('{*}v', '')
                kind = cell.get('t')
                if kind == 's': value = strings[int(value)]
                if kind == 'inlineStr': value = ''.join(cell.find('{*}is').itertext())
                values[re.match('[A-Z]+', cell.get('r')).group()] = value
            rows.append(values)
    print(json.dumps(rows))`;
  const rows = JSON.parse(execFileSync(python,["-X","utf8","-c",extract,file],{encoding:"utf8",timeout:10_000})) as Record<string,string>[];
  for (const code of codes) expect(rows.some(row=>Object.values(row).includes(code)), `Workbook must contain ${code}`).toBe(true);
  await info.attach(fileName, {path:file,contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  return rows;
}

test("Ledger close recovers the exact missing journal through the Accountant UI", async ({page}, info) => {
  test.slow();
  const period = "2003-10";
  const day = `${period}-31`;
  const amount = 1100;
  const suffix = randomUUID().slice(0,8).toUpperCase();
  const source = await approvedExpense(amount,suffix);
  const actor = Number(session("ACCOUNTANT").user.id);
  const openingCode = `JRN-LIVE-OPEN-${suffix}`;
  // Represent a historical source that already changed budget counters before it was posted in the journal.
  sql(`DO $$ DECLARE opening_id bigint; BEGIN
    UPDATE requests SET status='ACCOUNTANT_VERIFIED',created_at='${period}-30 08:00:00',updated_at='${day} 10:00:00'
      WHERE id=${source.id};
    UPDATE request_histories SET created_at='${period}-30 10:00:00' WHERE request_id=${source.id};
    INSERT INTO request_histories(request_id,actor_id,action,status_after_action,created_at)
      VALUES (${source.id},${actor},'VERIFY','ACCOUNTANT_VERIFIED','${day} 10:00:00');
    UPDATE projects SET total_spent=COALESCE(total_spent,0)+${amount},available_budget=available_budget-${amount} WHERE id=${source.projectId};
    UPDATE project_phases SET current_spent=COALESCE(current_spent,0)+${amount} WHERE id=${source.phaseId};
    UPDATE phase_category_budgets SET current_spent=COALESCE(current_spent,0)+${amount}
      WHERE phase_id=${source.phaseId} AND category_id=${source.categoryId};
    INSERT INTO accounting_journals(journal_code,event_type,source_type,source_id,business_date,posting_date,posting_period,
      total_amount,description,source_snapshot,created_at)
      VALUES('${openingCode}','OPENING_BALANCE','OPENING_SCOPE','PROJECT:${source.projectId}','${period}-01','${period}-01',
      '${period}',1,'Fixture opening','{}','${period}-01T00:00:00+07:00') RETURNING id INTO opening_id;
    INSERT INTO accounting_journal_lines(journal_id,line_number,account_code,account_name,debit_amount,credit_amount,effect_description)
      VALUES(opening_id,1,'PROJECT_WALLET','Project wallet',1,0,'Fixture opening'),
      (opening_id,2,'OPENING_BALANCE_CLEARING','Opening clearing',0,1,'Fixture opening');
  END $$`);
  const state = () => expenseState(source.projectId,source.phaseId,source.categoryId);
  const before = state();
  expect(await journals(`requestId=${source.id}`)).toEqual([]);
  await open(page,"ACCOUNTANT");
  const periodPath = `${ledger}/periods?period=${period}`;
  await page.goto(periodPath);
  const reason = "Đối chiếu chứng từ sau mốc mở sổ fixture";
  const check = async () => {
    await expect(page.getByLabel("Kỳ cần đóng")).toHaveValue(period);
    await page.getByLabel("Lý do / căn cứ đối chiếu").fill(reason);
    await page.getByRole("button",{name:"Kiểm tra trước khi đóng"}).click();
  };
  await check();
  const issue = page.getByRole("row").filter({hasText:source.requestCode});
  await expect(issue).toContainText("MISSING_JOURNAL");
  await issue.getByRole("link",{name:source.requestCode}).click();
  await expect(page.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
  await expect(page.getByText("Kế toán đã xác nhận chứng từ",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:/Quay lại màn hình trước/}).click();
  await expect(page).toHaveURL(url => url.pathname+url.search === periodPath);
  await check();
  await issue.getByRole("link",{name:"Ghi bổ sung nguồn này"}).click();
  await page.getByRole("row").filter({hasText:source.requestCode}).getByRole("button",{name:"Chọn"}).click();
  await expect(page.getByLabel("Ngày nghiệp vụ đã đối chiếu")).toHaveValue(day);
  await expect(page.getByLabel("Ngày ghi sổ vào kỳ đang mở")).toHaveValue(day);
  await page.getByLabel("Căn cứ kiểm chứng nguồn và ý nghĩa nghiệp vụ").fill(reason);
  await page.getByLabel("Mã nhà cung cấp / MST").fill("UAT-LEDGER");
  await page.getByLabel("Số chứng từ").fill(`REC-${suffix}`);
  await page.getByLabel("Ngày chứng từ",{exact:true}).fill(day);
  await page.getByLabel("Tổng tiền chứng từ").fill(String(amount));
  await page.getByLabel("Số tiền dùng cho yêu cầu này").fill(String(amount));
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"Kiểm tra toàn bộ lô"}).click();
  await expect(page.getByText(/Đủ điều kiện ghi bù toàn bộ lô/)).toBeVisible();
  const posted = postResponse(page,`${ledger}/history/commit`);
  await page.getByRole("button",{name:"Xác nhận ghi bù"}).click();
  const response = await posted;
  const payload = response.request().postDataJSON() as object;
  expect(await result(response)).toMatchObject({eligible:true});
  await expect(page.getByText(/Đã ghi bù toàn bộ lô/)).toBeVisible();
  await page.getByRole("link",{name:`Kiểm tra lại kỳ ${period}`}).click();
  await check();
  await expect(page.getByText(/Đủ điều kiện đóng kỳ/)).toBeVisible();
  await expect(issue).toHaveCount(0);
  await page.getByRole("button",{name:"Đóng kỳ đã kiểm tra"}).click();
  const closed = postResponse(page,`${ledger}/periods/${period}/close`);
  await page.getByRole("button",{name:"Xác nhận",exact:true}).click();
  await result(await closed);
  await page.reload();
  await expect(page.getByRole("row").filter({hasText:period})).toContainText("Đã đóng");
  const list = await journals(`requestId=${source.id}`);
  expect(list).toHaveLength(1);
  const journal = await balanced(list[0].id,amount);
  expect(journal).toMatchObject({sourceId:String(source.id),eventType:"EXPENSE_VERIFIED",postingPeriod:period,businessDate:day});
  expect(JSON.parse(journal.sourceSnapshot)).toMatchObject({backfillEvidenceRef:reason});
  const retry = await api<{operations:{alreadyRecorded:boolean}[]}>("ACCOUNTANT",`${ledger}/history/commit`,payload);
  expect(retry.operations[0].alreadyRecorded).toBe(true);
  expect((await journals(`requestId=${source.id}`)).map(row=>row.id)).toEqual([journal.id]);
  const after = state();
  expect(after).toEqual(before);
  const receipts = receiptAllocations(source.id);
  expect(receipts).toEqual([expect.objectContaining({number:`REC-${suffix}`,date:day,amount,originalId:null})]);
  await page.goto(`/data-exchange?dataset=journals&requestId=${source.id}&from=${day}&to=${day}`);
  const exported = (await checkWorkbook(page,[journal.journalCode],info,"close-recovery-journal")).filter(row=>row.A===journal.journalCode);
  expect(exported).toHaveLength(2);
  expect(exported.every(row=>row.B===day && row.D===`REQUEST:${source.id}`)).toBe(true);
  for(const column of ["K","L"]) expect(exported.reduce((total,row)=>total+Number(row[column]),0)).toBe(amount);
  await evidence(info,"ledger-close-recovery",{openingCode,period,source,journal,before,after,receipts,duplicate:retry.operations[0]});
});

test("Ledger manual match preserves money and the journal and is visible to Accountant and CFO", async ({page,browser,baseURL}, info) => {
  test.slow();
  const suffix = randomUUID().slice(0,8).toUpperCase();
  const amount = 2360;
  const {journal,original} = await seededPayroll(3,amount,suffix);
  const transaction = await api<{id:number;transactionCode:string;createdAt:string}>("ACCOUNTANT",`${ledger}/${journal.walletTransactionId}`);
  const day = transaction.createdAt.slice(0,10);
  const filters = `?from=${day}&to=${day}`;
  const ref = `UAT-MANUAL-${suffix}`;
  const actor = Number(session("ACCOUNTANT").user.id);
  const lines = sql<{right:number;wrong:number;duplicate:number}>(`
    WITH rows AS (INSERT INTO bank_statement_lines (bank_account,bank_reference,booking_date,direction,amount,state,description,imported_by)
      SELECT f.bank_account,'${ref}'||s.suffix,'${day}'::date,s.direction,${amount},'BOOKED','Local statement fixture',${actor}
      FROM company_funds f CROSS JOIN (VALUES ('','OUT'),('-WRONG','IN'),('-DUP','OUT')) s(suffix,direction)
      WHERE f.id=(SELECT min(id) FROM company_funds) RETURNING id,bank_reference)
    SELECT json_build_object('right',max(id) FILTER(WHERE bank_reference='${ref}'),
      'wrong',max(id) FILTER(WHERE bank_reference='${ref}-WRONG'),
      'duplicate',max(id) FILTER(WHERE bank_reference='${ref}-DUP')) FROM rows`);
  const totals = () => sql<{count:number;debit:number;credit:number}>(`
    SELECT json_build_object('count',count(DISTINCT j.id),'debit',sum(l.debit_amount),'credit',sum(l.credit_amount))
    FROM accounting_journals j JOIN accounting_journal_lines l ON l.journal_id=j.id`);
  const before = {employee:await wallet("PAYROLL_EMPLOYEE"),fund:await companyFund(),journal:totals()};
  const reason = `Căn cứ đối chiếu thủ công phiếu ${original.payslipCode}`;
  const input = {transactionId:transaction.id,reason};
  const rejectWrong = await api<{message:string}>("ACCOUNTANT",`${bank}/${lines.wrong}/match`,input,400);
  expect(rejectWrong.message).toContain("không khớp tiền/chiều tiền");
  type BankLine = {id:number;bankReference:string;matchingStatus:string;transactionCode:string;matchingReason:string;transactionId:number};
  const list = (role:Role, onPage:number) => api<{items:BankLine[];totalPages:number}>(role,`${bank}/lines${filters}&page=${onPage}`);
  const first = await list("ACCOUNTANT",1);
  const later = await Promise.all(Array.from({length:first.totalPages-1},(_,index)=>list("ACCOUNTANT",index+2)));
  const targetPage = [first,...later].findIndex(result=>result.items.some(row=>row.id===lines.right))+1;
  expect(targetPage).toBeGreaterThan(0);
  await open(page,"ACCOUNTANT");
  await page.goto(`${ledger}/reconciliation${filters}`);
  for(let next=2; next<=targetPage; next++) {
    await page.getByRole("button",{name:"Trang sau",exact:true}).click();
    await expect(page).toHaveURL(url=>url.searchParams.get("bankPage")===String(next));
  }
  const bankRow = (view:Page, code=ref) => view.getByRole("row").filter({has:view.getByRole("button",{name:code,exact:true})});
  const row = bankRow(page);
  await expect(row).toContainText("Chưa khớp");
  await row.getByRole("button",{name:"Đối chiếu",exact:true}).click();
  await page.getByLabel("Tìm mã chứng từ hoặc giao dịch").fill(transaction.transactionCode);
  await page.getByRole("option",{name:new RegExp(transaction.transactionCode)}).click();
  await expect(page.getByRole("button",{name:"Xác nhận khớp"})).toBeDisabled();
  await page.getByPlaceholder("Căn cứ đối chiếu mã chuyển khoản / chứng từ").fill(reason);
  const posting = postResponse(page,`${bank}/${lines.right}/match`);
  await page.getByRole("button",{name:"Xác nhận khớp"}).click();
  await result(await posting);
  await page.reload();

  const checkDetail = async (view:Page) => {
    await expect(bankRow(view)).toContainText("Đã khớp");
    await expect(bankRow(view).getByRole("button",{name:"Đối chiếu",exact:true})).toHaveCount(0);
    await bankRow(view).getByRole("button",{name:ref,exact:true}).click();
    const drawer = view.locator("aside").filter({has:view.getByRole("heading",{name:"Chi tiết dòng sao kê"})});
    await expect(drawer).toContainText(transaction.transactionCode);
    await expect(drawer).toContainText(reason);
    await drawer.getByRole("button",{name:"Đóng",exact:true}).click();
  };
  await checkDetail(page);
  const cfo = await otherPage(browser,baseURL!,"CFO");
  try { await cfo.goto(`/cfo/reconciliation${filters}&bankPage=${targetPage}`); await cfo.reload(); await checkDetail(cfo); }
  finally { await cfo.close(); }
  const repeat = await api<{message:string}>("ACCOUNTANT",`${bank}/${lines.right}/match`,input,400);
  const duplicate = await api<{message:string}>("ACCOUNTANT",`${bank}/${lines.duplicate}/match`,input,400);
  expect(repeat.message).toContain("Dòng sao kê đã được đối chiếu");
  expect(duplicate.message).toContain("Giao dịch đã khớp dòng sao kê khác");
  const updated = await Promise.all(Array.from({length:first.totalPages},(_,index)=>list("ACCOUNTANT",index+1)));
  const accountRows = updated.flatMap(page=>page.items).filter(item=>[lines.right,lines.wrong,lines.duplicate].includes(item.id));
  const matched = accountRows.find(row=>row.id===lines.right);
  expect(matched).toMatchObject({bankReference:ref,matchingStatus:"MATCHED",transactionCode:transaction.transactionCode,matchingReason:reason,transactionId:transaction.id});
  expect((await list("CFO",targetPage)).items.find(row=>row.id===lines.right)).toEqual(matched);
  expect(accountRows.filter(row=>row.id!==lines.right).map(row=>row.matchingStatus)).toEqual(["UNMATCHED","UNMATCHED"]);
  const persisted = sql<{lineId:number;transactionId:number;reasonHex:string}>(`
    SELECT json_build_object('lineId',statement_line_id,'transactionId',transaction_id,'reasonHex',encode(convert_to(reason,'UTF8'),'hex'))
    FROM bank_statement_matches WHERE transaction_id=${Number(transaction.id)}`);
  expect(persisted).toEqual({lineId:lines.right,transactionId:transaction.id,reasonHex:Buffer.from(reason).toString("hex")});
  const after = {employee:await wallet("PAYROLL_EMPLOYEE"),fund:await companyFund(),journal:totals()};
  expect(after).toEqual(before);
  await page.getByRole("link",{name:"Xuất sao kê Excel"}).click();
  const exported = await checkWorkbook(page,[ref],info,"manual-bank-statement");
  expect(exported.find(row=>row.B===ref)).toMatchObject({C:day,D:"OUT",G:String(transaction.id),I:"MATCHED"});
  await evidence(info,"ledger-manual-match",{lines,targetPage,matched,transaction,journal,before,after,rejectWrong,repeat,duplicate});
});

test("Ledger reversal retains a paid expense, both reversal journals and the source navigation", async ({page,browser,baseURL}, info) => {
  test.slow();
  const suffix = randomUUID().slice(0,8).toUpperCase();
  const amount = 1230;
  const source = await approvedExpense(amount,suffix);
  const state = () => expenseState(source.projectId,source.phaseId,source.categoryId);
  const before = state();
  const day = documentDay();
  await api("ACCOUNTANT",`/accountant/disbursements/${source.id}/disburse`,{pin,note:"Xác nhận chứng từ fixture",documents:[{
    fileId:source.attachments[0].fileId,issuerCode:"UAT-LEDGER",documentNumber:`REC-${suffix}`,documentDate:day,totalAmount:amount,allocatedAmount:amount,
  }]});
  await api("ACCOUNTANT",`/accountant/disbursements/${source.id}/pay`,{pin,note:"Chi chứng từ fixture",documents:[]});
  const paid = state();
  expect(paid).toEqual({projectCost:before.projectCost+amount,phaseCost:before.phaseCost+amount,categoryCost:before.categoryCost+amount,
    availableBudget:before.availableBudget-amount,projectBalance:before.projectBalance-amount,employeeBalance:before.employeeBalance+amount});
  const original = await journals(`requestId=${source.id}`);
  expect(original.map(row=>row.eventType).sort()).toEqual(["EXPENSE_PAID","EXPENSE_VERIFIED"]);
  const payment = original.find(row=>row.eventType==="EXPENSE_PAID")!;
  await open(page,"ACCOUNTANT");
  await page.goto(`${ledger}/sources/requests/${source.id}`);
  await page.getByRole("link",{name:"Xem các bút toán của yêu cầu"}).click();
  await journalRow(page,payment.journalCode).getByRole("button",{name:"Mở bút toán"}).click();
  await page.getByRole("button",{name:"Đảo toàn phần nghiệp vụ",exact:true}).click();
  const reason = "Đảo chứng từ đã chi do ghi nhầm hồ sơ thử";
  await page.getByLabel("Lý do",{exact:true}).fill(reason);
  await page.getByLabel("PIN giao dịch").fill(pin!);
  await page.getByLabel("Ngày ghi bút toán đảo").fill(day);
  const response = postResponse(page,`${ledger}/journals/${payment.id}/reverse`);
  await page.getByRole("button",{name:"Xác nhận thực hiện"}).click();
  const posted = await response;
  const reversed = await result<Journal[]>(posted);
  expect(reversed).toHaveLength(2);
  await expect(page).toHaveURL(url=>url.pathname===`${ledger}/journals/${reversed[0].id}`);
  await page.reload();
  await expect(page.getByRole("link",{name:/Bút toán gốc/})).toBeVisible();
  await page.getByRole("link",{name:/Quay lại màn hình trước/}).click();
  await expect(page).toHaveURL(url=>url.pathname===`${ledger}/journals/${payment.id}`);
  await expect(page.getByRole("link",{name:/Bút toán đảo/})).toBeVisible();
  await expect(page.getByRole("button",{name:"Đảo toàn phần nghiệp vụ",exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:/Quay lại màn hình trước/}).click();
  await expect(page).toHaveURL(url=>url.pathname===ledger && url.searchParams.get("requestId")===String(source.id));
  for(const journal of [...original,...reversed]) await expect(journalRow(page,journal.journalCode)).toBeVisible();
  const detail = await Promise.all([...original,...reversed].map(journal=>balanced(journal.id,amount)));
  for(const reversal of reversed){
    const prior=detail.find(journal=>journal.id===reversal.originalJournalId);
    expect(prior?.reversalJournalId).toBe(reversal.id);
  }
  const repeat = await api<Journal[]>("ACCOUNTANT",`${ledger}/journals/${payment.id}/reverse`,posted.request().postDataJSON());
  expect(repeat.map(journal=>journal.id)).toEqual([reversed[0].id]);
  expect((await journals(`requestId=${source.id}`)).map(row=>row.id).sort()).toEqual(detail.map(row=>row.id).sort());
  const after = state();
  expect(after).toEqual(before);
  const receipts = receiptAllocations(source.id);
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toMatchObject({number:`REC-${suffix}`,amount,originalId:null});
  expect(receipts[1]).toMatchObject({number:`REC-${suffix}`,amount:-amount,originalId:receipts[0].id});
  const employee = await otherPage(browser,baseURL!,"EMPLOYEE");
  try {
    await employee.goto(`/requests/${source.id}`);
    await expect(employee.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await expect(employee.getByText("Đã đảo nghiệp vụ",{exact:true}).first()).toBeVisible();
  } finally { await employee.close(); }
  await page.goto(`/data-exchange?dataset=journals&requestId=${source.id}`);
  const exported = await checkWorkbook(page,detail.map(journal=>journal.journalCode),info,"expense-reversal-journals");
  for(const journal of detail) {
    const rows=exported.filter(row=>row.A===journal.journalCode);
    expect(rows).toHaveLength(2);
    for(const column of ["K","L"]) expect(rows.reduce((total,row)=>total+Number(row[column]),0)).toBe(amount);
  }
  await evidence(info,"ledger-expense-reversal",{source,detail,before,paid,after,receipts,repeated:repeat.map(row=>row.id)});
});

test("Ledger payroll adjustment retains the original slip and only counts the replacement", async ({page,browser,baseURL}, info) => {
  test.slow();
  const suffix = randomUUID().slice(0,8).toUpperCase();
  const amount = 2890;
  const bonus = 330;
  const {period,original,journal,employeeId} = await seededPayroll(4,amount,suffix);
  const before = {employee:await wallet("PAYROLL_EMPLOYEE"),fund:await companyFund()};
  await open(page,"ACCOUNTANT");
  await page.goto(`${ledger}/journals/${journal.id}`);
  await page.getByRole("button",{name:"Điều chỉnh phiếu lương"}).click();
  await expect(page.getByRole("heading",{name:"Đảo và thay thế phiếu lương"})).toBeVisible();
  await page.getByRole("textbox",{name:"Thưởng VND",exact:true}).fill(String(bonus));
  await page.getByLabel("Mã / tài liệu điều chỉnh").fill(`PAYROLL-${suffix}`);
  await page.getByLabel("Lý do",{exact:true}).fill("Điều chỉnh bổ sung thưởng theo phiếu đối chiếu thử");
  await page.getByLabel("PIN giao dịch").fill(pin!);
  const request = postResponse(page,`${ledger}/journals/${journal.id}/replace-payslip`);
  await page.getByRole("button",{name:"Xác nhận thực hiện"}).click();
  const posted = await request;
  const replacementId = await result<number>(posted);
  await expect(page).toHaveURL(url=>url.pathname===ledger && url.searchParams.get("employeeId")===String(employeeId));
  const originalJournal = await balanced(journal.id,amount);
  const reversal = await balanced(originalJournal.reversalJournalId!,amount);
  expect(reversal).toMatchObject({eventType:"REVERSAL",originalJournalId:journal.id});
  const replacement = await api<Slip>("ACCOUNTANT",`/accountant/payslips/${replacementId}`);
  expect(replacement).toMatchObject({status:"PAID",finalNetSalary:amount+bonus});
  const events = (await journals(`event=PAYROLL_SETTLEMENT&employeeId=${employeeId}`)).filter(row=>row.sourceId===String(replacementId));
  expect(events).toHaveLength(1);
  const replacementJournal = await balanced(events[0].id,amount+bonus);
  const repeat = await api<number>("ACCOUNTANT",`${ledger}/journals/${journal.id}/replace-payslip`,posted.request().postDataJSON());
  expect(repeat).toBe(replacementId);
  const after = {employee:await wallet("PAYROLL_EMPLOYEE"),fund:await companyFund()};
  expect(after).toEqual({employee:before.employee+bonus,fund:before.fund-bonus});

  await expect(journalRow(page,replacementJournal.journalCode)).toBeVisible();
  await journalRow(page,originalJournal.journalCode).getByRole("button",{name:"Mở bút toán"}).click();
  await expect(page.getByRole("link",{name:/Bút toán đảo/})).toBeVisible();
  await page.getByRole("link",{name:/Phiếu lương nguồn/}).click();
  await expect(page.getByText(original.payslipCode,{exact:true}).first()).toBeVisible();
  await expect(page.getByText("Đã đảo",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:/Quay lại màn hình trước/}).click();
  await expect(page).toHaveURL(url=>url.pathname===`${ledger}/journals/${journal.id}`);
  await page.getByRole("link",{name:/Quay lại màn hình trước/}).click();
  await expect(page).toHaveURL(url=>url.pathname===ledger && url.searchParams.get("employeeId")===String(employeeId));
  const payroll = await api<{entries:Slip[];totalNetPayroll:number}>("ACCOUNTANT",`/accountant/payroll/${period.id}`);
  expect(payroll.totalNetPayroll).toBe(amount+bonus);
  expect(payroll.entries).toHaveLength(2);
  const history = payroll.entries.find(item=>item.id===original.id);
  expect(history).toMatchObject({status:"REVERSED",finalNetSalary:amount});
  const employee = await otherPage(browser,baseURL!,"PAYROLL_EMPLOYEE");
  try {
    await employee.goto(`/payroll/${original.id}`);
    await expect(employee.getByRole("status").filter({hasText:"Phiếu lương đã đảo"})).toBeVisible();
    await employee.goto(`/payroll/${replacement.id}`);
    await employee.reload();
    await expect(employee.getByText(replacement.payslipCode,{exact:true}).first()).toBeVisible();
    await expect(employee.getByText(formatCurrency(amount+bonus),{exact:true}).first()).toBeVisible();
    await employee.goto("/data-exchange?dataset=my-payslips");
    const exported = await checkWorkbook(employee,[original.payslipCode,replacement.payslipCode],info,"payroll-effective-history");
    const oldRow = exported.find(row=>row.A===original.payslipCode)!;
    const newRow = exported.find(row=>row.A===replacement.payslipCode)!;
    expect([oldRow.C,Number(oldRow.I),Number(oldRow.J)]).toEqual(["REVERSED",amount,0]);
    expect([newRow.C,Number(newRow.I),Number(newRow.J),Number(newRow.K)]).toEqual(["PAID",amount+bonus,amount+bonus,original.id]);
  } finally { await employee.close(); }
  await evidence(info,"ledger-payroll-adjustment",{period,original:history,replacement,originalJournal,reversal,replacementJournal,
    totalEffective:payroll.totalNetPayroll,before,after,repeated:repeat});
});
