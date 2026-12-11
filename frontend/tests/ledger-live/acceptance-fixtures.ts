import { expect, type Browser, type Page, type Response, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import type { AuthUser } from "../../types";

export const authFile = process.env.IFMS_LIVE_AUTH_FILE;
export const pin = process.env.IFMS_LIVE_FIXTURE_PIN;
export const origin = "http://127.0.0.1:8080/api/v1";
export type Role = "ADMIN" | "CFO" | "MANAGER" | "TEAM_LEADER" | "ACCOUNTANT" | "EMPLOYEE" | "ONBOARDING" | "PAYROLL_EMPLOYEE";
export type Session = { accessToken: string; refreshToken: string; user: AuthUser; temporaryPassword?: string };
export function session(role: Role): Session { return JSON.parse(readFileSync(authFile!, "utf8"))[role]; }

export async function seedSession(page:Page, role:Role, baseURL:string) {
  const credentials=session(role);
  expect(credentials.user.email).toMatch(/@integration\.invalid$/);
  await page.goto("/login");
  await page.evaluate(value=>{
    localStorage.setItem("access_token",value.accessToken);
    localStorage.setItem("refresh_token",value.refreshToken);
    localStorage.setItem("user_info",JSON.stringify(value.user));
  },credentials);
  await page.context().addCookies([{name:"access_token",value:credentials.accessToken,url:baseURL}]);
}

export async function rolePage(browser:Browser, baseURL:string, role:Role) {
  const page=await browser.newPage({baseURL});
  await seedSession(page,role,baseURL);
  return page;
}

export async function raw(role:Role,path:string,method="GET",body?:object) {
  return fetch(origin+path,{method,headers:{Authorization:`Bearer ${session(role).accessToken}`,"Content-Type":"application/json"},
    body:body===undefined?undefined:JSON.stringify(body)});
}

export async function api<T>(role:Role,path:string,method="GET",body?:object):Promise<T> {
  const response=await raw(role,path,method,body);
  const payload=await response.json();
  expect(response.ok,`${role} ${method} ${path}: ${payload.message}`).toBe(true);
  return payload.data;
}

export function reply(page:Page,path:string,method="POST") {
  return page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1"+path&&response.request().method()===method);
}

export async function responseData<T>(response:Response):Promise<T> {
  const payload=await response.json();
  expect(response.ok(),`${response.url()}: ${payload.message}`).toBe(true);
  return payload.data;
}

export async function attach(info:TestInfo,name:string,body:object) {
  await info.attach(`${name}.json`,{contentType:"application/json",body:JSON.stringify(body)});
}

export function day() { return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh"}).format(new Date()); }

export function fixtureSql<T>(statement:string):T {
  const db=process.env.DATABASE_URL;
  const jdbc=process.env.IFMS_LIVE_FIXTURE_DB_JAR;
  const reader=process.env.IFMS_LIVE_FIXTURE_DB_READER;
  if(!db||!/^jdbc:postgresql:\/\/127\.0\.0\.1:55439\/ifms_ledger_review_run[a-f0-9]{8}$/.test(db)||!jdbc||!reader){
    throw new Error("Requires a disposable localhost PostgreSQL clone and the fixture SQL reader");
  }
  const java=process.env.JAVA_HOME?`${process.env.JAVA_HOME}/bin/java.exe`:"java";
  const value=execFileSync(java,["-cp",jdbc,reader,db,statement],{encoding:"utf8",timeout:20_000}).trim();
  return (value?JSON.parse(value):undefined) as T;
}

export async function assignedProject() {
  const suffix=session("EMPLOYEE").user.email.split(".")[1].split("@")[0];
  const projects=await api<{id:number;projectCode:string;name:string}[]>("EMPLOYEE","/projects?status=ACTIVE");
  const project=projects.find(item=>item.projectCode.toUpperCase()===("IT"+suffix).toUpperCase());
  if(!project)throw new Error("Missing the shared funded project fixture");
  const {currentPhaseId:phaseId}=await api<{currentPhaseId:number}>("EMPLOYEE",`/projects/${project.id}/phases?status=ACTIVE`);
  const {items}=await api<{items:{id:number;name:string}[]}>("EMPLOYEE",`/projects/${phaseId}`);
  return {project,phaseId,categoryId:items[0].id};
}

// Replace the sample rows of the downloaded workbook, preserving the server's workbook metadata.
export function fillTemplate(source:string,target:string,values:(string|number)[]) {
  execFileSync(process.env.IFMS_TEST_PYTHON??"python",["-c",`
import json, posixpath, sys, zipfile
from xml.etree import ElementTree as ET
ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
rels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
ET.register_namespace('', ns)
tag = lambda name: '{%s}%s' % (ns, name)
with zipfile.ZipFile(sys.argv[1]) as source, zipfile.ZipFile(sys.argv[2], 'w') as output:
    workbook = ET.fromstring(source.read('xl/workbook.xml'))
    sheet = next(s for s in workbook.iter(tag('sheet')) if s.get('name') == 'Data')
    relations = ET.fromstring(source.read('xl/_rels/workbook.xml.rels'))
    target = next(r.get('Target') for r in relations if r.get('Id') == sheet.get('{%s}id' % rels))
    path = posixpath.normpath(posixpath.join('xl', target)).lstrip('/')
    for item in source.infolist():
        content = source.read(item)
        if item.filename == path:
            xml = ET.fromstring(content)
            data = xml.find(tag('sheetData'))
            for old in list(data)[1:]: data.remove(old)
            row = ET.SubElement(data, tag('row'), r='2')
            for i, value in enumerate(json.loads(sys.stdin.buffer.read())):
                cell = ET.SubElement(row, tag('c'), r=chr(65+i)+'2')
                if isinstance(value, str):
                    cell.set('t', 'inlineStr')
                    ET.SubElement(ET.SubElement(cell, tag('is')), tag('t')).text = value
                else:
                    ET.SubElement(cell, tag('v')).text = str(value)
            content = ET.tostring(xml, encoding='utf-8', xml_declaration=True)
        output.writestr(item, content)
`,source,target],{input:JSON.stringify(values)});
}
