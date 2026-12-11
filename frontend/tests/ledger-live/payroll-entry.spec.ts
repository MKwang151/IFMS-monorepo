import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { AuthUser, PayrollDetailResponse, WalletResponse } from "../../types";
import { formatCurrency } from "../../lib/format";

type Session = { accessToken: string; refreshToken: string; user: AuthUser };
type Notice = { id: number; title: string; message: string; refId: number; referenceLink: string };
const api = "http://127.0.0.1:8080/api/v1";
const authPath = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authPath, "Requires the local IFMS backend and a dedicated payroll Employee");

async function data<T>(session: Session, path: string): Promise<T> {
  const response = await fetch(api + path, { headers: { Authorization: "Bearer " + session.accessToken } });
  expect(response.status, path).toBe(200);
  return (await response.json()).data;
}

async function open(page: Page, session: Session, baseURL: string) {
  await page.goto("/login");
  await page.evaluate(({ accessToken, refreshToken, user }) => {
    localStorage.setItem("access_token", accessToken);
    localStorage.setItem("refresh_token", refreshToken);
    localStorage.setItem("user_info", JSON.stringify(user));
  }, session);
  await page.context().addCookies([{ name: "access_token", value: session.accessToken, url: baseURL }]);
}

// Modify only the Data sheet of the actual IFMS template. Python's standard library handles ZIP and XML.
function fillTemplate(source: string, target: string, values: (string | number)[]) {
  execFileSync(process.env.IFMS_TEST_PYTHON ?? "python", ["-c", `
import json, posixpath, sys, zipfile
from xml.etree import ElementTree as ET
ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
rel_ns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
ET.register_namespace('', ns)
tag = lambda name: '{%s}%s' % (ns, name)
with zipfile.ZipFile(sys.argv[1]) as source, zipfile.ZipFile(sys.argv[2], 'w') as output:
    workbook = ET.fromstring(source.read('xl/workbook.xml'))
    sheet = next(s for s in workbook.iter(tag('sheet')) if s.get('name') == 'Data')
    relations = ET.fromstring(source.read('xl/_rels/workbook.xml.rels'))
    path = next(r.get('Target') for r in relations if r.get('Id') == sheet.get('{%s}id' % rel_ns))
    path = posixpath.normpath(posixpath.join('xl', path)).lstrip('/')
    for item in source.infolist():
        content = source.read(item)
        if item.filename == path:
            xml = ET.fromstring(content)
            data = xml.find(tag('sheetData'))
            for old in list(data)[1:]:
                data.remove(old)
            row = ET.SubElement(data, tag('row'), r='2')
            for i, value in enumerate(json.loads(sys.stdin.buffer.read())):
                cell = ET.SubElement(row, tag('c'), r=chr(65+i)+'2')
                if isinstance(value, str):
                    cell.set('t', 'inlineStr')
                    ET.SubElement(ET.SubElement(cell, tag('is')), tag('t')).text = value
                else:
                    ET.SubElement(cell, tag('v')).text = str(value)
            content = ET.tostring(xml, encoding='utf-8', xml_declaration=True)
        output.writestr(item, content)
`, source, target], { input: JSON.stringify(values) });
}

