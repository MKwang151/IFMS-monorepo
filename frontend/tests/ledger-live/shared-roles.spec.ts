import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomInt, randomUUID } from "node:crypto";
import type { AdvanceBalanceItem, AuthUser, DisbursementListItem, LedgerEntryResponse, TransactionResponse, WalletResponse } from "../../types";
import { formatCurrency } from "../../lib/format";
import { assignedProject } from "./acceptance-fixtures";

type Role = "EMPLOYEE" | "ACCOUNTANT" | "TEAM_LEADER";
type Session = { accessToken: string; refreshToken: string; user: AuthUser };
type Fixtures = Record<Role, Session> & { ONBOARDING: { user: { email: string }; temporaryPassword: string } };
const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Requires real sessions on the isolated IFMS backend");
const api = "http://127.0.0.1:8080/api/v1";

function fixtures(): Fixtures {
  return JSON.parse(readFileSync(authFile!, "utf8"));
}

async function openSession(page: Page, role: Role, baseURL: string) {
  const session = fixtures()[role];
  await page.goto("/login");
  await page.evaluate(({ accessToken, refreshToken, user }) => {
    localStorage.setItem("access_token", accessToken);
    localStorage.setItem("refresh_token", refreshToken);
    localStorage.setItem("user_info", JSON.stringify(user));
  }, session);
  await page.context().addCookies([{ name: "access_token", value: session.accessToken, url: baseURL }]);
}

async function read<T>(role: Role, path: string): Promise<T> {
  const response = await fetch(api + path, { headers: { Authorization: "Bearer " + fixtures()[role].accessToken } });
  expect(response.status, role + " " + path).toBe(200);
  return (await response.json()).data;
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByPlaceholder("your.name@ifms.vn").fill(email);
  await page.getByPlaceholder("Nhập mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

test("First-login Employee sets password and PIN, updates a profile across tabs, and signs out", async ({ page, context }) => {
  const setup = fixtures().ONBOARDING;
  expect(setup?.temporaryPassword, "Seed a separate first-login Employee before each run").toBeTruthy();
  const password = "Uat!" + randomUUID();
  const pin = "72" + randomInt(100, 999);
  const replacementPin = "94" + pin.slice(2);
  const phone = "09" + String(randomInt(10000000, 99999999));
  const name = "Nhân viên hồ sơ " + randomInt(10000, 99999);
  await page.goto("/login");
  await signIn(page, setup.user.email, setup.temporaryPassword);
  await expect(page).toHaveURL(/\/change-password$/);
  expect(await page.evaluate(() => !!localStorage.getItem("access_token"))).toBe(false);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(password);
  await page.getByLabel("Xác nhận mật khẩu", { exact: true }).fill(password);
  await page.getByLabel("Mã PIN", { exact: true }).fill(pin);
  await page.getByLabel("Xác nhận mã PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Hoàn tất thiết lập" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/profile");
  const second = await context.newPage();
  await second.goto("/dashboard");
  const secondMenu = second.locator("header button[aria-haspopup='menu']");
  await expect(secondMenu).toBeVisible();
  const phoneInput = page.getByPlaceholder("0912 345 678");
  await phoneInput.fill("");
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Vui lòng nhập số điện thoại.", { exact: true })).toBeVisible();
  await page.getByLabel("Họ và tên", { exact: true }).fill(name);
  await phoneInput.fill(phone);
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(secondMenu).toContainText(name);
  await page.reload();
  await expect(phoneInput).toHaveValue(phone);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ngân hàng & Bảo mật" }).click();
  for (const [current, next] of [[pin, replacementPin], [replacementPin, pin]]) {
    await page.getByLabel("PIN hiện tại", { exact: true }).fill(current);
    await page.getByLabel("PIN mới", { exact: true }).fill(next);
    await page.getByLabel("Xác nhận PIN mới", { exact: true }).fill(next);
    const saved = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/users/me/pin" && r.request().method() === "PUT");
    await page.getByRole("button", { name: "Cập nhật PIN" }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByLabel("PIN hiện tại", { exact: true })).toHaveValue("");
  }
  const previousRefresh = await page.evaluate(() => localStorage.getItem("refresh_token"));
  await page.locator("header button[aria-haspopup='menu']").click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(second).toHaveURL(/\/login$/);
  const retired = await fetch(api + "/auth/refresh-token", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: previousRefresh }) });
  expect(retired.status).toBe(401);
  await signIn(page, setup.user.email, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator("header button[aria-haspopup='menu']")).toContainText(name);
});

