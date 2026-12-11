import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Requires the six isolated IFMS accounts");

const dashboards: Record<string, string> = {
  ADMIN: "/dashboard/admin", CFO: "/dashboard/cfo", ACCOUNTANT: "/dashboard/accountant",
  MANAGER: "/dashboard/manager", TEAM_LEADER: "/team-leader/projects", EMPLOYEE: "/dashboard/analytics/employee",
};
const shared = {
  "/wallet": "/wallet/transactions", "/profile": "/users/me/profile",
  "/data-exchange": "/spreadsheets", "/notifications": "/notifications",
};
const routes: Record<string, Record<string, string>> = {
  ADMIN: {"/admin/users": "/admin/users", "/admin/departments": "/admin/departments",
    "/admin/roles": "/admin/roles", "/admin/settings": "/admin/settings", "/admin/audit-logs": "/admin/audit"},
  CFO: {"/cfo/approvals": "/cfo/approvals", "/cfo/system-fund": "/company-fund",
    "/cfo/reconciliation": "/company-fund/reconciliation"},
  ACCOUNTANT: {"/accountant/disbursements": "/accountant/disbursements", "/accountant/payroll": "/accountant/payroll",
    "/accountant/ledger": "/accountant/ledger/wallet-transactions", "/accountant/system-fund": "/company-fund", "/payroll": "/payslips"},
  MANAGER: {"/manager/approvals": "/manager/approvals", "/manager/projects": "/manager/projects",
    "/manager/department": "/manager/department/members", "/requests": "/requests", "/payroll": "/payslips"},
  TEAM_LEADER: {"/team-leader/approvals": "/team-leader/approvals", "/team-leader/projects": "/team-leader/projects",
    "/team-leader/team": "/team-leader/team-members", "/requests": "/requests", "/payroll": "/payslips"},
  EMPLOYEE: {"/requests": "/requests", "/advances": "/requests/my-advance-balances",
    "/payroll": "/payslips", "/projects": "/projects"},
};

function credential(role: string) {
  return JSON.parse(readFileSync(authFile!, "utf8"))[role] as {
    accessToken: string; refreshToken: string; user: { id: number };
  };
}

test("Employee reloads two claims backed by the same scanned invoice and sees the correct warning on each", async ({page,baseURL}) => {
  const fixture = JSON.parse(readFileSync(authFile!, "utf8")).OCR;
  expect(fixture.requests).toHaveLength(2);
  await enter(page, "OCR", baseURL!);
  let originalFile: number | undefined;
  for (const [index, id] of (fixture.requests as number[]).entries()) {
    const response = await fetch(`http://127.0.0.1:8080/api/v1/requests/${id}`, {
      headers: {Authorization: `Bearer ${fixture.accessToken}`},
    });
    expect(response.ok).toBe(true);
    const req = (await response.json()).data;
    const file = req.attachments[0];
    if (!index) originalFile = file.fileId;
    else expect(file.fileId).not.toBe(originalFile);
    expect(file.receiptScan.fileId).toBe(file.fileId);
    await page.goto(`/requests/${id}`);
    await page.reload();
    await expect(page.getByText(req.requestCode, {exact:true}).first()).toBeVisible();
    await expect(page.getByText(new RegExp("Kết quả quét.*" + file.receiptScan.invoiceNumber))).toBeVisible();
    await expect(page.getByText("Chứng từ này đã xuất hiện ở yêu cầu khác.")).toHaveCount(index);
    await expect(page.getByText("Số tiền yêu cầu khác tổng tiền trên chứng từ.")).toHaveCount(0);
  }
});

async function enter(page: Page, role: string, baseURL: string) {
  const account = credential(role);
  await page.context().addCookies([{ name: "access_token", value: account.accessToken, url: baseURL }]);
  await page.addInitScript(a => {
    localStorage.setItem("access_token", a.accessToken);
    localStorage.setItem("refresh_token", a.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(a.user));
  }, account);
}

