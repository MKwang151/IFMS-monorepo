import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { formatCurrency, formatExactCurrency } from "../../lib/format";
import { api, assignedProject, attach, authFile, day, fixtureSql, pin, responseData, rolePage, session } from "./acceptance-fixtures";

test.skip(!authFile, "Requires the local IFMS fixture");

type List<T> = { items: T[]; total: number; totalPages: number };

function filteredResponse(page: Page, path: string, params: Record<string, string>) {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.pathname === "/api/v1" + path &&
      Object.entries(params).every(([key, value]) => url.searchParams.get(key) === value);
  });
}

test("Filter follow-up Manager restores the approved funding tab and exact request", async ({ browser, baseURL }, info) => {
  const project = await api<{ id: number }>("MANAGER", "/manager/projects", "POST", {
    name: `Dự án kiểm lọc ${randomUUID().slice(0, 8)}`, totalBudget: 5000, teamLeaderId: session("TEAM_LEADER").user.id,
  });
  await api("MANAGER", `/manager/projects/${project.id}`, "PUT", { status: "ACTIVE" });
  const department = await api<{ id: number }>("MANAGER", "/requests", "POST", {
    type: "DEPARTMENT_TOPUP", amount: 2000, description: "Vốn phòng cho ca lọc thử",
  });
  await api("CFO", `/cfo/approvals/${department.id}/approve`, "POST", { comment: "Fixture bộ lọc" });
  type Funding = { id: number; requestCode: string; status: string; amount: number; approvedAmount: number };
  const source = await api<Funding>("TEAM_LEADER", "/requests", "POST", {
    type: "PROJECT_TOPUP", projectId: project.id, amount: 1000, description: "Phiếu duyệt cho ca lọc thử",
  });
  await api("MANAGER", `/manager/approvals/${source.id}/approve`, "POST", { comment: "Fixture bộ lọc" });

  const page = await rolePage(browser, baseURL!, "MANAGER");
  const path = "/manager/approvals";
  const input = page.getByPlaceholder("Tìm theo mã yêu cầu, dự án, Trưởng nhóm...");
  const record = () => page.getByRole("button").filter({ hasText: source.requestCode });
  const filtered = { status: "PAID", search: source.requestCode };
  try {
    await page.goto(path);
    await expect(record()).toHaveCount(0);
    await page.getByRole("button", { name: "Đã duyệt", exact: true }).click();
    await expect(page).toHaveURL(url => url.searchParams.get("tab") === "approved");
    const pending = filteredResponse(page, path, filtered);
    await input.fill(source.requestCode);
    const list = await responseData<List<Funding>>(await pending);
    expect(list.items).toEqual([expect.objectContaining({ id: source.id, status: "PAID", amount: 1000 })]);
    await expect(record()).toHaveCount(1);
    await expect(record()).toContainText(formatCurrency(1000));
    const reload = filteredResponse(page, path, filtered);
    await page.reload();
    expect(await responseData<List<Funding>>(await reload)).toEqual(list);
    await expect(input).toHaveValue(source.requestCode);
    await expect(record()).toBeVisible();
    await attach(info, "manager-approval-filter", { params: filtered, result: list.items[0], url: page.url() });
  } finally {
    await page.close();
  }
});

test("Filter follow-up Team Leader restores active projects and a matching code", async ({ browser, baseURL }, info) => {
  const { project } = await assignedProject();
  const page = await rolePage(browser, baseURL!, "TEAM_LEADER");
  const path = "/team-leader/projects";
  const input = page.getByPlaceholder("Tìm mã hoặc tên dự án...");
  const row = page.getByText(project.projectCode, { exact: true });
  const filtered = { status: "ACTIVE", search: project.projectCode };
  type ProjectRow = typeof project & { status: string };
  try {
    await page.goto(path);
    await page.getByRole("button", { name: "Đang hoạt động", exact: true }).click();
    await expect(page).toHaveURL(url => url.searchParams.get("status") === "ACTIVE");
    const pending = filteredResponse(page, path, filtered);
    await input.fill(project.projectCode);
    const list = await responseData<List<ProjectRow>>(await pending);
    expect(list.items).toEqual([expect.objectContaining({
      id: project.id, projectCode: project.projectCode, name: project.name, status: "ACTIVE",
    })]);
    await expect(row).toBeVisible();
    const reload = filteredResponse(page, path, filtered);
    await page.reload();
    expect(await responseData<List<ProjectRow>>(await reload)).toEqual(list);
    await expect(input).toHaveValue(project.projectCode);
    await expect(row).toBeVisible();
    await attach(info, "leader-project-filter", { params: filtered, result: list.items[0], url: page.url() });
  } finally {
    await page.close();
  }
});

