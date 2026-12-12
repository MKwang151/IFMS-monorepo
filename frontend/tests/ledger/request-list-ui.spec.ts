import { expect, test, type Page } from "@playwright/test";

async function enter(page: Page, baseURL: string, role: string) {
  const user = { id: 11, fullName: "Tài khoản kiểm thử", email: "ui@integration.invalid", role };
  const token = `fixture.${Buffer.from(JSON.stringify({ sub: user.email })).toString("base64url")}.fixture`;
  await page.goto("/login");
  await page.evaluate(({ token, user }) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("refresh_token", "fixture-refresh");
    localStorage.setItem("user_info", JSON.stringify(user));
  }, { token, user });
  await page.context().addCookies([{ name: "access_token", value: token, url: baseURL }]);
}

const request = {
  id: 12, requestCode: "REQ-IT-1126-012", type: "ADVANCE", status: "PENDING",
  amount: 1200000, createdAt: "2026-11-04T09:00:00", projectName: "Dự án kiểm thử",
  description: "Tạm ứng kiểm thử", requesterName: "Nhân viên kiểm thử", attachments: [], timeline: [],
};
const pageOf = <T,>(items: T[], total = items.length, totalPages = 1) => ({ items, total, totalPages, page: 1, size: 8 });

async function noHorizontalScroll(page: Page) {
  const sizes = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth, viewport: window.innerWidth,
    main: document.querySelector("main")!.getBoundingClientRect().width,
  }));
  expect(sizes.document).toBeLessThanOrEqual(sizes.viewport + 1);
  expect(sizes.main).toBeGreaterThanOrEqual(sizes.viewport - 1);
}

test("Admin phân biệt tổng người dùng theo bộ lọc với số hoạt động và đã khóa trên từng trang", async ({ page, baseURL }) => {
  await enter(page, baseURL!, "ADMIN");
  const user = (id: number, status: string) => ({
    id, status, role: "EMPLOYEE", fullName: `Nhân viên ${id}`, email: `emp${id}@integration.invalid`,
  });
  const rows = Array.from({ length: 16 }, (_, i) => user(i + 1, i < 11 ? "ACTIVE" : "LOCKED"));
  let resolveFiltered!: () => void;
  const filteredPause = new Promise<void>((resolve) => { resolveFiltered = resolve; });
  const queries: URL[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/v1/admin/users") return route.fulfill({ json: { success: true, data: [] } });
    queries.push(url);
    const pageNumber = Number(url.searchParams.get("page"));
    const limit = Number(url.searchParams.get("limit"));
    const status = url.searchParams.get("status");
    if (status) await filteredPause;
    const matching = status ? rows.filter((item) => item.status === status) : rows;
    const items = matching.slice((pageNumber - 1) * limit, pageNumber * limit);
    return route.fulfill({ json: { success: true, data: pageOf(items, matching.length, Math.ceil(matching.length / limit)) } });
  });
  await page.goto("/admin/users");
  const statistics = page.getByRole("region", { name: "Thống kê người dùng" });
  const metric = (label: string) => statistics.getByText(label, { exact: true }).locator("..").locator("p").last();
  const active = metric("Đang hoạt động · trang này");
  const locked = metric("Đã khóa · trang này");
  const total = metric("Tổng theo bộ lọc");
  await expect(total).toHaveText("16");
  const limit = Number(queries[0].searchParams.get("limit"));
  await expect(active).toHaveText(String(Math.min(limit, 11)));
  await expect(locked).toHaveText(String(Math.max(0, limit - 11)));
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(total).toHaveText("16");
  await expect(active).toHaveText(String(Math.max(0, Math.min(11 - limit, limit))));
  await expect(locked).toHaveText(String(rows.slice(limit, limit * 2).filter((item) => item.status === "LOCKED").length));
  await page.getByRole("combobox", { name: "Trạng thái nhân sự" }).selectOption("LOCKED");
  await expect(page).toHaveURL((url) => url.searchParams.get("status") === "LOCKED" && !url.searchParams.has("page"));
  await expect(active).toHaveText("—");
  await expect(locked).toHaveText("—");
  resolveFiltered();
  await expect(total).toHaveText("5");
  await expect(active).toHaveText("0");
  await expect(locked).toHaveText(String(Math.min(5, limit)));
});

