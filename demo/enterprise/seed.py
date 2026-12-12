"""Seed synthetic enterprise history through a dedicated local IFMS instance."""
import argparse
from calendar import monthrange
from datetime import date, datetime, time, timedelta
from io import BytesIO
import json
import os
from pathlib import Path
import re
import time as process_time

import openpyxl
import psycopg
import requests

ACCOUNTS = {
    "admin": (1, "ADMIN"), "cfo": (2, "CFO"), "accountant": (3, "ACCOUNTANT"),
    "manager.it": (4, "MANAGER"), "tl.it": (5, "TEAM_LEADER"),
    "emp.it1": (6, "EMPLOYEE"), "emp.it2": (7, "EMPLOYEE"),
    "emp.sales1": (8, "EMPLOYEE"), "emp.fin1": (9, "EMPLOYEE"),
}
PROJECTS = {"AN": "Demo An Nhiên", "HD": "Demo Hải Đăng", "SM": "Demo Sao Mai"}
SUBJECTS = {
    "AN": ["Khảo sát và chuẩn hóa quy trình vận hành", "Thiết bị ghi nhận chỉ tiêu vận hành", "Hội thảo bàn giao quy trình"],
    "HD": ["Khảo sát điểm triển khai hệ thống", "Thiết bị kiểm thử tích hợp", "Đào tạo sử dụng hệ thống"],
    "SM": ["Khảo sát nhu cầu tại hiện trường", "Thiết bị dựng môi trường kiểm thử", "Điều phối đào tạo nội bộ"],
}
APPROVERS = {"personal": ("tl.it", "/team-leader/approvals"), "project": ("manager.it", "/manager/approvals"),
             "department": ("cfo", "/cfo/approvals")}
LOCK = "IFMS-ENTERPRISE-2026"
CUT = date(2026, 12, 12)
RECEIPTS = Path(__file__).resolve().parents[2] / "frontend/public/demo-documents/enterprise"


def receipt_names():
    for month in (10,11):
        for key in PROJECTS:
            for index in (1,2,3):
                yield f"ENT26-2026{month}-{key}-HC-{index:02}.pdf"
            yield f"ENT26-2026{month}-{key}-QT.pdf"
    for key in PROJECTS:
        for index in (3,4,6):
            yield f"ENT26-202612-{key}-DEC-{index:02}.pdf"


def check_receipts():
    for name in receipt_names():
        path=RECEIPTS/name
        if not path.is_file():
            raise RuntimeError(f"Missing prepared demo receipt: {name}")
        with path.open("rb") as file:
            if file.read(5)!=b"%PDF-":
                raise RuntimeError(f"Invalid demo PDF: {name}")


