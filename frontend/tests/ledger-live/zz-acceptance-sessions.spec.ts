import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { api, assignedProject, attach, authFile, fixtureSql, origin, reply, responseData, rolePage, seedSession, session } from "./acceptance-fixtures";

test.skip(!authFile,"Requires the local IFMS fixture");

test("Browser sessions Admin enables and clears maintenance while Employee is using IFMS",async({browser,baseURL},info)=>{
  const [admin,employee]=await Promise.all((["ADMIN","EMPLOYEE"] as const).map(role=>rolePage(browser,baseURL!,role)));
  const settings="/admin/settings";
  const key="SYSTEM_MAINTENANCE_MODE";
  try {
    await employee.goto("/requests/new");
    await employee.getByPlaceholder("Nhập số tiền").fill("1350");
    await admin.goto(settings);
    const row=admin.getByText("Chế độ bảo trì hệ thống",{exact:true}).locator("../..");
    const set=async(value:"true"|"false")=>{
      await row.getByRole("combobox").selectOption(value);
      const changed=reply(admin,settings,"PUT");
      await row.getByRole("button",{name:"Lưu",exact:true}).click();
      await responseData(await changed);
      expect(await (await fetch(`${origin}/maintenance/status`)).json()).toMatchObject({data:value==="true"});
    };
    await set("true");
    await employee.locator('aside:visible a[href="/requests"]').click();
    await expect(employee).toHaveURL(/\/maintenance$/);
    await employee.getByRole("button",{name:"Thử lại"}).click();
    await expect(employee.getByRole("status")).toContainText("Bảo trì vẫn đang diễn ra");
    await admin.reload();
    await expect(row.getByRole("combobox")).toHaveValue("true");
    await set("false");
    await employee.getByRole("button",{name:"Thử lại"}).click();
    await expect(employee).toHaveURL(/\/dashboard$/);
    await employee.locator('aside:visible a[href="/requests"]').click();
    await expect(employee.getByRole("main").getByRole("heading",{name:"Yêu cầu của tôi",exact:true,level:1})).toBeVisible();
    await attach(info,"maintenance-live",{key,admin:session("ADMIN").user.id,employee:session("EMPLOYEE").user.id,states:[true,false]});
  } finally {
    if((await (await fetch(`${origin}/maintenance/status`)).json()).data)await api("ADMIN",settings,"PUT",{configs:[{key,value:"false"}]});
    await Promise.all([admin.close(),employee.close()]);
  }
});

test("Browser sessions Admin changes and restores a live Employee role and its permissions",async({browser,baseURL},info)=>{
  const [admin,person]=await Promise.all((["ADMIN","PAYROLL_EMPLOYEE"] as const).map(role=>rolePage(browser,baseURL!,role)));
  const personId=session("PAYROLL_EMPLOYEE").user.id;
  const personPath=`/admin/users/${personId}`;
  const original=await api<{role:string}>("ADMIN",personPath);
  try {
    expect(original.role).toBe("EMPLOYEE");
    await person.goto("/requests");
    await expect(person.getByRole("main").getByRole("heading",{name:"Yêu cầu của tôi",exact:true,level:1})).toBeVisible();
    const listed=person.waitForResponse(response=>response.url().endsWith("/api/v1/users/stream")&&response.status()===200);
    await person.reload();
    await listed;
    await admin.goto(personPath);
    const change=async(role:"EMPLOYEE"|"TEAM_LEADER")=>{
      await admin.getByRole("button",{name:"Sửa thông tin"}).click();
      await admin.getByLabel("Vai trò",{exact:true}).selectOption(role);
      const saved=reply(admin,personPath,"PUT");
      await admin.getByRole("button",{name:"Lưu cập nhật"}).click();
      const confirmation=admin.getByRole("dialog").filter({hasText:"Đổi vai trò của"});
      await expect(confirmation).toContainText(session("PAYROLL_EMPLOYEE").user.email);
      await confirmation.getByRole("button",{name:"Xác nhận",exact:true}).click();
      expect(await responseData(await saved)).toMatchObject({id:personId,role});
    };
    const teamLink=person.locator('aside:visible a[href="/team-leader/approvals"]');
    await expect(teamLink).toHaveCount(0);
    await change("TEAM_LEADER");
    await expect(teamLink).toBeVisible({timeout:10_000});
    const allowed=reply(person,"/team-leader/approvals","GET");
    await teamLink.click();
    expect((await allowed).status()).toBe(200);
    await person.reload();
    await expect(teamLink).toBeVisible();
    await change("EMPLOYEE");
    await expect(person).toHaveURL(/\/dashboard$/);
    await expect(teamLink).toHaveCount(0);
    await person.reload();
    await expect(teamLink).toHaveCount(0);
    const result=await fetch(`${origin}/team-leader/approvals`,{headers:{Authorization:`Bearer ${session("PAYROLL_EMPLOYEE").accessToken}`}});
    expect(result.status).toBe(403);
    await attach(info,"role-live",{id:personId,roles:["EMPLOYEE","TEAM_LEADER","EMPLOYEE"],restoredPermission:result.status});
  } finally {
    if((await api<{role:string}>("ADMIN",personPath)).role!==original.role){
      const roles=await api<{id:number;name:string}[]>("ADMIN","/admin/roles");
      await api("ADMIN",personPath,"PUT",{roleId:roles.find(item=>item.name===original.role)!.id});
    }
    await Promise.all([admin.close(),person.close()]);
  }
});

