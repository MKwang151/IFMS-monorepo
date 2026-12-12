import { expect, test, type Page, type Route } from "@playwright/test";
import { formatExactCurrency } from "../../lib/format";

const pageOf = <T,>(items: T[]) => ({ items, total: items.length, totalPages: 1, page: 1, size: 20 });
const ok = (route: Route, data: unknown) => route.fulfill({ json: { success: true, data } });

async function signIn(page: Page, baseURL: string, role: string, reply: (route: Route, url: URL) => ReturnType<Route["fulfill"]> | undefined) {
  const user = { id: 11, fullName: "Người kiểm thử", email: "ui@integration.invalid", role, status: "ACTIVE" };
  const token = `fixture.${Buffer.from(JSON.stringify({sub: user.email, exp: 4102444800})).toString("base64url")}.fixture`;
  await page.context().addCookies([{ name: "access_token", value: token, url: baseURL }]);
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("refresh_token", "fixture-refresh");
    localStorage.setItem("user_info", JSON.stringify(user));
  }, { token, user });
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    return reply(route, url) ?? ok(route, url.pathname.endsWith("/unread-count") ? 0 : {});
  });
}

const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const [role, listPath] of [
  ["EMPLOYEE", "/requests"],
  ["TEAM_LEADER", "/team-leader/approvals"],
  ["CFO", "/cfo/approvals"],
] as const) {
  test(`${role} thấy hai hồ sơ đầy đủ ở viewport desktop 1440×900 khi chưa cuộn`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const records = [21, 22, 23].map((id) => ({
      id, requestCode: `REQ-IT-1226-${id}`, amount: 1000.25,
      type: role === "CFO" ? "DEPARTMENT_TOPUP" : "ADVANCE",
      status: role === "EMPLOYEE" && id === 22 ? "REJECTED" : "PENDING",
      createdAt: "2026-12-12T09:30:00", rejectReason: "Cần bổ sung chứng từ chi tiết",
      description: "Đề nghị cấp nguồn để chuẩn bị phương án triển khai cho kỳ tiếp theo.",
      requester: { id: 12, fullName: "Nguyễn Kiểm Thử", employeeCode: "MK012" },
      projectName: "Dự án kiểm thử nghiệp vụ", project: { id: 7, name: "Dự án kiểm thử nghiệp vụ" },
      phase: { id: 3, name: "Chuẩn bị", budgetLimit: 10000, currentSpent: 3000 },
      department: { id: 4, name: `Phòng ban ${id}`, totalAvailableBalance: 150000 },
    }));
    await signIn(page, baseURL!, role, (route, url) => {
      if (url.pathname === `/api/v1${listPath}`) return ok(route, pageOf(records));
      if (url.pathname.endsWith("/company-fund")) return ok(route, { currentWalletBalance: 10_000_000 });
      if (url.pathname.endsWith("/dashboard/cfo")) return ok(route, { pendingApprovalsAmount: 3000.75, monthlyApprovedAmount: 7000 });
      if (url.pathname.endsWith("/requests/summary")) return ok(route, { totalRequests: 3, pendingApproval: 2, totalRejected: 1 });
    });
    await page.goto(listPath);
    await expect(page.locator("aside:visible")).toHaveCount(1);
    const rows = role === "EMPLOYEE" ? page.locator("table:visible tbody tr") : page.locator('main a[data-return-anchor^="approval-"]');
    await expect(rows).toHaveCount(3);
    const firstScreen = await rows.evaluateAll((elements) => ({
      scroll: window.scrollY,
      rows: elements.slice(0, 2).map((element) => {
        const { top, bottom, left } = element.getBoundingClientRect();
        return { top, bottom, left };
      }),
    }));
    expect(firstScreen.scroll).toBe(0);
    expect(firstScreen.rows.every((row) => row.top >= 80 && row.bottom <= 900), JSON.stringify(firstScreen)).toBe(true);
    if (role !== "EMPLOYEE") {
      expect(firstScreen.rows[1].left).toBeGreaterThan(firstScreen.rows[0].left);
      expect(Math.abs(firstScreen.rows[1].top - firstScreen.rows[0].top)).toBeLessThan(2);
    }
    expect(await width(page)).toBeLessThanOrEqual(1);
  });
}