test("Yêu cầu cá nhân ghi đúng vai trò giữ bước xử lý theo trạng thái và loại phiếu", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page, baseURL!, "EMPLOYEE");
  const outcomes = [
    ["ADVANCE", "PENDING", "Chờ Trưởng nhóm duyệt"],
    ["ADVANCE", "APPROVED_BY_TEAM_LEADER", "Chờ Kế toán giải ngân tạm ứng"],
    ["EXPENSE", "APPROVED_BY_TEAM_LEADER", "Chờ Kế toán xác nhận chứng từ"],
    ["EXPENSE", "ACCOUNTANT_VERIFIED", "Chờ Kế toán thanh toán hoàn chi"],
    ["REIMBURSE", "PENDING_ACCOUNTANT_EXECUTION", "Chờ Kế toán ghi nhận quyết toán"],
    ["ADVANCE", "ACCOUNTANT_VERIFIED", "Chưa xác định bước xử lý"],
    ["EXPENSE", "PAID", null],
  ] as const;
  const fixtures = outcomes.map(([type, status], index) => ({
    ...request, type, status, id: index + 41, requestCode: `REQ-STEP-${index + 1}`,
  }));
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: { success: true, data: path === "/api/v1/requests" ? pageOf(fixtures) : {} } });
  });
  await page.goto("/requests");
  for (const [index, [, , step]] of outcomes.entries()) {
    const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: fixtures[index].requestCode, exact: true }) });
    if (step) await expect(row.getByText(step, { exact: true })).toBeVisible();
    else await expect(row).not.toContainText(/Chờ (Kế toán|Trưởng nhóm|CFO)/);
  }
});

