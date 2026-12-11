import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

interface Notice {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  referenceLink: null;
  refId: null;
  refType: null;
}

declare global {
  interface Window {
    notificationStreamFixture: {
      headers: string[];
      close: () => void;
      push: (item: Notice) => void;
    };
  }
}

function notice(id: number): Notice {
  return { id, type: "SYSTEM", title: `Thông báo mẫu ${id}`, message: `Nội dung mẫu ${id}`,
    isRead: false, createdAt: "2026-11-02T09:00:00Z", referenceLink: null, refId: null, refType: null };
}

function token(version: number) {
  return "fixture." + Buffer.from(JSON.stringify({ sub: "test-user", ver: version })).toString("base64url") + ".fixture";
}

async function setup(context: BrowserContext, baseURL: string) {
  const first = token(1);
  await context.addCookies([{ name: "access_token", value: first, url: baseURL }]);
  await context.addInitScript(access => {
    if (!localStorage.getItem("access_token")) localStorage.setItem("access_token", access);
    localStorage.setItem("user_info", JSON.stringify({ id: 11, fullName: "Nhân viên thử",
      role: "EMPLOYEE", email: "notice@integration.invalid", status: "ACTIVE", isFirstLogin: false }));
    const network = window.fetch.bind(window);
    let stream: ReadableStreamDefaultController<Uint8Array>;
    window.notificationStreamFixture = {
      headers: [],
      close: () => stream.close(),
      push: item => stream.enqueue(new TextEncoder().encode("event: notification\ndata: " + JSON.stringify(item) + "\n\n")),
    };
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname !== "/api/v1/users/stream") return network(input, init);
      if (!navigator.onLine) return Promise.reject(new TypeError("offline"));
      window.notificationStreamFixture.headers.push(new Headers(init?.headers).get("authorization") ?? "");
      return Promise.resolve(new Response(new ReadableStream({start(controller) {stream = controller;}}),
        { headers: { "content-type": "text/event-stream" } }));
    };
  }, first);
  const state = { rows: [notice(2), notice(1)], failWrite: false, writes: 0 };
  await context.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url());
    const unread = state.rows.filter(row => !row.isRead);
    let data: unknown = {};
    if (route.request().method() === "PATCH" && url.pathname.startsWith("/api/v1/notifications/")) {
      state.writes++;
      if (state.failWrite) return route.fulfill({status:503,json:{success:false,message:"Temporary outage"}});
      if (url.pathname.endsWith("/read-all")) state.rows.forEach(row => { row.isRead = true; });
      else {
        const row = state.rows.find(row => url.pathname.endsWith(`/${row.id}/read`));
        if (!row) throw new Error("Unknown notification ID in fixture");
        row.isRead = true;
        data = row;
      }
    } else if (url.pathname.endsWith("/notifications/unread-count")) data = unread.length;
    else if (url.pathname.endsWith("/notifications")) {
      const items = url.searchParams.get("isRead") === "false" ? unread : state.rows;
      data = {items, total:items.length, unreadCount:unread.length, totalPages:1, page:1, limit:20};
    }
    return route.fulfill({json:{success:true,data}});
  });
  return state;
}

const bell = (page: Page) => page.getByLabel("Thông báo", {exact:true});
const unreadTab = (page: Page, count: number) =>
  page.getByRole("button", {name:`Chưa đọc (${count})`,exact:true});

test("A failed read keeps its row and badge; a successful retry synchronizes both tabs", async ({page,context,baseURL}) => {
  const state = await setup(context, baseURL!);
  const other = await context.newPage();
  await Promise.all([page.goto("/notifications"), other.goto("/notifications")]);
  await Promise.all([unreadTab(page, 2).click(), unreadTab(other, 2).click()]);
  expect(state.writes).toBe(0);
  state.failWrite = true;
  const row = page.getByRole("button", {name:/Thông báo mẫu 2/});
  await row.click();
  await expect(page.getByRole("alert").filter({hasText: "thử lại"})).toBeVisible();
  await expect(row).toBeVisible();
  await page.getByRole("button", {name:"Đánh dấu tất cả đã đọc"}).click();
  await expect.poll(() => state.writes).toBe(2);
  await expect(unreadTab(page, 2)).toBeVisible();
  await expect(bell(other)).toHaveText("2");
  state.failWrite = false;
  await row.click();
  await expect(unreadTab(other, 1)).toBeVisible();
  await expect(bell(page)).toHaveText("1");
  await expect(other.getByRole("button", {name:/Thông báo mẫu 2/})).toHaveCount(0);
  await other.getByRole("button", {name:"Đánh dấu tất cả đã đọc"}).click();
  await expect(page.getByText("Không có thông báo phù hợp.")).toBeVisible();
  await expect(bell(page)).toHaveText("");
  expect(state.rows.filter(item => !item.isRead)).toHaveLength(0);
});

test("Reconnecting uses the current token and reconciles missed and repeated notifications", async ({page,context,baseURL}) => {
  const state = await setup(context, baseURL!);
  await page.goto("/notifications");
  await expect(unreadTab(page, 2)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.notificationStreamFixture.headers.at(-1))).toBe("Bearer " + token(1));
  await context.setOffline(true);
  await page.evaluate(() => window.notificationStreamFixture.close());
  state.rows.unshift(notice(3));
  await page.evaluate(access => localStorage.setItem("access_token",access), token(2));
  await context.setOffline(false);
  await expect.poll(() => page.evaluate(() => window.notificationStreamFixture.headers.at(-1))).toBe("Bearer " + token(2));
  await expect(unreadTab(page, 3)).toBeVisible();
  await expect(page.getByRole("button",{name:/Thông báo mẫu 3/})).toHaveCount(1);
  const next=notice(4);
  state.rows.unshift(next);
  await page.evaluate(item => {
    window.notificationStreamFixture.push(item);
    window.notificationStreamFixture.push(item);
  }, next);
  await expect(bell(page)).toHaveText("4");
  await expect(unreadTab(page, 4)).toBeVisible();
  await expect(page.getByRole("button",{name:/Thông báo mẫu 4/})).toHaveCount(1);
});

test("Older list and badge responses cannot replace a newer notification", async ({ page, context, baseURL }) => {
  const state = await setup(context, baseURL!);
  await page.goto("/notifications");
  await expect(unreadTab(page, 2)).toBeVisible();
  await expect(bell(page)).toHaveText("2");
  const staleRows = structuredClone(state.rows);
  const pending = new Map<string, Route>();
  await page.route("**/api/v1/notifications**", route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pending.has(pathname)) return route.fallback();
    pending.set(pathname, route);
  });
  const push = (item: Notice) => page.evaluate(value => window.notificationStreamFixture.push(value), item);
  await push(staleRows[0]);
  await expect.poll(() => pending.size).toBe(2);
  const latest = notice(3);
  state.rows.unshift(latest);
  await push(latest);
  await expect(unreadTab(page, 3)).toBeVisible();
  await expect(bell(page)).toHaveText("3");

  const received = [
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/notifications")),
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/unread-count")),
  ];
  for (const [path, route] of pending) {
    const data = path.endsWith("/unread-count") ? 2 : {
      items: staleRows, total: 2, unreadCount: 2, totalPages: 1, page: 1, limit: 20,
    };
    await route.fulfill({ json: { success: true, data } });
  }
  await Promise.all(received.map(async response => (await response).finished()));
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(unreadTab(page, 3)).toBeVisible();
  await expect(bell(page)).toHaveText("3");
  await expect(page.getByRole("button", { name: /Thông báo mẫu 3/ })).toBeVisible();
});