test("Nhân viên mở đúng phiếu từ chối và tra lại phiếu tạm ứng", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const request = { id: 42, requestCode: "REQ-IT-1212-042", type: "ADVANCE", status: "REJECTED", amount: 1000,
    rejectReason: "Cần bổ sung chứng từ chi tiết", attachments: [], timeline: [], createdAt: "2026-12-10T10:00:00", requesterName: "Nhân viên thử" };
  await signIn(page, baseURL!, "EMPLOYEE", (route, url) => {
    if (url.pathname.endsWith("/my-advance-balances")) return ok(route, [{ id: 3, requestId: 42, requestCode: request.requestCode,
      originalAmount: 1000.75, remainingAmount: 600.50, projectName: "Dự án thử", status: "PARTIALLY_SETTLED" }]);
    if (url.pathname.endsWith("/requests/42")) return ok(route, request);
    if (url.pathname.endsWith("/requests")) return ok(route, pageOf([request]));
  });
  await page.goto("/requests?status=REJECTED");
  await expect(page.getByRole("listitem").getByText("Lý do: Cần bổ sung chứng từ chi tiết")).toBeVisible();
  await page.getByRole("link", { name: "Xem hồ sơ và lý do" }).click();
  await expect(page.getByRole("heading", { name: request.requestCode })).toBeVisible();
  await page.goto("/advances");
  await expect(page.getByRole("banner").getByRole("heading", { name: "Tạm ứng & quyết toán" })).toBeVisible();
  const row = page.locator("article", { hasText: request.requestCode });
  await expect(row.getByText("Đã xử lý")).toBeVisible();
  await expect(row.getByText(/400,25/)).toBeVisible();
  await expect(row.getByText(/600,50|600,5/)).toBeVisible();
  await row.getByRole("link", { name: /Phiếu REQ/ }).click();
  await expect(page).toHaveURL(/\/requests\/42$/);
  expect(await width(page)).toBeLessThanOrEqual(1);
});

test("Trưởng nhóm tìm thành viên theo email và xóa từ khóa tại trạng thái rỗng", async ({ page, baseURL }) => {
  const visited: URL[] = [];
  const member = { id: 7, fullName: "Lê Thử", email: "le@integration.invalid", employeeCode: "E7", status: "ACTIVE",
    debtBalance: 0, pendingRequestsCount: 0, projects: [{ projectId: 8, projectCode: "PRJ-8", projectName: "Phạm vi nhóm" }] };
  await signIn(page, baseURL!, "TEAM_LEADER", (route, url) => {
    if (!url.pathname.endsWith("/team-members")) return;
    visited.push(url);
    const search = url.searchParams.get("search");
    return ok(route, pageOf(!search || search === member.email ? [member] : []));
  });
  await page.goto("/team-leader/team?projectId=8");
  const search = page.getByRole("textbox", { name: /Tìm thành viên/ });
  await search.fill(member.email);
  await expect(page.getByText(member.fullName, { exact: true })).toBeVisible();
  await expect.poll(() => visited.some((url) => url.searchParams.get("projectId") === "8" && url.searchParams.get("search") === member.email)).toBe(true);
  await search.fill("no-match@integration.invalid");
  await expect(page.getByRole("heading", { name: "Không có thành viên phù hợp" })).toBeVisible();
  await page.getByRole("button", { name: "Xóa từ khóa để xem lại" }).click();
  await expect(search).toBeFocused();
  await expect(page).toHaveURL((url) => url.searchParams.get("projectId") === "8" && !url.searchParams.has("search"));
});