type Notice={id:number;isRead:boolean;type:string;refId:number;title:string;message:string};
type StreamProbe={disconnect:()=>void;opens:number;drops:number;events:Notice[];connected:number;errors:string[]};

async function instrument(page:Page) {
  await page.addInitScript(()=>{
    let stream:AbortController|undefined;
    const probe:StreamProbe={opens:0,drops:0,events:[],connected:0,errors:[],disconnect:()=>stream?.abort()};
    Object.assign(window,{ifmsStreamProbe:probe});
    const fetchOriginal=window.fetch.bind(window);
    window.fetch=async(input,init)=>{
      const target=new URL(input instanceof Request?input.url:input,location.origin);
      if(target.pathname!=="/api/v1/users/stream")return fetchOriginal(input,init);
      const controller=new AbortController();
      stream=controller;
      controller.signal.addEventListener("abort",()=>{probe.drops++;},{once:true});
      const signal=init?.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal;
      const response=await fetchOriginal(input,{...init,signal});
      if(response.ok&&response.headers.get("content-type")?.startsWith("text/event-stream")){
        probe.opens++;
        const reader=response.clone().body!.getReader();
        void (async()=>{
          const decoder=new TextDecoder();
          let buffer="";
          try {
            for(;;){
              const {done,value}=await reader.read();
              if(done)break;
              buffer+=decoder.decode(value,{stream:true});
              const boundary=buffer.indexOf("\n\n");
              if(boundary<0)continue;
              if(buffer.startsWith("event:connected\n"))probe.connected++;
              void reader.cancel();
              break;
            }
          } catch(error){probe.errors.push(String(error));}
        })();
      }
      return response;
    };
    window.addEventListener("notifications:new",event=>probe.events.push((event as CustomEvent<Notice>).detail));
  });
}