class Seed:
    def __init__(self, args, conn):
        self.args, self.db = args, conn
        self.base = f"http://127.0.0.1:{args.port}/api/v1"
        self.clients = {}
        self.records = []
        self.payroll = []
        self.projects = {}

    def rows(self, sql, *params):
        return self.db.execute(sql, params).fetchall()

    def row(self, sql, *params):
        result = self.rows(sql, *params)
        if len(result) > 1:
            raise RuntimeError("Ambiguous fixture identity")
        return result[0] if result else None

    def api(self, role, path, method="GET", body=None, day=None, **kwargs):
        headers = {"X-IFMS-Demo-Posting-Date": day.isoformat()} if day else {}
        r = self.clients[role].request(method, self.base + path, headers=headers, json=body, timeout=35, **kwargs)
        if not r.ok:
            payload = r.json() if "json" in r.headers.get("Content-Type", "") else {}
            message = payload.get("message", "No API error body")
            raise RuntimeError(f"{role} {method} {path}: HTTP {r.status_code}: {message}")
        return r

    def call(self, role, path, method="GET", body=None, day=None, **kwargs):
        return self.api(role, path, method, body, day, **kwargs).json()["data"]

    def login(self):
        probe=requests.Session()
        probe.trust_env=False
        identity=probe.get(self.base+"/__enterprise_demo_identity",
            headers={"X-IFMS-Demo-Identity":os.environ["IFMS_ENTERPRISE_IDENTITY_TOKEN"]},timeout=10,allow_redirects=False)
        if identity.status_code!=200 or identity.text!=self.args.database:
            raise RuntimeError("IFMS API and seed database identities do not match")
        for role, (uid, expected_role) in ACCOUNTS.items():
            s = requests.Session()
            s.trust_env = False
            self.clients[role] = s
            email = role + "@ifms.vn"
            login = self.call(role, "/auth/login", "POST", {"email": email, "password": os.environ["IFMS_ENTERPRISE_PASSWORD"]})
            s.headers["Authorization"] = "Bearer " + login["accessToken"]
            me = self.call(role, "/auth/me")
            assert (me["id"], me["email"], me["role"]) == (uid, email, expected_role)
        probe=self.clients["accountant"].get(self.base+"/auth/me",
            headers={"X-IFMS-Demo-Posting-Date":"invalid"},timeout=10)
        if probe.status_code!=400:
            raise RuntimeError("The dedicated demo posting context is not installed")

    def baseline(self):
        return {
            "allPreExistingAdvances": self.rows("""SELECT a.id,a.user_id,a.remaining_amount,a.status FROM advance_balances a JOIN requests r ON r.id=a.advance_request_id WHERE r.description NOT LIKE '[ENT26-%%' ORDER BY a.id"""),
            "protectedAdvances": self.rows("SELECT id,user_id,remaining_amount,status FROM advance_balances WHERE id=ANY(%s) ORDER BY id",
                                           [13,19,25]),
            "protectedFiles": self.rows("""SELECT f.id,f.created_by,f.size,f.cloudinary_public_id,
                EXISTS(SELECT 1 FROM request_attachments a WHERE a.file_id=f.id)
                FROM file_storages f WHERE f.id BETWEEN 9 AND 26 ORDER BY id"""),
            "existingStaff": self.rows("""SELECT u.id,u.email,u.department_id,u.status,r.name FROM users u JOIN roles r ON r.id=u.role_id
                WHERE u.id BETWEEN 1 AND 9 ORDER BY u.id"""),
            "octoberPayroll": self.rows("""SELECT p.status,s.id,to_jsonb(s) FROM payroll_periods p
                JOIN payslips s ON s.period_id=p.id WHERE p.year=2026 AND p.month=10 ORDER BY s.id"""),
        }

    def configure_projects(self):
        for key, name in PROJECTS.items():
            proj = self.row("SELECT id,status,department_id,total_budget FROM projects WHERE name=%s", name)
            assert proj and proj[2:] == (2, 90000000)
            pid, status, _, _ = proj
            if status == "PLANNING":
                self.call("manager.it", f"/manager/projects/{pid}", "PUT", {"status":"ACTIVE"})
            elif status != "ACTIVE":
                raise RuntimeError(f"Project {key} status {status} conflicts with the seed")
            phases = dict(self.rows("SELECT name,id FROM project_phases WHERE project_id=%s",pid))
            assert set(phases) == {"Chuẩn bị","Triển khai","Nghiệm thu"}
            self.projects[key] = (pid, phases)
            for employee, title in [(6, "Điều phối triển khai"), (7, "Chuyên viên kiểm thử")]:
                prior = self.row("SELECT project_role FROM project_members WHERE project_id=%s AND user_id=%s",pid,employee)
                if not prior:
                    self.call("tl.it", f"/team-leader/projects/{pid}/members", "POST", {"userId":employee,"position":title})
                else:
                    assert prior[0]=="MEMBER"
            for phase in phases.values():
                for category, limit in enumerate((7_500_000,8_500_000,4_500_000,4_500_000,3_500_000),1):
                    if not self.row("SELECT budget_limit FROM phase_category_budgets WHERE phase_id=%s AND category_id=%s",phase,category):
                        self.call("tl.it", f"/team-leader/projects/{pid}/categories", "PUT",
                                  {"phaseId":phase,"categoryId":category,"budgetLimit":limit})

    def dimensions(self, key, phase, category):
        pid, phases = self.projects[key]
        return {"projectId":pid,"phaseId":phases[phase],"categoryId":category}

    def request(self, key, day, sender, kind, amount, description, *, state, dims=None, approved=None, advance=None):
        marker = f"ENT26-{day:%Y%m}-{key}"
        text = f"[{marker}] {description}"
        uid = ACCOUNTS[sender][0]
        old = self.row("""SELECT id,type,requester_id,amount,status,project_id,phase_id,category_id,advance_balance_id
                         FROM requests WHERE description LIKE %s""", f"[{marker}] %")
        body = {"type":kind,"amount":amount,"description":text, **(dims or {})}
        if advance is not None:
            body["advanceBalanceId"] = advance
        if kind in ("EXPENSE","REIMBURSE"):
            filename = marker + ".pdf"
            path=RECEIPTS/filename
            # Trial can run before the final receipt pack exists. Original DB requires all files up front.
            size=path.stat().st_size if path.is_file() else 1024
            body["attachments"]=[{"fileName":filename,"cloudinaryPublicId":"ifms-demo/enterprise/"+marker,
                "url":self.args.receipt_base.rstrip("/")+"/"+filename,"fileType":"application/pdf","size":size}]
        if old:
            assert old[1:4]==(kind,uid,amount) and old[5:]==tuple(body.get(k) for k in ("projectId","phaseId","categoryId","advanceBalanceId"))
            rid=old[0]
            current=old[4]
        else:
            req=self.call(sender,"/requests","POST",body,day)
            rid=req["id"]
            current="PENDING"
        base=f"/accountant/disbursements/{rid}"
        approver, inbox = APPROVERS["project" if kind=="PROJECT_TOPUP" else "department" if kind=="DEPARTMENT_TOPUP" else "personal"]
        decision=f"{inbox}/{rid}"
        if current=="PENDING" and state!="PENDING":
            if state=="CANCELLED":
                self.call(sender,f"/requests/{rid}","DELETE",day=day)
            elif state=="REJECTED":
                self.call(approver,decision+"/reject","POST",{"reason":"Cần bổ sung bảng đối chiếu và chứng từ trước khi lập lại hồ sơ."},day)
            else:
                self.call(approver,decision+"/approve","POST",{"approvedAmount":approved or amount,
                    "comment":"Đối chiếu kế hoạch và hạn mức doanh nghiệp."},day)
            current=self.row("SELECT status FROM requests WHERE id=%s",rid)[0]
        if current=="APPROVED_BY_TEAM_LEADER" and state in ("PAID","ACCOUNTANT_VERIFIED"):
            docs=[]
            if kind in ("EXPENSE","REIMBURSE"):
                fid=self.row("SELECT file_id FROM request_attachments WHERE request_id=%s",rid)[0]
                docs=[{"fileId":fid,"issuerCode":"IFMS-DEMO","documentNumber":marker,"documentDate":day.isoformat(),
                       "totalAmount":amount,"allocatedAmount":approved or amount}]
            self.call("accountant",base+"/disburse","POST",{"pin":os.environ["IFMS_ENTERPRISE_PIN"],
                "note":f"Đã đối chiếu hồ sơ {marker}","documents":docs},day)
            current=self.row("SELECT status FROM requests WHERE id=%s",rid)[0]
        if current=="ACCOUNTANT_VERIFIED" and state=="PAID":
            self.call("accountant",base+"/pay","POST",{"pin":os.environ["IFMS_ENTERPRISE_PIN"],
                      "note":f"Hoàn chi nội bộ {marker}"},day)
            current=self.row("SELECT status FROM requests WHERE id=%s",rid)[0]
        if current!=state:
            raise RuntimeError(f"{marker} has {current}; expected {state}")
        self.records.append((rid, marker, day, state))
        return rid

    def history(self, month):
        period=date(2026,month,3)
        if month==10:
            self.request("CAP-PHONG",period,"manager.it","DEPARTMENT_TOPUP",190_000_000,
                         "Bổ sung ngân sách triển khai quý IV cho Phòng Công Nghệ",state="PAID",approved=180_000_000)
        for index,key in enumerate(PROJECTS):
            pid=self.projects[key][0]
            self.request(key+"-CAP",period+timedelta(days=index+1),"tl.it","PROJECT_TOPUP",
                         37_000_000 if month==10 else 24_000_000,
                         "Cấp vốn nội bộ theo các mốc triển khai",state="PAID",
                         dims={"projectId":pid},approved=35_000_000 if month==10 else 22_000_000)
            for j, subject in enumerate(SUBJECTS[key],1):
                employee="emp.it1" if (j+index+month)%2 else "emp.it2"
                self.request(f"{key}-HC-{j:02}",date(2026,month,7+index*7+j),employee,"EXPENSE",
                             (570_000+j*230_000+index*67_000)*(1 if month==10 else 2),subject,
                             state="PAID",dims=self.dimensions(key,"Chuẩn bị",j))
            employee="emp.it2" if index%2 else "emp.it1"
            dim=self.dimensions(key,"Chuẩn bị",1)
            issued=1_210_000+index*210_000
            source=self.request(key+"-TU",date(2026,month,11+index*7),employee,"ADVANCE",issued,
                                "Tạm ứng cho đợt rà soát triển khai",state="PAID",dims=dim)
            aid=self.row("SELECT id FROM advance_balances WHERE advance_request_id=%s",source)[0]
            self.request(key+"-QT",date(2026,month,12+index*7),employee,"REIMBURSE",issued,
                         "Nộp hồ sơ quyết toán toàn bộ khoản ứng triển khai",state="PAID",dims=dim,advance=aid)
        if month==11:
            self.run_payroll(2026,month,True)

    def december(self):
        for index,key in enumerate(PROJECTS):
            pid,phases=self.projects[key]
            effective=phases["Triển khai"]
            if self.row("SELECT status FROM project_phases WHERE id=%s",effective)[0]!="ACTIVE":
                self.call("tl.it",f"/team-leader/projects/{pid}/phases/{effective}","PUT",{"status":"ACTIVE"})
            jan=phases["Nghiệm thu"]
            self.db.execute("""UPDATE project_phases p SET start_date=%s,end_date=%s
                WHERE p.id=%s AND p.project_id=%s AND p.status='PLANNED'
                AND NOT EXISTS(SELECT 1 FROM requests r WHERE r.phase_id=p.id)""",
                (date(2027,1,4+index),date(2027,1,29),jan,pid))
            self.request(key+"-CAP-CHO",date(2026,12,9),"tl.it","PROJECT_TOPUP",12_000_000,
                         "Đề nghị bổ sung vốn triển khai",state="PENDING",dims={"projectId":pid})
            for j,(kind,state,title) in enumerate([
                ("ADVANCE","PENDING","Tạm ứng cho khảo sát cuối năm"),
                ("ADVANCE","APPROVED_BY_TEAM_LEADER","Tạm ứng đã duyệt chờ giải ngân"),
                ("EXPENSE","ACCOUNTANT_VERIFIED","Hoàn chi đã xác nhận chờ thanh toán"),
                ("EXPENSE","REJECTED","Hồ sơ thiếu bảng kê cần bổ sung"),
                ("ADVANCE","CANCELLED","Hủy phương án khảo sát trùng lịch"),
                ("EXPENSE","PAID","Hoàn chi tập huấn đã thanh toán")],1):
                self.request(f"{key}-DEC-{j:02}",date(2026,12,4+min(j+index,8)),"emp.it1" if j%2 else "emp.it2",
                             kind,550_000+j*179_000+index*117_000,title,state=state,
                             dims=self.dimensions(key,"Triển khai",(j-1)%5+1),approved=500_000 if j==2 else None)
        self.request("CAP-PHONG-CHO",date(2026,12,10),"manager.it","DEPARTMENT_TOPUP",74_000_000,
                     "Bổ sung kế hoạch ngân sách cho mốc chuyển giao tháng 01",state="PENDING")
        self.erp_cross_department_requests()
        self.run_payroll(2026,12,False)
        self.run_payroll(2027,1,False)

    def erp_cross_department_requests(self):
        for index,(sender,key,subject) in enumerate([
            ("emp.sales1","MK006","đối chiếu quy trình bàn giao khách hàng"),
            ("emp.fin1","MK007","kiểm soát báo cáo tài chính tích hợp"),
        ]):
            uid=ACCOUNTS[sender][0]
            scope=self.row("""SELECT p.id,ph.id FROM project_members m JOIN projects p ON p.id=m.project_id
                JOIN project_phases ph ON ph.id=p.current_phase_id WHERE m.user_id=%s AND p.id=1
                AND p.status='ACTIVE' AND ph.status='ACTIVE' AND ph.project_id=p.id""",uid)
            if scope!=(1,8):
                raise RuntimeError(f"{key} does not have the required active ERP membership and phase")
            for number,(state,caption) in enumerate([
                ("PENDING","Tạm ứng khảo sát"),("REJECTED","Tạm ứng cần đối chiếu lại"),
                ("CANCELLED","Hủy đề nghị do đổi lịch"),
            ],1):
                self.request(f"ERP-{key}-{number:02}",date(2026,12,7+number),sender,"ADVANCE",
                    340_000+number*165_000+index*100_000,f"{caption} cho {subject}",state=state,
                    dims={"projectId":scope[0],"phaseId":scope[1],"categoryId":1+index})

    def run_payroll(self, year, month, pay):
        first=date(year,month,1)
        last=first.replace(day=monthrange(year,month)[1])
        day=last-timedelta(days=1) if pay else CUT
        name=f"ENT26 · Lương {month:02}/{year}"
        period=self.row("SELECT id,status,name FROM payroll_periods WHERE month=%s AND year=%s",month,year)
        role="accountant"
        if not period:
            pid=self.call(role,"/accountant/payroll","POST",{"month":month,"year":year,"name":name,
                          "startDate":str(first),"endDate":str(last)})["id"]
            owned=True
        else:
            pid,status,pname=period
            existing=self.row("SELECT count(*) FROM payslips WHERE period_id=%s",pid)[0]
            owned=pname==name
            # The initial demo pack prepared these two empty draft periods.
            if not owned:
                if (year,month) not in ((2026,10),(2026,11)) or status!="DRAFT" or existing:
                    raise RuntimeError(f"Payroll {year}-{month:02} contains other work")
                self.db.execute("UPDATE payroll_periods SET name=%s WHERE id=%s AND name=%s",(name,pid,pname))
                owned=True
        people = self.rows("""SELECT u.id,p.employee_code,u.full_name FROM users u JOIN user_profiles p ON p.user_id=u.id
                              WHERE u.id BETWEEN 2 AND 9 ORDER BY u.id""")
        if pay:
            # Preserve all pre-existing employee advances, including the three prepared for the 07/09 workbook previews.
            people=[p for p in people if p[0] in (2,3,4,5,8)]
            for uid, *_ in people:
                assert self.row("SELECT coalesce(sum(remaining_amount),0) FROM advance_balances WHERE user_id=%s",uid)[0]==0
        current=self.rows("SELECT user_id,status FROM payslips WHERE period_id=%s ORDER BY user_id",pid)
        if not current:
            template=self.api(role,"/spreadsheets/payroll/template",params={"scope":pid}).content
            wb=openpyxl.load_workbook(BytesIO(template))
            sheet=wb["Data"]
            if sheet.max_row>1:
                sheet.delete_rows(2,sheet.max_row-1)
            for idx,(uid,employee,name) in enumerate(people):
                sheet.append([employee,name,15_600_000+uid*1_280_000,(uid+month)%5*340_000,650_000+idx*40_000,125_000*(uid%3)])
            buffer=BytesIO()
            wb.save(buffer)
            preview=self.call(role,"/spreadsheets/payroll/preview","POST",params={"scope":pid},
                              files={"file":("enterprise-payroll.xlsx",buffer.getvalue(),
                                     "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
            assert preview["validRows"]==len(people) and preview["errorRows"]==0, preview.get("errors")
            result=self.call(role,f"/spreadsheets/batches/{preview['batchId']}/commit","POST")
            assert self.row("SELECT count(*) FROM payslips WHERE period_id=%s",pid)[0]==len(people), result
        else:
            assert {row[0] for row in current}=={row[0] for row in people}
        status=self.row("SELECT status FROM payroll_periods WHERE id=%s",pid)[0]
        if pay and status=="DRAFT":
            self.call(role,f"/accountant/payroll/{pid}/auto-netting","POST",day=day)
            self.call(role,f"/accountant/payroll/{pid}/run","POST",day=day)
        final=self.row("SELECT status,period_code FROM payroll_periods WHERE id=%s",pid)
        assert final[0]==("COMPLETED" if pay else "DRAFT")
        self.payroll.append((pid,day,final[0],final[1]))


    def stamp_dates(self):
        # Only rows proven to belong to this exact marker or its unique financial FK are normalized.
        for rid, marker, day, status in self.records:
            stamp=datetime.combine(day,time(9,0))
            request_ids=[rid]
            with self.db.transaction():
                self.db.execute("""UPDATE requests SET created_at=%s,updated_at=%s,
                    paid_at=CASE WHEN paid_at IS NULL THEN NULL ELSE %s END
                    WHERE id=%s AND description LIKE %s""",(stamp,stamp+timedelta(minutes=25),
                    stamp+timedelta(minutes=25),rid,f"[{marker}] %"))
                self.db.execute("""WITH ordered AS (SELECT id,row_number() OVER(ORDER BY id) AS n FROM request_histories WHERE request_id=%s)
                    UPDATE request_histories h SET created_at=%s + n * interval '4 minutes'
                    FROM ordered WHERE h.id=ordered.id""",(rid,stamp))
                self.db.execute("""UPDATE advance_balances SET created_at=%s WHERE advance_request_id=%s""",(stamp,rid))
                self.db.execute("""UPDATE advance_balances a SET settled_at=%s FROM requests r
                    WHERE r.id=%s AND r.type='REIMBURSE' AND r.advance_balance_id=a.id
                    AND a.status='SETTLED' AND EXISTS(SELECT 1 FROM requests original WHERE original.id=a.advance_request_id
                    AND original.description LIKE '[ENT26-%%')""",(stamp+timedelta(minutes=25),rid))
                self.db.execute("""UPDATE transactions SET created_at=%s
                    WHERE id IN (SELECT wallet_transaction_id FROM accounting_journals WHERE request_id=%s)""",
                    (stamp+timedelta(minutes=25),rid))
                self.db.execute("""UPDATE ledger_entries SET created_at=%s
                    WHERE transaction_id IN (SELECT wallet_transaction_id FROM accounting_journals WHERE request_id=%s)""",
                    (stamp+timedelta(minutes=25),rid))
                self.db.execute("""UPDATE notifications SET created_at=%s,updated_at=%s
                    WHERE ref_type='REQUEST' AND ref_id=ANY(%s) AND read_at IS NULL""",(stamp,stamp,request_ids))
                self.db.execute("""UPDATE audit_logs SET created_at=%s WHERE entity_name='Request' AND entity_id=%s""",(stamp,str(rid)))
        for pid, day, status, code in self.payroll:
            stamp=datetime.combine(day,time(15,0))
            with self.db.transaction():
                self.db.execute("UPDATE payroll_periods SET created_at=%s,updated_at=%s WHERE id=%s",(stamp,stamp,pid))
                self.db.execute("""UPDATE payslips SET created_at=%s,updated_at=%s,
                    payment_date=CASE WHEN payment_date IS NULL THEN NULL ELSE %s END WHERE period_id=%s""",
                    (stamp,stamp,stamp,pid))
                self.db.execute("""UPDATE transactions SET created_at=%s WHERE reference_type='PAYSLIP'
                    AND reference_id IN (SELECT id FROM payslips WHERE period_id=%s)""",(stamp,pid))
                self.db.execute("""UPDATE ledger_entries SET created_at=%s WHERE transaction_id IN (
                    SELECT t.id FROM transactions t JOIN payslips p ON p.id=t.reference_id
                    WHERE t.reference_type='PAYSLIP' AND p.period_id=%s)""",(stamp,pid))
                self.db.execute("""UPDATE notifications SET created_at=%s,updated_at=%s WHERE ref_type='PAYSLIP'
                    AND read_at IS NULL AND ref_id IN (SELECT id FROM payslips WHERE period_id=%s)""",(stamp,stamp,pid))

    def verify(self, before):
        assert before == self.baseline(), "Protected demo records changed"
        assert len(self.records)==65
        request_ids=[r[0] for r in self.records]
        paid_periods=[p[0] for p in self.payroll if p[2]=="COMPLETED"]
        journal=self.rows("""SELECT j.id,j.journal_code,j.posting_date,j.event_type,j.request_id,j.source_type,
             j.source_id,j.total_amount,sum(l.debit_amount),sum(l.credit_amount)
             FROM accounting_journals j JOIN accounting_journal_lines l ON l.journal_id=j.id
             WHERE j.request_id=ANY(%s) OR (j.source_type='PAYSLIP' AND j.source_id IN
                (SELECT id::text FROM payslips WHERE period_id=ANY(%s)))
             GROUP BY j.id ORDER BY j.posting_date,j.id""",request_ids,paid_periods)
        dates={rid:day for rid,_,day,_ in self.records}
        payroll_dates={pid:day for pid,day,_,_ in self.payroll}
        payroll_data=self.rows("""SELECT id,period_id,user_id,payslip_code,status,final_net_salary,advance_deduct
                                FROM payslips WHERE period_id=ANY(%s) ORDER BY period_id,user_id""",
                                [p[0] for p in self.payroll])
        by_slip={str(p[0]):p for p in payroll_data}
        for entry in journal:
            _,_,day,_,rid,source_kind,source_id,total,debit,credit=entry
            assert debit==credit==total
            if source_kind=="PAYSLIP":
                assert day==payroll_dates[by_slip[source_id][1]]
            else:
                assert day==dates[rid], (entry, dates.get(rid))
        for pid,day,state,code in self.payroll:
            slips=[p for p in payroll_data if p[1]==pid]
            assert len(slips)==(5 if state=="COMPLETED" else 8)
            assert all(s[-1]==0 for s in slips), "Seed must preserve prior advance balances"
        assert len(journal)==69, len(journal)
        counts=self.rows("""SELECT to_char(created_at,'YYYY-MM'),type,status,count(*) FROM requests
                        WHERE id=ANY(%s) GROUP BY 1,2,3 ORDER BY 1,2,3""",request_ids)
        refs=self.rows("""SELECT r.id,r.request_code,r.description,r.type,r.status,r.amount,r.approved_amount,
                    r.project_id,r.phase_id,r.category_id,r.requester_id,r.advance_balance_id,
                    f.id,f.file_name FROM requests r LEFT JOIN request_attachments a ON a.request_id=r.id
                    LEFT JOIN file_storages f ON f.id=a.file_id WHERE r.id=ANY(%s) ORDER BY r.created_at,r.id""",request_ids)
        notifications=self.rows("""SELECT user_id,count(*) FROM notifications WHERE (ref_type='REQUEST' AND ref_id=ANY(%s))
            OR (ref_type='PAYSLIP' AND ref_id=ANY(%s)) GROUP BY user_id ORDER BY user_id""",request_ids,[p[0] for p in payroll_data])
        assert notifications
        audit=self.row("SELECT count(*) FROM audit_logs WHERE entity_name='Request' AND entity_id=ANY(%s)",[str(i) for i in request_ids])[0]
        project_finance=self.rows("""SELECT p.id,p.name,p.total_budget,p.available_budget,p.total_spent,w.balance,w.locked_balance
            FROM projects p JOIN wallets w ON w.owner_type='PROJECT' AND w.owner_id=p.id
            WHERE p.id=ANY(%s) ORDER BY p.id""",[p[0] for p in self.projects.values()])
        evidence={"database":self.args.database,"tag":"ENT26","cutoff":CUT,"projects":self.projects,"requestCounts":counts,
                  "requests":refs,"journalRows":journal,"payrollPeriods":self.payroll,"payslips":payroll_data,
                  "notificationsPerUser":notifications,"requestAuditRows":audit,"protectedAdvanceCount":3,
                  "protectedDocumentCount":18,"preservedOctoberPayslips":len(before["octoberPayroll"]),
                  "projectFinance":project_finance}
        self.args.evidence.write_text(json.dumps(evidence,ensure_ascii=False,indent=2,default=str),encoding="utf8")
        print(f"{len(refs)} requests, {len(journal)} balanced journals, {len(payroll_data)} payslips. Evidence: {self.args.evidence}")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--apply",action="store_true")
    parser.add_argument("--database",required=True)
    parser.add_argument("--backup",type=Path)
    parser.add_argument("--port",type=int,default=8188)
    parser.add_argument("--receipt-base",default="/demo-documents/enterprise")
    parser.add_argument("--evidence",type=Path,required=True)
    args=parser.parse_args()
    if not args.apply:
        parser.error("Use --apply explicitly on a local demo database")
    if args.database=="IFMSdb":
        if not args.backup or not args.backup.is_file() or args.backup.stat().st_size<1024:
            parser.error("IFMSdb requires the verified pre-seed backup")
        check_receipts()
    elif not re.fullmatch(r"ifms_enterprise_trial_[a-z0-9]+",args.database):
        parser.error("Only IFMSdb and isolated enterprise trial DBs are supported")
    with psycopg.connect(host="127.0.0.1",port=5433,dbname=args.database,
                         user=os.environ["DB_USERNAME"],password=os.environ["DB_PASSWORD"],autocommit=True) as conn:
        seed=Seed(args,conn)
        assert seed.row("SELECT current_database()")[0]==args.database
        version=seed.row("SELECT max(version::int) FROM flyway_schema_history WHERE success AND version ~ '^[0-9]+$'")[0]
        assert version>=44
        locked=seed.row("SELECT pg_try_advisory_lock(hashtext(%s))",LOCK)[0]
        if not locked:
            raise RuntimeError("Another enterprise seed process is running")
        assert not seed.rows("SELECT period FROM accounting_periods WHERE closed AND period IN ('2026-10','2026-11','2026-12')")
        before=seed.baseline()
        assert len(before["protectedAdvances"])==3 and len(before["protectedFiles"])==18
        seed.login()
        seed.configure_projects()
        seed.history(10)
        seed.history(11)
        seed.december()
        for _ in range(20):
            count=seed.row("SELECT count(*) FROM notifications WHERE ref_type='REQUEST' AND ref_id=ANY(%s)",
                           [r[0] for r in seed.records])[0]
            if count>=len(seed.records):
                break
            process_time.sleep(0.5)
        seed.stamp_dates()
        seed.verify(before)

if __name__=="__main__":
    main()
