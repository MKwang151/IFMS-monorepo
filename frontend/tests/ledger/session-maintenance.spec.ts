import { expect, Page, test } from "@playwright/test";

async function enterAsAdmin(page: Page, baseURL: string) {
  const token = `fixture.${Buffer.from(JSON.stringify({ sub: "admin@integration.invalid" })).toString("base64url")}.fixture`;
  await page.goto("/login");
  await page.evaluate((token) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("refresh_token", "fixture-refresh");
    localStorage.setItem("user_info", JSON.stringify({
      id: 11, fullName: "Quản trị kiểm thử", email: "admin@integration.invalid", role: "ADMIN",
    }));
  }, token);
  await page.context().addCookies([{ name: "access_token", value: token, url: baseURL }]);
}

test("a signed-in user stays on maintenance and re-enters the application only after recovery", async ({ page, baseURL }) => {
  let maintenance = true;
  await enterAsAdmin(page, baseURL!);
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/maintenance/status")) {
      return route.fulfill({ json: { success: true, data: maintenance } });
    }
    if (maintenance) {
      return route.fulfill({ status: 503, headers: { "X-IFMS-Maintenance": "true" },
        json: { success: false, message: "Hệ thống đang trong chế độ bảo trì." } });
    }
    return route.fulfill({ json: { success: true, data: {} } });
  });
  await page.goto("/data-exchange");
  await expect(page).toHaveURL(/\/maintenance$/);
  await expect(page.getByRole("link", { name: "Quản lý chế độ bảo trì" })).toHaveAttribute("href", "/admin/settings");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("status")).toContainText("Bảo trì vẫn đang diễn ra");
  maintenance = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\/|$)/);
});

test("profile changes and logout in another tab reach the open dashboard", async ({ page, context, baseURL }) => {
  await enterAsAdmin(page, baseURL!);
  await context.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.startsWith("/api/v1/spreadsheets") ? [] : {};
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto("/data-exchange");
  const profileButton = page.locator("header button[aria-haspopup='menu']");
  await expect(profileButton).toContainText("Quản trị kiểm thử");
  const second = await context.newPage();
  await second.goto("/maintenance");
  await second.evaluate(() => {
    const user = JSON.parse(localStorage.getItem("user_info")!);
    localStorage.setItem("user_info", JSON.stringify({ ...user, fullName: "Tên đã cập nhật" }));
  });
  await expect(profileButton).toContainText("Tên đã cập nhật");
  await second.evaluate(() => {
    document.cookie = "access_token=; path=/; max-age=0";
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_info");
  });
  await expect(page).toHaveURL(/\/login$/);
});

test("two tabs recover from an expired access token using one refresh", async ({ page, context, baseURL }) => {
  await enterAsAdmin(page, baseURL!);
  const other = await context.newPage();
  const refreshed = "fixture." + Buffer.from(JSON.stringify({ sub: "admin@integration.invalid", version: 2 }))
    .toString("base64url") + ".fixture";
  let rejected = 0, replayed = 0, renewals = 0;
  let releaseRefresh!: () => void;
  const bothExpired = new Promise<void>(resolve => { releaseRefresh = resolve; });
  await context.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/refresh-token") {
      renewals++;
      await bothExpired;
      return route.fulfill({ json: { success: true, data: { accessToken: refreshed, refreshToken: "rotated" } } });
    }
    if (path === "/api/v1/spreadsheets") {
      if (route.request().headers().authorization !== "Bearer " + refreshed) {
        if (++rejected === 2) releaseRefresh();
        return route.fulfill({ status: 401, json: { success: false } });
      }
      replayed++;
    }
    const data = path.startsWith("/api/v1/spreadsheets") ? [] : {};
    return route.fulfill({ json: { success: true, data } });
  });
  await Promise.all([page.goto("/data-exchange"), other.goto("/data-exchange")]);
  await expect.poll(() => replayed).toBe(2);
  expect(renewals).toBe(1);
  for (const tab of [page, other]) {
    await expect(tab).toHaveURL(/\/data-exchange$/);
    expect(await tab.evaluate(() => localStorage.getItem("refresh_token"))).toBe("rotated");
  }
});
