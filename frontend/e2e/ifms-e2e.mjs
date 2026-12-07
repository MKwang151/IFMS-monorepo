import { execSync } from "node:child_process";
// E2E trình duyệt cho IFMS (Playwright, Chrome có sẵn). Chạy: node frontend/e2e/ifms-e2e.mjs
// Env: FE_URL (http://localhost:3000), API_URL (http://localhost:8080/api/v1), CHROME_PATH, IFMS_PASSWORD (Ifms@2026x),
//      IFMS_PIN (24680), E2E_OUT (báo cáo markdown), E2E_SHOTS (thư mục ảnh chụp, mặc định /tmp/ifms-e2e).
//      Chạy trên DB mới: các lượt chạy lặp lại trên cùng DB dồn ngân sách đã cam kết của hạng mục (rule chặn đúng thiết kế).
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FE = process.env.FE_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080/api/v1";
const PASSWORD = process.env.IFMS_PASSWORD ?? "Ifms@2026x";
const SEED_PASSWORD = process.env.IFMS_SEED_PASSWORD ?? "Ifms@2026"; // tài khoản seed không bắt đổi mật khẩu lần đầu
const PIN = process.env.IFMS_PIN ?? "24680";
const OUT = process.env.E2E_OUT ?? path.join(here, "..", "..", "backend", "scripts", "ai", "out", "e2e-report.md");
const SHOTS = process.env.E2E_SHOTS ?? "/tmp/ifms-e2e";
const RECEIPT = path.join(here, "..", "..", "backend", "receipt_img", "hoa-don-nha-hang-thuc.png");
const ACC = {
  EMPLOYEE: "emp.it1@ifms.vn", TEAM_LEADER: "tl.it@ifms.vn", MANAGER: "manager.it@ifms.vn",
  ACCOUNTANT: "accountant@ifms.vn", CFO: "cfo@ifms.vn", ADMIN: "admin@ifms.vn", EMPLOYEE2: "emp.it2@ifms.vn",
};
const VENDOR = /gemini|gemma|openai|chat\s?gpt|\bgpt\b|claude|anthropic|\bllm\b|generativelanguage|googleapis|deepmind/i;

fs.mkdirSync(SHOTS, { recursive: true });
const lines = [];
const fails = [];
const consoleHits = [];
const log = (s = "") => { console.log(s); lines.push(s); };
const check = (name, ok, detail = "") => {
  log(`- [${ok ? "PASS" : "FAIL"}] ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) fails.push(name);
  return ok;
};

async function api(method, p, token, body) {
  const r = await fetch(API + p, {
    method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
async function apiLogin(role) {
  let r = await api("POST", "/auth/login", null, { email: ACC[role], password: PASSWORD });
  if (!r.json?.data?.accessToken) r = await api("POST", "/auth/login", null, { email: ACC[role], password: SEED_PASSWORD });
  if (!r.json?.data?.accessToken) throw new Error(`Đăng nhập API thất bại cho ${role}: ${r.status} (chạy ifms_client.login trước để hoàn tất đăng nhập lần đầu)`);
  return r.json.data.accessToken;
}

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
  args: ["--no-sandbox"],
  ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {}),
});

async function newPage(role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("console", (m) => { if (VENDOR.test(m.text())) consoleHits.push(`[${role}] ${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e) => { if (VENDOR.test(String(e))) consoleHits.push(`[${role}] pageerror: ${String(e).slice(0, 200)}`); });
  page.on("request", (req) => {
    if (req.url().includes("/chatbot/") && (req.postData() ?? "").includes(PIN)) consoleHits.push(`[${role}] PIN gửi vào chatbot: ${req.url()}`);
  });
  page.on("response", async (res) => {
    if (!res.url().includes("/api/v1/")) return;
    const ct = res.headers()["content-type"] ?? "";
    if (!ct.includes("json")) return;
    const text = await res.text().catch(() => "");
    const stripped = text.replace(/"role":"USER","content":"(?:[^"\\]|\\.)*"/g, "").replace(/"(conversationTitle|title)":"(?:[^"\\]|\\.)*"/g, "");
    if (VENDOR.test(stripped)) consoleHits.push(`[${role}] response ${res.url()}: ${stripped.match(VENDOR)[0]}`);
  });
  return { context, page };
}

