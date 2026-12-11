import { expect, test } from "@playwright/test";

test("Admin keeps a rejected department edit open and explicitly clears membership", async ({ page, baseURL }) => {
  const access = "fixture." + Buffer.from(JSON.stringify({ sub: "admin-fixture", exp: 4102444800 }))
    .toString("base64url") + ".fixture";
  await page.context().addCookies([{ name: "access_token", value: access, url: baseURL! }]);
  await page.addInitScript(token => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("user_info", JSON.stringify({
      id: 1, fullName: "Admin", email: "admin@integration.invalid", role: "ADMIN", status: "ACTIVE", isFirstLogin: false,
    }));
  }, access);

  let assigned = true;
  let rejectTransfer = true;
  const writes: unknown[] = [];
  await page.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url());
    let data: unknown = {};
    if (url.pathname.endsWith("/admin/users/17")) {
      if (route.request().method() === "PUT") {
        writes.push(route.request().postDataJSON());
        if (rejectTransfer) return route.fulfill({ status: 409, json: {
          success: false, message: "Hãy bàn giao chức vụ trưởng phòng trước.",
        } });
        assigned = false;
      }
      data = { id: 17, fullName: "Nguyễn An", email: "fixture@integration.invalid", role: "MANAGER",
        status: "ACTIVE", departmentId: assigned ? 8 : null, departmentName: assigned ? "Phòng A" : null };
    } else if (url.pathname.endsWith("/admin/departments")) {
      const items = url.searchParams.get("page") === "1" ? [{ id: 8, name: "Phòng A" }] : [{ id: 9, name: "Phòng B" }];
      data = { items, totalPages: 2 };
    } else if (url.pathname.endsWith("/notifications/stream")) {
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    } else if (url.pathname.endsWith("/maintenance/status")) {
      data = false;
    }
    return route.fulfill({ json: { success: true, data } });
  });

  await page.goto("/admin/users/17");
  await page.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
  const department = page.getByLabel("Phòng ban", { exact: true });
  await expect(department).toHaveValue("8");
  await department.selectOption({ label: "Phòng B" });
  const save = page.getByRole("button", { name: "Lưu cập nhật" });
  await save.click();
  await expect(page.getByText("Hãy bàn giao chức vụ trưởng phòng trước.")).toBeVisible();
  await expect(department).toHaveValue("9");
  expect(writes).toEqual([{ fullName: "Nguyễn An", departmentId: 9 }]);

  rejectTransfer = false;
  await department.selectOption({ label: "Không gán phòng ban" });
  await save.click();
  await expect(save).toBeHidden();
  expect(writes[1]).toEqual({ fullName: "Nguyễn An", clearDepartment: true });
  await page.reload();
  await page.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
  await expect(department).toHaveValue("");
});