test("Yêu cầu tìm qua API và giữ mã, ngày, loại, trạng thái và trang khi quay lại", async ({ page, baseURL }) => {
  await enter(page, baseURL!, "EMPLOYEE");
  const queryLog: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = {};
    if (url.pathname === "/api/v1/requests/12") data = request;
    if (url.pathname === "/api/v1/requests/summary") data = { totalRequests: 9 };
    if (url.pathname === "/api/v1/requests") {
      queryLog.push(url.searchParams.toString());
      const search = url.searchParams.get("search");
      const secondPage = url.searchParams.get("page") === "2";
      data = search
        ? pageOf(search.toUpperCase() === request.requestCode ? [request] : [])
        : pageOf(secondPage ? [request] : [{ ...request, id: 91, requestCode: "REQ-IT-1226-091" }], 9, 2);
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/requests?from=2026-11-01&to=2026-11-30&type=ADVANCE&status=PENDING&page=2");
  await expect(page.getByText("Trang 2/2", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: request.requestCode })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Tìm theo mã yêu cầu" });
  await search.fill(request.requestCode.toLowerCase());
  await search.press("Enter");
  await expect(page).toHaveURL(url => url.searchParams.get("search") === request.requestCode.toLowerCase() && !url.searchParams.has("page"));
  await expect.poll(() => queryLog.some(text => {
    const p = new URLSearchParams(text);
    return p.get("search") === request.requestCode.toLowerCase()
      && p.get("from") === "2026-11-01" && p.get("to") === "2026-11-30"
      && p.get("type") === "ADVANCE" && p.get("status") === "PENDING" && p.get("page") === "1";
  })).toBe(true);
  const filteredUrl = page.url();
  await page.getByRole("link", { name: "Xem chi tiết" }).click();
  await expect(page.getByRole("heading", { name: request.requestCode })).toBeVisible();
  await page.getByRole("button", { name: "Danh sách yêu cầu" }).click();
  await expect(page).toHaveURL(filteredUrl + "#request-12");
  await expect(page.getByRole("link", { name: "Xem chi tiết" })).toBeFocused();
  await expect(search).toHaveValue(request.requestCode.toLowerCase());
  await page.reload();
  await expect(page.getByRole("cell", { name: request.requestCode })).toBeVisible();
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(search).toBeFocused();
  await expect(page).toHaveURL((url) => url.pathname === "/requests" && !url.search);
  await page.goBack();
  await expect(page).toHaveURL(filteredUrl + "#request-12");
  await expect(search).toHaveValue(request.requestCode.toLowerCase());
});

for (const [role, path] of [
  ["TEAM_LEADER", "/team-leader/approvals"],
  ["MANAGER", "/manager/approvals"],
  ["CFO", "/cfo/approvals"],
] as const) {
  test(`${role} phân biệt tìm kiếm, lịch sử, hàng chờ và lỗi tải`, async ({ page, baseURL }) => {
    await enter(page, baseURL!, role);
    let failing = false;
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/v1" + path && failing) {
        return route.fulfill({ status: 500, json: { success: false, message: "Lỗi thử nghiệm tải danh sách" } });
      }
      return route.fulfill({ json: {
        success: true, data: url.pathname === "/api/v1" + path ? pageOf([])
          : url.pathname === "/api/v1/company-fund" ? { currentWalletBalance: 5000000 } : {},
      } });
    });
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Hàng chờ duyệt đang trống" })).toBeVisible();
    await page.getByRole("button", { name: "Đã duyệt", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Chưa có yêu cầu đã duyệt" })).toBeVisible();
    const search = page.getByRole("textbox", { name: "Tìm yêu cầu cần duyệt" });
    await search.fill("REQ-KHONG-TON-TAI");
    await expect(page.getByRole("heading", { name: "Không tìm thấy yêu cầu phù hợp" })).toBeVisible();
    await page.getByRole("button", { name: "Xóa tìm kiếm", exact: true }).click();
    await expect(search).toBeFocused();
    await expect(page).toHaveURL(url => url.searchParams.get("tab") === "approved" && !url.searchParams.has("search"));
    await expect(page.getByRole("heading", { name: "Chưa có yêu cầu đã duyệt" })).toBeVisible();
    failing = true;
    await page.reload();
    const error = page.locator("main").getByRole("alert");
    await expect(error).toContainText("Không thể tải danh sách yêu cầu");
    await expect(error).toContainText("Hệ thống đang gặp sự cố");
    await expect(page.getByRole("heading", { name: "Chưa có yêu cầu đã duyệt" })).toHaveCount(0);
    await expect(page.locator(".Toastify__toast")).toHaveCount(0);
    failing = false;
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { name: "Chưa có yêu cầu đã duyệt" })).toBeVisible();
  });
}