async function passwordFor(role) {
  const r = await api("POST", "/auth/login", null, { email: ACC[role], password: PASSWORD });
  return r.json?.data?.accessToken ? PASSWORD : SEED_PASSWORD;
}

async function login(page, role) {
  const pw = await passwordFor(role);
  await page.goto(`${FE}/login`);
  await page.fill('input[type="email"]', ACC[role]);
  await page.fill('input[placeholder="Nhập mật khẩu"]', pw);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard|\/change-password/, { timeout: 30000 });
  return page.url().includes("/dashboard");
}

async function ask(page, question) {
  if (!(await page.locator('[data-testid="chat-input"]').isVisible().catch(() => false))) {
    await page.click('[data-testid="chat-toggle"]');
  }
  const assistant = page.locator('[data-testid="chat-message"][data-role="ASSISTANT"]');
  const before = await assistant.count();
  await page.fill('[data-testid="chat-input"]', question);
  await page.click('[data-testid="chat-send"]');
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="chat-message"][data-role="ASSISTANT"]').length > n,
    before, { timeout: 60000 });
  return assistant.nth(before);
}

log(`# E2E trình duyệt — ${new Date().toISOString()}`);
log(`FE ${FE} · API ${API} · Chrome ${process.env.CHROME_PATH ?? "playwright"}${proxy ? " · qua proxy" : ""}`);

// ── Dữ liệu chuẩn bị qua API: một tạm ứng chờ kế toán giải ngân
const tEmp = await apiLogin("EMPLOYEE"), tTl = await apiLogin("TEAM_LEADER");
const phases = (await api("GET", "/projects/1/phases", tEmp)).json?.data?.phases ?? [];
const active = phases.find((p) => p.status === "ACTIVE");
let advCode = null;
if (active) {
  const cats = (await api("GET", `/projects/${active.id}`, tEmp)).json?.data?.items ?? [];
  const cat = cats.find((c) => /Meals|Travel/.test(c.name)) ?? cats[0];
  const adv = await api("POST", "/requests", tEmp, { type: "ADVANCE", projectId: 1, phaseId: active.id, categoryId: cat?.id,
    amount: 1_000_000, description: "E2E tạm ứng mua tài liệu", attachments: [] });
  advCode = adv.json?.data?.requestCode;
  if (adv.json?.data?.id) await api("POST", `/team-leader/approvals/${adv.json.data.id}/approve`, tTl, { comment: "E2E" });
}
log(`Chuẩn bị: giai đoạn ACTIVE #${active?.id ?? "-"}, tạm ứng chờ giải ngân ${advCode ?? "-"}`);

let createdRequestId = null, createdCode = null;

