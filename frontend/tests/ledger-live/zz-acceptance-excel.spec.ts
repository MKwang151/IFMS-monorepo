import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { api, assignedProject, attach, authFile, day, fillTemplate, fixtureSql, raw, reply, responseData, rolePage, session } from "./acceptance-fixtures";

test.skip(!authFile,"Requires the local IFMS fixture");

type Preview={batchId:string;state:string;dataset:string;errorRows:number;validRows:number;totalRows:number;results:string[];errors:{row:number;message:string}[]};
type Dataset={code:string;importEnabled:boolean};
type RoleRow={id:number;name:string};
const token=()=>randomUUID().slice(0,8).toUpperCase();

async function importRow(page:Page,info:TestInfo,dataset:string,title:string,values:(string|number)[],invalid?:(string|number)[]) {
  const titleText=page.getByText(title,{exact:true});
  await expect(titleText).toBeAttached();
  const closed=page.locator("details:not([open])").filter({has:titleText});
  if(await closed.count())await closed.locator("summary").click();
  const panel=page.locator("section").filter({has:page.getByRole("heading",{name:title,exact:true})});
  const download=page.waitForEvent("download");
  await panel.getByRole("button",{name:"Tải mẫu Excel",exact:true}).click();
  const template=info.outputPath(`${dataset}-template.xlsx`);
  await (await download).saveAs(template);
  const preview=async(row:(string|number)[],name:string)=>{
    const path=info.outputPath(`${dataset}-${name}.xlsx`);
    fillTemplate(template,path,row);
    const checked=reply(page,`/spreadsheets/${dataset}/preview`);
    await panel.locator('input[type=file][accept=".xlsx"]').setInputFiles(path);
    return responseData<Preview>(await checked);
  };
  let rejected:Preview|undefined;
  if(invalid){
    rejected=await preview(invalid,"invalid");
    expect(rejected).toMatchObject({errorRows:1,validRows:0,errors:[expect.objectContaining({row:2})]});
    await expect(panel.getByRole("button",{name:"Nhập 0 dòng",exact:true})).toBeDisabled();
  }
  const draft=await preview(values,"valid");
  expect(draft).toMatchObject({dataset,errorRows:0,validRows:1,totalRows:1});
  expect(draft.batchId).toMatch(/^[\da-f-]{36}$/i);
  await panel.getByRole("button",{name:"Nhập 1 dòng",exact:true}).click();
  const saved=reply(page,`/spreadsheets/batches/${draft.batchId}/commit`);
  const reloaded=page.waitForEvent("framenavigated",frame=>frame===page.mainFrame());
  await page.getByRole("button",{name:"Nhập dữ liệu",exact:true}).click();
  expect((await saved).status()).toBe(200);
  await reloaded;
  await page.waitForLoadState("domcontentloaded");
  // The import panel reloads the document as soon as it receives a committed batch.
  const committed=fixtureSql<Preview>(`SELECT result FROM excel_import_batches WHERE id='${draft.batchId}' AND state='COMMITTED'`);
  expect(committed).toMatchObject({state:"COMMITTED",totalRows:1,errorRows:0});
  expect(committed.results).toHaveLength(1);
  return {batchId:draft.batchId,result:committed.results[0],invalid:rejected?.errors};
}