const salaryRoles = ["EMPLOYEE", "TEAM_LEADER", "MANAGER", "ACCOUNTANT", "ADMIN", "CFO"] as const;
const filterYear = 2025;

test.describe("Filter follow-up payroll", () => {
  test.beforeAll(() => {
    const ids = salaryRoles.map(role => Number(session(role).user.id)).join(",");
    // Historical list fixtures only. These inserts never move a wallet or create a journal.
    fixtureSql(`WITH requested(code, year, status) AS (
      VALUES ('UAT-FILTER-COMPLETE', ${filterYear}, 'COMPLETED'),
             ('UAT-FILTER-DRAFT', ${filterYear}, 'DRAFT'),
             ('UAT-FILTER-OTHER-YEAR', 2027, 'COMPLETED')
    ), slots AS (
      SELECT r.*, CASE WHEN r.status='DRAFT' THEN max(m) ELSE min(m) END AS month
      FROM requested r CROSS JOIN generate_series(1,12) m
      WHERE NOT EXISTS (SELECT 1 FROM payroll_periods p WHERE p.year=r.year AND p.month=m AND p.period_code<>r.code)
      GROUP BY r.code,r.year,r.status
    ), fixture AS (
      INSERT INTO payroll_periods (period_code,name,month,year,start_date,end_date,status,netting_applied,created_at,updated_at)
      SELECT code,code,month,year,make_date(year,month,1),
             (make_date(year,month,1)+interval '1 month - 1 day')::date,status,false,now(),now()
      FROM slots ON CONFLICT (period_code) DO UPDATE SET name=excluded.name
      RETURNING id,period_code,year,status
    )
    INSERT INTO payslips (payslip_code,period_id,user_id,base_salary,final_net_salary,status,payment_date,created_at,updated_at)
    SELECT p.id::text || '-FILTER-' || u.id, p.id, u.id, 1400+(u.id % 100), 1400+(u.id % 100),
           CASE WHEN p.status='DRAFT' THEN 'DRAFT' ELSE 'PAID' END,
           CASE WHEN p.status='COMPLETED' THEN make_date(p.year,12,28)::timestamp END,now(),now()
    FROM fixture p CROSS JOIN users u WHERE u.id IN (${ids}) ON CONFLICT (payslip_code) DO NOTHING`);
  });

  for (const role of salaryRoles) {
    test(`${role} restores year and payment status for their own slips`, async ({ browser, baseURL }, info) => {
      const owner = Number(session(role).user.id);
      const source = fixtureSql<{ id: number; payslipCode: string; finalNetSalary: number }[]>(`
        SELECT coalesce(json_agg(json_build_object('id',s.id,'payslipCode',s.payslip_code,'finalNetSalary',s.final_net_salary)), '[]')
        FROM payslips s JOIN payroll_periods p ON p.id=s.period_id
        WHERE s.user_id=${owner} AND p.year=${filterYear} AND s.status='PAID'`);
      const page = await rolePage(browser, baseURL!, role);
      const filtered = { year: String(filterYear), status: "PAID" };
      const year = page.getByRole("combobox").filter({ has: page.getByRole("option", { name: "Tất cả năm", exact: true }) });
      const status = page.getByRole("combobox").filter({ has: page.getByRole("option", { name: "Tất cả trạng thái", exact: true }) });
      async function check(pending: ReturnType<typeof filteredResponse>) {
        const result = await responseData<List<(typeof source)[number] & { status: string; year: number }>>(await pending);
        expect(result.total).toBe(source.length);
        expect(result.items.map(row => row.id).sort()).toEqual(source.map(row => row.id).sort());
        for (const item of source) {
          expect(result.items).toContainEqual(expect.objectContaining({ ...item, status: "PAID", year: filterYear }));
          const row = page.getByRole("row").filter({ hasText: item.payslipCode });
          await expect(row).toContainText(formatCurrency(item.finalNetSalary));
          await expect(row).toContainText("Đã chi");
        }
      }
      try {
        expect(source.length).toBeGreaterThan(0);
        await page.goto("/payroll");
        await year.selectOption(filtered.year);
        await expect(page).toHaveURL(url => url.searchParams.get("year") === filtered.year);
        const pending = filteredResponse(page, "/payslips", filtered);
        await status.selectOption(filtered.status);
        await check(pending);
        const reload = filteredResponse(page, "/payslips", filtered);
        await page.reload();
        await check(reload);
        await expect(year).toHaveValue(filtered.year);
        await expect(status).toHaveValue(filtered.status);
        await attach(info, `personal-payroll-filter-${role.toLowerCase()}`, { role, owner, params: filtered, source, url: page.url() });
      } finally {
        await page.close();
      }
    });
  }

  test("Accountant restores year and completion status for payroll periods", async ({ browser, baseURL }, info) => {
    type Period = { id: number; periodCode: string; year: number; status: string; totalNetPayroll: number };
    const source = fixtureSql<Period[]>(`
      SELECT coalesce(json_agg(row_to_json(x)), '[]') FROM (
        SELECT p.id,p.period_code AS "periodCode",p.year,p.status,
          coalesce(sum(s.final_net_salary) FILTER (WHERE s.status='PAID'),0) AS "totalNetPayroll"
        FROM payroll_periods p LEFT JOIN payslips s ON s.period_id=p.id
        WHERE p.year=${filterYear} AND p.status='COMPLETED' GROUP BY p.id
      ) x`);
    const page = await rolePage(browser, baseURL!, "ACCOUNTANT");
    const path = "/accountant/payroll";
    const filtered = { year: String(filterYear), status: "COMPLETED" };
    const year = page.getByRole("combobox");
    try {
      await page.goto(path);
      await year.selectOption(filtered.year);
      await expect(page).toHaveURL(url => url.searchParams.get("year") === filtered.year);
      const pending = filteredResponse(page, path, filtered);
      await page.getByRole("button", { name: "Đã hoàn tất", exact: true }).click();
      const list = await responseData<List<Period>>(await pending);
      expect(list.total).toBe(source.length);
      expect(source.length).toBeGreaterThan(0);
      for (const item of source) {
        expect(list.items).toContainEqual(expect.objectContaining(item));
        await expect(page.getByRole("button").filter({ has: page.getByText(item.periodCode, { exact: true }).first() }))
          .toContainText(formatCurrency(item.totalNetPayroll));
      }
      const reload = filteredResponse(page, path, filtered);
      await page.reload();
      expect(await responseData<List<Period>>(await reload)).toEqual(list);
      await expect(year).toHaveValue(filtered.year);
      await expect(page.getByText("UAT-FILTER-COMPLETE", { exact: true }).first()).toBeVisible();
      await attach(info, "accountant-payroll-period-filter", { params: filtered, source, url: page.url() });
    } finally {
      await page.close();
    }
  });
});

