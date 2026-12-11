import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { apiClient, downloadFile, getAccessToken, getRefreshToken, startSession } from "../../lib/api-client.ts";

const stored = new Map();
let redirects, downloads;
const ok = (data) => Response.json({ success: true, data });

beforeEach(() => {
  stored.clear();
  redirects = [];
  downloads = [];
  globalThis.localStorage = {
    getItem: (k) => stored.get(k) ?? null,
    setItem: (k, v) => stored.set(k, v),
    removeItem: (k) => stored.delete(k),
  };
  globalThis.window = { location: { pathname: "/profile", replace: (path) => redirects.push(path) } };
  globalThis.document = {
    cookie: "", body: { appendChild() {} },
    createElement: () => ({ click() { downloads.push(this.download); }, remove() {} }),
  };
  startSession("old", "valid");
});

test("a network or temporary server error leaves both tokens and the current form available", async () => {
  for (const failure of [
    () => { throw new TypeError("offline"); },
    () => new Response("", { status: 503 }),
    () => new Response("<html>", { status: 502 }),
    () => ok({}),
  ]) {
    globalThis.fetch = async (url) => url.endsWith("refresh-token") ? failure() : new Response("", { status: 401 });
    await assert.rejects(apiClient("/api/v1/profile"));
    assert.equal(getRefreshToken(), "valid");
    assert.equal(getAccessToken(), "old");
    assert.deepEqual(redirects, []);
  }
  globalThis.fetch = async (url, options) => {
    if (url.endsWith("refresh-token")) return ok({ accessToken: "new", refreshToken: "new-refresh" });
    return options.headers.get("Authorization") === "Bearer new" ? ok("saved") : new Response("", { status: 401 });
  };
  assert.equal((await apiClient("/api/v1/profile")).data, "saved");
});

test("simultaneous JSON and binary requests share refresh and replay each request exactly once", async () => {
  let refreshCount = 0;
  const calls = [];
  let ready;
  const refreshed = new Promise((resolve) => { ready = resolve; });
  globalThis.fetch = async (url, options) => {
    if (url.endsWith("refresh-token")) {
      refreshCount++;
      await refreshed;
      return ok({ accessToken: "new", refreshToken: "next" });
    }
    const auth = options.headers.get("Authorization");
    calls.push([url, auth]);
    if (auth === "Bearer old") return new Response("", { status: 401 });
    return url === "/xlsx" ? new Response("workbook") : ok("ready");
  };
  const jobs = [apiClient("/profile"), downloadFile("/xlsx", "file.xlsx")];
  await new Promise((resolve) => setImmediate(resolve));
  ready();
  await Promise.all(jobs);
  assert.equal(refreshCount, 1);
  for (const path of ["/profile", "/xlsx"]) {
    assert.deepEqual(calls.filter(([url]) => url === path).map(([, auth]) => auth), ["Bearer old", "Bearer new"]);
  }
  assert.deepEqual(downloads, ["file.xlsx"]);
});

test("only a definitively invalid refresh ends the current session", async () => {
  globalThis.fetch = async () => new Response("", { status: 401 });
  await assert.rejects(apiClient("/profile"), { status: 401 });
  assert.equal(getAccessToken(), null);
  assert.equal(getRefreshToken(), null);
  assert.deepEqual(redirects, ["/login"]);
});

test("a late response from an earlier login cannot clear or overwrite the replacement session", async () => {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async (url) => {
    if (url.endsWith("refresh-token")) await wait;
    return new Response("", { status: 401 });
  };
  const old = apiClient("/profile");
  await new Promise((resolve) => setImmediate(resolve));
  startSession("another-user", "another-refresh");
  release();
  await assert.rejects(old, { status: 409 });
  assert.equal(getAccessToken(), "another-user");
  assert.deepEqual(redirects, []);
});

test("only an explicit maintenance response redirects the ordinary UI", async () => {
  globalThis.fetch = async () => new Response("", { status: 503 });
  await assert.rejects(apiClient("/profile"), { status: 503 });
  assert.deepEqual(redirects, []);
  globalThis.fetch = async () => new Response("", { status: 503, headers: { "X-IFMS-Maintenance": "true" } });
  await assert.rejects(downloadFile("/xlsx", "file.xlsx"), { status: 503 });
  assert.deepEqual(redirects, ["/maintenance"]);
  window.location.pathname = "/admin/settings";
  await assert.rejects(apiClient("/notifications"), { status: 503 });
  assert.deepEqual(redirects, ["/maintenance"]);
});
