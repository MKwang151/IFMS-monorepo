import { expect, test } from "@playwright/test";
import { formatExactCurrency } from "../../lib/format";

test("CFO groups pending funding by department and returns to the same server page", async ({ page, baseURL }) => {
  const token = `fixture.${Buffer.from(JSON.stringify({ sub: "cfo-group-fixture", exp: 4102444800 })).toString("base64url")}.fixture`;
  const user = { id: 8, fullName: "CFO kiểm thử", email: "cfo@integration.invalid", role: "CFO", isFirstLogin: false, status: "ACTIVE" };
  await page.context().addCookies([{ name: "access_token", value: token, url: baseURL! }]);
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem("user_info", JSON.stringify(user));
  }, { token, user });

  const finance = { id: 31, name: "Tài chính thử", code: "TC31", totalAvailableBalance: 30000 };
  const operations = { id: 32, name: "Vận hành thử", code: "VH32", totalAvailableBalance: 22000 };
  const dates = { createdAt: "2026-11-20T10:00:00", updatedAt: "2026-11-20T10:00:00" };
  const claims = Array.from({ length: 18 }, (_, index) => ({
    id: index + 1,
    requestCode: `REQ-CFO-${index + 1}`,
    amount: index < 5 ? 2000.50 : 1000.25,
    type: "DEPARTMENT_TOPUP",
    status: "PENDING",
    description: "Nhóm kiểm thử",
    department: index < 5 ? operations : index < 17 ? finance : null,
    requester: { id: 7, fullName: "Trưởng phòng thử", employeeCode: "UAT01" },
    ...dates,
  }));
  const listRequests: URL[] = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const keyword = url.searchParams.get("search")?.toLocaleLowerCase("vi-VN");
    const matching = keyword ? claims.filter(claim => claim.description.toLocaleLowerCase("vi-VN").includes(keyword)) : claims;
    let data: unknown = {};
    if (url.pathname.endsWith("/notifications/stream")) {
      return route.fulfill({ contentType: "text/event-stream", body: ": fixture\n\n" });
    }
    if (url.pathname === "/api/v1/cfo/approvals/departments") {
      data = keyword && !matching.length ? [] : [
        { departmentId: 31, departmentCode: "TC31", departmentName: finance.name, requestCount: 12, requestedAmount: 12003 },
        { departmentId: 32, departmentCode: "VH32", departmentName: operations.name, requestCount: 5, requestedAmount: 10002.50 },
        { departmentId: null, departmentName: null, departmentCode: null, requestCount: 1, requestedAmount: 1000.25 },
      ];
    } else if (url.pathname === "/api/v1/cfo/approvals") {
      listRequests.push(url);
      const requestedDepartment = url.searchParams.get("departmentId");
      const unassigned = url.searchParams.get("unassignedDepartment") === "true";
      const result = matching.filter(claim => !requestedDepartment && !unassigned ||
        (unassigned ? claim.department === null : claim.department?.id === Number(requestedDepartment)));
      const current = Number(url.searchParams.get("page"));
      const size = Number(url.searchParams.get("size"));
      data = { items: result.slice(current * size, (current + 1) * size), total: result.length, page: current, size, totalPages: Math.ceil(result.length / size) };
    } else if (url.pathname.startsWith("/api/v1/cfo/approvals/")) {
      const claim = claims.find(item => item.id === Number(url.pathname.split("/").at(-1)))!;
      data = { ...claim, companyFund: { balance: 75000 }, timeline: [], approvedAmount: null };
    } else if (url.pathname === "/api/v1/company-fund") {
      data = { currentWalletBalance: 75000 };
    } else if (url.pathname === "/api/v1/auth/me") {
      data = user;
    }
    return route.fulfill({ json: { success: true, data } });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/cfo/approvals?search=Nh%C3%B3m");
  const toggle = page.getByRole("button", { name: "Theo phòng ban", exact: true });
  const groups = page.getByRole("region", { name: "Tổng hợp hàng chờ theo phòng ban" });
  await toggle.click();
  const financeGroup = groups.getByRole("button", { name: /Tài chính thử/ });
  await expect(financeGroup).toContainText("12 yêu cầu");
  await expect(financeGroup).toContainText(formatExactCurrency(12003));
  await expect(groups.getByRole("button", { name: /Vận hành thử/ })).toContainText(formatExactCurrency(10002.50));
  await financeGroup.click();
  await expect(toggle).toBeFocused();
  await expect(page).toHaveURL(url => url.searchParams.get("departmentId") === "31" && url.searchParams.get("search") === "Nhóm");
  await expect(page.getByText("Trang 1/2 - Tổng 12 yêu cầu")).toBeVisible();
  await expect(page.getByRole("heading", { name: operations.name, exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(page.getByText("Trang 2/2 - Tổng 12 yêu cầu")).toBeVisible();
  expect(listRequests.at(-1)?.searchParams.get("departmentId")).toBe("31");
  expect(listRequests.at(-1)?.searchParams.get("page")).toBe("1");
  await page.reload();
  const claimLink = page.getByRole("link", { name: /REQ-CFO-16/ });
  await claimLink.click();
  await page.getByRole("main").getByRole("link", { name: "Duyệt ngân sách phòng ban", exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("departmentId") === "31" && url.searchParams.get("page") === "2");
  await expect(claimLink).toBeFocused();

  await page.getByRole("button", { name: "Xem tất cả phòng ban" }).click();
  await expect(page).toHaveURL(url => !url.searchParams.has("departmentId") && !url.searchParams.has("page") && url.searchParams.get("search") === "Nhóm");
  await expect(page.getByText("Trang 1/2 - Tổng 18 yêu cầu")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.click();
  await groups.getByRole("button", { name: /Chưa xác định phòng ban/ }).click();
  await expect(page.getByText("Trang 1/1 - Tổng 1 yêu cầu")).toBeVisible();
  expect(listRequests.at(-1)?.searchParams.get("unassignedDepartment")).toBe("true");
  await page.getByRole("link", { name: /REQ-CFO-18/ }).click();
  await expect(page.getByText("Yêu cầu chưa xác định phòng ban để cấp ngân sách.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Duyệt", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Từ chối", exact: true })).toBeEnabled();
});