test("Employee's personal wallet, statement and transaction detail agree with the real wallet", async ({ page, baseURL }) => {
  await openSession(page, "EMPLOYEE", baseURL!);
  const wallet = await read<WalletResponse>("EMPLOYEE", "/wallet");
  await page.goto("/wallet");
  for (const [label, value] of [["Số dư khả dụng", wallet.availableBalance], ["Tổng số dư", wallet.balance],
    ["Đang khóa", wallet.lockedBalance]] as const) {
    const metric = page.getByText(label, { exact: true }).first().locator("..");
    await expect(metric).toContainText(formatCurrency(value));
  }
  const loaded = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/wallet/transactions");
  await page.getByRole("link", { name: "Xem tất cả" }).click();
  const { data: { items } } = await (await loaded).json() as { data: { items: LedgerEntryResponse[] } };
  expect(items.length, "Seed personal statement entries").toBeGreaterThan(0);
  const entries = [items.find(row => row.direction === "DEBIT"), items.find(row => row.direction === "CREDIT")];
  for (const entry of entries) {
    if (!entry) continue;
    const row = page.getByRole("row").filter({ hasText: entry.transactionCode });
    await expect(row).toContainText(entry.direction === "CREDIT" ? "Tiền vào" : "Tiền ra");
    const signed = (entry.direction === "CREDIT" ? 1 : -1) * entry.amount;
    await row.getByRole("link", { name: "Xem chi tiết" }).click();
    const detail = await read<TransactionResponse>("EMPLOYEE", "/wallet/transactions/" + entry.transactionId);
    expect(detail.walletImpact).toBe(signed);
    await expect(page.getByText(entry.transactionCode, { exact: true })).toBeVisible();
    await expect(page.getByText("Số tiền", { exact: true }).locator("..")).toContainText(
      (signed > 0 ? "+" : "") + formatCurrency(signed));
    await page.getByRole("link", { name: "Quay lại" }).click();
  }
  const privateItem = await fetch(api + "/wallet/transactions/" + items[0].transactionId,
    { headers: { Authorization: "Bearer " + fixtures().ACCOUNTANT.accessToken } });
  expect(privateItem.status).toBe(404);
});

test("Employee finds an assigned project, sees its phases and checks personal outstanding advances", async ({ page, baseURL }) => {
  await openSession(page, "EMPLOYEE", baseURL!);
  const { project } = await assignedProject();
  await page.goto("/projects");
  await page.getByRole("searchbox").fill("IFMS-" + randomUUID());
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page.getByText("Không tìm thấy dự án phù hợp", { exact: true })).toBeVisible();
  await page.getByRole("searchbox").fill(project.projectCode);
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("search") === project.projectCode);
  await page.getByRole("button").filter({ hasText: project.projectCode }).click();
  await expect(page.getByRole("heading", { name: project.name, exact: true })).toBeVisible();
  const { phases } = await read<{ phases: { name: string }[] }>("EMPLOYEE", "/projects/" + project.id + "/phases");
  expect(phases.length).toBeGreaterThan(0);
  await expect(page.getByText(phases[0].name, { exact: true }).first()).toBeVisible();
  await page.goto("/advances");
  const advances = await read<AdvanceBalanceItem[]>("EMPLOYEE", "/requests/my-advance-balances");
  const remaining = advances.reduce((sum, item) => sum + item.remainingAmount, 0);
  await expect(page.getByText("Tổng còn phải quyết toán", { exact: true }).locator("..")).toContainText(formatCurrency(remaining));
  for (const item of advances) {
    await expect(page.getByRole("article").filter({ hasText: item.requestCode })).toContainText(formatCurrency(item.remainingAmount));
  }
  await page.getByRole("link", { name: "Xem yêu cầu của tôi" }).click();
  await expect(page).toHaveURL(/\/requests$/);
});