test("Trưởng nhóm đọc ngày gửi, quay đúng hàng chờ và chỉ gửi một lần khi bấm lặp", async ({ page, baseURL }) => {
  let pending = true;
  let posts = 0;
  let release!: () => void;
  const request = { id: 21, requestCode: "REQ-TL-21", createdAt: "2026-12-10T10:00:00", status: "PENDING",
    amount: 1000, type: "ADVANCE", attachments: [], timeline: [],
    requester: { id: 7, fullName: "Nhân viên xin tạm ứng", employeeCode: "E7" },
    project: { id: 8, name: "Dự án thử", projectCode: "P8" },
    phase: { id: 2, name: "Chuẩn bị", budgetLimit: 5000, currentSpent: 0 } };
  await signIn(page, baseURL!, "TEAM_LEADER", (route, url) => {
    if (url.pathname.endsWith("/approvals/21/approve")) {
      posts++;
      return new Promise<void>((resolve) => { release = resolve; }).then(() => {
        pending = false;
        return ok(route, { requestCode: request.requestCode, approvedAmount: 1000 });
      });
    }
    if (url.pathname.endsWith("/approvals/21")) return ok(route, request);
    if (url.pathname.endsWith("/team-leader/approvals")) return ok(route, pageOf(pending ? [request] : []));
    if (url.pathname.endsWith("/pending-amount")) return ok(route, { totalAmount: 1000 });
  });
  await page.goto("/team-leader/approvals?search=REQ-TL-21");
  const card = page.getByRole("link", { name: /REQ-TL-21/ });
  await expect(card).toContainText("Gửi");
  await expect(card).toContainText("10/12/2026");
  await card.click();
  await page.getByRole("link", { name: /Quay lại/ }).click();
  await expect(card).toBeFocused();
  await card.click();
  const approve = page.getByRole("button", { name: "Duyệt", exact: true });
  await approve.click();
  const dialog = page.getByRole("dialog", { name: "Duyệt yêu cầu" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(approve).toBeFocused();
  await approve.click();
  const confirm = dialog.getByRole("button", { name: "Xác nhận duyệt", exact: true });
  await confirm.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect.poll(() => posts).toBe(1);
  await expect(dialog.getByRole("button", { name: /Đang xử lý/ })).toBeDisabled();
  release();
  await expect(page).toHaveURL((url) => url.pathname === "/team-leader/approvals" && url.searchParams.get("search") === "REQ-TL-21");
  await expect(page.getByText(/Đã duyệt REQ-TL-21/)).toBeVisible();
  expect(posts).toBe(1);
});

test("Manager đọc riêng số dư ví và mức còn có thể cam kết", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, "MANAGER", (route, url) => {
    if (url.pathname.endsWith("/manager/projects")) return ok(route, pageOf([{ id: 8, name: "Dự án kiểm thử ngân sách",
      projectCode: "PRJ-8", status: "ACTIVE", totalBudget: 1000000, totalSpent: 100000, availableBudget: 800000, commitmentAvailable: 650000 }]));
    if (url.pathname.includes("/projects/8/phases")) return ok(route, { phases: [] });
    if (url.pathname.includes("/team-leader")) return ok(route, []);
  });
  await page.goto("/manager/projects");
  const card = page.getByText("Dự án kiểm thử ngân sách", { exact: true }).locator("../..").locator("..");
  await expect(card.getByText("Số dư ví dự án", { exact: true }).locator("..")).toContainText(formatExactCurrency(800000));
  await expect(card.getByText("Còn có thể cam kết", { exact: true }).locator("..")).toContainText(formatExactCurrency(650000));
  await page.goto("/manager/approvals");
  await expect(page.getByRole("banner").getByRole("heading", { name: "Duyệt cấp vốn dự án" })).toBeVisible();
});

