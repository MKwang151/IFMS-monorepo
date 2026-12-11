import { expect, test, type Browser, type Page, type Response } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { formatCurrency } from "../../lib/format";

type Role = "MANAGER" | "TEAM_LEADER" | "EMPLOYEE" | "CFO" | "ADMIN" | "ACCOUNTANT";
type Login = { user: { id: number; fullName: string }; accessToken: string; refreshToken: string };
type RequestRecord = { id: number; requestCode: string; status: string; amount: number; approvedAmount: number; rejectReason: string; timeline: { action: string; comment: string }[] };
type Project = { id: number; projectCode: string; name: string; availableBudget: number; currentPhaseId: number | null };
type Phase = { id: number; phaseCode: string; name: string; status: string };
type Member = { id: number; projects: { projectId: number; projectCode: string; position: string }[] };
const authFile = process.env.IFMS_LIVE_AUTH_FILE;
test.skip(!authFile, "Requires the isolated live API and role fixtures");

function login(role: Role): Login {
  return JSON.parse(readFileSync(authFile!, "utf8"))[role];
}

async function api<T>(role: Role, path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch("http://127.0.0.1:8080/api/v1" + path, {
    method, headers: { Authorization: "Bearer " + login(role).accessToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  expect(response.ok, `${role} ${method} ${path}: ${response.status} ${json.message}`).toBe(true);
  return json.data;
}

async function rolePage(browser: Browser, baseURL: string, role: Role) {
  const session = login(role);
  const page = await browser.newPage({ baseURL });
  await page.context().addCookies([{ name: "access_token", value: session.accessToken, url: baseURL }]);
  await page.addInitScript(value => {
    localStorage.setItem("access_token", value.accessToken);
    localStorage.setItem("refresh_token", value.refreshToken);
    localStorage.setItem("user_info", JSON.stringify(value.user));
  }, session);
  return page;
}

function match(path: string, method: string) {
  return (response: Response) => new URL(response.url()).pathname === "/api/v1" + path
    && response.request().method() === method;
}

async function saved<T>(page: Page, path: string, method: string, click: () => Promise<void>): Promise<T> {
  const [response] = await Promise.all([page.waitForResponse(match(path, method)), click()]);
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).data;
}

async function decide(page: Page, path: string, record: RequestRecord, decision: "approve" | "reject", reason: string) {
  await page.goto(path + "/" + record.id);
  await expect(page.getByText(record.requestCode, { exact: true }).first()).toBeVisible();
  const approval = decision === "approve";
  await page.getByRole("button", { name: approval ? "Duyệt" : "Từ chối", exact: true }).click();
  await page.locator("textarea:visible").fill(reason);
  await saved(page, path + "/" + record.id + "/" + decision, "POST", () =>
    page.getByRole("button", { name: approval ? "Xác nhận duyệt" : "Xác nhận từ chối", exact: true }).click());
}

test("Manager project, leader phases and membership agree across three roles", async ({ browser, baseURL }, info) => {
  test.slow();
  const [manager, leader, employee] = await Promise.all(
    (["MANAGER", "TEAM_LEADER", "EMPLOYEE"] as const).map(role => rolePage(browser, baseURL!, role)));
  const suffix = randomUUID().slice(0, 8);
  const initialName = "UAT project " + suffix;
  const name = initialName + " active";
  const person = login("EMPLOYEE").user;
  try {
    await manager.goto("/manager/projects?status=ACTIVE");
    await manager.getByRole("button", { name: "Tạo dự án", exact: true }).click();
    const drawer = manager.locator("aside").filter({ has: manager.getByRole("heading", { name: "Tạo dự án mới" }) });
    await drawer.getByPlaceholder("Nhập tên dự án").fill(initialName);
    await drawer.getByPlaceholder("Ví dụ: 100.000.000").fill("100000");
    await drawer.getByRole("combobox").selectOption(String(login("TEAM_LEADER").user.id));
    const project = await saved<Project>(manager, "/manager/projects", "POST", () =>
      drawer.getByRole("button", { name: "Tạo dự án", exact: true }).click());
    await expect(drawer).toHaveCount(0);
    await expect(manager.getByText(initialName, { exact: true })).toHaveCount(0);
    await manager.goto("/manager/projects/" + project.id);
    await manager.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
    await manager.locator('input[value="' + initialName + '"]').fill(name);
    await manager.locator("select").filter({ has: manager.locator('option[value="ACTIVE"]') }).selectOption("ACTIVE");
    await saved(manager, "/manager/projects/" + project.id, "PUT", () =>
      manager.getByRole("button", { name: "Lưu thay đổi" }).click());

    const employeeProjects = () => api<Project[]>("EMPLOYEE", "/projects?status=ACTIVE");
    expect((await employeeProjects()).map(p => p.id)).not.toContain(project.id);
    const leaderPath = "/team-leader/projects/" + project.id;
    await leader.goto(leaderPath);
    await expect(leader.getByRole("heading", { name, exact: true })).toBeVisible();
    await leader.getByRole("button", { name: "+ Tạo giai đoạn", exact: true }).click();
    const phaseName = "UAT phase " + suffix;
    const phaseDrawer = leader.locator("aside").filter({ has: leader.getByRole("heading", { name: "Tạo giai đoạn mới" }) });
    await phaseDrawer.getByPlaceholder("Tên giai đoạn").fill(phaseName);
    await phaseDrawer.getByPlaceholder("Ngân sách").fill("10000");
    const today = new Date().toISOString().slice(0, 10);
    await phaseDrawer.locator("input[type=date]").first().fill(today);
    await phaseDrawer.locator("input[type=date]").last().fill(today);
    const first = await saved<Phase>(leader, leaderPath + "/phases", "POST", () =>
      phaseDrawer.getByRole("button", { name: "Tạo giai đoạn", exact: true }).click());
    expect(first.status).toBe("ACTIVE");
    const second = await api<Phase>("TEAM_LEADER", leaderPath + "/phases", "POST", { name: phaseName + " II", budgetLimit: 20000 });
    expect(second.status).toBe("PLANNED");
    const secondName = phaseName + " final";
    await api("TEAM_LEADER", leaderPath + "/phases/" + second.id, "PUT", { name: secondName, status: "ACTIVE" });
    await leader.getByRole("button", { name: "Thành viên", exact: true }).click();
    await leader.getByRole("button", { name: "Thêm thành viên", exact: true }).click();
    const add = leader.locator("aside").filter({ has: leader.getByRole("heading", { name: "Thêm thành viên" }) });
    await add.getByPlaceholder("Tìm theo tên hoặc mã...").fill(person.fullName);
    await add.getByText(person.fullName, { exact: true }).click();
    await add.getByPlaceholder("Vị trí trong dự án").fill("Analyst");
    await saved(leader, leaderPath + "/members", "POST", () => add.getByRole("button", { name: "Thêm", exact: true }).click());
    const memberCard = leader.locator("div.rounded-2xl").filter({ has: leader.getByText(person.fullName, { exact: true }) })
      .filter({ has: leader.getByRole("button", { name: "Sửa", exact: true }) });
    try {
      const position = "Senior analyst " + suffix;
      await memberCard.getByRole("button", { name: "Sửa", exact: true }).click();
      const editMember = leader.locator("aside").filter({ has: leader.getByRole("heading", { name: "Cập nhật vị trí" }) });
      await editMember.getByPlaceholder("Vị trí").fill(position);
      await saved(leader, leaderPath + "/members/" + person.id, "PUT", () =>
        editMember.getByRole("button", { name: "Lưu", exact: true }).click());
      await expect(memberCard).toContainText(position);
      const categoryNames = ["Vật tư " + suffix, "Dịch vụ " + suffix];
      await leader.reload();
      await leader.getByRole("button", { name: "Ngân sách danh mục", exact: true }).click();
      await leader.locator("select").filter({ has: leader.locator("option", { hasText: secondName }) }).selectOption(String(second.id));
      const categories = [];
      for (const categoryName of categoryNames) {
        await leader.getByRole("button", { name: /Thêm danh mục/ }).click();
        await leader.getByPlaceholder("VD: Chi phí vận chuyển").fill(categoryName);
        await leader.getByPlaceholder("Ngân sách (VNĐ)").fill("10000");
        categories.push(await saved<{ id: number }>(leader, leaderPath + "/expense-categories", "POST", () =>
          leader.getByRole("button", { name: "Tạo danh mục", exact: true }).click()));
        await expect(leader.getByRole("row").filter({ hasText: categoryName })).toBeVisible();
        await expect(leader.getByRole("button", { name: "Tạo danh mục", exact: true })).toHaveCount(0);
      }
      expect(await employeeProjects()).toContainEqual(expect.objectContaining({ id: project.id, name, projectCode: project.projectCode }));
      for (const [page, path] of [[manager, "/manager/projects/"], [leader, "/team-leader/projects/"], [employee, "/projects/"]] as const) {
        await page.goto(path + project.id);
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
        await expect(page.getByText(secondName, { exact: true }).first()).toBeVisible();
      }
      const phases = await api<{ currentPhaseId: number; phases: Phase[] }>("EMPLOYEE", "/projects/" + project.id + "/phases");
      expect(phases.currentPhaseId).toBe(second.id);
      expect(phases.phases).toEqual(expect.arrayContaining([
        expect.objectContaining({ phaseCode: first.phaseCode, status: "CLOSED" }),
        expect.objectContaining({ phaseCode: second.phaseCode, status: "ACTIVE", name: secondName }),
      ]));
      const projectMember = { projectId: project.id, projectCode: project.projectCode, position };
      const member = await api<Member>("TEAM_LEADER", "/team-leader/team-members/" + person.id);
      const departmentMember = await api<{ assignedProjects: Member["projects"] }>("MANAGER", "/manager/department/members/" + person.id);
      expect(member.projects).toContainEqual(expect.objectContaining(projectMember));
      expect(departmentMember.assignedProjects).toContainEqual(expect.objectContaining(projectMember));
      await leader.getByRole("button", { name: "Ngân sách danh mục", exact: true }).click();
      await leader.getByRole("button", { name: "Cập nhật ngân sách", exact: true }).click();
      const editBudget = async (index: number, digits: string) => {
        const field = leader.getByRole("row").filter({ hasText: categoryNames[index] }).getByRole("textbox");
        await field.focus();
        await expect(field).toHaveValue(/^\d+$/);
        await field.fill(digits);
        await expect(field).toHaveValue(digits);
      };
      await editBudget(0, "0");
      await editBudget(1, "25000");
      const budgetPath = leaderPath + "/categories/limits";
      const save = () => leader.getByRole("button", { name: "Lưu", exact: true }).click();
      const [invalid] = await Promise.all([leader.waitForResponse(match(budgetPath, "PUT")), save()]);
      expect(invalid.status()).toBe(400);
      const readBudgets = () => api<{ categories: { categoryName: string; budgetLimit: number }[] }>(
        "TEAM_LEADER", leaderPath + "/categories?phaseId=" + second.id);
      expect((await readBudgets()).categories.map(c => c.budgetLimit)).toEqual([10000, 10000]);
      await editBudget(1, "20000");
      await saved(leader, budgetPath, "PUT", save);
      const budgets = (await readBudgets()).categories;
      expect(budgets).toEqual(expect.arrayContaining(categoryNames.map((categoryName, index) =>
        expect.objectContaining({ categoryName, budgetLimit: index === 0 ? 0 : 20000 }))));
      const departmentTopup = await api<RequestRecord>("MANAGER", "/requests", "POST", {
        type:"DEPARTMENT_TOPUP", amount:1000, description:"Cấp phòng cho ca danh mục " + suffix,
      });
      await api("CFO", "/cfo/approvals/" + departmentTopup.id + "/approve", "POST", {comment:"Cấp phòng thử"});
      const projectTopup = await api<RequestRecord>("TEAM_LEADER", "/requests", "POST", {
        type:"PROJECT_TOPUP", amount:1000, projectId:project.id, description:"Cấp vốn ca danh mục " + suffix,
      });
      await api("MANAGER", "/manager/approvals/" + projectTopup.id + "/approve", "POST", {comment:"Cấp vốn thử"});
      const showRequestCategories = async () => {
        await employee.goto("/requests/new");
        await employee.locator("select").filter({has:employee.locator("option", {hasText:name})}).selectOption(String(project.id));
        await employee.locator("select").filter({has:employee.locator("option", {hasText:secondName})}).selectOption(String(second.id));
        return employee.locator("select").filter({has:employee.locator("option", {hasText:categoryNames[1]})});
      };
      for (const categoryName of categoryNames) {
        await expect((await showRequestCategories()).getByRole("option",{name:categoryName,exact:true})).toHaveCount(1);
      }
      await (await showRequestCategories()).selectOption(String(categories[1].id));
      const {department:{name:departmentName}}=await api<{department:{name:string}}>("MANAGER","/dashboard/manager");
      const departmentCost=async () => (await api<{deptSpending:{deptName:string;spent:number}[]}>("ADMIN","/dashboard/admin/analytics"))
        .deptSpending.find(item=>item.deptName===departmentName)?.spent ?? 0;
      const costBefore=await departmentCost();
      const expense = await api<RequestRecord & {attachments:{fileId:number}[]}>("EMPLOYEE", "/requests", "POST", {
        type:"EXPENSE", amount:1000, projectId:project.id, phaseId:second.id, categoryId:categories[1].id,
        description:"Chứng từ danh mục " + suffix, attachments:[{fileName:"fixture.pdf",size:75,fileType:"application/pdf",
          cloudinaryPublicId:"uat/category-"+suffix,url:"https://integration.invalid/category-"+suffix+".pdf"}],
      });
      await api("TEAM_LEADER","/team-leader/approvals/"+expense.id+"/approve","POST",{comment:"Duyệt chứng từ"});
      const date = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh"}).format(new Date());
      await api("ACCOUNTANT","/accountant/disbursements/"+expense.id+"/disburse","POST",{
        pin:process.env.IFMS_LIVE_FIXTURE_PIN,note:"Ghi nhận chi phí danh mục",documents:[{fileId:expense.attachments[0].fileId,
          issuerCode:"UAT",documentNumber:"CATEGORY-"+suffix,documentDate:date,totalAmount:1000,allocatedAmount:1000}],
      });
      await leader.reload();
      await leader.getByRole("button", { name: "Ngân sách danh mục", exact: true }).click();
      await leader.locator("select").filter({has:leader.locator("option",{hasText:secondName})}).selectOption(String(second.id));
      const used = leader.getByRole("row").filter({hasText:categoryNames[1]});
      await used.getByTitle("Không thể xóa khi đã có chi tiêu").click();
      await expect(leader.getByText(`Không thể xóa danh mục "${categoryNames[1]}"`, { exact: false })).toBeVisible();
      await expect(used).toBeVisible();
      const unused = leader.getByRole("row").filter({hasText:categoryNames[0]});
      await unused.getByTitle("Xóa danh mục").click();
      await saved(leader,leaderPath+"/categories","DELETE",() => leader.getByRole("button",{name:"Xác nhận",exact:true}).click());
      await expect(unused).toHaveCount(0);
      await employee.reload();
      const remainingCategories=await showRequestCategories();
      await expect(remainingCategories.getByRole("option",{name:categoryNames[0],exact:true})).toHaveCount(0);
      await expect(remainingCategories.getByRole("option",{name:categoryNames[1],exact:true})).toHaveCount(1);
      await employee.goto("/requests/"+expense.id);
      await expect(employee.getByText(categoryNames[1],{exact:true}).first()).toBeVisible();
      await manager.goto("/manager/projects/"+project.id);
      await expect(manager.getByText("Chi phí đã xác nhận",{exact:true}).locator("..")).toContainText(formatCurrency(1000));
      expect(await departmentCost()).toBe(costBefore+1000);
      await api("ACCOUNTANT","/accountant/disbursements/"+expense.id+"/pay","POST",{
        pin:process.env.IFMS_LIVE_FIXTURE_PIN,note:"Thanh toán chứng từ danh mục",documents:[],
      });
      await leader.goto("/team-leader/team?projectId=" + project.id);
      await expect(leader.getByText(person.fullName, { exact: true }).first()).toBeVisible();
      await info.attach("role-project.json", { contentType: "application/json", body: JSON.stringify({
        project: project.projectCode, phases: phases.phases.map(p => [p.phaseCode, p.status]), personId: person.id, position,
        removedCategory: categories[0], usedCategory: categories[1], source: expense.requestCode,
        departmentName,costBefore,costAfter:costBefore+1000,
      }) });
      await leader.goto(leaderPath);
      await leader.getByRole("button", { name: "Thành viên", exact: true }).click();
      await memberCard.getByRole("button", { name: "Xóa", exact: true }).click();
      await saved(leader, leaderPath + "/members/" + person.id, "DELETE", () =>
        leader.getByRole("button", { name: "Xác nhận", exact: true }).click());
      await expect(memberCard).toHaveCount(0);
    } finally {
      // Restore the seed employee's scope even if an earlier UI assertion failed.
      if ((await employeeProjects()).some(item => item.id === project.id)) {
        await api("TEAM_LEADER", leaderPath + "/members/" + person.id, "DELETE");
      }
    }
    expect((await employeeProjects()).map(p => p.id)).not.toContain(project.id);
    for (const path of ["/team-leader/projects?search=" + suffix, "/team-leader/team-members?projectId=" + project.id]) {
      const result = await api<{ items: unknown[] }>("TEAM_LEADER", path + "&page=2&limit=2");
      expect(result.items).toEqual([]);
    }
    for (const status of ["PAUSED", "ACTIVE", "CLOSED"]) {
      await manager.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
      await manager.getByLabel("Trạng thái dự án").selectOption(status);
      await saved(manager, "/manager/projects/" + project.id, "PUT", () =>
        manager.getByRole("button", { name: "Lưu thay đổi", exact: true }).click());
      const after = await api<Project & {status: string}>("TEAM_LEADER", leaderPath);
      expect(after).toMatchObject({ projectCode: project.projectCode, status });
    }
    await manager.reload();
    await manager.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
    await expect(manager.getByLabel("Trạng thái dự án").getByRole("option")).toHaveCount(1);
    await expect(manager.getByLabel("Trạng thái dự án")).toHaveValue("CLOSED");
  } finally {
    await Promise.all([manager.close(), leader.close(), employee.close()]);
  }
});

test("CFO and Manager approve internal funding in their UIs and originators see the same decisions", async ({ browser, baseURL }, info) => {
  const [cfo, manager, leader] = await Promise.all(
    (["CFO", "MANAGER", "TEAM_LEADER"] as const).map(role => rolePage(browser, baseURL!, role)));
  try {
    const id = randomUUID().slice(0, 8);
    const project = await api<Project>("MANAGER", "/manager/projects", "POST", {
      name: "UAT fund " + id, totalBudget: 10000, teamLeaderId: login("TEAM_LEADER").user.id,
    });
    await api("MANAGER", "/manager/projects/" + project.id, "PUT", { status: "ACTIVE" });
    const departmentRequest = await api<RequestRecord>("MANAGER", "/requests", "POST", {
      type: "DEPARTMENT_TOPUP", amount: 2000, description: "UAT department " + id,
    });
    const cfoComment = "Approved department " + id;
    await decide(cfo, "/cfo/approvals", departmentRequest, "approve", cfoComment);
    const projectRequest = await api<RequestRecord>("TEAM_LEADER", "/requests", "POST", {
      type: "PROJECT_TOPUP", amount: 1000, projectId: project.id, description: "UAT project " + id,
    });
    const managerComment = "Approved project " + id;
    await decide(manager, "/manager/approvals", projectRequest, "approve", managerComment);
    for (const [page, role, request, comment] of [
      [manager, "MANAGER", departmentRequest, cfoComment], [leader, "TEAM_LEADER", projectRequest, managerComment],
    ] as const) {
      const detail = await api<RequestRecord>(role, "/requests/" + request.id);
      expect(detail).toMatchObject({ id: request.id, requestCode: request.requestCode, status: "PAID", approvedAmount: request.amount });
      expect(detail.timeline).toContainEqual(expect.objectContaining({ action: "APPROVE", comment }));
      await page.goto("/requests/" + request.id);
      await expect(page.getByText(request.requestCode, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(comment, { exact: false }).first()).toBeVisible();
    }
    expect((await api<Project>("MANAGER", "/manager/projects/" + project.id)).availableBudget).toBe(1000);
    for (const [page, detailPath, record] of [
      [cfo, "/cfo/approvals/", departmentRequest], [manager, "/manager/approvals/", projectRequest],
    ] as const) {
      await page.goto(detailPath + record.id);
      await expect(page.getByText("Số tiền đã duyệt", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Duyệt", exact: true })).toHaveCount(0);
    }
    const rejected = await api<RequestRecord>("MANAGER", "/requests", "POST", {
      type: "DEPARTMENT_TOPUP", amount: 1000, description: "UAT declined " + id,
    });
    const reason = "Cần bổ sung chứng từ " + id;
    await decide(cfo, "/cfo/approvals", rejected, "reject", reason);
    const declined = await api<RequestRecord>("MANAGER", "/requests/" + rejected.id);
    expect(declined).toMatchObject({ status: "REJECTED", rejectReason: reason });
    await cfo.goto("/cfo/approvals/" + rejected.id);
    await expect(cfo.getByText("Số tiền đã duyệt", { exact: true }).locator("+ p")).toHaveText(/^0\s*[₫đ]?$/i);
    await expect(cfo.getByText("Trước khi trừ", { exact: true })).toHaveCount(0);
    await info.attach("internal-approval.json", { contentType: "application/json", body: JSON.stringify({
      project: project.projectCode, departmentRequest: departmentRequest.requestCode, projectRequest: projectRequest.requestCode,
    }) });
  } finally {
    await Promise.all([cfo.close(), manager.close(), leader.close()]);
  }
});

test("Employee sees Team Leader rejection and cancellation removes an advance from the pending queue", async ({ browser, baseURL }) => {
  const [employee, leader] = await Promise.all(
    (["EMPLOYEE", "TEAM_LEADER"] as const).map(role => rolePage(browser, baseURL!, role)));
  try {
    const projects = await api<Project[]>("EMPLOYEE", "/projects?status=ACTIVE");
    const project = projects.find(p => p.currentPhaseId && p.availableBudget >= 1000);
    expect(project, "Seed an active funded project shared by the Employee and Team Leader").toBeTruthy();
    const categories = await api<{ items: { id: number }[] }>("EMPLOYEE", "/projects/" + project!.currentPhaseId);
    const suffix = randomUUID().slice(0, 8);
    const submit = (description: string) => api<RequestRecord>("EMPLOYEE", "/requests", "POST", {
      type: "ADVANCE", amount: 1000, projectId: project!.id, phaseId: project!.currentPhaseId,
      categoryId: categories.items[0].id, description: description + " " + suffix,
    });
    const rejected = await submit("Reject advance");
    const reason = "Thiếu kế hoạch mua sắm " + suffix;
    await decide(leader, "/team-leader/approvals", rejected, "reject", reason);
    const result = await api<RequestRecord>("EMPLOYEE", "/requests/" + rejected.id);
    expect(result).toMatchObject({ requestCode: rejected.requestCode, status: "REJECTED", rejectReason: reason });
    await leader.goto("/team-leader/approvals/" + rejected.id);
    await expect(leader.getByText("Số tiền đã duyệt", { exact: true }).locator("+ p")).toHaveText(/^0\s*[₫đ]?$/i);
    await expect(leader.getByText("Chi phí hiện tại / hạn mức", { exact: true })).toBeVisible();
    await employee.goto("/requests/" + rejected.id);
    await expect(employee.getByText(reason, { exact: false }).first()).toBeVisible();

    const cancelled = await submit("Cancel advance");
    const pending = () => api<{ items: { id: number }[] }>("TEAM_LEADER", "/team-leader/approvals?status=PENDING&search=" + cancelled.requestCode);
    expect((await pending()).items.map(item => item.id)).toContain(cancelled.id);
    await employee.goto("/requests/" + cancelled.id);
    await employee.getByRole("button", { name: "Hủy yêu cầu", exact: true }).click();
    await saved(employee, "/requests/" + cancelled.id, "DELETE", () =>
      employee.getByRole("button", { name: "Xác nhận", exact: true }).click());
    expect((await api<RequestRecord>("EMPLOYEE", "/requests/" + cancelled.id)).status).toBe("CANCELLED");
    expect((await pending()).items.map(item => item.id)).not.toContain(cancelled.id);
  } finally {
    await Promise.all([employee.close(), leader.close()]);
  }
});

test("Manager hands a project from one signed-in team leader to another", async ({ browser, baseURL }, info) => {
  type Staff = { id: number; email: string; role: string; departmentId: number };
  type ProjectTeam = Project & { members: {userId: number; projectRole: string}[] };
  const owner = await api<Staff>("ADMIN", "/admin/users/" + login("TEAM_LEADER").user.id);
  const candidates = await api<{items: Staff[]}>("ADMIN", "/admin/users?role=TEAM_LEADER&status=ACTIVE&search=team_leader.&limit=100");
  const next = candidates.items.find(user => user.id !== owner.id && user.departmentId !== owner.departmentId
    && /^team_leader\.[a-z0-9]+@integration\.invalid$/i.test(user.email));
  if (!next) throw new Error("Seed a second integration Team Leader in the isolated database");
  const fixture = JSON.parse(readFileSync(authFile!, "utf8")) as { ONBOARDING: { temporaryPassword: string } };
  const [manager, oldLeader, newLeader] = await Promise.all([
    rolePage(browser, baseURL!, "MANAGER"), rolePage(browser, baseURL!, "TEAM_LEADER"), browser.newPage({ baseURL }),
  ]);
  const personPath = "/admin/users/" + next.id;
  let projectId: number | undefined;
  try {
    const reassigned = await api<Staff>("ADMIN", personPath, "PUT", { departmentId: owner.departmentId });
    expect(reassigned).toMatchObject({ id: next.id, role: "TEAM_LEADER", departmentId: owner.departmentId });
    await newLeader.goto("/login");
    await newLeader.getByPlaceholder("your.name@ifms.vn").fill(next.email);
    await newLeader.getByPlaceholder("Nhập mật khẩu").fill(fixture.ONBOARDING.temporaryPassword);
    const [signedIn] = await Promise.all([
      newLeader.waitForResponse(match("/auth/login", "POST")),
      newLeader.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
    ]);
    expect(signedIn.status()).toBe(200);
    expect((await signedIn.json()).data.user).toMatchObject({id: next.id, role: "TEAM_LEADER"});
    await expect(newLeader).toHaveURL(/\/dashboard/);
    const project = await api<Project>("MANAGER", "/manager/projects", "POST", {
      name: "UAT handover " + randomUUID().slice(0, 8), totalBudget: 10000, teamLeaderId: owner.id,
    });
    projectId = project.id;
    const listPath = "/team-leader/projects?search=" + encodeURIComponent(project.projectCode);
    const checkList = async (page: Page, assigned: boolean) => {
      await page.goto(listPath);
      const [response] = await Promise.all([
        page.waitForResponse(match("/team-leader/projects", "GET")), page.reload(),
      ]);
      expect(response.status()).toBe(200);
      const result = (await response.json()).data.items as Project[];
      expect(result.some(row => row.id === project.id)).toBe(assigned);
      await expect(page.getByText(project.projectCode, {exact: true})).toHaveCount(assigned ? 1 : 0);
    };
    await Promise.all([checkList(oldLeader, true), checkList(newLeader, false)]);
    await manager.goto("/manager/projects/" + project.id);
    await manager.getByRole("button", { name: "Sửa thông tin", exact: true }).click();
    const leaderSelector = manager.locator("select").filter({has: manager.locator('option[value="' + next.id + '"]')});
    await leaderSelector.selectOption(String(next.id));
    const updated = await saved<ProjectTeam>(manager, "/manager/projects/" + project.id, "PUT", () =>
      manager.getByRole("button", {name: "Lưu thay đổi", exact: true}).click());
    expect(updated.members.filter(member => member.projectRole === "LEADER").map(member => member.userId)).toEqual([next.id]);
    expect(updated.members).toContainEqual(expect.objectContaining({userId: owner.id, projectRole: "MEMBER"}));
    await Promise.all([checkList(oldLeader, false), checkList(newLeader, true)]);
    const managedPath = "/team-leader/projects/" + project.id;
    await newLeader.goto(managedPath);
    await newLeader.getByRole("button", {name: "+ Tạo giai đoạn", exact: true}).click();
    const drawer = newLeader.locator("aside").filter({has: newLeader.getByRole("heading", {name: "Tạo giai đoạn mới"})});
    const phaseName = "Handover phase " + project.id;
    await drawer.getByPlaceholder("Tên giai đoạn").fill(phaseName);
    await drawer.getByPlaceholder("Ngân sách").fill("1000");
    const today = new Date().toISOString().slice(0, 10);
    await drawer.locator("input[type=date]").first().fill(today);
    await drawer.locator("input[type=date]").last().fill(today);
    const phase = await saved<Phase>(newLeader, managedPath + "/phases", "POST", () =>
      drawer.getByRole("button", {name: "Tạo giai đoạn", exact: true}).click());
    await oldLeader.goto("/projects/" + project.id);
    await expect(oldLeader.getByText(phase.phaseCode, {exact: true})).toBeVisible();
    await expect(oldLeader.getByRole("button", {name: "+ Tạo giai đoạn", exact: true})).toHaveCount(0);
    await info.attach("leader-handover.json", {contentType:"application/json", body: JSON.stringify({
      projectCode: project.projectCode, phaseCode: phase.phaseCode, oldLeaderId: owner.id, newLeaderId: next.id,
    })});
  } finally {
    try {
      if (projectId !== undefined) {
        const team = await api<ProjectTeam>("MANAGER", "/manager/projects/" + projectId, "PUT", {teamLeaderId: owner.id});
        if (team.members.some(member => member.userId === next.id)) {
          await api("TEAM_LEADER", "/team-leader/projects/" + projectId + "/members/" + next.id, "DELETE");
        }
      }
    } finally {
      try {
        const restored = await api<Staff>("ADMIN", personPath, "PUT", {departmentId: next.departmentId});
        expect(restored.departmentId).toBe(next.departmentId);
      } finally {
        await Promise.all([manager.close(), oldLeader.close(), newLeader.close()]);
      }
    }
  }
});