test("Browser Excel Admin imports department and staff and Manager sees the assigned employee",async({browser,baseURL},info)=>{
  test.slow();
  const [admin,manager]=await Promise.all((["ADMIN","MANAGER"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const suffix=token();
    const code="X"+suffix;
    const deptName="Phòng Excel "+suffix;
    const roles=await api<RoleRow[]>("ADMIN","/admin/roles");
    const roleId=roles.find(role=>role.name==="EMPLOYEE")!.id;
    const fixture=await api<{departmentId:number}>("ADMIN",`/admin/users/${session("EMPLOYEE").user.id}`);
    const managerId=session("MANAGER").user.id;
    await admin.goto("/admin/departments");
    const department=await importRow(admin,info,"departments","Nhập phòng ban",[code,deptName,"",25000]);
    const deptId=Number(department.result.split(":")[1]);
    await admin.goto("/admin/departments/"+deptId);
    await expect(admin.getByRole("heading",{name:deptName,exact:true})).toBeVisible();
    expect(await api("ADMIN",`/admin/departments/${deptId}`)).toMatchObject({id:deptId,code,name:deptName});
    const email=`excel.${suffix.toLowerCase()}@integration.invalid`;
    const name=`Nhân viên Excel ${suffix}`;
    await admin.goto("/admin/users");
    const employee=await importRow(admin,info,"employees","Nhập nhân sự",[name,email,String(roleId),String(fixture.departmentId)]);
    const userId=Number(employee.result.split(":")[1]);
    await admin.goto(`/admin/users/${userId}`);
    await expect(admin.getByText(email,{exact:true}).first()).toBeVisible();
    expect(await api("ADMIN",`/admin/users/${userId}`)).toMatchObject({id:userId,fullName:name,email,role:"EMPLOYEE",departmentId:fixture.departmentId});
    expect(await api("MANAGER",`/manager/department/members/${userId}`)).toMatchObject({id:userId,email});
    await manager.goto("/manager/department");
    await manager.getByPlaceholder("Tìm theo tên, mã nhân viên, email...").fill(email);
    await expect(manager.getByText(name,{exact:true}).first()).toBeVisible();
    expect((await api<Dataset[]>("MANAGER","/spreadsheets")).some(row=>row.code==="employees"&&row.importEnabled)).toBe(false);
    await attach(info,"excel-admin",{department,deptId,code,employee,userId,email,managerId});
  } finally { await Promise.all([admin.close(),manager.close()]); }
});

test("Browser Excel Manager imports a project and Leader imports phase member and category limit",async({browser,baseURL},info)=>{
  test.slow();
  const [manager,leader,employee]=await Promise.all((["MANAGER","TEAM_LEADER","EMPLOYEE"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const suffix=token();
    const projectName=`Dự án Excel ${suffix}`;
    const leaderId=session("TEAM_LEADER").user.id;
    const employeeId=session("EMPLOYEE").user.id;
    const {categoryId,phaseId:otherPhase}=await assignedProject();
    await manager.goto("/manager/projects");
    const project=await importRow(manager,info,"projects","Nhập dự án",[projectName,"Dự án thử Excel",50000,String(leaderId)]);
    const id=Number(project.result.split(":")[1]);
    const managerPath=`/manager/projects/${id}`;
    const leaderPath=`/team-leader/projects/${id}`;
    await manager.goto(managerPath);
    await expect(manager.getByRole("heading",{name:projectName,exact:true})).toBeVisible();
    await api("MANAGER",managerPath,"PUT",{status:"ACTIVE"});
    await leader.goto(leaderPath);
    await expect(leader.getByRole("heading",{name:projectName,exact:true})).toBeVisible();
    const phaseName=`Giai đoạn Excel ${suffix}`;
    const phase=await importRow(leader,info,"phases","Nhập giai đoạn",[phaseName,20000,day(),day()]);
    const phaseId=Number(phase.result.split(":")[1]);
    await leader.goto(leaderPath);
    await expect(leader.getByText(phaseName,{exact:true}).first()).toBeVisible();
    const position=`Thành viên Excel ${suffix}`;
    const member=await importRow(leader,info,"project-members","Nhập thành viên",[String(employeeId),position]);
    expect(member.result).toBe(`MEMBER:${employeeId}`);
    await leader.goto(leaderPath);
    const limit=await importRow(leader,info,"category-budgets","Nhập hạn mức danh mục",[String(phaseId),String(categoryId),17000],
      [String(otherPhase),String(categoryId),17000]);
    expect(limit.result).toBe(`BUDGET:${phaseId}:${categoryId}`);
    await leader.goto(leaderPath);
    await leader.getByRole("button",{name:"Ngân sách danh mục",exact:true}).click();
    const budget=await api<{categories:{categoryId:number;categoryName:string;budgetLimit:number}[]}>("TEAM_LEADER",`${leaderPath}/categories?phaseId=${phaseId}`);
    const category=budget.categories.find(row=>row.categoryId===categoryId)!;
    expect(category.budgetLimit).toBe(17000);
    await expect(leader.getByRole("row").filter({hasText:category.categoryName})).toContainText("17.000");
    await employee.goto(`/projects/${id}`);
    await expect(employee.getByRole("heading",{name:projectName,exact:true})).toBeVisible();
    await expect(employee.getByText(phaseName,{exact:true}).first()).toBeVisible();
    expect((await api<{currentPhaseId:number}>("EMPLOYEE",`/projects/${id}/phases`)).currentPhaseId).toBe(phaseId);
    const forbidden=await raw("EMPLOYEE",`/spreadsheets/phases/template?scope=${id}`);
    expect([400,401,403,404]).toContain(forbidden.status);
    const detail=await api<{projectCode:string;members:{userId:number;position:string}[]}>("MANAGER",managerPath);
    expect(detail.members).toContainEqual(expect.objectContaining({userId:employeeId,position}));
    await attach(info,"excel-project",{project,phase,member,limit,id,projectCode:detail.projectCode,phaseId,category,employeeId,forbidden:forbidden.status});
  } finally { await Promise.all([manager.close(),leader.close(),employee.close()]); }
});

test("Browser Excel Employee imports a request within their project and Leader sees it pending",async({browser,baseURL},info)=>{
  const [employee,leader,manager]=await Promise.all((["EMPLOYEE","TEAM_LEADER","MANAGER"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const {project,phaseId,categoryId}=await assignedProject();
    const text=`Yêu cầu Excel ${token()}`;
    await employee.goto("/requests");
    const imported=await importRow(employee,info,"requests","Nhập yêu cầu",["ADVANCE",String(project.id),String(phaseId),String(categoryId),"",1500,text,""],
      ["ADVANCE",String(project.id),String(phaseId),String(categoryId),"",999,text,"" ]);
    const id=Number(imported.result.split(":")[1]);
    const source=await api<{requestCode:string;status:string;amount:number}>("EMPLOYEE",`/requests/${id}`);
    expect(source).toMatchObject({status:"PENDING",amount:1500});
    await employee.goto(`/requests/${id}`);
    await expect(employee.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await leader.goto(`/team-leader/approvals/${id}`);
    await expect(leader.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
    await expect(leader.getByRole("button",{name:"Duyệt",exact:true})).toBeVisible();
    await manager.goto("/requests");
    await expect(manager.getByText("Nhập yêu cầu từ Excel",{exact:true})).toHaveCount(0);
    expect((await api<Dataset[]>("MANAGER","/spreadsheets")).some(row=>row.code==="requests"&&row.importEnabled)).toBe(false);
    await attach(info,"excel-requests",{imported,id,code:source.requestCode,status:source.status,amount:source.amount,project:project.id,phaseId,categoryId});
  } finally { await Promise.all([employee.close(),leader.close(),manager.close()]); }
});