test("Kế toán mở sổ trên 390px, đọc Nợ Có và quay về đúng bút toán có bộ lọc", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const journals = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, journalCode: `JRN-POLISH-${i+1}`, eventType: "EXPENSE_VERIFIED",
    totalAmount: 1000.25, totalDebit: 1000.25, totalCredit: 1000.25, balanced: true, postingDate: "2026-12-12",
    postingPeriod: "2026-12", sourceType: "REQUEST", sourceId: "86", requestId: 86, employeeName: "Người thử", projectName: "Dự án kiểm thử" }));
  await signIn(page, baseURL!, "ACCOUNTANT", (route, url) => {
    if (url.pathname.endsWith("/journals")) return ok(route, pageOf(journals));
    if (url.pathname.endsWith("/journals/12")) return ok(route, { ...journals[11], sourceId: undefined,
      lines: [{ id: 1, accountName: "Chi phí", accountCode: "642", debitAmount: 1000.25, creditAmount: 0, effectDescription: "Ghi nhận chi phí" },
        { id: 2, accountName: "Phải trả", accountCode: "331", debitAmount: 0, creditAmount: 1000.25, effectDescription: "Ghi nhận phải trả" }] });
    if (url.pathname.endsWith("/journals/13")) return ok(route, { ...journals[12], requestId: null, sourceType: "OPENING_SCOPE", sourceId: null, lines: [] });
    if (url.pathname.includes("/lookups/")) return ok(route, pageOf([]));
  });
  await page.goto("/accountant/ledger?tab=journal&requestId=86");
  await expect(page.getByRole("banner").getByRole("heading", { name: "Sổ cái", exact: true })).toBeVisible();
  const region = page.getByRole("region", { name: "Bảng bút toán kế toán" });
  const target = region.locator('[data-return-anchor="journal-12"]:visible');
  await target.scrollIntoViewIfNeeded();
  const top = await region.locator("thead").evaluate(e => ({ position: getComputedStyle(e).position, top: e.getBoundingClientRect().top, region: e.closest("div")!.getBoundingClientRect().top }));
  expect(top.position).toBe("sticky");
  expect(Math.abs(top.top - top.region)).toBeLessThanOrEqual(2);
  await target.click();
  await expect(page.getByRole("banner").getByRole("heading", { name: "Chi tiết bút toán" })).toBeVisible();
  const source = page.getByText("Nguồn dữ liệu", { exact: true }).locator("..");
  await expect(source).toContainText("REQUEST · 86");
  await expect(source).not.toContainText(/undefined|null/i);
  const amounts = page.getByRole("region", { name: "Bảng phát sinh Nợ Có" });
  await expect(amounts.getByRole("columnheader", { name: "Nợ", exact: true })).toBeVisible();
  await expect(amounts.getByRole("columnheader", { name: "Có", exact: true })).toBeVisible();
  await expect(amounts.getByRole("row").filter({ hasText: "Chi phí" })).toContainText(formatExactCurrency(1000.25));
  await expect(page.getByRole("link", { name: /Yêu cầu nguồn #86/ })).toBeVisible();
  expect(await width(page)).toBeLessThanOrEqual(1);
  await info.attach("so-cai-mobile.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await page.getByRole("link", { name: /Quay lại màn hình trước/ }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("requestId") === "86" && url.hash === "#journal-12");
  await expect(target).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await target.click();
  await expect(amounts.getByRole("columnheader", { name: "Tác động", exact: true })).toBeVisible();
  await info.attach("so-cai-desktop.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await page.goto("/accountant/ledger/journals/13");
  await expect(source).toContainText("OPENING_SCOPE · Chưa có mã nguồn");
  await expect(source).not.toContainText(/undefined|null/i);
});

test("Kế toán thấy đúng hành động theo kỳ lương nháp hoặc đã chi", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, "ACCOUNTANT", (route, url) => {
    if (url.pathname.endsWith("/accountant/payroll")) return ok(route, pageOf(["DRAFT", "COMPLETED"].map((status, i) => ({
      id: i + 1, name: `Lương kiểm thử ${i + 1}`, periodCode: "K12", status, month: 12, year: 2026, totalNetPayroll: 1250, employeeCount: 1
    }))));
  });
  await page.goto("/accountant/payroll");
  await expect(page.getByRole("button", { name: /Lương kiểm thử 1.*Mở kỳ dự thảo/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Lương kiểm thử 2.*Xem chi tiết kỳ lương/ })).toBeVisible();
});

test("CFO phân biệt chênh lệch lẻ hai dấu, số 0, thiếu căn cứ và lỗi tải", async ({ page, baseURL }) => {
  let difference: number | null = 0.25;
  let fail = false;
  await signIn(page, baseURL!, "CFO", (route, url) => {
    if (url.pathname.endsWith("/company-fund/reconciliation")) return fail
      ? route.fulfill({ status: 500, json: { success: false, message: "Không thể đối soát" } })
      : ok(route, { bankComparisonStatus: difference == null ? "MISSING_EVIDENCE" : "VERIFIED_SCOPE", bankDiscrepancy: difference,
        bankAccount: "", corporateBalanceAtStatement: 120.25, pendingCorporateAmount: -0.25, systemIntegrityValid: true });
    if (url.pathname.endsWith("/company-fund")) return ok(route, { bankScopeConfirmed: true, bankAccount: "" });
  });
  await page.goto("/cfo/reconciliation");
  await expect(page.getByText("Có chênh lệch sau khoản đang chuyển:", { exact: false })).toContainText(formatExactCurrency(0.25));
  await expect(page.getByText("Biến động IFMS đang chuyển", { exact: true }).locator("..")).toContainText(formatExactCurrency(-0.25));
  difference = 0;
  await page.reload();
  await expect(page.getByText("Số dư khớp theo sao kê đã chốt.")).toBeVisible();
  difference = null;
  await page.reload();
  await expect(page.getByText("Chưa đủ căn cứ để đối chiếu số dư ngân hàng.")).toBeVisible();
  fail = true;
  await page.reload();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByText("Số dư khớp theo sao kê đã chốt.")).toHaveCount(0);
});

