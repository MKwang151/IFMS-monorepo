import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { formatCurrency } from "../../lib/format";

const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Requires the isolated local IFMS role fixtures");
type Role = "CFO" | "MANAGER" | "TEAM_LEADER" | "ACCOUNTANT" | "EMPLOYEE";
type Session = { accessToken: string; refreshToken: string; user: { id: number; email: string } };
type Claim = { id: number; requestCode: string; amount: number; approvedAmount?: number; status: string;
  rejectReason?: string; timeline: { action: string; comment?: string }[] };
type Project = { id: number; availableBudget: number; reservedForRequests: number; totalSpent: number; commitmentAvailable: number };
type Journal = { id: number; journalCode: string; requestId: number; eventType: string; totalAmount: number };

function session(role: Role): Session {
  return JSON.parse(readFileSync(authFile!, "utf8"))[role];
}

async function api<T>(role: Role, path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch("http://127.0.0.1:8080/api/v1" + path, { method,
    headers: { Authorization: "Bearer " + session(role).accessToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  expect(response.ok, `${role} ${path}: ${result.message}`).toBe(true);
  return result.data;
}

async function browserFor(browser: Browser, baseURL: string, role: Role) {
  const account = session(role);
  expect(account.user.email).toMatch(/@integration\.invalid$/);
  const page = await browser.newPage({ baseURL });
  await page.context().addCookies([{ name: "access_token", value: account.accessToken, url: baseURL }]);
  await page.addInitScript(identity => {
    localStorage.setItem("access_token", identity.accessToken);
    localStorage.setItem("refresh_token", identity.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(identity.user));
  }, account);
  return page;
}

const projectDetail = (id: number) => api<Project>("MANAGER", `/manager/projects/${id}`);
const ledger = async (id: number) => (await api<{ items: Journal[] }>("ACCOUNTANT", `/accountant/ledger/journals?requestId=${id}`)).items;
const claim = (role: Role, type: string, amount: number, extras: object = {}) =>
  api<Claim>(role, "/requests", "POST", { type, amount, description: "Nghiệm thu " + randomUUID(), ...extras });
const available = async () => (await api<{ departmentBudget: { totalAvailableBalance: number } }>("MANAGER", "/dashboard/manager")).departmentBudget.totalAvailableBalance;

async function employeeDimensions() {
  const suffix = session("EMPLOYEE").user.email.split(".")[1].split("@")[0].toUpperCase();
  const projects = await api<{ id: number; projectCode: string }[]>("EMPLOYEE", "/projects?status=ACTIVE");
  const project = projects.find(item => item.projectCode.toUpperCase() === "IT" + suffix);
  if (!project) throw new Error("Missing assigned integration project for this employee");
  const phase = await api<{ currentPhaseId: number }>("EMPLOYEE", `/projects/${project.id}/phases?status=ACTIVE`);
  const category = (await api<{ items: { id: number }[] }>("EMPLOYEE", `/projects/${phase.currentPhaseId}`)).items[0];
  return { projectId: project.id, phaseId: phase.currentPhaseId, categoryId: category.id };
}

async function createProject() {
  const project = await api<Project>("MANAGER", "/manager/projects", "POST", {
    name: "UAT duyệt " + randomUUID().slice(0, 8), totalBudget: 5000, teamLeaderId: session("TEAM_LEADER").user.id,
  });
  await api("MANAGER", "/manager/projects/" + project.id, "PUT", { status: "ACTIVE" });
  return project;
}

async function decide(page: Page, route: string, request: Claim, comment: string, approved?: number) {
  const approving = approved !== undefined;
  const path = `${route}/${request.id}`;
  await page.goto(path);
  await expect(page.getByText(request.requestCode, { exact: true }).first()).toBeVisible();
  const action = approving ? "Duyệt" : route.includes("disbursements") ? "Từ chối giải ngân" : "Từ chối";
  await page.getByRole("button", { name: action, exact: true }).click();
  if (approving) {
    const amount = page.locator('input[inputmode="numeric"]:visible');
    await amount.click();
    await amount.press("ControlOrMeta+a");
    await amount.press("Backspace");
    await amount.pressSequentially(String(approved));
    await expect(amount).toHaveValue(String(approved));
  }
  const reason = route.includes("disbursements")
    ? page.getByRole("heading", { name: "Từ chối giải ngân - " + request.requestCode }).locator("..").locator("textarea")
    : page.locator("textarea:visible");
  await reason.fill(comment);
  const submitted = page.waitForResponse(res => new URL(res.url()).pathname === `/api/v1${path}/${approving ? "approve" : "reject"}`
    && res.request().method() === "POST");
  await page.getByRole("button", { name: approving ? "Xác nhận duyệt" : "Xác nhận từ chối", exact: true }).click();
  const response = await submitted;
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function verifyOrigin(page: Page, role: Role, request: Claim, reason: string, approved?: number) {
  const saved = await api<Claim>(role, `/requests/${request.id}`);
  expect(saved).toMatchObject({ id: request.id, requestCode: request.requestCode, amount: request.amount,
    ...(approved === undefined ? { status: "REJECTED", rejectReason: reason } : { status: "PAID", approvedAmount: approved }) });
  expect(saved.timeline).toContainEqual(expect.objectContaining({ action: approved === undefined ? "REJECT" : "APPROVE", comment: reason }));
  await page.goto("/requests/" + request.id);
  await expect(page.getByText(request.requestCode, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(reason, { exact: false }).first()).toBeVisible();
}

test("Browser funding from the Manager dashboard and Leader project preserves both partial decisions", async ({ browser, baseURL }, info) => {
  const [cfo, manager, leader, accountant, employee] = await Promise.all((["CFO", "MANAGER", "TEAM_LEADER", "ACCOUNTANT","EMPLOYEE"] as const)
    .map(role => browserFor(browser, baseURL!, role)));
  try {
    const project = await createProject();
    await api("TEAM_LEADER",`/team-leader/projects/${project.id}/members`,"POST",{userId:session("EMPLOYEE").user.id,position:"Nghiệm thu"});
    const create = async (page: Page) => {
      const sent=page.waitForResponse(res=>new URL(res.url()).pathname==="/api/v1/requests"&&res.request().method()==="POST");
      await page.getByRole("button",{name:"Gửi yêu cầu",exact:true}).click();
      const response=await sent;
      expect(response.ok(),await response.text()).toBeTruthy();
      return (await response.json()).data as Claim;
    };
    const verifyJournal = async (request:Claim) => {
      const journals=await ledger(request.id);
      expect(journals).toHaveLength(1);
      const [journal]=journals;
      await accountant.goto(`/accountant/ledger?tab=journal&requestId=${request.id}`);
      await accountant.getByRole("row").filter({hasText:journal.journalCode}).getByRole("button",{name:"Mở bút toán"}).click();
      await expect(accountant.getByRole("heading",{name:journal.journalCode})).toBeVisible();
      const detail=await api<{totalDebit:number;totalCredit:number}>("ACCOUNTANT",`/accountant/ledger/journals/${journal.id}`);
      expect(detail).toMatchObject({totalDebit:journal.totalAmount,totalCredit:journal.totalAmount});
      return {...journal,totalDebit:detail.totalDebit,totalCredit:detail.totalCredit};
    };
    const current = async () => (await api<{ currentWalletBalance: number }>("CFO", "/company-fund")).currentWalletBalance;
    const fundBefore = await current();
    const deptBefore = await available();
    const monthlyBefore = (await api<{monthlyApprovedAmount:number}>("CFO","/dashboard/cfo")).monthlyApprovedAmount;
    await manager.goto("/dashboard");
    await manager.getByRole("button",{name:"Xin cấp vốn PB",exact:true}).click();
    await manager.getByPlaceholder("Ví dụ: 100000000").fill("1000");
    await manager.getByPlaceholder("Mô tả lý do xin cấp vốn...").fill("Nghiệm thu đề nghị cấp phòng từ dashboard");
    const departmentRequest=await create(manager);
    expect(departmentRequest).toMatchObject({amount:1000,status:"PENDING"});
    const deptComment = "Duyệt một phần hạn mức " + departmentRequest.requestCode;
    await decide(cfo, "/cfo/approvals", departmentRequest, deptComment, 700);
    await verifyOrigin(manager, "MANAGER", departmentRequest, deptComment, 700);
    await manager.reload();
    await expect(manager.getByText(departmentRequest.requestCode,{exact:true}).first()).toBeVisible();
    await cfo.goto(`/cfo/approvals/${departmentRequest.id}`);
    await cfo.reload();
    await expect(cfo.getByText(departmentRequest.requestCode,{exact:true}).first()).toBeVisible();
    expect(await available()).toBe(deptBefore + 700);
    expect(await current()).toBe(fundBefore - 700);
    expect(await ledger(departmentRequest.id)).toEqual([expect.objectContaining({
      requestId: departmentRequest.id, eventType: "DEPARTMENT_ALLOCATION", totalAmount: 700,
    })]);
    const departmentJournal=await verifyJournal(departmentRequest);
    await leader.goto(`/team-leader/projects/${project.id}`);
    await leader.getByRole("button",{name:"Xin cấp vốn",exact:true}).click();
    await leader.getByPlaceholder("Số tiền cần cấp").fill("1000");
    await leader.getByPlaceholder("Lý do (tuỳ chọn)").fill("Nghiệm thu đề nghị từ dự án");
    const request=await create(leader);
    expect(request).toMatchObject({amount:1000,projectId:project.id,status:"PENDING"});
    const comment = "Duyệt một phần vốn " + request.requestCode;
    await decide(manager, "/manager/approvals", request, comment, 300);
    await verifyOrigin(leader, "TEAM_LEADER", request, comment, 300);
    await leader.reload();
    await expect(leader.getByText(request.requestCode,{exact:true}).first()).toBeVisible();
    await manager.goto(`/manager/approvals/${request.id}`);
    await manager.reload();
    await expect(manager.getByText(request.requestCode,{exact:true}).first()).toBeVisible();
    expect(await available()).toBe(deptBefore + 400);
    expect((await projectDetail(project.id)).availableBudget).toBe(300);
    expect(await ledger(request.id)).toEqual([expect.objectContaining({
      requestId: request.id, eventType: "PROJECT_ALLOCATION", totalAmount: 300,
    })]);
    const projectJournal=await verifyJournal(request);
    const projectSource=await api<{projectCode:string;name:string}>("MANAGER",`/manager/projects/${project.id}`);
    for (const [view,path] of [[manager,"/manager/projects/"],[leader,"/team-leader/projects/"],[employee,"/projects/"]] as const) {
      await view.goto(path+project.id);
      await view.reload();
      await expect(view.getByRole("heading",{name:projectSource.name,exact:true})).toBeVisible();
    }
    expect(await api<{id:number;projectCode:string}[]>("EMPLOYEE","/projects?status=ACTIVE")).toContainEqual(expect.objectContaining({id:project.id,projectCode:projectSource.projectCode}));
    const cfoTotals = await api<{companyFundBalance:number;monthlyApprovedAmount:number}>("CFO","/dashboard/cfo");
    expect(cfoTotals).toMatchObject({companyFundBalance:fundBefore-700,monthlyApprovedAmount:monthlyBefore+700});
    const accountingTotals = await api<{systemFundBalance:number}>("ACCOUNTANT","/dashboard/accountant");
    expect(accountingTotals.systemFundBalance).toBe(fundBefore-700);
    for (const [page,label,amount] of [[cfo,"Đã duyệt tháng này",monthlyBefore+700],
      [manager,"Số dư ví PB",deptBefore+400],[accountant,"System Fund",fundBefore-700]] as const) {
      await page.goto("/dashboard");
      await expect(page.getByText(label,{exact:true}).locator("..")).toContainText(formatCurrency(amount));
    }
    await info.attach("role-funding-cards.json",{contentType:"application/json",body:JSON.stringify({
      departmentRequest:departmentRequest.requestCode,projectRequest:request.requestCode,
      departmentId:departmentRequest.id,projectRequestId:request.id,project,departmentJournal,projectJournal,
      fundBefore,fundAfter:fundBefore-700,departmentBefore:deptBefore,departmentAfter:deptBefore+400,monthlyBefore,monthlyAfter:monthlyBefore+700,
    })});
  } finally {
    await Promise.all([cfo.close(), manager.close(), leader.close(), accountant.close(),employee.close()]);
  }
});

test("Manager rejects project funding and Team Leader sees the reason with no allocation", async ({ browser, baseURL }) => {
  const [manager, leader] = await Promise.all((["MANAGER", "TEAM_LEADER"] as const).map(role => browserFor(browser, baseURL!, role)));
  try {
    const project = await createProject();
    const deptBefore = await available();
    const request = await claim("TEAM_LEADER", "PROJECT_TOPUP", 1000, { projectId: project.id });
    const reason = "Thiếu kế hoạch phân bổ " + request.requestCode;
    await decide(manager, "/manager/approvals", request, reason);
    await verifyOrigin(leader, "TEAM_LEADER", request, reason);
    expect(await available()).toBe(deptBefore);
    expect((await projectDetail(project.id)).availableBudget).toBe(project.availableBudget);
    expect(await ledger(request.id)).toEqual([]);
  } finally {
    await Promise.all([manager.close(), leader.close()]);
  }
});

test("Accountant rejects an approved advance, releases its reserve and the employee sees the same reason", async ({ browser, baseURL }) => {
  const [accountant, employee, leader] = await Promise.all((["ACCOUNTANT", "EMPLOYEE", "TEAM_LEADER"] as const).map(role => browserFor(browser, baseURL!, role)));
  try {
    const dimensions = await employeeDimensions();
    const wallet = async () => (await api<{ balance: number }>("EMPLOYEE", "/wallet")).balance;
    const cash = await wallet();
    const before = await projectDetail(dimensions.projectId);
    const request = await claim("EMPLOYEE", "ADVANCE", 1000, dimensions);
    await decide(leader, "/team-leader/approvals", request, "Cho giữ 70 đồng từ phiếu xin 1.000", 70);
    expect(await api<Claim>("EMPLOYEE", `/requests/${request.id}`)).toMatchObject({ amount: 1000, approvedAmount: 70 });
    const held = await projectDetail(dimensions.projectId);
    expect(held.reservedForRequests).toBe(before.reservedForRequests + 70);
    const reason = "Thiếu căn cứ giải ngân " + request.requestCode;
    await decide(accountant, "/accountant/disbursements", request, reason);
    await verifyOrigin(employee, "EMPLOYEE", request, reason);
    const released = await projectDetail(dimensions.projectId);
    expect(released).toMatchObject({ reservedForRequests: before.reservedForRequests, totalSpent: before.totalSpent,
      commitmentAvailable: before.commitmentAvailable, availableBudget: before.availableBudget });
    expect(await wallet()).toBe(cash);
    expect(await ledger(request.id)).toEqual([]);
  } finally {
    await Promise.all([accountant.close(), employee.close(), leader.close()]);
  }
});

test("Employee edits a pending advance and Team Leader decides on the amended amount and explanation", async ({ browser, baseURL }) => {
  const [employee, leader] = await Promise.all((["EMPLOYEE", "TEAM_LEADER"] as const).map(role => browserFor(browser, baseURL!, role)));
  try {
    const dimensions = await employeeDimensions();
    const request = await claim("EMPLOYEE", "ADVANCE", 1200, dimensions);
    const title = "Cập nhật dự toán " + request.requestCode;
    const purpose = "Đã thay đổi lịch công tác thử nghiệm.";
    await employee.goto("/requests/" + request.id);
    await employee.getByRole("button", { name: "Chỉnh sửa", exact: true }).click();
    const form = employee.locator("form").filter({ has: employee.getByRole("button", { name: "Lưu thay đổi" }) });
    const amount = form.getByLabel("Số tiền", { exact: true });
    await expect(amount).toHaveValue("1.200");
    await amount.fill("1000");
    await form.locator('input[type=text]:not([inputmode])').fill(title);
    await form.locator("input[type=date]").fill("2026-11-02");
    await form.locator("textarea").fill(purpose);
    const updated = employee.waitForResponse(res => new URL(res.url()).pathname === "/api/v1/requests/" + request.id && res.request().method() === "PUT");
    await form.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
    const response = await updated;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({ amount: 1000 });
    const detail = await api<Claim & { description: string }>("EMPLOYEE", "/requests/" + request.id);
    expect(detail).toMatchObject({ id: request.id, requestCode: request.requestCode, amount: 1000, status: "PENDING" });
    expect(detail.description).toContain(title);
    expect(detail.description).toContain(purpose);
    await leader.goto("/team-leader/approvals/" + request.id);
    await expect(leader.getByText(purpose, { exact: false }).first()).toBeVisible();
    const reason = "Đã xem số tiền mới và cần bổ sung kế hoạch " + request.requestCode;
    await decide(leader, "/team-leader/approvals", request, reason);
    await verifyOrigin(employee, "EMPLOYEE", { ...request, amount: 1000 }, reason);
    expect(await ledger(request.id)).toEqual([]);
  } finally {
    await Promise.all([employee.close(), leader.close()]);
  }
});

test("Employee settles an advance against a receipt and returns the unused balance from its original advance", async ({ browser, baseURL }) => {
  const [employee, accountant] = await Promise.all((["EMPLOYEE", "ACCOUNTANT"] as const).map(role => browserFor(browser, baseURL!, role)));
  try {
    const pin = process.env.IFMS_LIVE_FIXTURE_PIN;
    if (!pin) throw new Error("Set the isolated accountant fixture PIN");
    const dimensions = await employeeDimensions();
    const wallet = async () => (await api<{ balance: number }>("EMPLOYEE", "/wallet")).balance;
    type Balance = { id: number; requestCode: string; originalAmount: number; remainingAmount: number };
    const balances = () => api<Balance[]>("EMPLOYEE", "/requests/my-advance-balances");
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
    const initialWallet = await wallet();
    const initialProject = await projectDetail(dimensions.projectId);
    const issued = 2500, settled = 1000, refunded = issued - settled;
    const advance = await claim("EMPLOYEE", "ADVANCE", issued, dimensions);
    await api("TEAM_LEADER", `/team-leader/approvals/${advance.id}/approve`, "POST", { comment: "Cấp tiền công tác" });
    await api("ACCOUNTANT", `/accountant/disbursements/${advance.id}/disburse`, "POST", { pin, note: "Cấp tiền thử", documents: [] });
    const open = (await balances()).find(row => row.requestCode === advance.requestCode)!;
    expect(open).toMatchObject({ originalAmount: issued, remainingAmount: issued });
    expect(await wallet()).toBe(initialWallet + issued);
    await employee.goto("/requests/new");
    await employee.getByRole("button", { name: /^Quyết toán tạm ứng/ }).click();
    const sourceSelector = employee.locator("select").filter({ has: employee.locator("option", { hasText: advance.requestCode }) });
    await sourceSelector.selectOption(String(open.id));
    await expect.poll(() => employee.locator("form select:disabled").evaluateAll(nodes => nodes.map(node => (node as HTMLSelectElement).value)))
      .toEqual(expect.arrayContaining([String(dimensions.projectId), String(dimensions.phaseId), String(dimensions.categoryId)]));
    await employee.getByPlaceholder("Nhập số tiền").fill(String(settled));
    await employee.locator("form input[type=date]").fill(date);
    await employee.getByPlaceholder("Ví dụ: Tạm ứng công tác tháng 4").fill("Quyết toán công tác");
    await employee.getByPlaceholder("Mô tả nội dung chi tiêu...").fill("Chứng từ đi lại thử nghiệm.");
    await employee.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
    await expect(employee.getByText(/bắt buộc phải đính kèm ít nhất 1 chứng từ/)).toBeVisible();

    // The browser uploads directly to Cloudinary. The local fixture represents an already uploaded receipt.
    const unique = randomUUID();
    const receipt = await api<Claim & { attachments: { fileId: number }[] }>("EMPLOYEE", "/requests", "POST", {
      type: "REIMBURSE", amount: settled, description: "Quyết toán " + advance.requestCode, ...dimensions, advanceBalanceId: open.id,
      attachments: [{ fileName: "uat-receipt.pdf", cloudinaryPublicId: "uat/" + unique,
        url: "https://integration.invalid/" + unique + ".pdf", fileType: "application/pdf", size: 100 }],
    });
    await api("TEAM_LEADER", `/team-leader/approvals/${receipt.id}/approve`, "POST", { comment: "Kiểm tra chứng từ" });
    await accountant.goto("/accountant/disbursements/" + receipt.id);
    await expect(accountant.getByRole("heading", { name: receipt.requestCode, exact: true })).toBeVisible();
    await api("ACCOUNTANT", `/accountant/disbursements/${receipt.id}/disburse`, "POST", {
      pin, note: "Ghi nhận quyết toán", documents: [{ fileId: receipt.attachments[0].fileId, issuerCode: "UAT",
        documentNumber: "QT-" + unique.slice(0, 8), documentDate: date, totalAmount: settled, allocatedAmount: settled }],
    });
    expect((await balances()).find(row => row.id === open.id)?.remainingAmount).toBe(refunded);
    expect(await wallet()).toBe(initialWallet + issued);
    expect((await projectDetail(dimensions.projectId)).totalSpent).toBe(initialProject.totalSpent + settled);
    await accountant.goto("/accountant/disbursements/" + receipt.id);
    await expect(accountant).toHaveURL(url => url.pathname === "/accountant/ledger/sources/requests/" + receipt.id
      && url.searchParams.get("returnTo") === "/accountant/ledger?tab=journal&requestId=" + receipt.id);
    await expect(accountant.getByRole("heading", { name: receipt.requestCode, exact: true })).toBeVisible();
    await expect(accountant.getByRole("link", { name: "Xem các bút toán của yêu cầu" }))
      .toHaveAttribute("href", "/accountant/ledger?tab=journal&requestId=" + receipt.id);
    await employee.goto("/advances");
    const card = employee.locator("article").filter({ hasText: advance.requestCode });
    await card.getByRole("button", { name: "Hoàn tiền", exact: true }).click();
    await employee.getByRole("spinbutton").fill(String(refunded));
    await employee.getByPlaceholder("Ví dụ: Hoàn phần tiền chưa sử dụng").fill("Hoàn toàn bộ tiền dư " + advance.requestCode);
    const returned = employee.waitForResponse(res => new URL(res.url()).pathname === `/api/v1/requests/my-advance-balances/${open.id}/return` && res.request().method() === "POST");
    await employee.getByRole("button", { name: "Xác nhận hoàn tiền", exact: true }).click();
    const res = await returned;
    expect(res.ok()).toBe(true);
    const returnedSlip = (await res.json()).data;
    expect(returnedSlip).toMatchObject({ advanceBalanceId: open.id, returnedAmount: refunded, remainingAmount: 0 });
    await expect(card).toHaveCount(0);
    expect(await wallet()).toBe(initialWallet + settled);
    const closed = await projectDetail(dimensions.projectId);
    expect(closed.totalSpent).toBe(initialProject.totalSpent + settled);
    expect(closed.availableBudget).toBe(initialProject.availableBudget - settled);
    expect(await ledger(advance.id)).toEqual([expect.objectContaining({
      requestId: advance.id, eventType: "ADVANCE_DISBURSED", totalAmount: issued, advanceBalanceId: open.id,
    })]);
    type ReturnedJournal = Journal & { advanceBalanceId: number; walletTransactionId: number };
    const returns = await api<{ items: ReturnedJournal[] }>("ACCOUNTANT",
      `/accountant/ledger/journals?event=ADVANCE_RETURNED&employeeId=${session("EMPLOYEE").user.id}&projectId=${dimensions.projectId}&limit=100`);
    const cashReturn = returns.items.filter(row => row.advanceBalanceId === open.id);
    expect(cashReturn).toEqual([expect.objectContaining({ eventType: "ADVANCE_RETURNED", totalAmount: refunded })]);
    const entry = await api<{ transactionCode: string }>("ACCOUNTANT", `/accountant/ledger/${cashReturn[0].walletTransactionId}`);
    expect(entry.transactionCode).toBe(returnedSlip.transactionCode);
    expect(await ledger(receipt.id)).toEqual([expect.objectContaining({ requestId: receipt.id, eventType: "REIMBURSE_SETTLED", totalAmount: settled })]);
  } finally {
    await Promise.all([employee.close(), accountant.close()]);
  }
});