test("Accountant creates and imports payroll, edits bonus and pays the exact Employee slip once", async ({ page, browser, baseURL }, testInfo) => {
  const { ACCOUNTANT: accountant, PAYROLL_EMPLOYEE: employee, EMPLOYEE: shared, ADMIN: admin, CFO: cfo } =
    JSON.parse(readFileSync(authPath!, "utf8")) as Record<string, Session>;
  expect(employee?.user.role, "Provide a dedicated active Employee with a wallet and no advances").toBe("EMPLOYEE");
  expect(employee.user.id).not.toBe(shared.user.id);
  const { employeeCode, fullName } = await data<{ employeeCode: string; fullName: string }>(employee, "/users/me/profile");
  const balanceBefore = await data<WalletResponse>(employee, "/wallet");
  const outstanding = await data<{ remainingAmount: number }[]>(employee, "/requests/my-advance-balances");
  expect(outstanding.reduce((sum, entry) => sum + entry.remainingAmount, 0)).toBe(0);
  // Choose an unused month in the clone without overwriting an earlier payroll.
  let month = 0, year = 2100;
  for (; year >= 2080; year--) {
    const { items } = await data<{ items: { month: number }[] }>(accountant, "/accountant/payroll?limit=100&year=" + year);
    month = Array.from({ length: 12 }, (_, i) => i + 1).find(m => !items.some(row => row.month === m)) ?? 0;
    if (month) break;
  }
  expect(month).toBeGreaterThan(0);
  const name = "Kỳ lương kiểm thử " + randomUUID().slice(0, 8);
  await open(page, accountant, baseURL!);
  await page.goto("/accountant/payroll");
  await page.getByRole("button", { name: "Tạo kỳ lương mới" }).click();
  await page.getByLabel("Tháng trả lương").selectOption(String(month));
  await page.getByLabel("Năm trả lương").fill(String(year));
  await page.getByLabel("Tên kỳ lương").fill(name);
  const created = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/accountant/payroll" && r.request().method() === "POST");
  await page.getByRole("button", { name: "Tạo kỳ lương", exact: true }).click();
  const result = await created;
  expect(result.ok()).toBe(true);
  const { data: period } = await result.json() as { data: PayrollDetailResponse };
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải mẫu Excel" }).click();
  const template = await downloadEvent;
  expect(template.suggestedFilename()).toBe("payroll-template.xlsx");
  const path = testInfo.outputPath("payroll-input.xlsx");
  fillTemplate((await template.path())!, path, [employeeCode, fullName, 1_000, 200, 300, 100]);
  await page.locator("input[type=file][accept='.xlsx']").setInputFiles(path);
  await expect(page.getByRole("row").filter({ hasText: employeeCode })).toContainText(fullName);
  await page.getByRole("button", { name: "Nhập 1 dòng" }).click();
  await page.getByRole("button", { name: "Nhập dữ liệu" }).click();
  const row = page.getByRole("row").filter({ hasText: employeeCode });
  await expect(row).toContainText(formatCurrency(1_400));
  await row.getByRole("button", { name: "Sửa tiền" }).click();
  const bonusInput = page.getByText("Thưởng", { exact: true }).locator("..").locator("input");
  await bonusInput.fill("700");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("heading", { name: "Sửa dòng lương - " + employeeCode })).toHaveCount(0);
  const periodPath = "/accountant/payroll/" + period.id;
  await page.reload();
  await expect(row).toContainText(formatCurrency(1_900));
  const draft = await data<PayrollDetailResponse>(accountant, periodPath);
  expect(draft.entries).toHaveLength(1);
  const [slip] = draft.entries;
  expect(slip).toMatchObject({ userId: employee.user.id, status: "DRAFT", baseSalary: 1_000, bonus: 700,
    allowance: 300, deduction: 100, advanceDeduct: 0, finalNetSalary: 1_900 });
  expect((await data<WalletResponse>(employee, "/wallet")).balance).toBe(balanceBefore.balance);
  await page.getByRole("button", { name: "Sang bước trừ tạm ứng" }).click();
  await page.getByRole("button", { name: "Tính khoản tạm ứng cần trừ" }).click();
  await page.getByRole("button", { name: "Sang bước chi lương" }).click();
  const submit = page.getByRole("button", { name: "Xác nhận chi lương", exact: true });
  await submit.click();
  await page.getByRole("heading", { name: "Xác nhận chi lương" }).locator("..")
    .getByRole("button", { name: "Xác nhận chi lương" }).click();
  await expect(page.getByText("Đã chi lương thành công", { exact: true })).toBeVisible();
  await page.reload();
  await expect(submit).toHaveCount(0);
  const paid = await data<PayrollDetailResponse>(accountant, periodPath);
  expect(paid).toMatchObject({ status: "COMPLETED", totalNetPayroll: 1_900 });
  expect(paid.entries[0]).toMatchObject({ id: slip.id, payslipCode: slip.payslipCode, status: "PAID", finalNetSalary: 1_900 });
  const journalList = await data<{ items: { sourceId: string; journalCode: string; walletTransactionId: number }[] }>(
    accountant, "/accountant/ledger/journals?event=PAYROLL_SETTLEMENT&limit=100");
  const journals = journalList.items.filter(j => j.sourceId === String(slip.id));
  expect(journals).toHaveLength(1);
  const transaction = await data<{ referenceId: number; walletImpact: number; transactionCode: string }>(employee, "/wallet/transactions/" + journals[0].walletTransactionId);
  expect(transaction).toMatchObject({ referenceId: slip.id, walletImpact: 1_900 });
  expect((await data<WalletResponse>(employee, "/wallet")).balance).toBe(balanceBefore.balance + 1_900);
  const notices = async () => (await data<{ items: Notice[] }>(employee, "/notifications?type=SALARY_PAID&limit=100"))
    .items.filter(item => item.refId === slip.id);
  await expect.poll(async () => (await notices()).length, { timeout: 15_000 }).toBe(1);
  const [notice] = await notices();
  expect(notice.referenceLink).toBe("/payroll/" + slip.id);
  const recipient = await browser.newContext({ baseURL });
  try {
    const view = await recipient.newPage();
    await open(view, employee, baseURL!);
    await view.goto("/profile");
    await view.getByRole("button",{name:"Ngân hàng & Bảo mật"}).click();
    const bank = view.locator("select").filter({has:view.getByRole("option",{name:"Chọn ngân hàng",exact:true})});
    await expect(bank.locator("option").nth(1)).toHaveAttribute("value",/./);
    const bankName = (await bank.locator("option").nth(1).getAttribute("value"))!;
    await bank.selectOption(bankName);
    const accountNumber = "000000741926";
    await view.getByPlaceholder("Nhập số tài khoản").fill(accountNumber);
    await view.getByPlaceholder("Nhập tên chủ tài khoản").fill("NGUOI NHAN THU NGHIEM");
    const profileSave = view.waitForResponse(r => r.url().endsWith("/api/v1/users/me/bank-info") && r.request().method()==="PUT");
    await view.getByRole("button",{name:"Lưu ngân hàng"}).click();
    expect((await profileSave).status()).toBe(200);
    await view.reload();
    await view.getByRole("button",{name:"Ngân hàng & Bảo mật"}).click();
    await expect(view.getByPlaceholder("Nhập số tài khoản")).toHaveValue(accountNumber);
    await expect(bank).toHaveValue(bankName);
    expect((await data<{ bankInfo: { bankName: string; accountNumber: string; accountOwner: string } }>(
      admin, "/admin/users/" + employee.user.id)).bankInfo).toEqual({bankName,accountNumber,accountOwner:"NGUOI NHAN THU NGHIEM"});
    await page.goto("/accountant/payslips/"+slip.id);
    await expect(page.getByText("****1926",{exact:true})).toBeVisible();
    await expect(page.getByText(accountNumber,{exact:true})).toHaveCount(0);
    await view.goto("/notifications");
    await view.getByRole("button").filter({ hasText: notice.title }).filter({ hasText: notice.message }).first().click();
    await expect(view).toHaveURL(url => url.pathname === notice.referenceLink);
    await expect(view.getByText(slip.payslipCode, { exact: true }).first()).toBeVisible();
    await expect(view.getByText(formatCurrency(1_900), { exact: true }).first()).toBeVisible();
    await view.evaluate(() => { window.print = () => document.documentElement.setAttribute("data-print-called", "true"); });
    await view.getByRole("button", { name: "In phiếu lương" }).click();
    await expect(view.locator("html")).toHaveAttribute("data-print-called", "true");
    await view.emulateMedia({ media: "print" });
    await expect(view.getByText(slip.payslipCode, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(view.locator("aside")).toBeHidden();
    await expect(view.locator("header")).toBeHidden();
  } finally {
    await recipient.close();
  }

  // Import a local statement fixture against the payroll transaction just posted.
  const fund = await data<{bankAccount:string; bankScopeConfirmed:boolean}>(accountant,"/company-fund");
  const statementDay = "2008-03-15";
  const reference = "UAT-BOOKED-" + randomUUID().slice(0,8).toUpperCase();
  const filters = "?from="+statementDay+"&to="+statementDay;
  await page.goto("/accountant/ledger/reconciliation"+filters);
  if (!fund.bankScopeConfirmed) {
    await page.getByLabel("Số tài khoản công ty",{exact:true}).fill(fund.bankAccount);
    await page.getByLabel("Tên ngân hàng",{exact:true}).fill("IFMS fixture");
    await page.getByLabel("Căn cứ tài khoản").fill("Xác nhận phạm vi dữ liệu thử cục bộ");
    await page.getByRole("button",{name:"Xác nhận tài khoản tiền vận hành công ty"}).click();
  }
  const sample = page.waitForEvent("download");
  await page.getByRole("button",{name:"Tải mẫu Excel"}).click();
  const statementTemplate = testInfo.outputPath("statement-template.xlsx");
  await (await sample).saveAs(statementTemplate);
  const uploadStatement = async (direction:string) => {
    const file = testInfo.outputPath("statement-"+direction+".xlsx");
    fillTemplate(statementTemplate,file,[fund.bankAccount,reference,statementDay,direction,1900,"BOOKED",
      String(journals[0].walletTransactionId),"Chứng cứ sai/đúng chiều trong fixture"]);
    await page.locator('input[type=file][accept=".xlsx"]').setInputFiles(file);
  };
  await uploadStatement("IN");
  await expect(page.getByText(/Dòng 2.*không khớp/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Nhập 0 dòng",exact:true})).toBeDisabled();
  await uploadStatement("OUT");
  await page.getByRole("button",{name:"Nhập 1 dòng",exact:true}).click();
  await page.getByRole("button",{name:"Nhập dữ liệu",exact:true}).click();
  const statement = page.getByRole("row").filter({hasText:reference});
  await expect(statement).toContainText("Đã khớp");
  const cfoContext = await browser.newContext({baseURL});
  try {
    const cfoPage = await cfoContext.newPage();
    await open(cfoPage,cfo,baseURL!);
    await cfoPage.goto("/cfo/reconciliation"+filters);
    await cfoPage.reload();
    await expect(cfoPage.getByRole("row").filter({hasText:reference})).toContainText("Đã khớp");
  } finally {
    await cfoContext.close();
  }
  type Statement = {id:number; bankReference:string; transactionId:number; matchingStatus:string};
  const readStatement=async (role:Session) => (await data<{items:Statement[]}>(role,
    "/accountant/ledger/bank-evidence/lines"+filters)).items.find(item=>item.bankReference===reference);
  const match=await readStatement(accountant);
  expect(match).toMatchObject({transactionId:journals[0].walletTransactionId,matchingStatus:"MATCHED"});
  expect(await readStatement(cfo)).toEqual(match);
  await testInfo.attach("payroll-entry-evidence.json", { contentType: "application/json", body: JSON.stringify({
    periodId: period.id, periodCode: period.periodCode, payslipId: slip.id, payslipCode: slip.payslipCode, employeeCode,
    journalCode: journals[0].journalCode, walletTransactionId: journals[0].walletTransactionId, notificationId: notice.id,
    walletBefore: balanceBefore.balance, walletAfter: balanceBefore.balance + 1_900,
    statement: match, transactionCode:transaction.transactionCode, payslipAccountSuffix:"1926",
  }) });
});