test("CFO vẫn đọc được nhãn đối soát trên điện thoại khi các ô đã có giá trị", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, baseURL!, "CFO", (route, url) => {
    if (url.pathname.endsWith("/company-fund/reconciliation")) return ok(route, { bankComparisonStatus: "MISSING_EVIDENCE", bankDiscrepancy: null, systemIntegrityValid: true });
    if (url.pathname.endsWith("/company-fund")) return ok(route, { bankScopeConfirmed: false, bankAccount: "001122", bankName: "Ngân hàng kiểm thử" });
    if (url.pathname.endsWith("/bank-evidence/lines")) return ok(route, pageOf([]));
  });
  await page.goto("/cfo/reconciliation?from=2026-12-01&to=2026-12-12");
  await expect(page.getByLabel("Từ ngày sao kê")).toHaveValue("2026-12-01");
  await expect(page.getByLabel("Đến ngày sao kê")).toHaveValue("2026-12-12");
  await expect(page.getByLabel("Số tài khoản công ty")).toHaveValue("001122");
  await expect(page.getByLabel("Tên ngân hàng")).toHaveValue("Ngân hàng kiểm thử");
  for (const label of ["Từ ngày", "Đến ngày", "Số tài khoản", "Tên ngân hàng", "Căn cứ xác nhận"]) {
    await expect(page.locator("label").filter({ hasText: new RegExp(`^${label}$`) })).toBeVisible();
  }
  expect(await width(page)).toBeLessThanOrEqual(1);
  await info.attach("doi-soat-cfo-390.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("Admin lọc theo người thực hiện, xem trước sau và trả focus khi xóa ở 390px", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const seen: URL[] = [];
  await signIn(page, baseURL!, "ADMIN", (route, url) => {
    if (!url.pathname.endsWith("/admin/audit")) return;
    seen.push(url);
    return ok(route, pageOf([{ id: 14, actorId: 11, actorName: "Quản trị kiểm thử", action: "UPDATE", entityName: "User", entityId: "77",
      createdAt: "2026-12-12T10:15:00", oldValues: { role: "EMPLOYEE" }, newValues: { role: "TEAM_LEADER" } }]));
  });
  await page.goto("/admin/audit-logs");
  const actor = page.getByRole("textbox", { name: "Người thực hiện" });
  await actor.fill("Quản trị");
  await expect.poll(() => seen.some(url => url.searchParams.get("actor") === "Quản trị")).toBe(true);
  await page.getByRole("button", { name: "Xem bản ghi" }).click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết bản ghi kiểm toán" });
  await expect(dialog.getByText("Quản trị kiểm thử · ID 11")).toBeVisible();
  await expect(dialog.getByRole("columnheader", { name: "Giá trị trước" })).toBeVisible();
  await expect(dialog.getByText("EMPLOYEE", { exact: true })).toBeVisible();
  await expect(dialog.getByText("TEAM_LEADER", { exact: true })).toBeVisible();
  expect(await width(page)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(actor).toBeFocused();
  await expect(page).toHaveURL(/\/admin\/audit-logs$/);
});
