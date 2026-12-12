import { expect, test, type Page } from "@playwright/test";
import { api, assignedProject, attach, authFile, fixtureSql, rolePage, session } from "./acceptance-fixtures";
import { formatCurrency } from "../../lib/format";

test.skip(!authFile,"Requires the local IFMS fixture");

type Point={label:string;inflow:number;outflow:number};
type Cash={period:string;points:Point[];totalInflow:number;totalOutflow:number};

async function checkAxes(page:Page,heading:string,labels:string[]) {
  await expect(page.getByRole("heading",{name:heading,exact:true})).toBeVisible();
  const ticks=()=>page.locator(".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value").allTextContents();
  await expect.poll(async()=>(await ticks()).slice(-1),
    {message:`Expected final chart label from ${JSON.stringify(labels)}`}).toEqual(labels.slice(-1));
  const actual=await ticks();
  expect(actual.every(label=>labels.includes(label))).toBe(true);
  return actual;
}

test("Browser reports charts use the selected cash-flow periods and the Employee's own spending",async({browser,baseURL},info)=>{
  test.slow();
  const [admin,accountant,employee]=await Promise.all((["ADMIN","ACCOUNTANT","EMPLOYEE"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const [adminFlow,employeeTotal]=[
      fixtureSql<{inflow:number;outflow:number}>(`SELECT json_build_object('inflow',coalesce(sum(e.amount) FILTER(WHERE direction='CREDIT'),0),
         'outflow',coalesce(sum(e.amount) FILTER(WHERE direction='DEBIT'),0)) FROM ledger_entries e JOIN wallets w ON w.id=e.wallet_id
         WHERE w.owner_type='COMPANY_FUND' AND w.owner_id=1 AND e.created_at>=date_trunc('month',CURRENT_DATE) AND e.created_at<date_trunc('month',CURRENT_DATE)+interval '1 month'`),
      fixtureSql<{chiTieu:number;tamUng:number}>(`SELECT json_build_object('chiTieu',coalesce(sum(approved_amount) FILTER(WHERE type IN ('EXPENSE','REIMBURSE')),0),
        'tamUng',coalesce(sum(approved_amount) FILTER(WHERE type='ADVANCE'),0)) FROM requests WHERE requester_id=${Number(session("EMPLOYEE").user.id)}
        AND status='PAID' AND paid_at>=date_trunc('month',CURRENT_DATE) AND paid_at<date_trunc('month',CURRENT_DATE)+interval '1 month'`),
    ];
    const evidence=[];
    for(const [page,role,unit] of [[admin,"ADMIN","raw"],[accountant,"ACCOUNTANT","million"]] as const){
      await page.setViewportSize({width:1530,height:1000});
      await page.goto("/dashboard");
      for(const [button,period] of [["Năm 2025","fy2025"],["Năm nay","ytd"],["6 tháng","last6m"]] as const){
        const snapshot=await api<Cash>(role,`/dashboard/analytics/cashflow?period=${period}&unit=${unit}`);
        await page.getByRole("button",{name:button,exact:true}).click();
        expect(snapshot.period).toBe(period);
        expect(snapshot.points.length).toBe(period==="fy2025"?12:period==="last6m"?6:Number(new Date().toLocaleDateString("en",{month:"numeric",timeZone:"Asia/Ho_Chi_Minh"})));
        if(role==="ADMIN"){
          await expect(page.getByText("Tổng dòng vào",{exact:true}).locator("..")).toContainText(formatCurrency(snapshot.totalInflow));
          await expect(page.getByText("Tổng dòng ra",{exact:true}).locator("..")).toContainText(formatCurrency(snapshot.totalOutflow));
        }
        let ticks: string[];
        try {
          ticks=await checkAxes(page,"Xu hướng dòng tiền",snapshot.points.map(item=>item.label));
        } catch(error){
          const section=page.getByRole("heading",{name:"Xu hướng dòng tiền",exact:true}).locator("../../..");
          await attach(info,"chart-diagnostic",{role,period,content:(await section.innerText()).slice(0,1200),
            svg:await section.locator("svg").evaluateAll(parts=>parts.map(part=>({className:part.getAttribute("class"),
              text:part.textContent,children:[...part.querySelectorAll("g[class]")].map(child=>child.getAttribute("class")).slice(0,25)})))});
          throw error;
        }
        if(period==="last6m"){
          const factor=unit==="million"?1_000_000:1;
          const scale=(amount:number)=>unit==="million"?Number((amount/factor).toFixed(2)):amount;
          expect(snapshot.points.at(-1)).toMatchObject({inflow:scale(adminFlow.inflow),outflow:scale(adminFlow.outflow)});
        }
        evidence.push({role,period,unit,ticks,inflow:snapshot.totalInflow,outflow:snapshot.totalOutflow});
      }
    }
    const departments=await api<{deptSpending:{deptId:number;deptName:string;spent:number}[]}>("ADMIN","/dashboard/admin/analytics");
    const departmentCard=admin.getByRole("heading",{name:"Chi phí dự án theo phòng ban"}).locator("../..");
    const total=departments.deptSpending.reduce((sum,row)=>sum+row.spent,0);
    await expect(departmentCard.getByText(`Tổng ${formatCurrency(total)}`,{exact:true})).toBeVisible();
    await employee.goto("/dashboard");
    const spending=await api<{points:{label:string;chiTieu:number;tamUng:number}[]}>("EMPLOYEE","/dashboard/analytics/employee");
    expect(spending.points).toHaveLength(6);
    expect(spending.points.at(-1)).toMatchObject(employeeTotal);
    const labels=await checkAxes(employee,"Chi tiêu theo tháng",spending.points.map(item=>item.label));
    await attach(info,"report-charts",{cashFlow:evidence,currentMonthFromLedger:adminFlow,departments:departments.deptSpending,
      employee:{labels,points:spending.points,currentMonthFromRequests:employeeTotal}});
  } finally {await Promise.all([admin.close(),accountant.close(),employee.close()]);}
});

type Approval={id:number;requestCode:string;status:string;type:string;amount:number};
test("Browser reports CFO and Leader filter approvals and Manager filters their active projects",async({browser,baseURL},info)=>{
  const [cfo,leader,manager]=await Promise.all((["CFO","TEAM_LEADER","MANAGER"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const {project}=await assignedProject();
    const entries=[];
    for(const [page,role,path,placeholder,params] of [
      [cfo,"CFO","/cfo/approvals","Tìm theo mã yêu cầu, phòng ban, Manager...","status=PAID"],
      [leader,"TEAM_LEADER","/team-leader/approvals","Tìm mã YC, tên nhân viên...","status=APPROVED_BY_TEAM_LEADER&type=EXPENSE"],
    ] as const){
      const source=(await api<{items:Approval[]}>(role,`${path}?${params}&limit=30`)).items[0];
      expect(source).toBeTruthy();
      await page.goto(path);
      await page.getByRole("button",{name:"Đã duyệt",exact:true}).click();
      await expect(page).toHaveURL(url=>url.searchParams.get("tab")==="approved");
      if(role==="TEAM_LEADER"){
        await page.getByRole("button",{name:"Chi phí",exact:true}).click();
        await expect(page).toHaveURL(url=>url.searchParams.get("type")==="EXPENSE");
      }
      await page.getByPlaceholder(placeholder).fill(source.requestCode);
      await expect(page).toHaveURL(url=>url.searchParams.get("search")===source.requestCode);
      await expect(page.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
      const listed=await api<{items:Approval[]}>(role,`${path}?${params}&search=${encodeURIComponent(source.requestCode)}`);
      expect(listed.items.map(item=>item.id)).toEqual([source.id]);
      await page.reload();
      await expect(page.getByPlaceholder(placeholder)).toHaveValue(source.requestCode);
      await expect(page.getByText(source.requestCode,{exact:true}).first()).toBeVisible();
      entries.push({role,params,source,listed:listed.items.map(item=>item.id)});
    }
    await manager.goto("/manager/projects");
    await manager.getByRole("button",{name:"Đang hoạt động",exact:true}).click();
    await expect(manager).toHaveURL(url=>url.searchParams.get("status")==="ACTIVE");
    await manager.getByPlaceholder("Tìm mã hoặc tên dự án...").fill(project.projectCode);
    await expect(manager).toHaveURL(url=>url.searchParams.get("search")===project.projectCode);
    await expect(manager.getByText(project.name,{exact:true}).first()).toBeVisible();
    const projects=await api<{items:{id:number;status:string}[]}>("MANAGER",`/manager/projects?status=ACTIVE&search=${project.projectCode}`);
    expect(projects.items).toEqual([expect.objectContaining({id:project.id,status:"ACTIVE"})]);
    await attach(info,"report-filters",{entries,project,managerResults:projects.items.map(item=>item.id)});
  } finally {await Promise.all([cfo.close(),leader.close(),manager.close()]);}
});

test("Browser reports Admin, Manager and Leader filter the same Employee within their own scopes",async({browser,baseURL},info)=>{
  const [admin,manager,leader]=await Promise.all((["ADMIN","MANAGER","TEAM_LEADER"] as const).map(role=>rolePage(browser,baseURL!,role)));
  try {
    const employee=session("EMPLOYEE").user;
    const {project}=await assignedProject();
    const filter=async(page:Page,placeholder:string)=>{
      await page.getByPlaceholder(placeholder).fill(employee.email);
      await expect(page).toHaveURL(url=>url.searchParams.get("search")===employee.email);
      await expect(page.getByText(employee.fullName,{exact:true}).filter({visible:true}).first()).toBeVisible();
    };

    await admin.goto("/admin/users");
    await admin.getByRole("combobox").filter({has:admin.getByRole("option",{name:"Tất cả vai trò",exact:true})}).selectOption("EMPLOYEE");
    await expect(admin).toHaveURL(url=>url.searchParams.get("role")==="EMPLOYEE");
    await admin.getByRole("combobox").filter({has:admin.getByRole("option",{name:"Tất cả trạng thái",exact:true})}).selectOption("ACTIVE");
    await expect(admin).toHaveURL(url=>url.searchParams.get("status")==="ACTIVE");
    await filter(admin,"Tìm theo tên, email, mã nhân viên...");

    await manager.goto("/manager/department");
    await manager.getByRole("button",{name:"Nhân viên",exact:true}).click();
    await expect(manager).toHaveURL(url=>url.searchParams.get("role")==="EMPLOYEE");
    await filter(manager,"Tìm theo tên, mã nhân viên, email...");

    await leader.goto("/team-leader/team");
    await expect(leader.locator(`select option[value="${project.id}"]`)).toHaveCount(1);
    await leader.getByRole("combobox").selectOption(String(project.id));
    await expect(leader).toHaveURL(url=>url.searchParams.get("projectId")===String(project.id));
    await filter(leader,"Tìm theo tên, mã, email...");

    const email=encodeURIComponent(employee.email);
    const lists=await Promise.all([
      api<{items:{id:number;role:string;status:string}[]}>("ADMIN",`/admin/users?role=EMPLOYEE&status=ACTIVE&search=${email}`),
      api<{items:{id:number;role:string}[]}>("MANAGER",`/manager/department/members?role=EMPLOYEE&search=${email}`),
      api<{items:{id:number;projects:{id:number;projectId:number}[]}[]}>("TEAM_LEADER",`/team-leader/team-members?projectId=${project.id}&search=${email}`),
    ]);
    for(const list of lists)expect(list.items.map(row=>row.id)).toEqual([employee.id]);
    expect(lists[0].items[0]).toMatchObject({role:"EMPLOYEE",status:"ACTIVE"});
    expect(lists[1].items[0]).toMatchObject({role:"EMPLOYEE"});
    const adminStats=admin.getByRole("region",{name:"Thống kê người dùng"});
    for(const [label,count] of [
      ["Tổng theo bộ lọc",lists[0].items.length],
      ["Đang hoạt động · trang này",lists[0].items.filter(item=>item.status==="ACTIVE").length],
      ["Đã khóa · trang này",lists[0].items.filter(item=>item.status==="LOCKED").length],
    ] as const){
      await expect(adminStats.getByText(label,{exact:true}).locator("..").getByText(String(count),{exact:true})).toBeVisible();
    }
    await attach(info,"report-people-filters",{employee:employee.id,project:project.id,urls:[admin.url(),manager.url(),leader.url()]});
  } finally {await Promise.all([admin.close(),manager.close(),leader.close()]);}
});