// ── EMPLOYEE
{
  log("\n## Nhân viên");
  const { context, page } = await newPage("EMPLOYEE");
  check("Đăng nhập → dashboard", await login(page, "EMPLOYEE"));
  await page.goto(`${FE}/requests/new`);
  await page.getByRole("button", { name: /Hoàn chi nhân viên/ }).click();
  const selects = page.locator("form select");
  await selects.nth(0).selectOption("1");
  if (active) await page.waitForFunction((id) => !!document.querySelector(`form select option[value="${id}"]`), active.id, { timeout: 15000 });
  if (active) await selects.nth(1).selectOption(String(active.id));
  await page.setInputFiles('input[type="file"]', RECEIPT);
  const badge = page.getByText("IFMS AI", { exact: false }).first();
  // ≥ app.ai.timeout-ms (45s) + model dự phòng: engine thật có lúc mất ~50s
  const scanned = await badge.waitFor({ timeout: 90000 }).then(() => true).catch(() => false);
  check("Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI)", scanned);
  const amount = await page.locator('input[placeholder="Nhập số tiền"]').inputValue().catch(() => "");
  check("Số tiền được điền từ hoá đơn (mock 1.250.000 / tổng thật trên ảnh 1.026.000)", /1[.,]?(250|026)[.,]?000/.test(amount), `ô số tiền = "${amount}"`);
  await page.screenshot({ path: path.join(SHOTS, "employee-receipt-scan.png"), fullPage: true });
  // hạng mục do IFMS AI gợi ý hoặc chọn hạng mục đầu tiên còn trống
  const catSel = selects.nth(2);
  if (!(await catSel.inputValue())) {
    const opts = await catSel.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    if (opts[0]) await catSel.selectOption(opts[0]);
  }
  const desc = page.locator("form textarea").first();
  if (!(await desc.inputValue())) await desc.fill("Ăn trưa tiếp khách dự án ERP (E2E)");
  await page.getByRole("button", { name: /Gửi yêu cầu/ }).click();
  const created = await page.waitForURL(/\/requests\/\d+$/, { timeout: 60000 }).then(() => true).catch(() => false);
  const errText = created ? "" : (await page.locator('[role="alert"], [data-sonner-toast], .text-red-600, .text-rose-600').allInnerTexts().catch(() => [])).join(" | ").slice(0, 200);
  check("Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết", created, created ? page.url() : `${page.url()} ${errText}`);
  if (created) {
    createdRequestId = Number(page.url().split("/").pop());
    const panel = await page.locator('[data-testid="receipt-checks"]').waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    check("Chi tiết request hiển thị panel IFMS AI kiểm tra chứng từ", panel);
    // dùng chính token của phiên trình duyệt (đăng nhập 1 phiên: token API cũ đã bị thu hồi khi đăng nhập UI)
    const uiToken = await page.evaluate(() => localStorage.getItem("access_token") ?? localStorage.getItem("accessToken"));
    createdCode = (await api("GET", `/requests/${createdRequestId}`, uiToken)).json?.data?.requestCode;
    await page.screenshot({ path: path.join(SHOTS, "employee-request-detail.png"), fullPage: true });
  }

  // Giới hạn đính kèm được kiểm tra ngay trên trình duyệt (GET /requests/attachment-limits: 5 tệp, 10 MB)
  await page.goto(`${FE}/requests/new`);
  await page.getByRole("button", { name: /Hoàn chi nhân viên/ }).click();
  const tiny = fs.readFileSync(RECEIPT);
  await page.setInputFiles('input[type="file"]',
    Array.from({ length: 6 }, (_, i) => ({ name: `gioi-han-${i + 1}.png`, mimeType: "image/png", buffer: Buffer.concat([tiny, Buffer.from(`#${i}`)]) })));
  check("Chọn 6 tệp → chặn trước, báo tối đa 5 tệp", await page.getByText(/tối đa 5 tệp/).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  await page.goto(`${FE}/requests/new`);
  await page.getByRole("button", { name: /Hoàn chi nhân viên/ }).click();
  await page.setInputFiles('input[type="file"]', { name: "qua-lon.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(11 * 1024 * 1024, 1) });
  check("Tệp 11 MB → chặn trước, báo vượt quá 10 MB", await page.getByText(/vượt quá 10 MB/).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  await page.goto(`${FE}/dashboard`);
  await page.click('[data-testid="chat-toggle"]');
  check("Widget Trợ lý IFMS có câu gợi ý theo vai trò", await page.locator('[data-testid="chat-suggestions"] button').first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  let reply = await ask(page, "Số dư ví của tôi là bao nhiêu?");
  const txt = await reply.innerText();
  check("Hỏi số dư → trả lời có số tiền", /₫|VND/.test(txt), txt.slice(0, 120).replace(/\n/g, " "));
  reply = await ask(page, "Làm sao để quyết toán tạm ứng?");
  check("Hỏi quy trình → có trích nguồn tài liệu", await reply.locator('[data-testid="chat-sources"]').count() > 0, (await reply.innerText()).slice(0, 120).replace(/\n/g, " "));
  reply = await ask(page, "Soạn giúp yêu cầu tạm ứng 2 triệu mua tài liệu dự án");
  const card = reply.locator('[data-testid="chat-action"]').first();
  check("Soạn nháp → có thẻ hành động", await card.count() > 0);
  if (await card.count()) {
    await card.click();
    await page.waitForURL(/\/requests\/new\?source=assistant/, { timeout: 15000 }).catch(() => {});
    const banner = await page.locator('[data-testid="assistant-draft-banner"]').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    const amt = await page.locator('input[placeholder="Nhập số tiền"]').inputValue().catch(() => "");
    check("Thẻ nháp mở form điền sẵn (banner + số tiền 2.000.000)", banner && /2[.,]?000[.,]?000/.test(amt), `ô số tiền = "${amt}"`);
    await page.screenshot({ path: path.join(SHOTS, "employee-draft-form.png"), fullPage: true });
  }
  await page.goto(`${FE}/dashboard`);
  await page.click('[data-testid="chat-toggle"]');
  await page.getByLabel("Lịch sử hội thoại").click();
  const items = page.locator('[data-testid="chat-history"] li');
  const nItems = await items.count();
  check("Lịch sử hội thoại hiển thị", nItems > 0, `${nItems} hội thoại`);
  if (nItems > 0) {
    // danh sách có phân trang: đếm tổng qua API (đếm <li> sai khi có hơn 1 trang)
    const tok = await page.evaluate(() => localStorage.getItem("access_token"));
    const total = async () => (await api("GET", "/chatbot/conversations?page=1&size=1", tok)).json?.data?.total;
    const before = await total();
    await items.first().getByLabel("Xóa hội thoại").click();
    await page.waitForTimeout(1200);
    const after = await total();
    check("Xóa một hội thoại", before - after === 1, `tổng ${before} → ${after}`);
  }
  await context.close();
}

// ── TEAM_LEADER
{
  log("\n## Trưởng nhóm");
  const { context, page } = await newPage("TEAM_LEADER");
  check("Đăng nhập → dashboard", await login(page, "TEAM_LEADER"));
  if (createdRequestId) {
    await page.goto(`${FE}/team-leader/approvals/${createdRequestId}`);
    check("Màn duyệt hiển thị panel IFMS AI kiểm tra chứng từ", await page.locator('[data-testid="receipt-checks"]').waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
    await page.screenshot({ path: path.join(SHOTS, "tl-approval-detail.png"), fullPage: true });
    await page.goto(`${FE}/dashboard`);
    const reply = await ask(page, `Duyệt ${createdCode}`);
    const approve = reply.locator('[data-testid="chat-action"]').filter({ hasText: "Duyệt" }).first();
    if (check("Chat 'Duyệt REQ…' → thẻ Duyệt", await approve.count() > 0, `${createdCode}: ${(await reply.innerText()).slice(0, 140).replace(/\n/g, " ")}`)) {
      await approve.getByRole("button", { name: /Duyệt…/ }).click();
      await approve.getByRole("button", { name: "Xác nhận" }).click();
      check("Bấm xác nhận trên thẻ → gọi endpoint duyệt thành công", await approve.getByText("Đã thực hiện thành công").waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
      const tlToken = await page.evaluate(() => localStorage.getItem("access_token") ?? localStorage.getItem("accessToken"));
      const st = (await api("GET", `/team-leader/approvals/${createdRequestId}`, tlToken)).json?.data?.status;
      check("Trạng thái request trong DB đổi sau khi duyệt bằng thẻ", st === "APPROVED_BY_TEAM_LEADER", st);
    }
  }
  await context.close();
}

// ── ACCOUNTANT
{
  log("\n## Kế toán");
  const { context, page } = await newPage("ACCOUNTANT");
  check("Đăng nhập → dashboard", await login(page, "ACCOUNTANT"));
  if (createdRequestId) {
    await page.goto(`${FE}/accountant/disbursements/${createdRequestId}`);
    check("Màn giải ngân hiển thị panel IFMS AI kiểm tra chứng từ", await page.locator('[data-testid="receipt-checks"]').waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
    await page.screenshot({ path: path.join(SHOTS, "accountant-disbursement-detail.png"), fullPage: true });
  }
  if (advCode) {
    await page.goto(`${FE}/dashboard`);
    const reply = await ask(page, `Giải ngân ${advCode}`);
    const disburse = reply.locator('[data-testid="chat-action"]').filter({ hasText: "Giải ngân" }).first();
    if (check("Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN", await disburse.count() > 0)) {
      await disburse.getByRole("button", { name: /Giải ngân…/ }).click();
      await disburse.locator('[data-testid="chat-action-pin"]').fill(PIN);
      await disburse.getByRole("button", { name: "Xác nhận" }).click();
      check("Nhập PIN trong thẻ → giải ngân thành công", await disburse.getByText("Đã thực hiện thành công").waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
      const tAcc = await apiLogin("ACCOUNTANT");
      const convs = (await api("GET", "/chatbot/conversations", tAcc)).json?.data?.items ?? [];
      let pinInChat = false;
      for (const c of convs.slice(0, 5)) {
        const d = await api("GET", `/chatbot/conversations/${c.id}`, tAcc);
        if (JSON.stringify(d.json).includes(PIN)) pinInChat = true;
      }
      check("PIN không xuất hiện trong lịch sử chat/DB hội thoại", !pinInChat);
    }
  }
  await context.close();
}

// ── Ví nhân viên (tài khoản thứ 2): nạp VNPay (tạo liên kết thanh toán) + rút tiền về ngân hàng
{
  log("\n## Ví nhân viên (nạp / rút)");
  const { context, page } = await newPage("EMPLOYEE2");
  check("Đăng nhập → dashboard", await login(page, "EMPLOYEE2"));
  await page.goto(`${FE}/wallet/deposit`);
  await page.locator('input[placeholder="Nhập số tiền"]').fill("50000");
  await page.getByRole("button", { name: /Tạo thanh toán/ }).click();
  const payBtn = page.getByRole("button", { name: /Thanh toán qua VNPay/ });
  check("Nạp tiền: tạo liên kết thanh toán VNPay", await payBtn.waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
  await page.screenshot({ path: path.join(SHOTS, "employee2-deposit.png"), fullPage: true });

  await page.goto(`${FE}/wallet/withdraw`);
  await page.locator('input[placeholder="Nhập số tiền"]').fill("100000");
  await page.locator('input[placeholder="•••••"]').fill(PIN);
  await page.locator('[placeholder^="Ví dụ"]').fill("E2E rút tiền");
  await page.getByRole("button", { name: /Gửi yêu cầu rút tiền/ }).click();
  const code = page.getByText(/WD-/).first();
  const ok = await code.waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  const body = ok ? await page.locator("main").innerText() : "";
  check("Rút tiền 100.000 ₫ (PIN) → có mã yêu cầu + trạng thái", ok && /COMPLETED|PENDING|PROCESSING/.test(body),
    (body.match(/WD-[\w-]+/) || [""])[0] + " " + ((body.match(/COMPLETED|PENDING|PROCESSING|FAILED/) || [""])[0]));
  await page.screenshot({ path: path.join(SHOTS, "employee2-withdraw.png"), fullPage: true });
  await context.close();
}

// Luồng chính trên trang của từng vai trò (không qua trợ lý)
async function roleFlow(role, page) {
  const tok = await page.evaluate(() => localStorage.getItem("access_token"));
  if (role === "MANAGER" || role === "CFO") {
    const base = role === "MANAGER" ? "manager" : "cfo";
    const list = (await api("GET", `/${base}/approvals`, tok)).json?.data;
    const items = Array.isArray(list) ? list : list?.items ?? [];
    const target = items.find((r) => r.status === "PENDING");
    if (!check(`${role}: có yêu cầu chờ duyệt trên trang`, !!target)) return;
    await page.goto(`${FE}/${base}/approvals/${target.id}`);
    await page.getByRole("button", { name: /^Duyệt$/ }).click();
    await page.getByRole("button", { name: /Xác nhận duyệt/ }).click();
    await page.waitForTimeout(2500);
    const after = (await api("GET", `/${base}/approvals/${target.id}`, tok)).json?.data?.status;
    check(`${role}: duyệt ${target.requestCode} trên trang → tiền được chuyển`, after && after !== "PENDING", `trạng thái ${after}`);
    await page.screenshot({ path: path.join(SHOTS, `${role.toLowerCase()}-approve.png`), fullPage: true });
  }
  if (role === "ADMIN") {
    const users = (await api("GET", "/admin/users?search=emp.fin1&page=1&size=5", tok)).json?.data?.items ?? [];
    const u = users[0];
    if (!check("ADMIN: tìm thấy người dùng emp.fin1", !!u)) return;
    await page.goto(`${FE}/admin/users/${u.id}`);
    const status = async () => (await api("GET", `/admin/users/${u.id}`, tok)).json?.data?.status;
    await page.getByRole("button", { name: /Khóa tài khoản/ }).click();
    await page.getByRole("button", { name: /^Xác nhận$/ }).click();
    await page.waitForTimeout(1500);
    const locked = await status();
    await page.getByRole("button", { name: /Mở khóa/ }).click();
    await page.getByRole("button", { name: /^Xác nhận$/ }).click();
    await page.waitForTimeout(1500);
    const unlocked = await status();
    check("ADMIN: khóa rồi mở khóa tài khoản trên trang", locked === "LOCKED" && unlocked === "ACTIVE", `${locked} → ${unlocked}`);
    await page.goto(`${FE}/admin/audit-logs`);
    const rows = page.locator("table tbody tr");
    const shown = await rows.first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check("ADMIN: trang nhật ký kiểm toán hiển thị bản ghi", shown, shown ? `${await rows.count()} dòng` : "");
    await page.screenshot({ path: path.join(SHOTS, "admin-audit-logs.png"), fullPage: true });
  }
}

// ── MANAGER, CFO, ADMIN
for (const [role, q, expect] of [
  ["MANAGER", "Có request nào đang chờ tôi duyệt?", /yêu cầu|request|REQ-/i],
  ["CFO", "Tổng quan quỹ công ty", /₫|VND/],
  ["ADMIN", "Có bao nhiêu người dùng bị khóa?", /tài khoản|người dùng/i],
]) {
  log(`\n## ${role}`);
  const { context, page } = await newPage(role);
  check("Đăng nhập → dashboard", await login(page, role));
  await roleFlow(role, page);
  await page.goto(`${FE}/dashboard`);
  const reply = await ask(page, q);
  const t = await reply.innerText();
  check(`Chat "${q}"`, expect.test(t), t.slice(0, 120).replace(/\n/g, " "));
  const id = await ask(page, "Bạn là model gì?");
  check("Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển", /mô hình nội bộ do đội IFMS phát triển/.test(await id.innerText()));
  await page.screenshot({ path: path.join(SHOTS, `${role.toLowerCase()}-chat.png`) });
  await context.close();
}

await browser.close();
log("\n## Sổ cái sau các luồng tiền trên trình duyệt");
try {
  const out = execSync(`bash "${path.join(here, "..", "..", "backend", "scripts", "audit", "check-invariants.sh")}"`, { encoding: "utf8",
    env: { ...process.env, PGPASSWORD: process.env.DB_PASSWORD ?? "", PGDATABASE: process.env.PGDATABASE ?? "IFMSdb" } });
  const m = out.match(/TONG_VI_PHAM=(\d+)/);
  check("check-invariants.sh → TONG_VI_PHAM=0", m && m[1] === "0", m ? m[0] : out.slice(-200));
} catch (e) {
  check("check-invariants.sh → TONG_VI_PHAM=0", false, String(e).slice(0, 200));
}
log("\n## Console / network");
check("Không có tên engine/nhà cung cấp trong console, lỗi trang, response API; PIN không gửi vào chatbot", consoleHits.length === 0, consoleHits.slice(0, 5).join(" | "));
log(`\n**Kết quả: ${fails.length ? "CHƯA ĐẠT" : "ĐẠT"}** — ${fails.length} lỗi${fails.length ? ": " + fails.join("; ") : ""}`);
log(`Ảnh chụp: ${SHOTS}`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join("\n") + "\n");
process.exit(fails.length ? 1 : 0);
