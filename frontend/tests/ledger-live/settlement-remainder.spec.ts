import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Requires the isolated local IFMS role fixtures");

type Session = { accessToken: string; refreshToken: string; user: { id: number; email: string } };
type Fixtures = Record<"EMPLOYEE" | "TEAM_LEADER" | "ACCOUNTANT" | "MANAGER" | "OCR", Session>;
type Claim = { id: number; requestCode: string; type: string; amount: number; approvedAmount?: number;
  requesterId: number; status: string; description: string; advanceBalanceId: number; advanceRemainingAmount: number;
  attachments: { fileId: number }[] };
type Balance = { id: number; requestCode: string; originalAmount: number; remainingAmount: number };
type Project = { availableBudget: number; totalSpent: number; reservedForRequests: number };

function send(actor: Session, path: string, method: string, body?: object) {
  return fetch("http://127.0.0.1:8080/api/v1" + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + actor.accessToken },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function api<T>(actor: Session, path: string, method = "GET", body?: object): Promise<T> {
  const response = await send(actor, path, method, body);
  const result = await response.json();
  expect(response.ok, method + " " + path + " " + result.message).toBeTruthy();
  return result.data;
}

async function rejected(actor: Session, path: string, method: string, body: object, message: RegExp) {
  const res = await send(actor, path, method, body);
  const result = await res.json();
  expect(res.status, method + " " + path).toBe(400);
  expect(result.message).toMatch(message);
}

async function signIn(page: Page, baseURL: string, actor: Session) {
  expect(actor.user.email).toMatch(/@integration\.invalid$/);
  await page.context().addCookies([{ name: "access_token", value: actor.accessToken, url: baseURL }]);
  await page.addInitScript(account => {
    localStorage.setItem("access_token", account.accessToken);
    localStorage.setItem("refresh_token", account.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(account.user));
  }, actor);
}

function submitted(page: Page, path: string, method: string) {
  return page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1" + path && response.request().method() === method);
}

for (const remainder of [600, 600.50]) {
  test("Employee settles the exact " + remainder + " remainder through create and edit, Team Leader approval and Accountant posting",
    async ({ page, browser, baseURL }, info) => checkSettlement(page, browser, baseURL!, remainder, info));
}

async function checkSettlement(page: Page, browser: Browser, baseURL: string, remainder: number, info: TestInfo) {
  const issued = 1000 + remainder;
  const fractional = !Number.isInteger(remainder);
  const displayed = remainder.toLocaleString("vi-VN");
  const typed = remainder.toLocaleString("vi-VN", { minimumFractionDigits: fractional ? 2 : 0 });
  const incorrectAmounts = fractional ? [600.49, 600.51] : [599, 601];
  const { EMPLOYEE: owner, TEAM_LEADER: leader, ACCOUNTANT: accountant, MANAGER: manager, OCR: alternate } =
    JSON.parse(readFileSync(authFile!, "utf8")) as Fixtures;
  const pin = process.env.IFMS_LIVE_FIXTURE_PIN;
  if (!pin) throw new Error("Set the isolated accountant fixture PIN");
  const suffix = /^employee\.([^.@]+)@integration\.invalid$/.exec(owner.user.email)?.[1];
  if (!suffix) throw new Error("Missing the assigned integration employee");
  const projects = await api<{ id: number; projectCode: string }[]>(owner, "/projects?status=ACTIVE");
  const source = projects.find(p => p.projectCode.toUpperCase() === "IT" + suffix.toUpperCase());
  if (!source) throw new Error("Missing the assigned integration project");
  const { currentPhaseId: phaseId } = await api<{ currentPhaseId: number }>(owner, "/projects/" + source.id + "/phases?status=ACTIVE");
  const { items } = await api<{ items: { id: number }[] }>(owner, "/projects/" + phaseId);
  const dimensions = { projectId: source.id, phaseId, categoryId: items[0].id };
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  const unique = randomUUID();
  const wallet = async () => (await api<{ balance: number }>(owner, "/wallet")).balance;
  const project = () => api<Project>(manager, "/manager/projects/" + source.id);
  const balances = () => api<Balance[]>(owner, "/requests/my-advance-balances");
  const beforeWallet = await wallet();
  const beforeProject = await project();

  const advanceBody = { type: "ADVANCE", description: "Tạm ứng công tác " + unique, ...dimensions };
  await rejected(owner, "/requests", "POST", { ...advanceBody, amount: 999 }, /1[., ]?000/);
  const advance = await api<Claim>(owner, "/requests", "POST", { ...advanceBody, amount: issued });
  await api(leader, "/team-leader/approvals/" + advance.id + "/approve", "POST", { comment: "Cấp tạm ứng đi công tác" });
  await api(accountant, "/accountant/disbursements/" + advance.id + "/disburse", "POST", { pin, note: "Cấp tiền công tác", documents: [] });
  const balance = (await balances()).find(b => b.requestCode === advance.requestCode);
  if (!balance) throw new Error("Issued advance missing from the owner's balances");
  expect(balance).toMatchObject({ originalAmount: issued, remainingAmount: issued });
  expect(await wallet()).toBe(beforeWallet + issued);
  const url = "https://integration.invalid/" + unique + ".pdf";
  const attachment = { fileName: "receipt.pdf", fileType: "application/pdf", cloudinaryPublicId: "uat/" + unique, url, size: 100 };
  const reimburse = { type: "REIMBURSE", advanceBalanceId: balance.id, ...dimensions, description: "Quyết toán công tác " + unique, attachments: [attachment] };
  const remainderMessage = /toàn bộ|số dư|số .*còn lại/i;
  await rejected(owner, "/requests", "POST", { ...reimburse, amount: remainder }, remainderMessage);
  const returned = await api<{ advanceBalanceId: number; returnedAmount: number; remainingAmount: number }>(
    owner, "/requests/my-advance-balances/" + balance.id + "/return", "POST", {
      amount: 1000, idempotencyKey: unique, note: "Hoàn phần tạm ứng chưa sử dụng",
    });
  expect(returned).toMatchObject({ advanceBalanceId: balance.id, returnedAmount: 1000, remainingAmount: remainder });
  expect((await balances()).find(b => b.id === balance.id)?.remainingAmount).toBe(remainder);
  expect(await wallet()).toBe(beforeWallet + remainder);
  for (const amount of incorrectAmounts) await rejected(owner, "/requests", "POST", { ...reimburse, amount }, remainderMessage);

  expect(alternate.user.email).toMatch(/@integration.invalid$/);
  expect(alternate.user.id).not.toBe(owner.user.id);
  await rejected(alternate, "/requests", "POST", { ...reimburse, amount: remainder }, /nhân viên|sở hữu|không thuộc|belong/i);
  expect((await api<Balance[]>(alternate, "/requests/my-advance-balances")).map(b => b.id)).not.toContain(balance.id);

  await signIn(page, baseURL, owner);
  // Only the external receipt storage is simulated. IFMS signs the upload, persists metadata and posts the claim.
  await page.route("https://api.cloudinary.com/v1_1/*/auto/upload", route => route.fulfill({
    headers: { "Access-Control-Allow-Origin": new URL(baseURL).origin },
    json: { public_id: attachment.cloudinaryPublicId, secure_url: url, resource_type: "raw", format: "pdf" },
  }));
  await page.goto("/requests/new");
  await page.getByRole("button", { name: /^Quyết toán tạm ứng/ }).click();
  const sourceSelector = page.locator("select").filter({ has: page.locator("option", { hasText: advance.requestCode }) });
  await sourceSelector.selectOption(String(balance.id));
  await expect.poll(() => page.locator("form select:disabled").evaluateAll(nodes => nodes.map(n => (n as HTMLSelectElement).value)))
    .toEqual(expect.arrayContaining(Object.values(dimensions).map(String)));
  if (fractional) {
    await page.getByRole("button", { name: /^Dùng toàn bộ số dư/ }).click();
    await expect(page.getByRole("textbox", { name: "Số tiền", exact: true })).toHaveValue(new RegExp(displayed));
  } else {
    await page.getByPlaceholder("Nhập số tiền").fill(typed);
  }
  await page.locator("form input[type=date]").fill(date);
  await page.getByPlaceholder("Ví dụ: Tạm ứng công tác tháng 4").fill("Quyết toán phần còn lại");
  await page.getByPlaceholder("Mô tả nội dung chi tiêu...").fill("Toàn bộ chi phí còn lại của chuyến công tác.");
  await page.locator("form input[type=file]").setInputFiles({
    name: attachment.fileName, mimeType: attachment.fileType, buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  const creation = submitted(page, "/requests", "POST");
  await page.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
  const response = await creation;
  expect(response.ok(), await response.text()).toBeTruthy();
  const receipt: Claim = (await response.json()).data;
  expect(receipt).toMatchObject({ ...dimensions, requesterId: owner.user.id, type: "REIMBURSE", amount: remainder,
    status: "PENDING", advanceBalanceId: balance.id, advanceRemainingAmount: remainder });
  expect(receipt.attachments).toHaveLength(1);
  const receiptPath = "/requests/" + receipt.id;
  await expect(page).toHaveURL(new RegExp(receiptPath + "$"));
  for (const amount of incorrectAmounts) await rejected(owner, receiptPath, "PUT", { amount }, remainderMessage);
  const editedDescription = "Chứng từ đã đối chiếu, quyết toán toàn bộ phần còn lại.";
  await page.getByRole("button", { name: "Chỉnh sửa", exact: true }).click();
  const edit = page.locator("form").filter({ has: page.getByRole("button", { name: "Lưu thay đổi" }) });
  if (fractional) {
    await expect(edit.getByLabel("Số tiền", { exact: true })).toHaveValue(new RegExp(displayed));
    await edit.getByLabel("Số tiền", { exact: true }).fill("600,49");
    await edit.getByRole("button", { name: /^Dùng toàn bộ số dư/ }).click();
  } else {
    await edit.getByLabel("Số tiền", { exact: true }).fill(typed);
  }
  await edit.locator("textarea").fill(editedDescription);
  const saving = submitted(page, receiptPath, "PUT");
  await edit.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  expect((await saving).status()).toBe(200);
  await page.reload();
  await expect(page.getByText(editedDescription, { exact: false }).first()).toBeVisible();
  expect(await api<Claim>(owner, receiptPath)).toMatchObject({ amount: remainder, status: "PENDING", advanceBalanceId: balance.id,
    description: expect.stringContaining(editedDescription) });

  const leaderPage = await browser.newPage({ baseURL });
  try {
    await signIn(leaderPage, baseURL, leader);
    const path = "/team-leader/approvals/" + receipt.id;
    await leaderPage.goto(path);
    await expect(leaderPage.getByText(editedDescription, { exact: false }).first()).toBeVisible();
    await leaderPage.getByRole("button", { name: "Duyệt", exact: true }).click();
    const approvalAmount = leaderPage.locator(fractional ? "input[inputmode=decimal]:visible" : "input[inputmode=numeric]:visible");
    await expect(approvalAmount).toHaveValue(displayed);
    await approvalAmount.fill(typed);
    await leaderPage.locator("textarea:visible").fill("Duyệt quyết toán đủ " + typed + " đồng.");
    const approval = submitted(leaderPage, path + "/approve", "POST");
    await leaderPage.getByRole("button", { name: "Xác nhận duyệt", exact: true }).click();
    expect((await approval).status()).toBe(200);
  } finally {
    await leaderPage.close();
  }
  expect(await api<Claim>(owner, receiptPath)).toMatchObject({ amount: remainder, approvedAmount: remainder, status: "APPROVED_BY_TEAM_LEADER" });
  const accountantPage = await browser.newPage({ baseURL });
  try {
    await signIn(accountantPage, baseURL, accountant);
    const path = "/accountant/disbursements/" + receipt.id;
    await accountantPage.goto(path);
    await expect(accountantPage.getByRole("heading", { name: receipt.requestCode, exact: true })).toBeVisible();
    await accountantPage.getByLabel("Mã nhà cung cấp / MST", { exact: true }).fill("UAT");
    await accountantPage.getByLabel("Số chứng từ", { exact: true }).fill("QT-" + unique);
    await accountantPage.getByLabel("Ngày chứng từ", { exact: true }).fill(date);
    await accountantPage.getByLabel(/Tổng tiền chứng từ/).fill(typed);
    await accountantPage.getByLabel(/Số tiền dùng cho yêu cầu này/).fill(typed);
    await accountantPage.getByPlaceholder("•••••").fill(pin);
    const confirm = accountantPage.getByRole("button", { name: /^Ghi nhận quyết toán/ });
    await expect(confirm).toContainText(displayed);
    const posting = submitted(accountantPage, path + "/disburse", "POST");
    await confirm.click();
    const response = await posting;
    expect(response.status()).toBe(200);
    expect((await response.json()).data).toMatchObject({ id: receipt.id, requestCode: receipt.requestCode, status: "PAID", amount: remainder });
    expect(response.request().postDataJSON().documents).toEqual([{ fileId: receipt.attachments[0].fileId,
      issuerCode: "UAT", documentNumber: "QT-" + unique, documentDate: date, totalAmount: remainder, allocatedAmount: remainder }]);
  } finally {
    await accountantPage.close();
  }
  const settled = await api<Claim>(owner, receiptPath);
  expect(settled).toMatchObject({ amount: remainder, approvedAmount: remainder, status: "PAID", advanceBalanceId: balance.id, advanceRemainingAmount: 0 });
  expect((await balances()).map(b => b.id)).not.toContain(balance.id);
  expect(await wallet()).toBe(beforeWallet + remainder);
  expect(await project()).toMatchObject({ availableBudget: beforeProject.availableBudget - remainder, totalSpent: beforeProject.totalSpent + remainder,
    reservedForRequests: beforeProject.reservedForRequests });
  const journal = await api<{ items: { id: number; journalCode: string; eventType: string; totalAmount: number; requestId: number; advanceBalanceId: number }[] }>(
    accountant, "/accountant/ledger/journals?requestId=" + receipt.id);
  expect(journal.items).toEqual([expect.objectContaining({ requestId: receipt.id, advanceBalanceId: balance.id,
    eventType: "REIMBURSE_SETTLED", totalAmount: remainder })]);
  await info.attach("settlement-remainder.json", { contentType: "application/json", body: JSON.stringify({
    advanceId: advance.id, advanceCode: advance.requestCode, settlementId: receipt.id, settlementCode: receipt.requestCode,
    advanceBalanceId: balance.id, ...dimensions, journalId: journal.items[0].id, journalCode: journal.items[0].journalCode,
    issued: balance.originalAmount, returned: returned.returnedAmount, beforeSettlement: returned.remainingAmount,
    settled: journal.items[0].totalAmount, remaining: settled.advanceRemainingAmount, status: settled.status,
    walletBeforeSettlement: beforeWallet + remainder, walletAfterSettlement: await wallet(),
  }) });
}
