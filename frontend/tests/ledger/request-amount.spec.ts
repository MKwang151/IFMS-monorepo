import { expect, test, type Page } from "@playwright/test";

async function enterEmployeePage(page: Page, baseURL: string, path: string) {
  const token = "fixture." + Buffer.from(JSON.stringify({ sub: "employee@integration.invalid" })).toString("base64url") + ".fixture";
  await page.context().addCookies([{ name: "access_token", value: token, url: baseURL }]);
  await page.addInitScript(value => {
    localStorage.setItem("access_token", value);
    localStorage.setItem("user_info", JSON.stringify({ id: 22, fullName: "Nhân viên", role: "EMPLOYEE", isFirstLogin: false }));
  }, token);
  await page.goto(path);
}

test("Reimbursement follows the selected advance and keeps its exact fractional remainder after refresh", async ({ page, baseURL }) => {
  let fail = false, residual = 600.5;
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/my-advance-balances")) {
      if (fail) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, data: [
        { id: 12, requestCode: "ADV-SMALL", remainingAmount: residual },
        { id: 13, requestCode: "ADV-LARGE", remainingAmount: 1500 },
      ] } });
    }
    return route.fulfill({ json: { success: true, data: path.endsWith("/unread-count") ? 0 : [] } });
  });
  await enterEmployeePage(page, baseURL!, "/requests/new");
  await page.getByRole("button", { name: /Quyết toán tạm ứng/ }).click();
  const select = page.locator("select").filter({ has: page.getByRole("option", { name: /ADV-SMALL/ }) });
  await select.selectOption("12");
  const amount = page.getByLabel("Số tiền", { exact: true });
  await amount.fill("599");
  await amount.blur();
  await expect(page.getByText(/Vui lòng quyết toán toàn bộ số dư còn lại 600,5/)).toBeVisible();
  await page.getByRole("button", { name: /Dùng toàn bộ số dư 600,5/ }).click();
  await expect(amount).toHaveValue(/600,5/);
  await expect(page.getByText(/Vui lòng quyết toán toàn bộ/)).toHaveCount(0);
  await select.selectOption("13");
  await amount.fill("600");
  await amount.blur();
  await expect(page.getByText("Số tiền tối thiểu là 1.000 ₫.", { exact: true })).toBeVisible();
  await select.selectOption("12");
  fail = true;
  await page.getByRole("button", { name: "Cập nhật số dư tạm ứng" }).click();
  await expect(page.getByText("Chưa tải được khoản tạm ứng", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Dùng toàn bộ số dư/ })).toHaveCount(0);
  fail = false;
  residual = 450.25;
  await page.getByRole("button", { name: "Cập nhật số dư tạm ứng" }).click();
  await expect(page.getByRole("button", { name: /Dùng toàn bộ số dư 450,25/ })).toBeVisible();
});

test("Legacy amount stays intact on a description edit and changing it submits the exact linked remainder", async ({ page, baseURL }) => {
  const saved: { amount?: number; description: string }[] = [];
  const detail = { id: 47, requestCode: "REQ-47", amount: 350.25, type: "REIMBURSE", status: "PENDING",
    requesterId: 22, requesterName: "Nhân viên", description: "Mô tả được lập trước đây", attachments: [],
    timeline: [], advanceBalanceId: 12, advanceRemainingAmount: 600.5, createdAt: "2026-01-02", updatedAt: "2026-01-02" };
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/requests/47") {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON();
        saved.push(body);
        Object.assign(detail, body);
      }
      return route.fulfill({ json: { success: true, data: detail } });
    }
    return route.fulfill({ json: { success: true, data: path.endsWith("/unread-count") ? 0 : [] } });
  });
  await enterEmployeePage(page, baseURL!, "/requests/47");
  const edit = page.getByRole("button", { name: "Chỉnh sửa", exact: true });
  await edit.click();
  await page.locator("form textarea").fill("Chỉ sửa mô tả, giữ số tiền trước đây");
  const submit = page.getByRole("button", { name: "Lưu thay đổi" });
  await submit.click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toEqual({ description: "Chỉ sửa mô tả, giữ số tiền trước đây" });
  await edit.click();
  await page.getByLabel("Số tiền", { exact: true }).fill("500");
  await submit.click();
  await expect(page.getByText(/Vui lòng quyết toán toàn bộ số dư còn lại 600,5/).first()).toBeVisible();
  expect(saved).toHaveLength(1);
  await page.getByRole("button", { name: /Dùng toàn bộ số dư 600,5/ }).click();
  await submit.click();
  await expect.poll(() => saved.length).toBe(2);
  expect(saved[1].amount).toBe(600.5);
});