test("Accountant filters the disbursement queue and sees its own unread count", async ({ page, baseURL }) => {
  await openSession(page, "ACCOUNTANT", baseURL!);
  await page.goto("/accountant/disbursements");
  const load = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname === "/api/v1/accountant/disbursements" && url.searchParams.get("type") === "EXPENSE";
  });
  await page.getByRole("button", { name: "Hoàn chi nhân viên", exact: true }).click();
  const response = await load;
  expect(response.status()).toBe(200);
  const { data: { items } } = await response.json() as { data: { items: DisbursementListItem[] } };
  for (const item of items) {
    expect(item.type).toBe("EXPENSE");
    await expect(page.getByText(item.requestCode, { exact: true })).toBeVisible();
  }
  if (!items.length) await expect(page.getByText("Không có yêu cầu chờ giải ngân theo bộ lọc hiện tại.")).toBeVisible();
  await page.getByLabel("Thông báo", { exact: true }).click();
  const count = await read<number>("ACCOUNTANT", "/notifications/unread-count");
  await page.getByRole("button", { name: "Chưa đọc (" + count + ")" }).click();
  await expect(page).toHaveURL(/\/notifications/);
  const unread = await read<{ items: { title: string; isRead: boolean }[] }>("ACCOUNTANT", "/notifications?isRead=false");
  if (unread.items.length) {
    expect(unread.items[0].isRead).toBe(false);
    await expect(page.getByRole("button").filter({ hasText: unread.items[0].title }).first()).toBeVisible();
  } else {
    await expect(page.getByText("Không có thông báo phù hợp.")).toBeVisible();
  }
});

test("Employee submits an advance form, Team Leader sees it and cancellation removes it from the pending queue", async ({ page, browser, baseURL }) => {
  const projects = await read<{ id: number; currentPhaseId: number }[]>("EMPLOYEE", "/projects?status=ACTIVE");
  const project = projects.find(item => item.currentPhaseId);
  expect(project, "Seed an active Employee project with a current phase").toBeTruthy();
  const categories = await read<{ items: { id: number }[] }>("EMPLOYEE", "/projects/" + project!.currentPhaseId);
  expect(categories.items.length).toBeGreaterThan(0);
  await openSession(page, "EMPLOYEE", baseURL!);
  await page.goto("/requests/new");
  const select = page.locator("form select");
  await select.nth(0).selectOption(String(project!.id));
  await select.nth(1).selectOption(String(project!.currentPhaseId));
  await select.nth(2).selectOption(String(categories.items[0].id));
  const amount = 1_000;
  const title = "Kiểm tra hồ sơ tạm ứng " + randomUUID().slice(0, 8);
  await page.getByPlaceholder("Nhập số tiền").fill(String(amount));
  await page.locator("form input[type=date]").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()));
  await page.getByPlaceholder("Ví dụ: Tạm ứng công tác tháng 4").fill(title);
  await page.getByPlaceholder("Mô tả nội dung chi tiêu...").fill("Chi phí đi lại trong đợt kiểm tra nghiệp vụ.");
  const created = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/requests" && r.request().method() === "POST");
  await page.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
  const response = await created;
  expect(response.ok()).toBe(true);
  const { data: request } = await response.json() as { data: { id: number; requestCode: string; amount: number; status: string } };
  expect(request).toMatchObject({ amount, status: "PENDING" });
  await expect(page).toHaveURL(url => url.pathname === "/requests/" + request.id);
  await page.reload();
  await expect(page.getByText(request.requestCode, { exact: true }).first()).toBeVisible();

  const leaderContext = await browser.newContext({ baseURL });
  try {
    const leader = await leaderContext.newPage();
    await openSession(leader, "TEAM_LEADER", baseURL!);
    await leader.goto("/team-leader/approvals");
    await leader.getByPlaceholder("Tìm mã YC, tên nhân viên...").fill(request.requestCode);
    const row = leader.getByRole("button").filter({ hasText: request.requestCode });
    await expect(row).toContainText(formatCurrency(amount));
    await expect(row).toContainText(fixtures().EMPLOYEE.user.fullName);
    await row.click();
    await expect(leader).toHaveURL(url => url.pathname === "/team-leader/approvals/" + request.id);
    await expect(leader.getByText(request.requestCode, { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Hủy yêu cầu", exact: true }).click();
    await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
    await expect(page).toHaveURL(/\/requests$/);
    expect(await read("EMPLOYEE", "/requests/" + request.id)).toMatchObject({ status: "CANCELLED" });
    const filteredQueue = leader.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/team-leader/approvals" &&
      new URL(r.url()).searchParams.get("search") === request.requestCode);
    await leader.goto("/team-leader/approvals?search=" + encodeURIComponent(request.requestCode));
    const refreshed = await filteredQueue;
    expect(refreshed.ok()).toBe(true);
    const { data: queue } = await refreshed.json() as { data: { items: { id: number }[] } };
    expect(queue.items.map(item => item.id)).not.toContain(request.id);
    await expect(row).toHaveCount(0);
  } finally {
    await leaderContext.close();
  }
});