test("Browser sessions two reconnected tabs get a real notification stream and synchronize reading",async({browser,baseURL},info)=>{
  test.slow();
  const context=await browser.newContext({baseURL});
  const employee=await context.newPage();
  await seedSession(employee,"EMPLOYEE",baseURL!);
  const second=await context.newPage();
  const leader=await rolePage(browser,baseURL!,"TEAM_LEADER");
  const probe=(page:Page)=>page.evaluate(()=> (window as unknown as {ifmsStreamProbe?:StreamProbe}).ifmsStreamProbe);
  try {
    const tabs=[employee,second];
    await Promise.all(tabs.map(instrument));
    await Promise.all(tabs.map(page=>page.goto("/notifications")));
    const connections=async(page:Page)=>(await probe(page))!.connected;
    for(const tab of tabs)await expect.poll(()=>connections(tab)).toBeGreaterThan(0);
    const opens=await Promise.all(tabs.map(connections));
    await employee.context().setOffline(true);
    await Promise.all(tabs.map(tab=>tab.evaluate(()=> (window as unknown as {ifmsStreamProbe:StreamProbe}).ifmsStreamProbe.disconnect())));
    for(const tab of tabs)await expect.poll(async()=>(await probe(tab))?.drops??0).toBeGreaterThan(0);
    await employee.context().setOffline(false);
    for(const [index,tab] of tabs.entries())await expect.poll(()=>connections(tab),{timeout:15_000}).toBeGreaterThan(opens[index]);

    const unread=()=>api<number>("EMPLOYEE","/notifications/unread-count");
    const before=await unread();
    const {project,phaseId,categoryId}=await assignedProject();
    const source=await api<{id:number;requestCode:string}>("EMPLOYEE","/requests","POST",{type:"ADVANCE",amount:1000,
      description:`Nghiệm thu SSE ${randomUUID().slice(0,8)}`,projectId:project.id,phaseId,categoryId});
    const path=`/team-leader/approvals/${source.id}`;
    await leader.goto(path);
    await leader.getByRole("button",{name:"Từ chối",exact:true}).click();
    await leader.locator("textarea:visible").fill("Từ chối phiếu thử để phát thông báo IFMS cho người gửi");
    const decision=reply(leader,`${path}/reject`);
    await leader.getByRole("button",{name:"Xác nhận từ chối",exact:true}).click();
    await responseData(await decision);
    const matching=(page:Page)=>probe(page).then(state=>state!.events.filter(row=>row.refId===source.id));
    for(const tab of tabs)await expect.poll(async()=>(await matching(tab)).length,{timeout:15_000}).toBe(1);
    const [notice]=await matching(employee);
    expect(await matching(second)).toEqual([notice]);
    expect(notice.isRead).toBe(false);
    await expect.poll(unread).toBe(before+1);
    const noticeRow=(page:Page)=>page.getByRole("button").filter({hasText:notice.title}).filter({hasText:notice.message});
    for(const tab of tabs){
      await expect(noticeRow(tab)).toHaveCount(1);
      await expect(tab.getByRole("button",{name:`Chưa đọc (${before+1})`,exact:true})).toBeVisible();
    }
    await second.getByRole("button",{name:`Chưa đọc (${before+1})`,exact:true}).click();
    await noticeRow(employee).click();
    await expect(employee).toHaveURL(url=>url.pathname===`/requests/${source.id}`);
    await expect(noticeRow(second)).toHaveCount(0);
    await expect(second.getByRole("button",{name:`Chưa đọc (${before})`,exact:true})).toBeVisible();
    const stored=(await api<{items:Notice[]}>("EMPLOYEE","/notifications?limit=100")).items.filter(row=>row.id===notice.id);
    expect(stored).toEqual([expect.objectContaining({refId:source.id,isRead:true})]);
    const other=(await api<{items:Notice[]}>("MANAGER","/notifications?limit=100")).items;
    expect(other.some(row=>row.id===notice.id)).toBe(false);
    expect(await unread()).toBe(before);
    const recipient=session("EMPLOYEE").user.id;
    const database=fixtureSql<{id:number;recipient:number;isRead:boolean;hasReadAt:boolean}[]>(`SELECT json_agg(json_build_object(
      'id',id,'recipient',user_id,'isRead',is_read,'hasReadAt',read_at IS NOT NULL))
      FROM notifications WHERE ref_type='REQUEST' AND type='REQUEST_REJECTED' AND ref_id=${Number(source.id)}`);
    expect(database).toEqual([{id:notice.id,recipient,isRead:true,hasReadAt:true}]);
    await second.reload();
    await expect(second.getByRole("button",{name:`Chưa đọc (${before})`,exact:true})).toBeVisible();
    await attach(info,"sse-live",{requestId:source.id,code:source.requestCode,noticeId:notice.id,recipient,
      tabEvents:[1,1],before,unreadAfterDecision:before+1,unreadAfterReading:before,stored,database});
  } finally {
    await attach(info,"sse-frames",await Promise.all([employee,second].map(probe)));
    await employee.context().setOffline(false);
    await Promise.all([employee.context().close(),leader.close()]);
  }
});

