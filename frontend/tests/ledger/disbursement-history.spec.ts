import { expect, test } from "@playwright/test";

test("Old Accountant queue links keep the missing state for other workflows and recover from a temporary failure", async ({ page, baseURL }) => {
  const access = "fixture." + Buffer.from(JSON.stringify({ sub: "accountant", exp: 4102444800 })).toString("base64url") + ".fixture";
  await page.context().addCookies([{ name: "access_token", value: access, url: baseURL! }]);
  await page.addInitScript(token => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("user_info", JSON.stringify({ id: 77, email: "accountant@integration.invalid",
      fullName: "Kế toán thử", role: "ACCOUNTANT", status: "ACTIVE", isFirstLogin: false }));
  }, access);
  let fault = false;
  let queueCalls = 0;
  let sourceCalls = 0;
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/v1/accountant/disbursements/")) {
      queueCalls++;
      return route.fulfill({ status: fault ? 500 : 404, json: { success: false, message: "Queue response" } });
    }
    if (path.startsWith("/api/v1/accountant/ledger/sources/requests/")) {
      sourceCalls++;
      if (path.endsWith("/8")) return route.fulfill({ status: 404, json: { success: false, message: "Missing" } });
      const data = path.endsWith("/9") ? { type: "EXPENSE", status: "PENDING" } : { type: "PROJECT_TOPUP", status: "PAID" };
      return route.fulfill({ json: { success: true, data } });
    }
    if (path.endsWith("/users/stream")) return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    return route.fulfill({ json: { success: true, data: {} } });
  });
  for (const id of [8, 9, 10]) {
    await page.goto("/accountant/disbursements/" + id);
    await expect(page.getByText("Không tìm thấy yêu cầu giải ngân.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp("/accountant/disbursements/" + id + "$"));
    await expect(page.getByRole("button", { name: "Từ chối giải ngân" })).toHaveCount(0);
  }
  const beforeFailure = sourceCalls;
  const beforeRetry = queueCalls;
  fault = true;
  await page.reload();
  await expect(page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Thử lại" }) })).toBeVisible();
  expect(sourceCalls).toBe(beforeFailure);
  fault = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Không tìm thấy yêu cầu giải ngân.")).toBeVisible();
  expect(queueCalls).toBe(beforeRetry + 2);
  expect(sourceCalls).toBe(beforeFailure + 1);
});
