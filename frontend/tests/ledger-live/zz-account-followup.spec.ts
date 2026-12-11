import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { api, attach, fixtureSql, reply, rolePage, session } from "./acceptance-fixtures";

const mailbox = process.env.IFMS_LOCAL_MAILBOX;
type Mail = { to: { email: string }[]; subject: string; htmlContent: string };

async function receive(email: string, subject: RegExp) {
  const find = () => readdirSync(mailbox!).filter(file => file.endsWith(".json"))
    .map(file => JSON.parse(readFileSync(join(mailbox!, file), "utf8")) as Mail)
    .filter(mail => mail.to.length === 1 && mail.to[0].email === email && subject.test(mail.subject));
  await expect.poll(() => find().length, { timeout: 15_000 }).toBe(1);
  return find()[0].htmlContent;
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByPlaceholder("your.name@ifms.vn").fill(email);
  await page.getByPlaceholder("Nhập mật khẩu").fill(password);
  const response = reply(page, "/auth/login");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  return (await response).status();
}

async function readText(html: string, selector: string, page: Page) {
  return page.evaluate(({ html, selector }) =>
    new DOMParser().parseFromString(html, "text/html").querySelector(selector)?.textContent?.trim(),
    { html, selector });
}

test("Account follow-up: invitation, temporary password and OTP reach the intended local mailbox", async ({ browser, page, baseURL }, info) => {
  test.skip(!mailbox, "Requires the isolated Brevo transport capture");
  const admin = await rolePage(browser, baseURL!, "ADMIN");
  const email = `onboard.${randomUUID().slice(0, 8)}@integration.invalid`;
  await admin.goto("/admin/users");
  await admin.getByRole("button", { name: "Tạo người dùng", exact: true }).click();
  await admin.getByPlaceholder("Nhập họ tên").fill("Nhân viên hộp thư thử");
  await admin.getByPlaceholder("name@ifms.vn").fill(email);
  const fixture = await api<{ departmentId: number }>("ADMIN", `/admin/users/${session("EMPLOYEE").user.id}`);
  await admin.locator("select").filter({ has: admin.locator("option", { hasText: "Không gán phòng ban" }) })
    .selectOption(String(fixture.departmentId));
  const created = reply(admin, "/admin/users");
  await admin.getByRole("button", { name: "Tạo user", exact: true }).click();
  const creation = await created;
  expect(creation.status()).toBe(201);
  const { data: { id, employeeCode } } = await creation.json();

  const invitation = await receive(email, /Chào mừng/);
  const initial = await readText(invitation, "td[style*='Courier New']", admin);
  expect(Boolean(initial)).toBe(true);
  expect(await login(page, email, initial!)).toBe(200);
  await expect(page).toHaveURL(/\/change-password$/);

  await admin.goto(`/admin/users/${id}`);
  await admin.getByRole("button", { name: "Reset mật khẩu", exact: true }).click();
  await admin.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(admin.getByText("Đã cấp mật khẩu tạm mới.", { exact: true })).toBeVisible();
  const reset = await receive(email, /đã được đặt lại/);
  const temporary = await readText(reset, ".password-display", admin);
  expect(Boolean(temporary), "Reset email renders a temporary password as HTML").toBe(true);
  expect(initial === temporary).toBe(false);
  const recipient = await browser.newPage({ baseURL: baseURL! });
  expect(await login(recipient, email, initial!)).toBe(401);
  expect(await login(recipient, email, temporary!)).toBe(200);
  await expect(recipient).toHaveURL(/\/change-password$/);

  const previousPassword = "Uat!" + randomUUID();
  await recipient.getByLabel("Mật khẩu mới", { exact: true }).fill(previousPassword);
  await recipient.getByLabel("Xác nhận mật khẩu", { exact: true }).fill(previousPassword);
  await recipient.getByLabel("Mã PIN", { exact: true }).fill("72638");
  await recipient.getByLabel("Xác nhận mã PIN", { exact: true }).fill("72638");
  await recipient.getByRole("button", { name: "Hoàn tất thiết lập" }).click();
  await expect(recipient).toHaveURL(/\/dashboard$/);

  const password = "Uat!" + randomUUID();
  await page.goto("/forgot-password");
  await page.getByPlaceholder("email@company.com").fill(email);
  await page.getByPlaceholder("Tối thiểu 6 ký tự").fill(password);
  await page.getByPlaceholder("Nhập lại mật khẩu mới").fill(password);
  await page.getByRole("button", { name: "Gửi mã OTP" }).click();
  const otp = await readText(await receive(email, /^Password Reset OTP$/), ".otp-code", admin);
  expect(/^\d{6}$/.test(otp ?? "")).toBe(true);
  const code = page.getByPlaceholder("Nhập mã OTP từ email");
  await code.fill(otp === "123456" ? "654321" : "123456");
  const rejected = reply(page, "/auth/verify-password-reset");
  const submit = page.getByRole("button", { name: "Xác nhận đặt lại mật khẩu" });
  await submit.click();
  expect((await rejected).ok()).toBe(false);
  await code.fill(otp!);
  await submit.click();
  await expect(page).toHaveURL(/\/login\?reset=success$/);
  expect(await login(page, email, previousPassword)).toBe(401);
  expect(await login(page, email, password)).toBe(200);
  await expect(page).toHaveURL(/\/dashboard$/);
  await attach(info, "mail-evidence", { invitedUserId: id, employeeCode, messages: 3 });
});

const roles = ["ADMIN", "CFO", "ACCOUNTANT", "MANAGER", "TEAM_LEADER", "EMPLOYEE"] as const;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Wn4sAAAAASUVORK5CYII=", "base64");

for (const role of roles) {
  test(`Account follow-up: ${role} saves an avatar and sees it after reload`, async ({ browser, baseURL }, info) => {
    const page = await rolePage(browser, baseURL!, role);
    const id = session(role).user.id;
    const publicId = `fixture/avatar-${role.toLowerCase()}-${randomUUID()}`;
    const url = `https://res.cloudinary.com/ifms-fixture/image/upload/${publicId}.png`;
    await page.route("https://api.cloudinary.com/**", route =>
      route.fulfill({ json: { public_id: publicId, secure_url: url, format: "png" } }));
    await page.route("https://res.cloudinary.com/**", route => route.fulfill({ body: png, contentType: "image/png" }));
    await page.goto("/profile");
    const chooser = page.waitForEvent("filechooser");
    await page.getByTitle("Chọn ảnh đại diện").click();
    await (await chooser).setFiles({ name: "avatar-fixture.png", mimeType: "image/png", buffer: png });
    const updated = reply(page, "/users/me/avatar", "PUT");
    await page.getByRole("button", { name: "Lưu ảnh đại diện" }).click();
    expect((await updated).status()).toBe(200);
    await page.reload();
    const image = page.locator(`img[src="${url}"]`).first();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1);
    expect((await api<{ avatar: string }>(role, "/users/me/profile")).avatar).toBe(url);
    const stored = fixtureSql<{ fileId: number; size: number; type: string }>(
      `SELECT json_build_object('fileId',f.id,'size',f.size,'type',f.file_type) FROM user_profiles p JOIN file_storages f ON f.id=p.avatar_file_id WHERE p.user_id=${Number(id)}`);
    expect(stored).toMatchObject({ size: png.length, type: "image/png" });
    await attach(info, "avatar-evidence", { role, userId: id, ...stored });
  });
}