function auditWorkbookRows(file: string) {
  const extract = String.raw`
import json, re, sys, zipfile
from xml.etree import ElementTree as xml
with zipfile.ZipFile(sys.argv[1]) as workbook:
    names = workbook.namelist()
    strings = []
    if 'xl/sharedStrings.xml' in names:
        strings = [''.join(item.itertext()) for item in xml.fromstring(workbook.read('xl/sharedStrings.xml'))]
    rows = []
    for sheet in names:
        if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml', sheet):
            continue
        for row in xml.fromstring(workbook.read(sheet)).findall('.//{*}row'):
            values = {}
            for cell in row.findall('{*}c'):
                value = cell.findtext('{*}v', '')
                if cell.get('t') == 's':
                    value = strings[int(value)]
                if cell.get('t') == 'inlineStr':
                    value = ''.join(cell.find('{*}is').itertext())
                values[re.match('[A-Z]+', cell.get('r')).group()] = value
            rows.append(values)
    print(json.dumps(rows))
`;
  return JSON.parse(execFileSync(process.env.IFMS_TEST_PYTHON ?? "python",
    ["-X", "utf8", "-c", extract, file], { encoding: "utf8", timeout: 10_000 })) as Record<string, string>[];
}

test("Filter follow-up Admin audit paginates and exports exactly the filtered rows", async ({ browser, baseURL }, info) => {
  const actor = Number(session("ADMIN").user.id);
  const manager = Number(session("MANAGER").user.id);
  const token = "FILTER-" + randomUUID().slice(0, 8);
  const from = "2025-02-14";
  const to = "2025-02-15";
  fixtureSql(`INSERT INTO audit_logs (actor_id,action,entity_name,entity_id,trace_id,created_at)
    SELECT ${actor},'UPDATE','SystemConfig','${token}-'||n,'${token}-'||n,
          timestamp '${from} 11:00:00' + n*interval '1 second'
    FROM generate_series(1,23) n
    UNION ALL SELECT ${manager},'UPDATE','SystemConfig','${token}-actor','${token}-actor',timestamp '${from} 12:00:00'
    UNION ALL SELECT ${actor},'DELETE','SystemConfig','${token}-action','${token}-action',timestamp '${from} 12:00:00'
    UNION ALL SELECT ${actor},'UPDATE','SystemConfig','${token}-date','${token}-date',timestamp '2025-02-16 12:00:00'`);
  type Entry = { id: number; entityId: string; action: string; actorId: number; traceId: string };
  const source = fixtureSql<Entry[]>(`SELECT json_agg(json_build_object(
      'id',id,'entityId',entity_id,'action',action,'actorId',actor_id,'traceId',trace_id) ORDER BY created_at DESC)
      FROM audit_logs WHERE actor_id=${actor} AND action='UPDATE'
        AND created_at>=date '${from}' AND created_at<date '${to}'+interval '1 day'`);
  expect(source).toHaveLength(23);
  const page = await rolePage(browser, baseURL!, "ADMIN");
  const path = "/admin/audit";
  const filtered = { actor: String(actor), action: "UPDATE", from, to };
  const actorInput = page.getByPlaceholder("Tên hoặc ID người thực hiện");
  const actionInput = page.getByRole("combobox");
  const dates = page.locator('input[type="date"]');
  const rows = page.getByRole("row").filter({ has: page.getByRole("button", { name: "Xem bản ghi", exact: true }) });
  async function check(pending: ReturnType<typeof filteredResponse>, pageNumber: number) {
    const expected = source.slice((pageNumber - 1) * 20, pageNumber * 20);
    const result = await responseData<List<Entry>>(await pending);
    expect(result.total).toBe(source.length);
    expect(result.items).toEqual(expected.map(({ id, entityId, action, actorId }) =>
      expect.objectContaining({ id, entityId, action, actorId })));
    await expect(rows).toHaveCount(expected.length);
    await expect(rows.locator("td:nth-child(4) p:last-child")).toHaveText(expected.map(row => row.entityId));
  }
  try {
    await page.goto("/admin/audit-logs");
    await actorInput.fill(filtered.actor);
    await expect(page).toHaveURL(url => url.searchParams.get("actor") === filtered.actor);
    await actionInput.selectOption(filtered.action);
    await expect(page).toHaveURL(url => url.searchParams.get("action") === filtered.action);
    await dates.nth(0).fill(from);
    await expect(page).toHaveURL(url => url.searchParams.get("startDate") === from);
    const first = filteredResponse(page, path, { ...filtered, page: "1" });
    await dates.nth(1).fill(to);
    await check(first, 1);
    const second = filteredResponse(page, path, { ...filtered, page: "2" });
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await check(second, 2);
    const reload = filteredResponse(page, path, { ...filtered, page: "2" });
    await page.reload();
    await check(reload, 2);
    await expect(actorInput).toHaveValue(filtered.actor);
    await expect(actionInput).toHaveValue(filtered.action);
    await expect(dates.nth(0)).toHaveValue(from);
    await expect(dates.nth(1)).toHaveValue(to);

    const download = page.waitForEvent("download");
    const response = filteredResponse(page, "/spreadsheets/audit-history/export", filtered);
    await page.getByRole("button", { name: "Xuất Excel theo bộ lọc" }).click();
    const exported = await response;
    expect(exported.ok()).toBe(true);
    expect(new URL(exported.url()).searchParams.has("page")).toBe(false);
    const file = info.outputPath("audit-filtered.xlsx");
    await (await download).saveAs(file);
    const records = auditWorkbookRows(file);
    const header = records.findIndex(row => row.E === "Mã đối tượng" && row.F === "Mã truy vết");
    expect(header).toBeGreaterThanOrEqual(0);
    const workbook = records.slice(header + 1).filter(row => row.E && row.F);
    expect(workbook.map(row => [row.E, row.F]).sort()).toEqual(source.map(row => [row.entityId, row.traceId]).sort());
    expect(workbook.every(row => row.C === "UPDATE")).toBe(true);
    await info.attach("audit-filtered", { path: file, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    await attach(info, "admin-audit-filter", { params: filtered, source, pageSizes: [20, 3], workbookRows: workbook.length });
  } finally {
    await page.close();
  }
});

test("Filter follow-up Accountant applies all account ledger dimensions and reads an empty result", async ({ browser, baseURL }, info) => {
  test.slow();
  const { project, phaseId, categoryId } = await assignedProject();
  const employeeId = Number(session("EMPLOYEE").user.id);
  const { departmentId } = await api<{ departmentId: number }>("MANAGER", `/manager/projects/${project.id}`);
  const today = day();
  const tag = randomUUID().slice(0, 8);
  const amount = 1780;
  const claim = await api<{ id: number; requestCode: string; attachments: { fileId: number }[] }>("EMPLOYEE", "/requests", "POST", {
    type: "EXPENSE", projectId: project.id, phaseId, categoryId, amount, description: `Nguồn kiểm sổ tài khoản ${tag}`,
    attachments: [{ fileName: "fixture.pdf", fileType: "application/pdf", cloudinaryPublicId: `uat/filter-${tag}`,
      url: `https://integration.invalid/filter-${tag}.pdf`, size: 100 }],
  });
  await api("TEAM_LEADER", `/team-leader/approvals/${claim.id}/approve`, "POST", { comment: "Chứng từ thử bộ lọc sổ" });
  await api("ACCOUNTANT", `/accountant/disbursements/${claim.id}/disburse`, "POST", {
    pin, note: "Chứng từ thử bộ lọc sổ",
    documents: [{ fileId: claim.attachments[0].fileId, issuerCode: "UAT", documentNumber: `FL-${tag}`, documentDate: today,
      totalAmount: amount, allocatedAmount: amount }],
  });

  const page = await rolePage(browser, baseURL!, "ACCOUNTANT");
  const path = "/accountant/ledger/accounts";
  const account = "PROJECT_EXPENSE";
  const recognition = "EXPENSE_VERIFIED";
  const accountInput = page.locator("label").filter({ hasText: /^Tài khoản/ }).locator("select");
  const eventInput = page.locator("label").filter({ hasText: /^Nghiệp vụ/ }).locator("select");
  const fields = [
    { kind: "employee", label: "Nhân viên", id: employeeId, search: session("EMPLOYEE").user.fullName },
    { kind: "department", label: "Phòng ban", id: departmentId },
    { kind: "project", label: "Dự án", id: project.id, search: project.projectCode },
    { kind: "phase", label: "Giai đoạn", id: phaseId, parent: project.id },
    { kind: "category", label: "Danh mục", id: categoryId, parent: phaseId },
  ];
  const params = { account, from: today, to: today, event: recognition, ...Object.fromEntries(
    fields.map(field => [field.kind + "Id", String(field.id)]),
  ) };
  type Line = { journalId: number; journalCode: string; requestId: number; debitAmount: number; creditAmount: number };
  type Account = { accountCode: string; openingBalance: number; closingBalance: number; debitAmount: number; creditAmount: number };
  type Ledger = { accounts: Account[]; entries: List<Line>; totalDebit: number; totalCredit: number };
  function source(event: string) {
    const sum = (side: string, where: string) => `coalesce(sum(l.${side}_amount) FILTER(WHERE ${where}),0)`;
    const before = `j.posting_date < date '${today}'`;
    const during = `j.posting_date = date '${today}'`;
    const detail = `json_build_object('journalId',j.id,'journalCode',j.journal_code,'requestId',l.request_id,
      'debitAmount',l.debit_amount,'creditAmount',l.credit_amount)`;
    const scope = [`l.employee_id=${employeeId}`,`l.department_id=${Number(departmentId)}`,`l.project_id=${Number(project.id)}`,
      `l.phase_id=${Number(phaseId)}`,`l.category_id=${Number(categoryId)}`].join(" AND ");
    return fixtureSql<{ opening: number; debit: number; credit: number; lines: Line[] }>(`SELECT json_build_object(
      'opening',${sum("debit", before)}-${sum("credit", before)},'debit',${sum("debit", during)},'credit',${sum("credit", during)},
      'lines',coalesce(json_agg(${detail} ORDER BY j.id,l.line_number) FILTER(WHERE ${during}),'[]'))
      FROM accounting_journal_lines l JOIN accounting_journals j ON j.id=l.journal_id
      WHERE l.account_code='${account}' AND j.event_type='${event}' AND ${scope}`);
  }
  async function check(pending: ReturnType<typeof filteredResponse>, expected: ReturnType<typeof source>) {
    const result = await responseData<Ledger>(await pending);
    const amounts = [expected.opening, expected.debit, expected.credit, expected.opening + expected.debit - expected.credit];
    expect(result.accounts).toEqual([expect.objectContaining({ accountCode: account,
      openingBalance: amounts[0], debitAmount: amounts[1], creditAmount: amounts[2], closingBalance: amounts[3],
    })]);
    expect(result.totalDebit).toBe(expected.debit);
    expect(result.totalCredit).toBe(expected.credit);
    expect(result.entries.total).toBe(expected.lines.length);
    expect(result.entries.items).toEqual(expected.lines.map(({ journalId, journalCode, debitAmount, creditAmount }) =>
      expect.objectContaining({ journalId, journalCode, debitAmount, creditAmount })));
    const summary = page.getByRole("row").filter({ hasText: account });
    await expect(summary.locator("td:nth-child(n+2)")).toHaveText(amounts.map(formatExactCurrency));
    await expect(page.getByRole("heading", { name: `Chi tiết phát sinh · ${expected.lines.length} dòng`, exact: true })).toBeVisible();
    let running = expected.opening;
    for (const entry of expected.lines) {
      running += entry.debitAmount - entry.creditAmount;
      const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: entry.journalCode, exact: true }) });
      await expect(row.locator("td").nth(2)).toHaveText(formatExactCurrency(entry.debitAmount));
      await expect(row.locator("td").nth(3)).toHaveText(formatExactCurrency(entry.creditAmount));
      await expect(row.locator("td").nth(4)).toHaveText(formatExactCurrency(running));
    }
  }
  try {
    const expected = source(recognition);
    const created = expected.lines.find(row => row.requestId === claim.id);
    expect(created).toMatchObject({ debitAmount: amount, creditAmount: 0 });
    await page.goto(path);
    await accountInput.selectOption(account);
    await page.getByLabel("Từ ngày", { exact: true }).fill(today);
    await page.getByLabel("Đến ngày", { exact: true }).fill(today);
    await eventInput.selectOption(recognition);
    const lookups: { label: string; value: string }[] = [];
    for (const field of fields) {
      const lookup = new URLSearchParams({ id: String(field.id) });
      if (field.parent) lookup.set("parent", String(field.parent));
      const { items } = await api<List<{ label: string }>>("ACCOUNTANT", `/spreadsheets/lookups/${field.kind}?${lookup}`);
      const value = items[0].label;
      const input = page.getByRole("combobox", { name: field.label, exact: true });
      await input.click();
      await input.fill(field.search ?? value.split(" · ")[0]);
      const pending = filteredResponse(page, path, { [field.kind + "Id"]: String(field.id) });
      await page.getByRole("listbox", { name: field.label, exact: true }).getByRole("option", { name: value, exact: true }).click();
      if (field.kind === "category") {
        await check(pending, expected);
      } else {
        expect((await pending).ok()).toBe(true);
      }
      await expect(input).toHaveValue(value);
      lookups.push({ label: field.label, value });
    }
    const reread = filteredResponse(page, path, params);
    await page.reload();
    await check(reread, expected);
    for (const item of lookups) await expect(page.getByRole("combobox", { name: item.label, exact: true })).toHaveValue(item.value);
    await expect(page.getByLabel("Từ ngày", { exact: true })).toHaveValue(today);
    await expect(page.getByLabel("Đến ngày", { exact: true })).toHaveValue(today);
    await expect(eventInput).toHaveValue(recognition);
    await expect(accountInput).toHaveValue(account);
    await expect(page.getByRole("link", { name: "Xuất Excel cùng bộ lọc" })).toHaveAttribute("href", /categoryId=\d+/);

    const noExpense = "PAYROLL_SETTLEMENT";
    const empty = source(noExpense);
    expect(empty.lines).toEqual([]);
    const zeroParams = { ...params, event: noExpense };
    const zero = filteredResponse(page, path, zeroParams);
    await eventInput.selectOption(noExpense);
    await check(zero, empty);
    const zeroReload = filteredResponse(page, path, zeroParams);
    await page.reload();
    await check(zeroReload, empty);
    await expect(page.getByText("Không có phát sinh trong khoảng ngày đã chọn.")).toBeVisible();
    await expect(eventInput).toHaveValue(noExpense);
    await attach(info, "account-ledger-filter", { params, lookups, claim: claim.requestCode, journal: created, expected, zeroParams, empty });
  } finally {
    await page.close();
  }
});