test("Offline follow-up both Employee tabs recover one missed notification after reconnect", async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ baseURL });
  const employee = await context.newPage();
  await seedSession(employee, "EMPLOYEE", baseURL!);
  const second = await context.newPage();
  const tabs = [employee, second];
  const leader = await rolePage(browser, baseURL!, "TEAM_LEADER");
  const probe = (page: Page) => page.evaluate(() => (window as unknown as { ifmsStreamProbe: StreamProbe }).ifmsStreamProbe);
  const unread = () => api<number>("EMPLOYEE", "/notifications/unread-count");
  try {
    await Promise.all(tabs.map(instrument));
    await Promise.all(tabs.map(tab => tab.goto("/notifications")));
    for (const tab of tabs) await expect.poll(async () => (await probe(tab)).connected).toBeGreaterThan(0);
    const initialConnections = (await Promise.all(tabs.map(probe))).map(state => state.connected);
    const before = await unread();
    const { project, phaseId, categoryId } = await assignedProject();
    const source = await api<{ id: number; requestCode: string }>("EMPLOYEE", "/requests", "POST", {
      type: "ADVANCE", amount: 1000, projectId: project.id, phaseId, categoryId,
      description: `Nghiệm thu thông báo khi mất mạng ${randomUUID().slice(0, 8)}`,
    });
    const path = `/team-leader/approvals/${source.id}`;
    await leader.goto(path);
    const reread = async () => (await api<{ items: Notice[] }>("EMPLOYEE", "/notifications?limit=100")).items
      .filter(row => row.refId === source.id && row.type === "REQUEST_REJECTED");

    await context.setOffline(true);
    await Promise.all(tabs.map(tab => tab.evaluate(() =>
      (window as unknown as { ifmsStreamProbe: StreamProbe }).ifmsStreamProbe.disconnect())));
    for (const tab of tabs) await expect.poll(async () => (await probe(tab)).drops).toBeGreaterThan(0);
    await leader.getByRole("button", { name: "Từ chối", exact: true }).click();
    await leader.locator("textarea:visible").fill("Từ chối chứng từ thử khi hai tab Nhân viên mất mạng");
    const decision = reply(leader, `${path}/reject`);
    await leader.getByRole("button", { name: "Xác nhận từ chối", exact: true }).click();
    await responseData(await decision);
    await expect.poll(reread).toEqual([expect.objectContaining({ isRead: false })]);
    const [notice] = await reread();
    expect(await unread()).toBe(before + 1);
    const row = (tab: Page) => tab.getByRole("button").filter({ hasText: notice.title }).filter({ hasText: notice.message });
    const streamed = async (tab: Page) => (await probe(tab)).events.filter(event => event.id === notice.id);
    for (const [index, tab] of tabs.entries()) {
      expect((await probe(tab)).connected).toBe(initialConnections[index]);
      expect(await streamed(tab)).toEqual([]);
      await expect(row(tab)).toHaveCount(0);
    }
    await context.setOffline(false);
    for (const [index, tab] of tabs.entries()) {
      await expect.poll(async () => (await probe(tab)).connected, { timeout: 15_000 }).toBeGreaterThan(initialConnections[index]);
      await expect(row(tab)).toHaveCount(1);
      await expect(tab.getByRole("button", { name: `Chưa đọc (${before + 1})`, exact: true })).toBeVisible();
      expect(await streamed(tab)).toEqual([]);
    }
    await second.getByRole("button", { name: `Chưa đọc (${before + 1})`, exact: true }).click();
    await row(employee).click();
    await expect(employee).toHaveURL(url => url.pathname === `/requests/${source.id}`);
    await expect(row(second)).toHaveCount(0);
    await expect(second.getByRole("button", { name: `Chưa đọc (${before})`, exact: true })).toBeVisible();
    await expect.poll(reread).toEqual([expect.objectContaining({ id: notice.id, isRead: true })]);
    expect(await unread()).toBe(before);
    const recipient = Number(session("EMPLOYEE").user.id);
    const database = fixtureSql<{ id: number; recipient: number; isRead: boolean; hasReadAt: boolean }[]>(`
      SELECT json_agg(json_build_object('id',id,'recipient',user_id,'isRead',is_read,'hasReadAt',read_at IS NOT NULL))
      FROM notifications WHERE ref_type='REQUEST' AND type='REQUEST_REJECTED' AND ref_id=${Number(source.id)}`);
    expect(database).toEqual([{ id: notice.id, recipient, isRead: true, hasReadAt: true }]);
    await second.reload();
    await expect(second.getByRole("button", { name: `Chưa đọc (${before})`, exact: true })).toBeVisible();
    await expect(row(second)).toHaveCount(1);
    await attach(info, "offline-notification-recovery", {
      request: source, noticeId: notice.id, recipient, before, unreadWhileOffline: before + 1,
      unreadAfterReading: before, replayedSseEvents: [0, 0], database,
    });
  } finally {
    await context.setOffline(false);
    await Promise.all([context.close(), leader.close()]);
  }
});