for (const [role, specific] of Object.entries(routes)) {
  test(`Navigation ${role} reads each sidebar feature from its domain API`, async ({ page, baseURL }, info) => {
    await enter(page, role, baseURL!);
    const failures: string[] = [];
    const checked: string[] = [];
    page.on("pageerror", error => failures.push(error.message));
    page.on("response", res => {
      if (res.url().includes("/api/v1/") && res.status() >= 400) {
        failures.push(`${res.status()} ${new URL(res.url()).pathname}`);
      }
    });
    for (const [path, endpoint] of Object.entries({"/dashboard": dashboards[role], ...shared, ...specific})) {
      await test.step(path, async () => {
        const [result] = await Promise.all([
          page.waitForResponse(res => new URL(res.url()).pathname === "/api/v1" + endpoint, {timeout:10000}),
          path === "/dashboard" ? page.goto(path) : page.locator("nav:visible").first().locator(`a[href="${path}"]`).click(),
        ]);
        expect(result.status(), `${role} ${endpoint}`).toBe(200);
        expect((await result.json()).success).toBe(true);
        await expect(page).toHaveURL(url => url.pathname === path);
        await expect(page.locator("main").first()).toBeVisible();
        checked.push(path);
      });
    }
    await info.attach("navigation.json", {contentType:"application/json",body:JSON.stringify({role,checked,failures})});
    expect(failures).toEqual([]);
  });
}

test("Manager request timeline names the CFO and tracks cancellation using the same request", async ({ page, baseURL }) => {
  const api = "http://127.0.0.1:8080/api/v1";
  const headers = {Authorization: `Bearer ${credential("MANAGER").accessToken}`, "Content-Type": "application/json"};
  const created = await fetch(api + "/requests", {method:"POST", headers,
    body: JSON.stringify({type:"DEPARTMENT_TOPUP",amount:1000,description:"Kiểm thử người duyệt ngân sách nội bộ"})});
  expect(created.ok).toBe(true);
  const source = (await created.json()).data;
  const approval = await fetch(`${api}/cfo/approvals/${source.id}`, {headers:{Authorization:`Bearer ${credential("CFO").accessToken}`}});
  expect(approval.ok).toBe(true);
  expect((await approval.json()).data.requestCode).toBe(source.requestCode);
  await enter(page, "MANAGER", baseURL!);
  await page.goto(`/requests/${source.id}`);
  await expect(page.getByText("Đang chờ CFO duyệt", {exact:true})).toBeVisible();
  await page.getByRole("button", {name:"Hủy yêu cầu", exact:true}).click();
  await page.getByRole("button", {name:"Xác nhận", exact:true}).click();
  await expect(page).toHaveURL(url => url.pathname === "/requests");
  await page.goto(`/requests/${source.id}`);
  await expect(page.getByText("Yêu cầu đã bị hủy", {exact:true})).toBeVisible();
  const detail = await fetch(`${api}/requests/${source.id}`, {headers});
  expect((await detail.json()).data.status).toBe("CANCELLED");
});

test("Employee can continue filling a request when the optional AI services are disabled", async ({page,baseURL}) => {
  await enter(page, "EMPLOYEE", baseURL!);
  const status = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/ai/status");
  await page.goto("/requests/new");
  expect((await (await status).json()).data.enabled).toBe(false);
  const form = page.locator("main form");
  await expect(form).toBeVisible();
  await page.getByRole("button",{name:"Mở trợ lý ảo"}).click();
  await page.getByPlaceholder("Nhập câu hỏi...").fill("Cách tạo yêu cầu tạm ứng?");
  const reply = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/chatbot/ask");
  await page.getByRole("button",{name:"Gửi",exact:true}).click();
  expect((await reply).status()).toBe(502);
  await expect(page.getByText("Trợ lý ảo tạm thời chưa sẵn sàng. Vui lòng thử lại sau.")).toBeVisible();
  await page.getByRole("button",{name:"Đóng",exact:true}).click();
  await expect(page).toHaveURL(url => url.pathname === "/requests/new");
  await expect(form).toBeVisible();
});