test("Màn yêu cầu 320px có thẻ đọc được và điều hướng bàn phím", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enter(page, baseURL!, "EMPLOYEE");
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: {
    success: true, data: new URL(route.request().url()).pathname === "/api/v1/requests" ? pageOf([request]) : {},
  } }));
  await page.goto("/requests");
  await expect(page.getByRole("link", { name: request.requestCode })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByText("Từ ngày", { exact: true })).toBeVisible();
  await expect(page.getByText("Đến ngày", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Yêu cầu từ ngày")).toBeVisible();
  await expect(page.getByLabel("Yêu cầu đến ngày")).toBeVisible();
  await noHorizontalScroll(page);
  const open = page.getByRole("button", { name: "Mở điều hướng" });
  await open.focus();
  await page.keyboard.press("Enter");
  const nav = page.getByRole("dialog", { name: "Menu điều hướng" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("button", { name: "Đóng điều hướng" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(nav).not.toBeVisible();
  await expect(open).toBeFocused();
  await page.screenshot({ path: info.outputPath("requests-320.png"), fullPage: true });
});

test("Quản trị 390px giữ thao tác, hộp thoại và toast khi giảm chuyển động", async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enter(page, baseURL!, "ADMIN");
  let locked = false;
  const user = { id: 77, employeeCode: "MK077", fullName: "Nguyễn Anh Kiểm Thử",
    email: "nhan-vien-co-dia-chi-thu-rat-dai@integration.invalid", departmentName: "Phòng Công nghệ",
    role: "EMPLOYEE", status: "ACTIVE" };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === "/api/v1/admin/users") data = pageOf([{ ...user, status: locked ? "LOCKED" : "ACTIVE" }]);
    if (path === "/api/v1/admin/users/77/lock") {
      locked = true;
      data = { ...user, status: "LOCKED" };
    }
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/admin/users");
  const list = page.getByRole("list", { name: "Danh sách người dùng" });
  await expect(list.getByText(user.email)).toBeVisible();
  await expect(list.getByRole("link", { name: "Xem chi tiết" })).toHaveAttribute("href", "/admin/users/77?returnTo=%2Fadmin%2Fusers%23user-77");
  await expect(list.getByRole("button", { name: "Reset mật khẩu" })).toBeVisible();
  await noHorizontalScroll(page);
  const lock = list.getByRole("button", { name: "Khóa tài khoản" });
  await lock.focus();
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText(user.fullName);
  await expect(confirm).toContainText(user.email);
  await expect(confirm.getByRole("button", { name: "Huỷ" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(lock).toBeFocused();
  await page.keyboard.press("Enter");
  await confirm.getByRole("button", { name: "Xác nhận" }).click();
  await expect(list.getByRole("button", { name: "Mở khóa" })).toBeVisible();
  await expect(list.getByRole("listitem", { name: "" }).filter({ hasText: user.email })).toBeFocused();
  await expect(list.getByText("Vừa cập nhật", { exact: true })).toBeVisible();
  const toast = page.locator(".Toastify__toast").filter({ hasText: "Đã khóa" });
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCSS("animation-duration", "0.001s");
  await page.screenshot({ path: info.outputPath("admin-users-390.png"), fullPage: true });
  await expect(toast).toHaveCount(0, { timeout: 8000 });
});

test("Drawer tạo tài khoản hiển thị lỗi, giữ biểu mẫu và báo thành công sau khi đóng", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await enter(page, baseURL!, "ADMIN");
  let submitted = 0;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/admin/roles") {
      return route.fulfill({ json: { success: true, data: [{ id: 1, name: "EMPLOYEE", permissions: [] }] } });
    }
    if (url.pathname === "/api/v1/admin/users" && route.request().method() === "POST") {
      submitted++;
      expect(route.request().postDataJSON()).toMatchObject({ fullName: "Nhân viên thử", email: "new@integration.invalid" });
      return route.fulfill(submitted === 1
        ? { status: 409, json: { success: false, message: "API thử từ chối email này." } }
        : { status: 201, json: { success: true, data: { id: 75 } } });
    }
    const data = url.pathname === "/api/v1/admin/users" ? pageOf([]) : [];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Tạo người dùng", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Tạo người dùng mới" });
  const submit = drawer.getByRole("button", { name: "Tạo user" });
  const name = drawer.getByLabel("Họ tên");
  const email = drawer.getByLabel("Email công ty");
  await submit.click();
  await expect(drawer.getByRole("alert")).toHaveText("Nhập họ tên của người dùng.");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Nhập họ tên của người dùng.");
  await name.fill("Nhân viên thử");
  await submit.click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription("Nhập email hợp lệ.");
  await email.fill("new@integration.invalid");
  await submit.click();
  const error = drawer.getByRole("alert");
  await expect(error).toHaveText("API thử từ chối email này.");
  await expect(error).toBeFocused();
  await expect(name).toHaveValue("Nhân viên thử");
  await expect(email).toHaveValue("new@integration.invalid");
  await expect(page.locator(".Toastify__toast")).toHaveCount(0);
  await submit.click();
  await expect(drawer).not.toBeVisible();
  await expect(page.locator(".Toastify__toast")).toContainText("Đã tạo tài khoản mới.");
  expect(submitted).toBe(2);
});
