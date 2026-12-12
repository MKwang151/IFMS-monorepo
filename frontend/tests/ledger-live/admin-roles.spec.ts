import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Supply the six authenticated sessions for the local integration database.");
const apiBase = "http://127.0.0.1:8080/api/v1";
const order = ["EMPLOYEE", "TEAM_LEADER", "MANAGER", "ACCOUNTANT", "CFO", "ADMIN"] as const;
type RoleName = typeof order[number];
type Identity = { accessToken: string; refreshToken: string; user: { id: number; email: string } };
type User = { id: number; email: string; fullName: string; role: RoleName; status: string; departmentId: number | null };
type Role = { id: number; name: RoleName; permissions: string[] };

function session(role: RoleName) {
  const sessions = JSON.parse(readFileSync(authFile!, "utf8")) as Record<RoleName, Identity>;
  return sessions[role];
}

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(apiBase + path, {
    method, headers: { Authorization: `Bearer ${session("ADMIN").accessToken}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path} returned ${response.status}`).toBeTruthy();
  return (await response.json()).data as T;
}

async function signIn(context: BrowserContext, role: RoleName, baseURL: string) {
  const identity = session(role);
  await context.addCookies([{ name: "access_token", value: identity.accessToken, url: baseURL }]);
  await context.addInitScript(value => {
    localStorage.setItem("access_token", value.accessToken);
    localStorage.setItem("refresh_token", value.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(value.user));
  }, identity);
}

async function checkReader(browser: Browser, baseURL: string, role: "MANAGER" | "TEAM_LEADER", employee: User) {
  const context = await browser.newContext({ baseURL });
  try {
    await signIn(context, role, baseURL);
    const reader = await context.newPage();
    const path = role === "MANAGER" ? "/manager/department" : "/team-leader/team";
    const endpoint = role === "MANAGER" ? "/manager/department/members" : "/team-leader/team-members";
    const received = reader.waitForResponse(response => new URL(response.url()).pathname.endsWith(endpoint));
    await reader.goto(`${path}?search=${encodeURIComponent(employee.email)}`);
    const res = await received;
    expect(res.status()).toBe(200);
    const rows = (await res.json()).data.items as User[];
    expect(rows.some(row => row.id === employee.id && row.fullName === employee.fullName)).toBeTruthy();
    await reader.getByText(employee.fullName, { exact: true }).first().click();
    await expect(reader.getByText(employee.email, { exact: true }).last()).toBeVisible();
  } finally {
    await context.close();
  }
}

async function edit(page: Page, id: number) {
  await page.goto(`/admin/users/${id}`);
  await page.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
}

async function save(page: Page, id: number, confirmEmail?: string) {
  const update = page.waitForResponse(res => new URL(res.url()).pathname.endsWith(`/admin/users/${id}`)
    && res.request().method() === "PUT");
  await page.getByRole("button", { name: "Lưu cập nhật" }).click();
  if (confirmEmail) {
    const confirmation = page.getByRole("dialog").filter({ hasText: "Đổi vai trò của" });
    await expect(confirmation).toContainText(confirmEmail);
    await confirmation.getByRole("button", { name: "Xác nhận", exact: true }).click();
  }
  expect((await update).status()).toBe(200);
  await expect(page.getByRole("button", { name: "Lưu cập nhật" })).toBeHidden();
}

test("Admin role matrix displays the persisted permissions of all six roles", async ({ page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const roles = await api<Role[]>("/admin/roles");
  await page.goto("/admin/roles");
  const columns = ["Nhân viên", "Trưởng nhóm", "Trưởng phòng", "Kế toán", "Giám đốc tài chính (CFO)", "Quản trị hệ thống"];
  for (const name of columns) await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  const grantedCounts = await page.locator("tbody tr").evaluateAll(rows => {
    const totals = Array<number>(6).fill(0);
    for (const row of rows) {
      row.querySelectorAll("td").forEach((cell, index) => {
        if (index > 0 && cell.textContent?.trim() === "✓") totals[index - 1]++;
      });
    }
    return totals;
  });
  expect(grantedCounts).toEqual(order.map(name => roles.find(role => role.name === name)!.permissions.length));
  for (const [label, permission] of [
    ["Sử dụng trợ lý AI", "CHATBOT_USE"], ["Tạo tài khoản người dùng", "USER_CREATE"],
  ]) {
    const row = page.getByRole("row").filter({ has: page.getByText(label, { exact: true }) });
    for (const [index, role] of order.entries()) {
      const stored = roles.find(item => item.name === role)!;
      await expect(row.getByRole("cell").nth(index + 1)).toHaveText(stored.permissions.includes(permission) ? "✓" : "-");
    }
  }
});

test("Admin identity update reaches department members and the project team after reload", async ({ browser, page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const employee = await api<User>(`/admin/users/${session("EMPLOYEE").user.id}`);
  expect(employee.email).toMatch(/^employee\.[^.@]+@integration\.invalid$/);
  const fullName = `UAT nhân sự ${employee.id}`;
  try {
    await edit(page, employee.id);
    await page.getByLabel("Họ tên", { exact: true }).fill(fullName);
    await save(page, employee.id);
    await page.goto(`/admin/users?search=${encodeURIComponent(employee.email)}`);
    await expect(page.getByText(fullName, { exact: true })).toBeVisible();
    await Promise.all([
      checkReader(browser, baseURL!, "MANAGER", { ...employee, fullName }),
      checkReader(browser, baseURL!, "TEAM_LEADER", { ...employee, fullName }),
    ]);
  } finally {
    await api(`/admin/users/${employee.id}`, "PUT", { fullName: employee.fullName });
  }
});

test("Admin transfers a fixture employee, assigns its role, locks and unlocks it, and clears its department", async ({ page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const own = await api<User>(`/admin/users/${session("EMPLOYEE").user.id}`);
  expect(own.email).toMatch(/^employee\.[^.@]+@integration\.invalid$/);
  const email = own.email.replace(/^employee\./, "employee-alt.");
  const person = (await api<{ items: User[] }>(`/admin/users?search=${encodeURIComponent(email)}`))
    .items.find(item => item.email === email)!;
  expect(person).toBeTruthy();
  expect(person.status).toBe("ACTIVE");
  expect(person.departmentId).not.toBe(own.departmentId);
  const roles = await api<Role[]>("/admin/roles");
  const roleId = roles.find(item => item.name === person.role)!.id;
  const resource = `/admin/users/${person.id}`;
  async function membership(departmentId: number, hasMember: boolean) {
    const detail = await api<{ members: { id: number }[] }>(`/admin/departments/${departmentId}`);
    expect(detail.members.some(item => item.id === person.id)).toBe(hasMember);
  }
  try {
    await edit(page, person.id);
    await page.getByLabel("Vai trò", { exact: true }).selectOption("TEAM_LEADER");
    await page.getByLabel("Phòng ban", { exact: true }).selectOption(String(own.departmentId));
    await save(page, person.id, person.email);
    expect(await api<User>(resource)).toMatchObject({ role: "TEAM_LEADER", departmentId: own.departmentId });
    await membership(person.departmentId!, false);
    await membership(own.departmentId!, true);
    for (const [label, target] of [["Khóa tài khoản", "LOCKED"], ["Mở khóa", "ACTIVE"]]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
      await expect.poll(async () => (await api<User>(resource)).status).toBe(target);
    }
    await edit(page, person.id);
    await page.getByLabel("Phòng ban", { exact: true }).selectOption("");
    await save(page, person.id);
    expect((await api<User>(resource)).departmentId ?? null).toBeNull();
    await membership(own.departmentId!, false);
  } finally {
    if ((await api<User>(resource)).status === "LOCKED") await api(resource + "/unlock", "POST");
    await api(resource, "PUT", { roleId, departmentId: person.departmentId });
  }
});

test("Admin saves an operational setting and traces the same change to its audit record", async ({ page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const key = "MAX_ATTACHMENT_COUNT";
  const resource = "/admin/settings";
  const settings = await api<{ items: { key: string; value: string }[] }>(resource);
  const original = settings.items.find(item => item.key === key)!.value;
  const alternate = original === "7" ? "6" : "7";
  const actor = session("ADMIN").user.id;
  const trail = `/admin/audit?actorId=${actor}&action=UPDATE&entityName=SystemConfig&limit=50`;
  type Audit = { id: number; entityId: string; oldValues: { value?: string }; newValues: { value?: string } };
  const before = new Set((await api<{ items: Audit[] }>(trail)).items.map(log => log.id));
  try {
    await page.goto(resource);
    const field = page.getByText("Số tệp đính kèm tối đa", { exact: true }).locator("../..");
    await field.getByRole("textbox").fill(alternate);
    const result = page.waitForResponse(res => res.url().endsWith(resource) && res.request().method() === "PUT");
    await field.getByRole("button", { name: "Lưu", exact: true }).click();
    expect((await result).status()).toBe(200);
    await page.reload();
    await expect(field.getByRole("textbox")).toHaveValue(alternate);
    await expect.poll(async () => (await api<{ items: Audit[] }>(trail)).items.some(log =>
      !before.has(log.id) && log.entityId === key && log.oldValues?.value === original && log.newValues?.value === alternate
    ), { timeout: 12000 }).toBeTruthy();
    await page.goto(`/admin/audit-logs?action=UPDATE&actor=${actor}`);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Xuất Excel theo bộ lọc" }).click();
    expect((await download).suggestedFilename()).toBe("ifms-audit-history.xlsx");
    await page.getByRole("row").filter({ hasText: key }).first().getByRole("button", { name: "Xem bản ghi" }).click();
    await expect(page.getByRole("heading", { name: "Chi tiết bản ghi kiểm toán", exact: true })).toBeVisible();
  } finally {
    await api(resource, "PUT", { configs: [{ key, value: original }] });
  }
});

test("Admin creates a department with its first member and releases its head before a transfer", async ({ page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const email = session("EMPLOYEE").user.email.replace(/^employee\./, "employee-alt.");
  expect(email).toMatch(/^employee-alt\.[^.@]+@integration\.invalid$/);
  const candidate = (await api<{ items: User[] }>(`/admin/users?search=${encodeURIComponent(email)}`))
    .items.find(user => user.email === email)!;
  expect(candidate).toBeTruthy();
  const resource = `/admin/users/${candidate.id}`;
  const roles = await api<Role[]>("/admin/roles");
  const originalRole = roles.find(role => role.name === candidate.role)!.id;
  const managerRole = roles.find(role => role.name === "MANAGER")!.id;
  const code = "UA" + Date.now().toString(36).toUpperCase();
  const name = "Phòng nghiệm thu " + code;
  let id: number | undefined;
  try {
    await api(resource, "PUT", { roleId: managerRole, clearDepartment: true });
    await page.goto("/admin/departments");
    await page.getByRole("button", { name: "+ Tạo phòng ban", exact: true }).click();
    await page.getByPlaceholder("Ví dụ: Phòng Công nghệ thông tin").fill(name);
    await page.getByPlaceholder("IT, FIN, OPS...").fill(code);
    const headSelector = page.locator("select").filter({ has: page.locator("option", { hasText: "Chưa gán trưởng phòng" }) });
    await headSelector.selectOption(String(candidate.id));
    const created = page.waitForResponse(res => res.url().endsWith("/admin/departments") && res.request().method() === "POST");
    await page.getByRole("button", { name: "Tạo phòng ban", exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const detail = (await response.json()).data;
    id = detail.id;
    expect(detail.manager.id).toBe(candidate.id);
    expect(detail.members.map((member: { id: number }) => member.id)).toEqual([candidate.id]);
    await page.goto(`/admin/departments?search=${code}`);
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText(candidate.fullName);

    await edit(page, candidate.id);
    await page.getByLabel("Phòng ban", { exact: true }).selectOption(String(candidate.departmentId));
    const rejected = page.waitForResponse(res => new URL(res.url()).pathname.endsWith(resource) && res.request().method() === "PUT");
    await page.getByRole("button", { name: "Lưu cập nhật" }).click();
    expect((await rejected).status()).toBe(409);
    await expect(page.getByText(/Hãy bàn giao hoặc gỡ chức vụ trưởng phòng/)).toBeVisible();
    await page.goto(`/admin/departments/${id}`);
    await page.getByRole("button", { name: "Sửa phòng ban", exact: true }).click();
    await headSelector.selectOption("");
    const handedOver = page.waitForResponse(res => new URL(res.url()).pathname.endsWith(`/admin/departments/${id}`) && res.request().method() === "PUT");
    await page.getByRole("button", { name: "Lưu cập nhật", exact: true }).click();
    expect((await handedOver).status()).toBe(200);
    expect((await api<{ manager?: object }>(`/admin/departments/${id}`)).manager ?? null).toBeNull();
    await edit(page, candidate.id);
    await page.getByLabel("Phòng ban", { exact: true }).selectOption(String(candidate.departmentId));
    await save(page, candidate.id);
    expect((await api<User>(resource)).departmentId).toBe(candidate.departmentId);
  } finally {
    if (id) await api(`/admin/departments/${id}`, "PUT", { clearManager: true });
    await api(resource, "PUT", { roleId: originalRole, departmentId: candidate.departmentId });
  }
});

test("Admin onboards a fixture employee and resets its temporary password with an audit trail", async ({ page, context, baseURL }) => {
  await signIn(context, "ADMIN", baseURL!);
  const fixture = await api<User>(`/admin/users/${session("EMPLOYEE").user.id}`);
  expect(fixture.email).toMatch(/^employee\.[^.@]+@integration\.invalid$/);
  const suffix = Date.now().toString(36);
  const email = `onboard.${suffix}@integration.invalid`;
  const fullName = "Nhân viên nghiệm thu " + suffix;
  const actor = session("ADMIN").user.id;
  let id: number | undefined;
  try {
    await page.goto(`/admin/users?search=${encodeURIComponent(email)}`);
    await page.getByRole("button", { name: "Tạo người dùng", exact: true }).click();
    await page.getByPlaceholder("Nhập họ tên").fill(fullName);
    await page.getByPlaceholder("name@ifms.vn").fill(email);
    const department = page.locator("select").filter({ has: page.locator("option", { hasText: "Không gán phòng ban" }) });
    await department.selectOption(String(fixture.departmentId));
    const created = page.waitForResponse(res => res.url().endsWith("/admin/users") && res.request().method() === "POST");
    await page.getByRole("button", { name: "Tạo user", exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const newUser = (await response.json()).data;
    id = newUser.id;
    expect(newUser).toMatchObject({ email, fullName, role: "EMPLOYEE", departmentId: fixture.departmentId, isFirstLogin: true });
    const resource = `/admin/users/${id}`;
    const stored = await api<User & { employeeCode: string }>(resource);
    expect(stored.employeeCode).toBeTruthy();
    const row = page.getByRole("row").filter({ hasText: email });
    await expect(row).toContainText(stored.employeeCode);
    await page.goto(resource);
    await page.getByRole("button", { name: "Reset mật khẩu", exact: true }).click();
    await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
    await expect(page.getByText("Đã cấp mật khẩu tạm mới.", { exact: true })).toBeVisible();
    await page.reload();
    expect((await api<{ isFirstLogin: boolean }>(resource)).isFirstLogin).toBe(true);
    await expect(page.getByText("Đăng nhập lần đầu", { exact: true }).locator("..")).toContainText("Có");
    type Entry = { entityId: string; newValues: { password?: string } };
    await expect.poll(async () => {
      const audit = await api<{ items: Entry[] }>(`/admin/audit?actorId=${actor}&entityName=User&action=UPDATE&limit=50`);
      return audit.items.some(entry => entry.entityId === String(id) && entry.newValues?.password === "***");
    }, { timeout: 12000 }).toBeTruthy();
  } finally {
    if (id) await api(`/admin/users/${id}/lock`, "POST");
  }
});
