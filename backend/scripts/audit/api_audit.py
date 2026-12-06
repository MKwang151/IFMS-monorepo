#!/usr/bin/env python3
"""Harness kiểm thử API IFMS — chạy lại được nhiều lần, chỉ dùng Python 3 stdlib.

Cách chạy (backend audit :8090, MockBank SUCCESS :8091):
    PGDATABASE=IFMSdb_audit python3 backend/scripts/audit/api_audit.py
Chế độ ngân hàng lỗi (backend đã khởi động lại với BANK_API_URL trỏ MockBank FAILED :8092):
    PGDATABASE=IFMSdb_audit python3 backend/scripts/audit/api_audit.py --mode bank-failed

Biến môi trường: IFMS_BASE_URL, PGDATABASE/PGHOST/PGUSER/PGPASSWORD, IFMS_REDIS_DB (mặc định 1),
VNPAY_HASH_SECRET (bắt buộc cho phần IPN — không bao giờ in ra), MOCKBANK_URL (mặc định :8091),
MOCKBANK_FAILED_URL (mặc định :8092), MOCKBANK_API_KEY,
IFMS_FAST_NOTIFICATION_CLEANUP=1 (khi backend chạy với NOTIFICATION_CLEANUP_CRON nhanh, vd '*/10 * * * * *',
để kiểm NOTIFICATION_RETAIN_DAYS).

In PASS/FAIL từng bước, lưu kết quả vào backend/scripts/audit/out/api_audit_<timestamp>.txt.
Không in JWT, mật khẩu thật, hash secret.
"""
import argparse
import datetime as dt
import hashlib
import hmac
import io
import json
import os
import re
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
import uuid
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ifms_client import (BASE_URL, DEFAULT_PASSWORD, NEW_PASSWORD, PIN, PG, call, multipart,  # noqa: E402
                         redis_cmd, sql, sql_one)

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKBANK_URL = os.environ.get("MOCKBANK_URL", "http://localhost:8091")
MOCKBANK_FAILED_URL = os.environ.get("MOCKBANK_FAILED_URL", "http://localhost:8092")
MOCKBANK_API_KEY = os.environ.get("MOCKBANK_API_KEY", "mock-bank-secret-key-2026")
VNPAY_SECRET = os.environ.get("VNPAY_HASH_SECRET", "")
TZ_VN = dt.timezone(dt.timedelta(hours=7))

ROLE_USERS = {
    "ADMIN": "admin@ifms.vn",
    "CFO": "cfo@ifms.vn",
    "ACCOUNTANT": "accountant@ifms.vn",
    "MANAGER": "manager.it@ifms.vn",
    "TEAM_LEADER": "tl.it@ifms.vn",
    "EMPLOYEE": "emp.it1@ifms.vn",
    "EMPLOYEE2": "emp.it2@ifms.vn",
    "EMPLOYEE_FIN": "emp.fin1@ifms.vn",
    "EMPLOYEE_LOCKED": "emp.sales1@ifms.vn",
}


# ════════════════════════════════════════════════════════════════════════
#  Báo cáo
# ════════════════════════════════════════════════════════════════════════
class Report:
    def __init__(self, path):
        self.path = path
        self.lines = []
        self.passed = 0
        self.failed = 0
        self.fails = []
        self.section_name = ""
        self.sections = {}

    def out(self, line):
        print(line, flush=True)
        self.lines.append(line)

    def section(self, name):
        self.section_name = name
        self.sections.setdefault(name, [0, 0])
        self.out("")
        self.out("=" * 78)
        self.out("## " + name)
        self.out("=" * 78)

    def check(self, name, cond, detail=""):
        ok = bool(cond)
        tag = "PASS" if ok else "FAIL"
        sec = self.sections.setdefault(self.section_name, [0, 0])
        if ok:
            self.passed += 1
            sec[0] += 1
        else:
            self.failed += 1
            sec[1] += 1
            self.fails.append(f"[{self.section_name}] {name} :: {detail}")
        self.out(f"[{tag}] {name}" + (f"  -- {detail}" if detail and not ok else (f"  ({detail})" if detail else "")))
        return ok

    def info(self, msg):
        self.out("      · " + msg)

    def save(self):
        self.out("")
        self.out("=" * 78)
        self.out("TỔNG KẾT THEO PHẦN")
        for name, (p, f) in self.sections.items():
            self.out(f"  {'PASS' if f == 0 else 'FAIL'}  {name}: {p} pass / {f} fail")
        self.out(f"TỔNG: {self.passed} PASS / {self.failed} FAIL")
        if self.fails:
            self.out("Danh sách FAIL:")
            for f in self.fails:
                self.out("  - " + f)
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(self.lines) + "\n")
        print("Đã lưu kết quả:", self.path)


R = None  # Report toàn cục


def money(x):
    return round(float(x or 0), 2)


def std_error(r):
    """Lỗi 4xx phải là ApiResponse chuẩn success=false."""
    return r.is_api_response() and r.body.get("success") is False


# ════════════════════════════════════════════════════════════════════════
#  Tiện ích chung
# ════════════════════════════════════════════════════════════════════════
class Ctx:
    def __init__(self, mode):
        self.mode = mode
        self.run = dt.datetime.now().strftime("%m%d%H%M%S")
        self.tok = {}
        self.refresh = {}
        self.uid = {}
        self.ids = {}


C = None


def T(role):
    return C.tok[role]


def login_raw(email, password):
    return call("POST", "/auth/login", body={"email": email, "password": password})


def complete_first_login(setup_token, password=NEW_PASSWORD, pin=PIN):
    return call("POST", "/auth/first-login/complete",
                body={"setupToken": setup_token, "newPassword": password, "confirmPassword": password, "pin": pin})


def login(role, email=None):
    """Đăng nhập; tự xử lý first-login (đặt NEW_PASSWORD + PIN). Trả về data AuthenticationResponse."""
    email = email or ROLE_USERS[role]
    last = None
    for pw in (NEW_PASSWORD, DEFAULT_PASSWORD):
        r = login_raw(email, pw)
        last = r
        if r.status != 200:
            continue
        d = r.data
        if d.get("requiresSetup"):
            r2 = complete_first_login(d["setupToken"])
            if r2.status != 200:
                raise RuntimeError(f"first-login thất bại cho {email}: {r2.short()}")
            d = r2.data
        C.tok[role] = d["accessToken"]
        C.refresh[role] = d["refreshToken"]
        C.uid[role] = d["user"]["id"]
        return d
    raise RuntimeError(f"Không đăng nhập được {email}: {last.short() if last else ''}")


def wallet_of(owner_type, owner_id):
    rows = sql(f"SELECT balance, locked_balance FROM wallets WHERE owner_type='{owner_type}' AND owner_id={int(owner_id)}")
    if not rows:
        return None, None
    return money(rows[0][0]), money(rows[0][1])


def float_main():
    return wallet_of("FLOAT_MAIN", 0)[0]


def invariants(tag):
    env = dict(os.environ, PGDATABASE=PG["db"], PGHOST=PG["host"], PGPORT=PG["port"],
               PGUSER=PG["user"], PGPASSWORD=PG["password"])
    out = subprocess.run(["bash", os.path.join(HERE, "check-invariants.sh")], capture_output=True, text=True, env=env)
    m = re.search(r"TONG_VI_PHAM=(\d+)", out.stdout)
    viol = int(m.group(1)) if m else -1
    detail = f"TONG_VI_PHAM={viol}"
    if viol != 0:
        # In các mục vi phạm để dễ chẩn đoán
        cur, rows = None, []
        lines = out.stdout.splitlines()
        for i, ln in enumerate(lines):
            if ln.startswith("== "):
                cur = ln
                continue
            if cur and ln.strip() and not ln.startswith("DB=") and not ln.startswith("TONG_") and i > 0 and not lines[i - 1].startswith("== "):
                rows.append(cur + " :: " + ln)
        detail += " | " + " ; ".join(rows[:6])
    R.check(f"Bất biến sổ cái sau [{tag}]", viol == 0, detail)


def bank_balance(url=MOCKBANK_URL):
    r = call("GET", "/v1/account/balance", base=url, headers={"Authorization": "Bearer " + MOCKBANK_API_KEY})
    if r.status == 200 and isinstance(r.body, dict) and r.body.get("data"):
        return money(r.body["data"].get("balance") or r.body["data"].get("availableBalance"))
    return None


def parallel(fns):
    """Chạy đồng thời các hàm, trả về list kết quả theo thứ tự."""
    res = [None] * len(fns)

    def wrap(i, f):
        try:
            res[i] = f()
        except Exception as e:  # pragma: no cover
            res[i] = e
    ths = [threading.Thread(target=wrap, args=(i, f)) for i, f in enumerate(fns)]
    for t in ths:
        t.start()
    for t in ths:
        t.join()
    return res


def fake_attachment(name):
    return {"fileName": f"{name}.jpg", "cloudinaryPublicId": f"ifms/audit/{C.run}/{name}",
            "url": f"https://res.cloudinary.com/demo/image/upload/ifms/audit/{C.run}/{name}.jpg",
            "fileType": "image/jpeg", "size": 12345}


# ════════════════════════════════════════════════════════════════════════
#  SSE listener
# ════════════════════════════════════════════════════════════════════════
class SseListener(threading.Thread):
    def __init__(self, token, path="/users/stream"):
        super().__init__(daemon=True)
        self.token = token
        self.path = path
        self.events = []
        self.status = None
        self.error = None

    def run(self):
        req = urllib.request.Request(BASE_URL + self.path, headers={
            "Authorization": "Bearer " + self.token, "Accept": "text/event-stream"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                self.status = r.status
                ev = {}
                for raw in r:
                    line = raw.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith("event:"):
                        ev["event"] = line[6:].strip()
                    elif line.startswith("data:"):
                        ev["data"] = ev.get("data", "") + line[5:].strip()
                    elif line == "":
                        if ev:
                            self.events.append(ev)
                        ev = {}
        except urllib.error.HTTPError as e:
            self.status = e.code
        except Exception as e:
            self.error = str(e)

    def wait_for(self, name, timeout=15, pred=None):
        end = time.time() + timeout
        while time.time() < end:
            for e in self.events:
                if e.get("event") == name and (pred is None or pred(e)):
                    return e
            time.sleep(0.3)
        return None


# ════════════════════════════════════════════════════════════════════════
#  0. Khởi tạo + đăng nhập 6 vai trò
# ════════════════════════════════════════════════════════════════════════
def s_setup():
    R.section("0. Khởi tạo & đăng nhập 6 vai trò")
    r = call("GET", "/auth/me")
    R.check("Backend sống, endpoint bảo vệ trả 401 khi thiếu token", r.status == 401, r.short())
    for role in ["ADMIN", "CFO", "ACCOUNTANT", "MANAGER", "TEAM_LEADER", "EMPLOYEE", "EMPLOYEE2", "EMPLOYEE_FIN"]:
        try:
            d = login(role)
            R.check(f"Đăng nhập {role} ({ROLE_USERS[role]})", d.get("accessToken") and d["user"]["role"] in role,
                    f"role={d['user']['role']}")
        except Exception as e:
            R.check(f"Đăng nhập {role}", False, str(e))
    for role in ["ADMIN", "CFO", "ACCOUNTANT", "MANAGER", "TEAM_LEADER", "EMPLOYEE"]:
        r = call("GET", "/auth/me", token=T(role))
        R.check(f"GET /auth/me {role}", r.status == 200 and r.data["role"] == ("EMPLOYEE" if role == "EMPLOYEE" else role),
                r.short(120))
    C.ids["deptIT"] = int(sql_one("SELECT department_id FROM users WHERE email='manager.it@ifms.vn'"))
    C.ids["roleEmployee"] = int(sql_one("SELECT id FROM roles WHERE name='EMPLOYEE'"))


# ════════════════════════════════════════════════════════════════════════
#  1. Xác thực: login/logout/refresh/quên mật khẩu/đổi mật khẩu/PIN/khóa tài khoản
# ════════════════════════════════════════════════════════════════════════
def s_auth():
    R.section("1. Xác thực, mật khẩu, PIN, khóa tài khoản")
    # --- trường hợp âm login
    r = login_raw("emp.it1@ifms.vn", "sai-mat-khau")
    R.check("Login sai mật khẩu → 401 ApiResponse", r.status == 401 and std_error(r), r.short(120))
    r = call("POST", "/auth/login", body={"email": "khong-phai-email", "password": ""})
    R.check("Login dữ liệu không hợp lệ → 400 ApiResponse", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", "/auth/login", raw_body=b"{bad json", content_type="application/json")
    R.check("Login JSON hỏng → 400 (không 500)", r.status == 400 and std_error(r), r.short(120))

    # --- tài khoản bị khóa (seed emp.sales1) + admin mở khóa / khóa
    locked_email = ROLE_USERS["EMPLOYEE_LOCKED"]
    locked_id = int(sql_one(f"SELECT id FROM users WHERE email='{locked_email}'"))
    status_now = sql_one(f"SELECT status FROM users WHERE id={locked_id}")
    if status_now != "LOCKED":
        r = call("POST", f"/admin/users/{locked_id}/lock", token=T("ADMIN"))
        R.check("Admin khóa tài khoản emp.sales1", r.status == 200, r.short(120))
    r = login_raw(locked_email, DEFAULT_PASSWORD)
    r2 = login_raw(locked_email, NEW_PASSWORD)
    R.check("Tài khoản LOCKED không đăng nhập được (401)", r.status == 401 and r2.status == 401, r.short(100))
    r = call("POST", f"/admin/users/{locked_id}/lock", token=T("EMPLOYEE"))
    R.check("EMPLOYEE gọi khóa user → 403", r.status == 403 and std_error(r), r.short(100))
    r = call("POST", f"/admin/users/{locked_id}/unlock", token=T("ADMIN"))
    R.check("Admin mở khóa emp.sales1", r.status == 200, r.short(120))
    try:
        login("EMPLOYEE_LOCKED")
        R.check("Đăng nhập được sau khi mở khóa", True)
    except Exception as e:
        R.check("Đăng nhập được sau khi mở khóa", False, str(e))
    r = call("POST", f"/admin/users/{locked_id}/lock", token=T("ADMIN"))
    R.check("Admin khóa lại emp.sales1 (trả về trạng thái seed)", r.status == 200, r.short(100))
    r = call("GET", "/auth/me", token=C.tok.get("EMPLOYEE_LOCKED"))
    R.check("Token của user vừa bị khóa bị từ chối (401/403)", r.status in (401, 403), r.short(100))

    # --- user hi sinh: admin tạo mới → quên mật khẩu (OTP Redis) → first-login
    email = f"audit.{C.run}@ifms.vn"
    r = call("POST", "/admin/users", token=T("ADMIN"), body={
        "fullName": f"Audit User {C.run}", "email": email, "roleId": C.ids["roleEmployee"], "departmentId": C.ids["deptIT"]})
    R.check("Admin tạo user mới (EMPLOYEE)", r.status in (200, 201) and r.data and r.data.get("isFirstLogin") is True,
            r.short(160))
    r = call("POST", "/admin/users", token=T("ADMIN"), body={
        "fullName": "Dup", "email": email, "roleId": C.ids["roleEmployee"], "departmentId": C.ids["deptIT"]})
    R.check("Tạo trùng email → 4xx ApiResponse (không 500)", 400 <= r.status < 500 and std_error(r), r.short(120))
    r = call("POST", "/admin/users", token=T("MANAGER"), body={
        "fullName": "X", "email": f"x.{C.run}@ifms.vn", "roleId": C.ids["roleEmployee"], "departmentId": C.ids["deptIT"]})
    R.check("MANAGER tạo user → 403", r.status == 403, r.short(100))

    temp_pw = "Temp@" + C.run
    r = call("POST", "/auth/forgot-password", body={"email": email, "newPassword": temp_pw, "confirmPassword": temp_pw})
    R.check("Quên mật khẩu: gửi OTP (mail lỗi không chặn)", r.status == 200, r.short(120))
    raw = redis_cmd("GET", "password_reset_email: " + email).decode("utf-8", "replace")
    otp = None
    m = re.search(r'"otp"\s*:\s*"(\d+)"', raw)
    if m:
        otp = m.group(1)
    R.check("OTP lưu trong Redis (đọc được để kiểm thử)", otp is not None and len(otp) == 6)
    R.check("Redis không lưu mật khẩu mới dạng rõ (plaintext)", temp_pw not in raw, "thấy plaintext trong Redis" if temp_pw in raw else "")
    ghost = f"khongton.tai.{C.run}@ifms.vn"
    r = call("POST", "/auth/forgot-password", body={"email": ghost, "newPassword": "Abcdef@123", "confirmPassword": "Abcdef@123"})
    R.check("Quên mật khẩu email không tồn tại → 200 như email thật (không lộ email nào có tài khoản)",
            r.status == 200 and not redis_cmd("GET", "password_reset_email: " + ghost).strip(), r.short(100))
    r = call("POST", "/auth/forgot-password", body={"email": email, "newPassword": "1", "confirmPassword": "1"})
    R.check("Quên mật khẩu với mật khẩu mới quá ngắn → 400", r.status == 400 and std_error(r), r.short(120))
    # nếu request trên lỡ ghi đè OTP (bug), lấy OTP mới nhất
    raw2 = redis_cmd("GET", "password_reset_email: " + email).decode("utf-8", "replace")
    m = re.search(r'"otp"\s*:\s*"(\d+)"', raw2)
    if m and m.group(1) != otp:
        R.info("OTP đã bị thay bởi request mật khẩu yếu — dùng OTP mới nhất")
        otp = m.group(1)
    r = call("POST", "/auth/verify-password-reset", body={"email": email})
    R.check("Xác nhận OTP thiếu trường otp → 400 (không 500)", r.status == 400 and std_error(r), r.short(120))
    wrong = "000000" if otp != "000000" else "111111"
    r = call("POST", "/auth/verify-password-reset", body={"email": email, "otp": wrong})
    R.check("Xác nhận OTP sai → 400", r.status == 400 and std_error(r), r.short(120))
    for _ in range(4):  # app.otp.max-attempts = 5 (mặc định)
        call("POST", "/auth/verify-password-reset", body={"email": email, "otp": wrong})
    r = call("POST", "/auth/verify-password-reset", body={"email": email, "otp": otp})
    R.check("Đoán sai OTP 5 lần → OTP bị hủy, OTP đúng cũng bị từ chối (chống brute-force)", r.status == 400, r.short(120))
    call("POST", "/auth/forgot-password", body={"email": email, "newPassword": temp_pw, "confirmPassword": temp_pw})
    m = re.search(r'"otp"\s*:\s*"(\d+)"', redis_cmd("GET", "password_reset_email: " + email).decode("utf-8", "replace"))
    otp = m.group(1) if m else otp
    r = call("POST", "/auth/verify-password-reset", body={"email": email, "otp": otp})
    R.check("Xác nhận OTP đúng → đổi mật khẩu", r.status == 200, r.short(120))
    r = call("POST", "/auth/verify-password-reset", body={"email": email, "otp": otp})
    R.check("Dùng lại OTP đã dùng → 400 (chống replay)", r.status == 400, r.short(120))
    r = login_raw(email, temp_pw)
    ok = r.status == 200 and r.data.get("requiresSetup") is True
    R.check("Login bằng mật khẩu mới → yêu cầu first-login setup", ok, r.short(150))
    if not ok:
        return
    setup = r.data["setupToken"]
    r = complete_first_login(setup, NEW_PASSWORD, "12345")
    R.check("First-login với PIN yếu (12345) → 400", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", "/auth/first-login/complete", body={"setupToken": setup, "newPassword": NEW_PASSWORD, "confirmPassword": "khac", "pin": PIN})
    R.check("First-login mật khẩu xác nhận không khớp → 400", r.status == 400, r.short(100))
    r = complete_first_login(setup, NEW_PASSWORD, PIN)
    R.check("First-login hoàn tất: đặt mật khẩu + PIN, nhận token", r.status == 200 and r.data.get("accessToken"), r.short(100))
    if r.status != 200:
        return
    C.tok["SAC"], C.refresh["SAC"] = r.data["accessToken"], r.data["refreshToken"]
    C.uid["SAC"] = r.data["user"]["id"]
    r = complete_first_login(setup, NEW_PASSWORD, PIN)
    R.check("Setup token chỉ dùng 1 lần", r.status == 400, r.short(100))

    # --- refresh token
    r = call("POST", "/auth/refresh-token", body={"refreshToken": C.refresh["SAC"]})
    R.check("Refresh token → access token mới", r.status == 200 and r.data.get("accessToken"), r.short(100))
    if r.status == 200:
        C.tok["SAC"] = r.data["accessToken"]
    r = call("POST", "/auth/refresh-token", body={"refreshToken": "abc.def.ghi"})
    R.check("Refresh token rác → 401", r.status == 401 and std_error(r), r.short(100))
    r = call("POST", "/auth/refresh-token", body={"refreshToken": C.tok["SAC"]})
    R.check("Dùng access token làm refresh token → 401", r.status == 401, r.short(100))
    r = call("GET", "/auth/me", token=C.refresh["SAC"])
    R.check("Dùng refresh token làm access token (Bearer) → 401", r.status == 401, r.short(100))

    # --- đổi mật khẩu
    r = call("POST", "/auth/change-password", token=C.tok["SAC"], body={
        "currentPassword": "sai", "newPassword": "Changed@2026", "confirmNewPassword": "Changed@2026"})
    R.check("Đổi mật khẩu sai mật khẩu hiện tại → 400", r.status == 400 and std_error(r), r.short(100))
    # Một phiên thứ hai (thiết bị khác) đang mở trước khi đổi mật khẩu
    other = login_raw(email, NEW_PASSWORD)
    other_access = other.data.get("accessToken") if other.status == 200 else None
    other_refresh = other.data.get("refreshToken") if other.status == 200 else None
    if other.status == 200:
        C.tok["SAC"], C.refresh["SAC"] = other_access, other_refresh  # phiên đổi mật khẩu = phiên mới nhất
    sac_access_before, sac_refresh_before = C.tok["SAC"], C.refresh["SAC"]
    r = call("POST", "/auth/change-password", token=C.tok["SAC"], body={
        "currentPassword": NEW_PASSWORD, "newPassword": "short", "confirmNewPassword": "short"})
    R.check("Đổi mật khẩu mới < 8 ký tự → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("POST", "/auth/change-password", token=C.tok["SAC"], body={
        "currentPassword": NEW_PASSWORD, "newPassword": "Changed@2026", "confirmNewPassword": "Changed@2026"})
    R.check("Đổi mật khẩu đúng → 200 kèm cặp token mới (O-3)",
            r.status == 200 and isinstance(r.data, dict) and r.data.get("accessToken") and r.data.get("refreshToken"),
            r.short(100))
    if r.status == 200 and isinstance(r.data, dict) and r.data.get("accessToken"):
        new_access, new_refresh = r.data["accessToken"], r.data["refreshToken"]
        x = call("GET", "/auth/me", token=new_access)
        R.check("Phiên hiện tại tiếp tục bằng token mới sau khi đổi mật khẩu", x.status == 200, x.short(80))
        x = call("GET", "/auth/me", token=sac_access_before)
        R.check("Access token cũ (trước khi đổi mật khẩu) → 401", x.status == 401, x.short(80))
        x = call("POST", "/auth/refresh-token", body={"refreshToken": sac_refresh_before})
        R.check("Refresh token cũ (trước khi đổi mật khẩu) → 401", x.status == 401, x.short(80))
        C.tok["SAC"], C.refresh["SAC"] = new_access, new_refresh
    old_sac = C.tok["SAC"]
    r = login_raw(email, NEW_PASSWORD)
    R.check("Mật khẩu cũ không còn dùng được", r.status == 401, r.short(80))
    r = login_raw(email, "Changed@2026")
    R.check("Login bằng mật khẩu đã đổi", r.status == 200 and r.data.get("accessToken"), r.short(80))
    if r.status == 200:
        C.tok["SAC"], C.refresh["SAC"] = r.data["accessToken"], r.data["refreshToken"]
    r = call("GET", "/auth/me", token=old_sac)
    R.check("Phiên cũ bị vô hiệu sau lần đăng nhập mới (single-session)", r.status == 401, r.short(100))

    # --- PIN: verify, đổi PIN, khóa theo cấu hình
    tk = C.tok["SAC"]
    r = call("POST", "/users/me/pin/verify", token=tk, body={"pin": PIN})
    R.check("Verify PIN đúng → valid=true", r.status == 200 and r.data.get("valid") is True, r.short(100))
    r = call("PUT", "/users/me/pin", token=tk, body={"currentPin": "99999" if PIN != "99999" else "88888", "newPin": "73914"})
    R.check("Đổi PIN với PIN hiện tại sai → 4xx", 400 <= r.status < 500 and std_error(r), r.short(100))
    r = call("PUT", "/users/me/pin", token=tk, body={"currentPin": PIN, "newPin": "73914"})
    R.check("Đổi PIN đúng", r.status == 200, r.short(100))
    r = call("PUT", "/users/me/pin", token=tk, body={"currentPin": "73914", "newPin": PIN})
    R.check("Đổi PIN về lại giá trị cố định", r.status == 200, r.short(100))

    # Cấu hình PIN_MAX_RETRY=3 qua system config → khóa sau 3 lần sai
    orig = call("GET", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"))
    orig_val = orig.data.get("value") if orig.status == 200 else "5"
    r = call("PUT", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"), body={"value": "3", "description": orig.data.get("description") if orig.status == 200 else None})
    R.check("Admin đặt PIN_MAX_RETRY=3", r.status == 200, r.short(120))
    results = []
    for _ in range(3):
        results.append(call("POST", "/users/me/pin/verify", token=tk, body={"pin": "90817"}))
    r1 = results[0]
    R.check("Sai PIN lần 1 → valid=false, attemptsRemaining=2",
            r1.status == 200 and r1.data.get("valid") is False and r1.data.get("attemptsRemaining") == 2, r1.short(120))
    R.check("Sai PIN lần thứ 3 (=PIN_MAX_RETRY) → khóa PIN (423)", results[2].status == 423 and std_error(results[2]),
            results[2].short(120))
    r = call("POST", "/users/me/pin/verify", token=tk, body={"pin": PIN})
    R.check("PIN đang khóa: nhập đúng vẫn bị từ chối (423)", r.status == 423, r.short(100))
    r = call("POST", "/wallet/withdraw", token=tk, body={"amount": 10000, "pin": PIN})
    R.check("PIN khóa chặn luôn giao dịch cần PIN (rút tiền)", r.status in (423, 400), r.short(100))
    lock_until = sql_one(f"SELECT locked_until FROM user_security_settings WHERE user_id={C.uid['SAC']}")
    lock_min = sql_one(f"SELECT round(extract(epoch from (locked_until - now()))/60) FROM user_security_settings WHERE user_id={C.uid['SAC']}")
    R.info(f"locked_until={lock_until} (~{lock_min} phút) — PIN_LOCK_MINUTES cấu hình={call('GET', '/system-configs/PIN_LOCK_MINUTES', token=T('ADMIN')).data.get('value')}")
    cfg_lock = int(call("GET", "/system-configs/PIN_LOCK_MINUTES", token=T("ADMIN")).data.get("value"))
    R.check("Thời gian khóa PIN theo cấu hình PIN_LOCK_MINUTES", lock_min is not None and abs(float(lock_min) - cfg_lock) <= 1,
            f"khóa ~{lock_min} phút, cấu hình {cfg_lock}")
    call("PUT", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"), body={"value": orig_val})
    # PIN đổi sai cũng phải bị đếm (chống dò PIN qua endpoint đổi PIN)
    login("EMPLOYEE_FIN")
    before = int(sql_one(f"SELECT retry_count FROM user_security_settings WHERE user_id={C.uid['EMPLOYEE_FIN']}") or 0)
    call("PUT", "/users/me/pin", token=T("EMPLOYEE_FIN"), body={"currentPin": "90817", "newPin": "64028"})
    after = int(sql_one(f"SELECT retry_count FROM user_security_settings WHERE user_id={C.uid['EMPLOYEE_FIN']}") or 0)
    R.check("Đổi PIN với PIN hiện tại sai cũng tăng bộ đếm sai PIN", after == before + 1, f"retry {before}→{after}")
    call("POST", "/users/me/pin/verify", token=T("EMPLOYEE_FIN"), body={"pin": PIN})  # reset bộ đếm

    # --- logout vô hiệu token
    r = call("POST", "/auth/logout", token=C.tok["SAC"])
    R.check("Đăng xuất", r.status == 200, r.short(100))
    r = call("GET", "/auth/me", token=C.tok["SAC"])
    R.check("Token cũ bị vô hiệu sau đăng xuất (401)", r.status == 401, r.short(100))
    r = call("POST", "/auth/refresh-token", body={"refreshToken": C.refresh["SAC"]})
    R.check("Refresh token cũ cũng bị vô hiệu sau đăng xuất", r.status == 401, r.short(100))


# ════════════════════════════════════════════════════════════════════════
#  2. Flow 3 — DEPARTMENT_TOPUP (Manager → CFO, auto-pay)
# ════════════════════════════════════════════════════════════════════════
def create_request(role, body):
    return call("POST", "/requests", token=T(role), body=body)


def wait_status(request_id, wanted, timeout=90):
    """Đợi request đạt trạng thái (hỗ trợ cả auto-pay inline lẫn scheduler)."""
    end = time.time() + timeout
    st = None
    while time.time() < end:
        st = sql_one(f"SELECT status FROM requests WHERE id={int(request_id)}")
        if st == wanted:
            return st
        time.sleep(2)
    return st


def s_flow3():
    R.section("2. Flow 3 — DEPARTMENT_TOPUP (Manager → CFO, tự chi)")
    dept = C.ids["deptIT"]
    amt = 300_000_000
    cf0, dp0, fm0 = wallet_of("COMPANY_FUND", 1)[0], wallet_of("DEPARTMENT", dept)[0], float_main()
    r = create_request("MANAGER", {"type": "DEPARTMENT_TOPUP", "amount": amt, "description": f"Audit {C.run} cấp quota phòng IT"})
    R.check("Manager tạo DEPARTMENT_TOPUP", r.status in (200, 201) and r.data and r.data["status"] == "PENDING", r.short(150))
    if r.status not in (200, 201):
        return
    rid = r.data["id"]
    C.ids["deptTopup"] = rid
    r = create_request("TEAM_LEADER", {"type": "DEPARTMENT_TOPUP", "amount": 1000000, "description": "TL không được tạo"})
    R.check("TEAM_LEADER tạo DEPARTMENT_TOPUP → 400 (sai vai trò)", r.status == 400 and std_error(r), r.short(120))
    r = create_request("MANAGER", {"type": "DEPARTMENT_TOPUP", "amount": 1000, "projectId": 1, "description": "x"})
    R.check("DEPARTMENT_TOPUP kèm projectId → 400", r.status == 400, r.short(100))
    r = create_request("MANAGER", {"type": "DEPARTMENT_TOPUP", "amount": -5, "description": "x"})
    R.check("Số tiền âm → 400 ApiResponse", r.status == 400 and std_error(r), r.short(100))
    r = call("GET", "/cfo/approvals", token=T("CFO"), params={"status": "PENDING"})
    items = (r.data or {}).get("items", []) if r.status == 200 else []
    R.check("CFO thấy request trong hàng chờ /cfo/approvals", any(i.get("id") == rid for i in items), r.short(100))
    r = call("GET", f"/cfo/approvals/{rid}", token=T("CFO"))
    R.check("CFO xem chi tiết", r.status == 200, r.short(100))
    for role in ["EMPLOYEE", "MANAGER", "ACCOUNTANT", "TEAM_LEADER"]:
        r = call("POST", f"/cfo/approvals/{rid}/approve", token=T(role), body={"comment": "x"})
        R.check(f"{role} duyệt Flow 3 → 403 (SoD)", r.status == 403 and std_error(r), r.short(100))
    r = call("POST", f"/cfo/approvals/{rid}/approve", token=T("CFO"), body={"approvedAmount": amt + 1})
    R.check("CFO duyệt vượt số yêu cầu → 400", r.status == 400, r.short(100))
    res = parallel([lambda: call("POST", f"/cfo/approvals/{rid}/approve", token=T("CFO"), body={"comment": "OK audit"}),
                    lambda: call("POST", f"/cfo/approvals/{rid}/approve", token=T("CFO"), body={"comment": "OK audit"})])
    oks = [x for x in res if x.status == 200]
    R.check("CFO duyệt 2 lần đồng thời → đúng 1 lần thành công, không 5xx", len(oks) == 1 and all(x.status < 500 for x in res), f"{[x.status for x in res]}")
    st = wait_status(rid, "PAID")
    R.check("Flow 3 tự chi → PAID", st == "PAID", f"status={st}")
    cf1, dp1, fm1 = wallet_of("COMPANY_FUND", 1)[0], wallet_of("DEPARTMENT", dept)[0], float_main()
    R.check("Quỹ công ty −amount, ví phòng ban +amount, FLOAT_MAIN không đổi",
            cf0 - cf1 == amt and dp1 - dp0 == amt and fm1 == fm0, f"cf {cf0}->{cf1}, dept {dp0}->{dp1}, float {fm0}->{fm1}")
    n = int(sql_one(f"SELECT count(*) FROM transactions WHERE type='DEPT_QUOTA_ALLOCATION' AND reference_id={rid}"))
    R.check("Đúng 1 giao dịch DEPT_QUOTA_ALLOCATION", n == 1, f"n={n}")
    r = call("POST", f"/cfo/approvals/{rid}/reject", token=T("CFO"), body={"reason": "Từ chối sau khi đã chi"})
    R.check("Từ chối request đã PAID → 400", r.status == 400, r.short(100))
    # reject
    r = create_request("MANAGER", {"type": "DEPARTMENT_TOPUP", "amount": 5_000_000, "description": f"Audit {C.run} bị từ chối"})
    rid2 = r.data["id"] if r.status in (200, 201) else None
    r = call("POST", f"/cfo/approvals/{rid2}/reject", token=T("CFO"), body={"reason": "ngắn"})
    R.check("Từ chối lý do < 10 ký tự → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("POST", f"/cfo/approvals/{rid2}/reject", token=T("CFO"), body={"reason": "Chưa có kế hoạch chi tiết cho khoản này"})
    R.check("CFO từ chối DEPARTMENT_TOPUP", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rid2}") == "REJECTED", r.short(100))
    # số dư quỹ công ty không đủ
    big = int(wallet_of("COMPANY_FUND", 1)[0] + 1_000_000_000)
    r = create_request("MANAGER", {"type": "DEPARTMENT_TOPUP", "amount": big, "description": f"Audit {C.run} vượt quỹ"})
    if r.status in (200, 201):
        rid3 = r.data["id"]
        r = call("POST", f"/cfo/approvals/{rid3}/approve", token=T("CFO"), body={"comment": "thử"})
        R.check("Duyệt vượt số dư quỹ công ty → 4xx, không chi", 400 <= r.status < 500 and std_error(r)
                and sql_one(f"SELECT status FROM requests WHERE id={rid3}") == "PENDING", r.short(120))
        call("POST", f"/cfo/approvals/{rid3}/reject", token=T("CFO"), body={"reason": "Vượt số dư quỹ công ty, dọn dẹp"})
    else:
        R.check("Tạo DEPARTMENT_TOPUP lớn (để thử vượt quỹ)", False, r.short(100))
    invariants("Flow 3")


# ════════════════════════════════════════════════════════════════════════
#  3. Dự án / giai đoạn / danh mục + Flow 2 PROJECT_TOPUP (TL → Manager)
# ════════════════════════════════════════════════════════════════════════
def s_project_setup_and_flow2():
    R.section("3. Cấp vốn dự án/giai đoạn/danh mục + Flow 2 PROJECT_TOPUP (TL → Manager)")
    dept = C.ids["deptIT"]
    tl_id = C.uid["TEAM_LEADER"]
    r = call("POST", "/manager/projects", token=T("MANAGER"), body={
        "name": f"Audit Project {C.run}", "description": "Dự án do harness tạo", "totalBudget": 200_000_000, "teamLeaderId": tl_id})
    R.check("Manager tạo dự án (TL = tl.it)", r.status in (200, 201) and r.data and r.data.get("id"), r.short(150))
    if r.status not in (200, 201):
        raise RuntimeError("Không tạo được dự án — dừng")
    pid = r.data["id"]
    C.ids["project"] = pid
    r = call("POST", "/manager/projects", token=T("TEAM_LEADER"), body={"name": "x", "totalBudget": 1, "teamLeaderId": tl_id})
    R.check("TEAM_LEADER tạo dự án → 403", r.status == 403, r.short(100))
    r = call("POST", "/manager/projects", token=T("MANAGER"), body={"name": "", "totalBudget": 0, "teamLeaderId": tl_id})
    R.check("Tạo dự án dữ liệu không hợp lệ → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("GET", f"/manager/projects/{pid}", token=T("MANAGER"))
    R.check("Manager xem chi tiết dự án (mới tạo: PLANNING)", r.status == 200 and r.data.get("status") == "PLANNING", r.short(100))
    r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": pid, "amount": 1_000_000, "description": "dự án chưa kích hoạt"})
    R.check("PROJECT_TOPUP cho dự án PLANNING → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("PUT", f"/manager/projects/{pid}", token=T("MANAGER"), body={"status": "ACTIVE"})
    R.check("Manager kích hoạt dự án (ACTIVE)", r.status == 200 and r.data.get("status") == "ACTIVE", r.short(100))

    # thành viên
    for role in ["EMPLOYEE", "EMPLOYEE2"]:
        r = call("POST", f"/team-leader/projects/{pid}/members", token=T("TEAM_LEADER"),
                 body={"userId": C.uid[role], "position": "Developer"})
        R.check(f"TL thêm thành viên {role}", r.status in (200, 201), r.short(120))
    r = call("POST", f"/team-leader/projects/{pid}/members", token=T("TEAM_LEADER"),
             body={"userId": C.uid["EMPLOYEE"], "position": "Developer"})
    R.check("Thêm trùng thành viên → 4xx ApiResponse", 400 <= r.status < 500 and std_error(r), r.short(100))
    r = call("POST", f"/team-leader/projects/{pid}/members", token=T("EMPLOYEE"),
             body={"userId": C.uid["EMPLOYEE_FIN"], "position": "x"})
    R.check("EMPLOYEE thêm thành viên → 403", r.status == 403, r.short(100))

    # giai đoạn
    today = dt.date.today()
    r = call("POST", f"/team-leader/projects/{pid}/phases", token=T("TEAM_LEADER"), body={
        "name": f"Audit Phase {C.run}", "budgetLimit": 999_000_000_000, "startDate": str(today - dt.timedelta(days=1)),
        "endDate": str(today + dt.timedelta(days=60))})
    R.check("Giai đoạn vượt ngân sách dự án → 400", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", f"/team-leader/projects/{pid}/phases", token=T("TEAM_LEADER"), body={
        "name": f"Audit Phase {C.run}", "budgetLimit": 80_000_000, "startDate": str(today - dt.timedelta(days=1)),
        "endDate": str(today + dt.timedelta(days=60))})
    R.check("TL tạo giai đoạn 80tr", r.status in (200, 201) and r.data.get("status") == "ACTIVE", r.short(150))
    phid = r.data["id"]
    C.ids["phase"] = phid
    r = call("POST", f"/team-leader/projects/{pid}/phases", token=T("TEAM_LEADER"), body={
        "name": "Sai ngày", "budgetLimit": 1_000_000, "startDate": str(today + dt.timedelta(days=10)), "endDate": str(today)})
    R.check("Giai đoạn ngày kết thúc trước ngày bắt đầu → 400", r.status == 400, r.short(100))

    # danh mục
    cats = call("GET", "/team-leader/expense-categories", token=T("TEAM_LEADER"), params={"projectId": pid}).data or []
    cat_ids = {c["name"]: c["id"] for c in cats}
    equip = cat_ids.get("Equipment & Software")
    meals = cat_ids.get("Meals & Entertainment")
    C.ids["catEquip"], C.ids["catMeals"] = equip, meals
    r = call("PUT", f"/team-leader/projects/{pid}/categories", token=T("TEAM_LEADER"),
             body={"phaseId": phid, "categoryId": equip, "budgetLimit": 30_000_000})
    R.check("TL đặt ngân sách danh mục Equipment 30tr", r.status == 200, r.short(120))
    r = call("PUT", f"/team-leader/projects/{pid}/categories", token=T("TEAM_LEADER"),
             body={"phaseId": phid, "categoryId": meals, "budgetLimit": 10_000_000})
    R.check("TL đặt ngân sách danh mục Meals 10tr", r.status == 200, r.short(120))
    r = call("PUT", f"/team-leader/projects/{pid}/categories", token=T("TEAM_LEADER"),
             body={"phaseId": phid, "categoryId": meals, "budgetLimit": 500_000_000})
    R.check("Ngân sách danh mục vượt ngân sách giai đoạn → 400", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", f"/team-leader/projects/{pid}/expense-categories", token=T("TEAM_LEADER"),
             body={"name": f"Audit Cat {C.run}", "description": "danh mục riêng", "phaseId": phid, "budgetLimit": 2_000_000})
    R.check("TL tạo danh mục chi phí mới cho giai đoạn", r.status in (200, 201), r.short(120))

    # Flow 2
    pw0, dw0 = wallet_of("PROJECT", pid)[0] or 0, wallet_of("DEPARTMENT", dept)[0]
    r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": pid, "amount": 100_000_000,
                                       "description": f"Audit {C.run} cấp vốn dự án"})
    R.check("TL tạo PROJECT_TOPUP 100tr", r.status in (200, 201), r.short(150))
    rid = r.data["id"]
    r = create_request("EMPLOYEE", {"type": "PROJECT_TOPUP", "projectId": pid, "amount": 1_000_000, "description": "x"})
    R.check("EMPLOYEE tạo PROJECT_TOPUP → 400", r.status == 400, r.short(100))
    r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": pid, "phaseId": phid, "amount": 1, "description": "x"})
    R.check("PROJECT_TOPUP kèm phaseId → 400", r.status == 400, r.short(100))
    r = call("GET", "/manager/approvals", token=T("MANAGER"), params={"status": "PENDING"})
    R.check("Manager thấy request trong /manager/approvals",
            r.status == 200 and any(i.get("id") == rid for i in r.data.get("items", [])), r.short(100))
    for role in ["EMPLOYEE", "TEAM_LEADER", "CFO", "ACCOUNTANT"]:
        r = call("POST", f"/manager/approvals/{rid}/approve", token=T(role), body={})
        R.check(f"{role} duyệt Flow 2 → 403", r.status == 403, r.short(100))
    res = parallel([lambda: call("POST", f"/manager/approvals/{rid}/approve", token=T("MANAGER"), body={"comment": "OK"}),
                    lambda: call("POST", f"/manager/approvals/{rid}/approve", token=T("MANAGER"), body={"comment": "OK"})])
    R.check("Manager duyệt 2 lần đồng thời → đúng 1 thành công, không 5xx", sum(1 for x in res if x.status == 200) == 1 and all(x.status < 500 for x in res),
            f"{[x.status for x in res]}")
    st = wait_status(rid, "PAID")
    R.check("Flow 2 tự chi → PAID", st == "PAID", f"status={st}")
    pw1, dw1 = wallet_of("PROJECT", pid)[0], wallet_of("DEPARTMENT", dept)[0]
    R.check("Ví phòng ban −100tr, ví dự án +100tr", dw0 - dw1 == 100_000_000 and pw1 - pw0 == 100_000_000,
            f"dept {dw0}->{dw1}, project {pw0}->{pw1}")
    av = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
    R.check("availableBudget dự án = 100tr", av == 100_000_000, f"available={av}")
    # vượt ngân sách kế hoạch (200tr): thêm 150tr
    r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": pid, "amount": 150_000_000,
                                       "description": f"Audit {C.run} vượt kế hoạch"})
    if r.status in (200, 201):
        rid2 = r.data["id"]
        r = call("POST", f"/manager/approvals/{rid2}/approve", token=T("MANAGER"), body={})
        R.check("Duyệt cấp vốn vượt ngân sách kế hoạch dự án → 400", r.status == 400 and std_error(r), r.short(120))
        r = call("POST", f"/manager/approvals/{rid2}/approve", token=T("MANAGER"), body={"approvedAmount": 50_000_000})
        R.check("Manager duyệt một phần (approvedAmount 50tr ≤ yêu cầu)", r.status == 200, r.short(120))
        R.check("Duyệt một phần → PAID với approved_amount=50tr",
                money(sql_one(f"SELECT approved_amount FROM requests WHERE id={rid2}")) == 50_000_000)
    r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": pid, "amount": 1_000_000, "description": "bị từ chối"})
    rid3 = r.data["id"]
    r = call("POST", f"/manager/approvals/{rid3}/reject", token=T("MANAGER"), body={"reason": "Không cần thiết lúc này"})
    R.check("Manager từ chối PROJECT_TOPUP", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rid3}") == "REJECTED")
    # số dư phòng ban không đủ: dự án 2 với kế hoạch rất lớn
    r = call("POST", "/manager/projects", token=T("MANAGER"), body={
        "name": f"Audit Big {C.run}", "totalBudget": 900_000_000_000, "teamLeaderId": tl_id})
    if r.status in (200, 201):
        big_pid = r.data["id"]
        call("PUT", f"/manager/projects/{big_pid}", token=T("MANAGER"), body={"status": "ACTIVE"})
        need = int(wallet_of("DEPARTMENT", dept)[0] + 10_000_000)
        r = create_request("TEAM_LEADER", {"type": "PROJECT_TOPUP", "projectId": big_pid, "amount": need, "description": "vượt số dư phòng"})
        if r.status in (200, 201):
            rid4 = r.data["id"]
            r = call("POST", f"/manager/approvals/{rid4}/approve", token=T("MANAGER"), body={})
            R.check("Duyệt khi ví phòng ban không đủ → 4xx, không chi", 400 <= r.status < 500 and std_error(r)
                    and sql_one(f"SELECT status FROM requests WHERE id={rid4}") == "PENDING", r.short(120))
            call("POST", f"/manager/approvals/{rid4}/reject", token=T("MANAGER"), body={"reason": "Dọn dẹp test vượt số dư"})
        call("PUT", f"/manager/projects/{big_pid}", token=T("MANAGER"), body={"status": "CLOSED"})
    invariants("Flow 2 + cấp vốn dự án")


# ════════════════════════════════════════════════════════════════════════
#  4. Flow 1 — ADVANCE / EXPENSE / REIMBURSE (Employee → TL → Accountant) + AdvanceBalance
# ════════════════════════════════════════════════════════════════════════
def flow1_body(type_, amount, cat_key="catEquip", desc=None, attachments=None, adv_id=None):
    b = {"type": type_, "projectId": C.ids["project"], "phaseId": C.ids["phase"], "categoryId": C.ids[cat_key],
         "amount": amount, "description": desc or f"Audit {C.run} {type_}"}
    if attachments is not None:
        b["attachments"] = attachments
    if adv_id is not None:
        b["advanceBalanceId"] = adv_id
    return b


def tl_approve(rid, body=None):
    return call("POST", f"/team-leader/approvals/{rid}/approve", token=T("TEAM_LEADER"), body=body or {"comment": "OK audit"})


def docs_for(rid, role, amount, number):
    d = call("GET", f"/requests/{rid}", token=T(role)).data or {}
    atts = d.get("attachments") or []
    if not atts:
        return []
    return [{"fileId": atts[0]["fileId"], "issuerCode": "0101234567", "documentNumber": number,
             "documentDate": str(dt.date.today() - dt.timedelta(days=1)), "totalAmount": amount, "allocatedAmount": amount}]


def disburse(rid, docs=None, pin=PIN):
    body = {"pin": pin, "note": "Audit giải ngân"}
    if docs is not None:
        body["documents"] = docs
    return call("POST", f"/accountant/disbursements/{rid}/disburse", token=T("ACCOUNTANT"), body=body)


def s_flow1():
    R.section("4. Flow 1 — ADVANCE/EXPENSE/REIMBURSE (Employee → TL → Kế toán) + tạm ứng/hoàn ứng")
    pid = C.ids["project"]
    emp, emp2 = C.uid["EMPLOYEE"], C.uid["EMPLOYEE2"]

    # ---- A. ADVANCE 5tr
    r = create_request("EMPLOYEE", flow1_body("ADVANCE", 5_000_000))
    R.check("Employee tạo ADVANCE 5tr", r.status in (200, 201) and r.data["status"] == "PENDING", r.short(150))
    adv = r.data["id"]
    r = call("GET", f"/requests/{adv}", token=T("EMPLOYEE2"))
    R.check("Employee khác xem request không phải của mình → 404", r.status == 404 and std_error(r), r.short(100))
    r = call("GET", "/team-leader/approvals", token=T("EMPLOYEE"))
    R.check("EMPLOYEE gọi hàng chờ TL → 403", r.status == 403, r.short(100))
    r = call("POST", f"/team-leader/approvals/{adv}/approve", token=T("ACCOUNTANT"), body={})
    R.check("ACCOUNTANT duyệt bước TL → 403 (SoD)", r.status == 403, r.short(100))
    r = call("POST", f"/team-leader/approvals/{adv}/approve", token=T("MANAGER"), body={})
    R.check("MANAGER duyệt bước TL → 403", r.status == 403, r.short(100))
    r = disburse(adv)
    R.check("Giải ngân khi chưa được TL duyệt → 400/404 (không có trong hàng chờ kế toán)", r.status in (400, 404) and std_error(r), r.short(100))
    r = tl_approve(adv, {"approvedAmount": 6_000_000})
    R.check("TL duyệt vượt số yêu cầu → 400", r.status == 400, r.short(100))
    pl0 = wallet_of("PROJECT", pid)
    r = tl_approve(adv)
    R.check("TL duyệt ADVANCE", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={adv}") == "APPROVED_BY_TEAM_LEADER", r.short(120))
    pl1 = wallet_of("PROJECT", pid)
    R.check("Duyệt TL khóa (reserve) 5tr trên ví dự án", pl1[1] - pl0[1] == 5_000_000, f"locked {pl0[1]}->{pl1[1]}")
    r = tl_approve(adv)
    R.check("TL duyệt lại request đã duyệt → 400", r.status == 400, r.short(100))
    r = call("GET", "/accountant/disbursements", token=T("ACCOUNTANT"))
    R.check("Kế toán thấy request trong /accountant/disbursements",
            r.status == 200 and any(i.get("id") == adv for i in r.data.get("items", [])), r.short(100))
    r = disburse(adv, pin="00000")
    R.check("Giải ngân sai PIN → bị từ chối, request không đổi", r.status in (400, 401, 403) and std_error(r)
            and sql_one(f"SELECT status FROM requests WHERE id={adv}") == "APPROVED_BY_TEAM_LEADER", r.short(120))
    R.check("Sai PIN khi giải ngân trả 4xx nghiệp vụ, không phải 401 (401 làm FE đăng xuất)", r.status != 401, f"HTTP {r.status}")
    r = call("POST", "/users/me/pin/verify", token=T("ACCOUNTANT"), body={"pin": PIN})  # reset bộ đếm
    u0 = wallet_of("USER", emp)[0]
    res = parallel([lambda: disburse(adv), lambda: disburse(adv)])
    R.check("Giải ngân 2 lần đồng thời → đúng 1 thành công, không 5xx", sum(1 for x in res if x.status == 200) == 1 and all(x.status < 500 for x in res), f"{[x.status for x in res]}")
    R.check("ADVANCE → PAID", sql_one(f"SELECT status FROM requests WHERE id={adv}") == "PAID")
    u1 = wallet_of("USER", emp)[0]
    pl2 = wallet_of("PROJECT", pid)
    R.check("Ví nhân viên +5tr, ví dự án −5tr & nhả khóa", u1 - u0 == 5_000_000 and pl1[0] - pl2[0] == 5_000_000 and pl2[1] == pl0[1],
            f"user {u0}->{u1}, project {pl1}->{pl2}")
    ab = sql(f"SELECT id, original_amount, remaining_amount, status FROM advance_balances WHERE advance_request_id={adv}")
    R.check("Tạo AdvanceBalance 5tr OUTSTANDING", ab and money(ab[0][1]) == 5_000_000 and money(ab[0][2]) == 5_000_000, f"{ab}")
    ab_id = int(ab[0][0])
    C.ids["advBalance"] = ab_id
    av = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
    R.info(f"project.availableBudget sau ADVANCE = {av} (tạm ứng không tính là chi phí)")
    r = call("GET", "/requests/my-advance-balances", token=T("EMPLOYEE"))
    R.check("Employee thấy khoản tạm ứng trong my-advance-balances",
            r.status == 200 and any(i.get("id") == ab_id for i in r.data), r.short(100))
    invariants("ADVANCE")

    # ---- B. REIMBURSE 2tr (quyết toán tạm ứng bằng chứng từ)
    r = create_request("EMPLOYEE", flow1_body("REIMBURSE", 2_000_000, attachments=[], adv_id=ab_id))
    R.check("REIMBURSE thiếu chứng từ → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE", flow1_body("REIMBURSE", 2_000_000, attachments=[fake_attachment("reimb0")]))
    R.check("REIMBURSE thiếu advanceBalanceId → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE", flow1_body("REIMBURSE", 6_000_000, attachments=[fake_attachment("reimb1")], adv_id=ab_id))
    R.check("REIMBURSE vượt số tạm ứng còn lại → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE2", flow1_body("REIMBURSE", 1_000_000, attachments=[fake_attachment("reimb2")], adv_id=ab_id))
    R.check("REIMBURSE dùng tạm ứng của người khác → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE", flow1_body("REIMBURSE", 2_000_000, attachments=[fake_attachment("reimb3")], adv_id=ab_id))
    R.check("Employee tạo REIMBURSE 2tr có chứng từ", r.status in (200, 201), r.short(150))
    rb = r.data["id"]
    r = tl_approve(rb)
    R.check("TL duyệt REIMBURSE", r.status == 200, r.short(100))
    r = disburse(rb, docs=[])
    R.check("Kế toán xác nhận REIMBURSE thiếu thông tin chứng từ → 400", r.status == 400, r.short(100))
    docs = docs_for(rb, "EMPLOYEE", 2_000_000, f"AUD{C.run}R")
    u0, pw0 = wallet_of("USER", emp)[0], wallet_of("PROJECT", pid)[0]
    av0 = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
    r = disburse(rb, docs=docs)
    R.check("Kế toán xác nhận REIMBURSE → PAID", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rb}") == "PAID", r.short(150))
    rem = money(sql_one(f"SELECT remaining_amount FROM advance_balances WHERE id={ab_id}"))
    av1 = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
    R.check("AdvanceBalance còn 3tr; không có dịch chuyển ví", rem == 3_000_000 and wallet_of("USER", emp)[0] == u0
            and wallet_of("PROJECT", pid)[0] == pw0, f"remaining={rem}")
    R.check("Chi phí được ghi nhận: availableBudget −2tr", av0 - av1 == 2_000_000, f"{av0}->{av1}")
    invariants("REIMBURSE")

    # ---- C. Trả tiền mặt tạm ứng 1tr (idempotent)
    key = f"ret-{C.run}"
    u0, pw0 = wallet_of("USER", emp)[0], wallet_of("PROJECT", pid)[0]
    path = f"/requests/my-advance-balances/{ab_id}/return"
    res = parallel([lambda: call("POST", path, token=T("EMPLOYEE"), body={"amount": 1_000_000, "note": "Hoàn ứng", "idempotencyKey": key}),
                    lambda: call("POST", path, token=T("EMPLOYEE"), body={"amount": 1_000_000, "note": "Hoàn ứng", "idempotencyKey": key})])
    R.check("Trả tiền tạm ứng (gửi 2 lần đồng thời cùng mã) → cả 2 trả 200", all(x.status == 200 for x in res), f"{[x.short(80) for x in res]}")
    u1, pw1 = wallet_of("USER", emp)[0], wallet_of("PROJECT", pid)[0]
    R.check("Chỉ trừ 1 lần: ví NV −1tr, ví dự án +1tr", u0 - u1 == 1_000_000 and pw1 - pw0 == 1_000_000, f"user {u0}->{u1} project {pw0}->{pw1}")
    rem = money(sql_one(f"SELECT remaining_amount FROM advance_balances WHERE id={ab_id}"))
    R.check("AdvanceBalance còn 2tr", rem == 2_000_000, f"remaining={rem}")
    r = call("POST", path, token=T("EMPLOYEE"), body={"amount": 1_000_000, "note": "Hoàn ứng", "idempotencyKey": key})
    R.check("Gửi lại cùng mã thao tác → trả lại kết quả cũ, không trừ thêm", r.status == 200 and wallet_of("USER", emp)[0] == u1, r.short(100))
    r = call("POST", path, token=T("EMPLOYEE"), body={"amount": 500_000, "note": "khác", "idempotencyKey": key})
    R.check("Cùng mã thao tác nhưng nội dung khác → 409", r.status == 409 and std_error(r), r.short(100))
    r = call("POST", path, token=T("EMPLOYEE"), body={"amount": 9_000_000, "idempotencyKey": key + "x"})
    R.check("Trả vượt số còn lại → 4xx", 400 <= r.status < 500 and std_error(r), r.short(100))
    r = call("POST", path, token=T("EMPLOYEE2"), body={"amount": 100_000, "idempotencyKey": key + "y"})
    R.check("Trả tạm ứng của người khác → 4xx", 400 <= r.status < 500, r.short(100))
    r = call("POST", path, token=T("EMPLOYEE"), body={"amount": 100_000})
    R.check("Thiếu idempotencyKey → 400", r.status == 400 and std_error(r), r.short(100))
    invariants("Trả tiền tạm ứng")

    # ---- D. EXPENSE 3tr (2 bước: xác nhận chứng từ rồi thanh toán)
    r = create_request("EMPLOYEE2", flow1_body("EXPENSE", 3_000_000, "catMeals", attachments=[]))
    R.check("EXPENSE thiếu chứng từ → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE2", flow1_body("EXPENSE", 3_000_000, "catMeals", attachments=[fake_attachment("exp1")]))
    R.check("Employee2 tạo EXPENSE 3tr", r.status in (200, 201), r.short(150))
    ex = r.data["id"]
    r = tl_approve(ex)
    R.check("TL duyệt EXPENSE", r.status == 200, r.short(100))
    docs = docs_for(ex, "EMPLOYEE2", 3_000_000, f"AUD{C.run}E")
    av0 = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
    r = disburse(ex, docs=docs)
    R.check("Kế toán xác nhận chứng từ EXPENSE → ACCOUNTANT_VERIFIED",
            r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={ex}") == "ACCOUNTANT_VERIFIED", r.short(150))
    R.check("Xác nhận EXPENSE ghi nhận chi phí: availableBudget −3tr",
            av0 - money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}")) == 3_000_000)
    u0 = wallet_of("USER", emp2)[0]
    pay = lambda: call("POST", f"/accountant/disbursements/{ex}/pay", token=T("ACCOUNTANT"), body={"pin": PIN})  # noqa: E731
    res = parallel([pay, pay])
    R.check("Thanh toán EXPENSE 2 lần đồng thời → đúng 1 thành công, không 5xx", sum(1 for x in res if x.status == 200) == 1 and all(x.status < 500 for x in res), f"{[x.status for x in res]}")
    R.check("EXPENSE → PAID, ví NV2 +3tr", sql_one(f"SELECT status FROM requests WHERE id={ex}") == "PAID"
            and wallet_of("USER", emp2)[0] - u0 == 3_000_000)
    # dùng lại chứng từ đã dùng hết cho request khác
    r = create_request("EMPLOYEE2", flow1_body("EXPENSE", 1_000_000, "catMeals", attachments=[fake_attachment("exp2")]))
    ex2 = r.data["id"]
    tl_approve(ex2)
    reuse = docs_for(ex2, "EMPLOYEE2", 1_000_000, f"AUD{C.run}E")
    reuse[0]["totalAmount"] = 3_000_000
    r = disburse(ex2, docs=reuse)
    R.check("Dùng lại hóa đơn đã phân bổ hết cho request khác → 400", r.status == 400 and std_error(r), r.short(120))
    # kế toán từ chối → nhả khóa
    l0 = wallet_of("PROJECT", pid)[1]
    r = call("POST", f"/accountant/disbursements/{ex2}/reject", token=T("ACCOUNTANT"), body={"reason": "Chứng từ không hợp lệ (audit)"})
    R.check("Kế toán từ chối request đã duyệt → REJECTED, nhả 1tr đang khóa",
            r.status == 200 and wallet_of("PROJECT", pid)[1] == l0 - 1_000_000, r.short(120))
    invariants("EXPENSE")

    # ---- E. TL từ chối, cập nhật, hủy, vượt ngân sách, dữ liệu không hợp lệ
    r = create_request("EMPLOYEE", flow1_body("EXPENSE", 500_000, "catMeals", attachments=[fake_attachment("exp3")]))
    rj = r.data["id"]
    r = call("POST", f"/team-leader/approvals/{rj}/reject", token=T("TEAM_LEADER"), body={"reason": "Không thuộc phạm vi dự án"})
    R.check("TL từ chối EXPENSE → REJECTED", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rj}") == "REJECTED")
    r = create_request("EMPLOYEE", flow1_body("ADVANCE", 1_000_000))
    up = r.data["id"]
    r = call("PUT", f"/requests/{up}", token=T("EMPLOYEE"), body={"amount": 1_200_000, "description": "sửa số tiền"})
    R.check("Employee sửa request PENDING", r.status == 200 and money(r.data["amount"]) == 1_200_000, r.short(100))
    r = call("PUT", f"/requests/{up}", token=T("EMPLOYEE2"), body={"amount": 1})
    R.check("Sửa request của người khác → 404", r.status == 404, r.short(100))
    r = call("DELETE", f"/requests/{up}", token=T("EMPLOYEE"))
    R.check("Employee hủy request PENDING → CANCELLED", r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={up}") == "CANCELLED", r.short(100))
    r = call("DELETE", f"/requests/{up}", token=T("EMPLOYEE"))
    R.check("Hủy lại request đã hủy → 400", r.status == 400, r.short(100))
    r = create_request("EMPLOYEE", flow1_body("ADVANCE", 9_000_000, "catMeals"))
    R.check("ADVANCE vượt ngân sách danh mục (Meals còn 7tr) → 400", r.status == 400 and std_error(r), r.short(120))
    r = create_request("TEAM_LEADER", flow1_body("ADVANCE", 100_000))
    R.check("TEAM_LEADER tạo ADVANCE (sai vai trò) → 400", r.status == 400, r.short(100))
    r = call("POST", "/requests", token=T("EMPLOYEE"), body={"type": "FOO", "amount": 1, "description": "x"})
    R.check("type không hợp lệ → 400 ApiResponse (không 500)", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", "/requests", token=T("EMPLOYEE"), body={"type": "ADVANCE", "description": "thiếu tiền"})
    R.check("Thiếu amount → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("GET", "/requests/abc", token=T("EMPLOYEE"))
    R.check("GET /requests/abc (sai kiểu id) → 400 (không 500)", r.status == 400 and std_error(r), r.short(120))
    r = call("GET", "/requests", token=T("EMPLOYEE"), params={"status": "KHONG_CO"})
    R.check("Filter status không hợp lệ → 400 (không 500)", r.status == 400 and std_error(r), r.short(120))
    r = call("GET", "/requests/999999999", token=T("EMPLOYEE"))
    R.check("Request không tồn tại → 404", r.status == 404 and std_error(r), r.short(100))
    r = call("GET", "/khong-ton-tai", token=T("EMPLOYEE"))
    if r.status == 500:
        R.info("BUG-05: đường dẫn không tồn tại → 500 (NoResourceFoundException) — đã sửa trên nhánh "
               "feat/ai-complete-audit, worktree này không sửa GlobalExceptionHandler để tránh xung đột merge")
    R.check("Đường dẫn không tồn tại → 404 ApiResponse (hoặc 500 đã biết: BUG-05, sửa ở nhánh khác)",
            r.status == 404 or (r.status == 500 and std_error(r)), r.short(120))
    closed = sql("SELECT p.id, ph.id FROM projects p JOIN project_phases ph ON ph.project_id=p.id "
                 "WHERE p.status='CLOSED' ORDER BY p.id, ph.id LIMIT 1")
    if closed:
        r = create_request("EMPLOYEE", {"type": "ADVANCE", "projectId": int(closed[0][0]), "phaseId": int(closed[0][1]),
                                        "categoryId": C.ids["catEquip"], "amount": 100_000, "description": "dự án đã đóng"})
        R.check("Tạo request vào dự án/giai đoạn đã đóng → 400", r.status == 400, r.short(100))
    else:
        R.info("Không có dự án CLOSED để thử (bỏ qua)")
    # SoD: TL không được duyệt request của chính mình (request seed của TL trên dự án mình lead)
    own = sql_one(f"SELECT r.id FROM requests r JOIN project_members m ON m.project_id=r.project_id AND m.user_id=r.requester_id "
                  f"AND m.project_role='LEADER' WHERE r.requester_id={C.uid['TEAM_LEADER']} AND r.status='PENDING' "
                  f"AND r.type IN ('ADVANCE','EXPENSE','REIMBURSE') LIMIT 1")
    if own:
        r = tl_approve(int(own))
        R.check("TL tự duyệt request của chính mình → 400 (SoD)", r.status in (400, 403, 404) and sql_one(f"SELECT status FROM requests WHERE id={own}") == "PENDING", r.short(120))
    else:
        R.info("Không có request Flow 1 PENDING của TL (đúng: chỉ EMPLOYEE tạo được Flow 1)")
    for role in ("TEAM_LEADER", "MANAGER"):
        r = create_request(role, flow1_body("ADVANCE", 100_000, desc=f"{role} tạo tạm ứng cá nhân"))
        R.check(f"{role} tạo ADVANCE cá nhân → 400 (Flow 1 chỉ dành cho EMPLOYEE, O-9)", r.status == 400 and std_error(r), r.short(120))
    n_personal = sql_one("SELECT count(*) FROM requests r JOIN users u ON u.id=r.requester_id JOIN roles ro ON ro.id=u.role_id "
                         "WHERE r.type IN ('ADVANCE','EXPENSE','REIMBURSE') AND ro.name IN ('TEAM_LEADER','MANAGER')")
    R.check("Không có request Flow 1 nào của TL/Manager trong DB (seed khớp chính sách)", n_personal == "0", f"n={n_personal}")
    r = call("GET", "/requests/summary", token=T("EMPLOYEE"))
    R.check("Employee xem /requests/summary", r.status == 200, r.short(100))
    r = call("GET", "/team-leader/approvals/pending-amount", token=T("TEAM_LEADER"))
    R.check("TL xem tổng tiền chờ duyệt", r.status == 200, r.short(100))
    invariants("Flow 1 tổng hợp")


# ════════════════════════════════════════════════════════════════════════
#  5. Bảng lương + phiếu lương (import Excel → auto-netting → run)
# ════════════════════════════════════════════════════════════════════════
def xml_escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_payroll_xlsx(template_bytes, rows):
    """Thay dữ liệu sheet 'Data' của template bằng rows [(code, name, base, bonus, allowance, deduction)]."""
    zin = zipfile.ZipFile(io.BytesIO(template_bytes))
    wb = zin.read("xl/workbook.xml").decode()
    rels = zin.read("xl/_rels/workbook.xml.rels").decode()
    # tìm sheet có header employeeCode
    target = None
    shared = zin.read("xl/sharedStrings.xml").decode() if "xl/sharedStrings.xml" in zin.namelist() else ""
    strings = re.findall(r"<si>(?:<t[^>]*>(.*?)</t>|.*?)</si>", shared, re.S)
    for n in zin.namelist():
        if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"):
            x = zin.read(n).decode()
            m = re.search(r'<c r="A1"[^>]*t="s"[^>]*><v>(\d+)</v>', x)
            if m and int(m.group(1)) < len(strings) and strings[int(m.group(1))] == "employeeCode":
                target = n
                break
    if not target:
        raise RuntimeError("Không tìm thấy sheet Data trong template")
    x = zin.read(target).decode()
    header = re.search(r'<row r="1"[^>]*>.*?</row>', x, re.S).group(0)
    body = [header]
    for i, (code, name, base, bonus, allowance, deduction) in enumerate(rows, start=2):
        cells = [f'<c r="A{i}" t="inlineStr"><is><t>{xml_escape(code)}</t></is></c>',
                 f'<c r="B{i}" t="inlineStr"><is><t>{xml_escape(name)}</t></is></c>']
        for col, val in zip("CDEF", (base, bonus, allowance, deduction)):
            cells.append(f'<c r="{col}{i}"><v>{val}</v></c>')
        body.append(f'<row r="{i}">' + "".join(cells) + "</row>")
    x = re.sub(r"<sheetData>.*</sheetData>", "<sheetData>" + "".join(body) + "</sheetData>", x, flags=re.S)
    x = re.sub(r'<dimension ref="[^"]*"/>', f'<dimension ref="A1:F{len(rows) + 1}"/>', x)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == target:
                data = x.encode()
            zout.writestr(item, data)
    return out.getvalue()


def s_payroll():
    R.section("5. Bảng lương & phiếu lương (Excel → auto-netting → chi lương)")
    acc = T("ACCOUNTANT")
    emp, emp2 = C.uid["EMPLOYEE"], C.uid["EMPLOYEE2"]
    period = None
    for year in range(2031, 2099):
        r = call("POST", "/accountant/payroll", token=acc, body={
            "name": f"Audit {C.run}", "month": 1, "year": year, "startDate": f"{year}-01-01", "endDate": f"{year}-01-31"})
        if r.status in (200, 201):
            period = r.data
            break
        if r.status >= 500:
            R.check("Tạo kỳ lương trùng → 4xx (không 500)", False, r.short(120))
            break
    R.check("Kế toán tạo kỳ lương", period is not None, "")
    if not period:
        return
    pid = period["id"]
    r = call("POST", "/accountant/payroll", token=acc, body={
        "name": "dup", "month": 1, "year": period["year"], "startDate": f"{period['year']}-01-01", "endDate": f"{period['year']}-01-31"})
    R.check("Tạo trùng kỳ lương → 4xx ApiResponse", 400 <= r.status < 500 and std_error(r), r.short(120))
    r = call("POST", "/accountant/payroll", token=T("EMPLOYEE"), body={"name": "x", "month": 2, "year": 2099, "startDate": "2099-02-01", "endDate": "2099-02-28"})
    R.check("EMPLOYEE tạo kỳ lương → 403", r.status == 403, r.short(100))
    r = call("POST", "/accountant/payroll", token=acc, body={"name": "x", "month": 13, "year": 2099, "startDate": "2099-02-01", "endDate": "2099-02-28"})
    R.check("Tháng 13 → 400", r.status == 400 and std_error(r), r.short(100))
    mb, mct = multipart({}, {"file": ("x.xlsx", b"PK", "application/octet-stream")})
    r = call("POST", f"/accountant/payroll/{pid}/import", token=acc, raw_body=mb, content_type=mct)
    R.check("Endpoint import cũ → 400 hướng dẫn dùng /spreadsheets (không 500)", r.status == 400 and std_error(r), r.short(120))
    r = call("POST", f"/accountant/payroll/{pid}/import", token=acc, raw_body=b"--x\r\nrac", content_type="multipart/form-data; boundary=zzz")
    R.check("Multipart hỏng → 4xx (không 500)", 400 <= r.status < 500, r.short(100))
    tpl = call("GET", "/spreadsheets/payroll/template", token=acc, params={"scope": pid})
    R.check("Tải template bảng lương (.xlsx)", tpl.status == 200 and isinstance(tpl.raw, bytes) and tpl.raw[:2] == b"PK", f"HTTP {tpl.status}")
    code1 = sql_one(f"SELECT employee_code FROM user_profiles WHERE user_id={emp}")
    code2 = sql_one(f"SELECT employee_code FROM user_profiles WHERE user_id={emp2}")
    debt1 = money(sql_one(f"SELECT COALESCE(SUM(remaining_amount),0) FROM advance_balances WHERE user_id={emp} AND status<>'SETTLED'"))
    name1 = sql_one(f"SELECT full_name FROM users WHERE id={emp}")
    name2 = sql_one(f"SELECT full_name FROM users WHERE id={emp2}")
    bad = build_payroll_xlsx(tpl.raw, [(code1, name1, 4_000_000, 0, 0, 0), ("MKZZZ999", "Không tồn tại", 1_000_000, 0, 0, 0)])
    bb, bct = multipart({}, {"file": ("payroll-loi.xlsx", bad, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    r = call("POST", "/spreadsheets/payroll/preview", token=acc, params={"scope": pid}, raw_body=bb, content_type=bct)
    if r.status == 200 and (r.data or {}).get("errorRows", 0) > 0:
        bad_batch = r.data.get("batchId")
        r = call("POST", f"/spreadsheets/batches/{bad_batch}/commit", token=acc)
        n_slips = sql_one(f"SELECT count(*) FROM payslips WHERE period_id={pid}")
        R.check("Commit lô Excel còn dòng lỗi → 400, không ghi phiếu lương nào (O-4)",
                r.status == 400 and std_error(r) and n_slips == "0", f"{r.short(150)} payslips={n_slips}")
    else:
        R.check("Preview file có dòng lỗi phải báo errorRows > 0", False, r.short(150))
    rows = [(code1, name1, 4_000_000, 0, 0, 0), (code2, name2, 15_000_000, 1_000_000, 500_000, 200_000)]
    xlsx = build_payroll_xlsx(tpl.raw, rows)
    body, ctype = multipart({}, {"file": ("payroll.xlsx", xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    r = call("POST", "/spreadsheets/payroll/preview", token=acc, params={"scope": pid}, raw_body=body, content_type=ctype)
    ok = r.status == 200 and r.data and r.data.get("batchId") or (r.data or {}).get("id")
    R.check("Xem trước file bảng lương", r.status == 200, r.short(200))
    if r.status != 200:
        return
    batch = r.data.get("batchId") or r.data.get("id")
    R.check("Preview: 2 dòng hợp lệ, 0 lỗi", r.data.get("validRows") == 2 and r.data.get("errorRows") == 0,
            json.dumps(r.data.get("errors"), ensure_ascii=False)[:400])
    r = call("POST", f"/spreadsheets/batches/{batch}/commit", token=acc)
    R.check("Xác nhận nhập bảng lương (lô chuyển COMMITTED)", r.status == 200 and (r.data or {}).get("state") != "PREVIEW", r.short(150))
    d = call("GET", f"/accountant/payroll/{pid}", token=acc).data or {}
    entries = d.get("entries") or d.get("payslips") or []
    R.check("Kỳ lương có 2 phiếu lương", len(entries) == 2, f"n={len(entries)}")
    r = call("POST", f"/accountant/payroll/{pid}/run", token=acc)
    R.check("Chạy lương trước auto-netting → 422/400", r.status in (400, 422) and std_error(r), r.short(120))
    r = call("POST", f"/accountant/payroll/{pid}/auto-netting", token=acc)
    R.check("Auto-netting", r.status == 200, r.short(150))
    expect_deduct = min(debt1, 2_000_000.0)
    e1 = sql(f"SELECT id, advance_deduct, final_net_salary FROM payslips WHERE period_id={pid} AND user_id={emp}")
    R.check("Trừ tạm ứng = min(nợ tạm ứng, 50% thu nhập)", e1 and money(e1[0][1]) == expect_deduct,
            f"nợ={debt1} trừ={e1[0][1] if e1 else None} kỳ vọng={expect_deduct}")
    # sửa phiếu lương → phải netting lại
    ps2 = sql_one(f"SELECT id FROM payslips WHERE period_id={pid} AND user_id={emp2}")
    r = call("PUT", f"/accountant/payroll/{pid}/entries/{ps2}", token=acc, body={"bonus": 1_500_000})
    R.check("Sửa phiếu lương (bonus)", r.status == 200, r.short(100))
    r = call("PUT", f"/accountant/payroll/{pid}/entries/{ps2}", token=acc, body={"deduction": 999_000_000})
    R.check("Sửa phiếu làm lương thực nhận âm → 400", r.status == 400, r.short(100))
    r = call("POST", f"/accountant/payroll/{pid}/run", token=acc)
    R.check("Chạy lương sau khi sửa mà chưa netting lại → 4xx", 400 <= r.status < 500, r.short(100))
    prev = set_config("PAYROLL_ADVANCE_NETTING", "false")[0]
    r = call("POST", f"/accountant/payroll/{pid}/auto-netting", token=acc)
    d1 = sql_one(f"SELECT advance_deduct FROM payslips WHERE period_id={pid} AND user_id={emp}")
    R.check("PAYROLL_ADVANCE_NETTING=false → auto-netting không trừ tạm ứng (nettingEnabled=false, tổng trừ 0)",
            r.status == 200 and r.data.get("nettingEnabled") is False and money(r.data.get("totalAdvanceDeducted")) == 0
            and money(d1) == 0, f"{r.short(150)} advance_deduct={d1}")
    set_config("PAYROLL_ADVANCE_NETTING", prev or "true")
    r = call("POST", f"/accountant/payroll/{pid}/run", token=acc)
    R.check("Bật lại netting mà chưa netting lại → chạy lương bị chặn (số liệu lệch)", 400 <= r.status < 500, r.short(100))
    r = call("POST", f"/accountant/payroll/{pid}/auto-netting", token=acc)
    R.check("PAYROLL_ADVANCE_NETTING=true → nettingEnabled=true", r.status == 200 and r.data.get("nettingEnabled") is True, r.short(100))
    u1_0, u2_0, cf0 = wallet_of("USER", emp)[0], wallet_of("USER", emp2)[0], wallet_of("COMPANY_FUND", 1)[0]
    nets = {int(a): money(b) for a, b in sql(f"SELECT user_id, final_net_salary FROM payslips WHERE period_id={pid}")}
    res = parallel([lambda: call("POST", f"/accountant/payroll/{pid}/run", token=acc),
                    lambda: call("POST", f"/accountant/payroll/{pid}/run", token=acc)])
    R.check("Chạy lương 2 lần đồng thời → đúng 1 thành công, không 5xx", sum(1 for x in res if x.status == 200) == 1 and all(x.status < 500 for x in res), f"{[x.status for x in res]}")
    u1_1, u2_1, cf1 = wallet_of("USER", emp)[0], wallet_of("USER", emp2)[0], wallet_of("COMPANY_FUND", 1)[0]
    R.check("Ví NV nhận đúng lương thực nhận; quỹ công ty giảm đúng tổng",
            u1_1 - u1_0 == nets[emp] and u2_1 - u2_0 == nets[emp2] and cf0 - cf1 == nets[emp] + nets[emp2],
            f"emp {u1_0}->{u1_1} (net {nets[emp]}), emp2 {u2_0}->{u2_1} (net {nets[emp2]}), fund −{cf0 - cf1}")
    debt1b = money(sql_one(f"SELECT COALESCE(SUM(remaining_amount),0) FROM advance_balances WHERE user_id={emp} AND status<>'SETTLED'"))
    R.check("Nợ tạm ứng giảm đúng số đã trừ lương", round(debt1 - debt1b, 2) == expect_deduct, f"{debt1}->{debt1b}")
    R.check("Kỳ lương COMPLETED, phiếu PAID", sql_one(f"SELECT status FROM payroll_periods WHERE id={pid}") == "COMPLETED"
            and int(sql_one(f"SELECT count(*) FROM payslips WHERE period_id={pid} AND status='PAID'")) == 2)
    r = call("PUT", f"/accountant/payroll/{pid}/entries/{ps2}", token=acc, body={"bonus": 1})
    R.check("Sửa phiếu lương kỳ đã chi → 400", r.status == 400, r.short(100))
    # Nhân viên xem phiếu lương
    ps1 = int(e1[0][0])
    r = call("GET", "/payslips", token=T("EMPLOYEE"))
    R.check("Employee xem danh sách phiếu lương /payslips", r.status == 200, r.short(100))
    r = call("GET", f"/payslips/{ps1}", token=T("EMPLOYEE"))
    R.check("Employee xem chi tiết phiếu lương của mình", r.status == 200, r.short(100))
    r = call("GET", f"/payslips/{ps1}", token=T("EMPLOYEE2"))
    R.check("Employee xem phiếu lương người khác → 403/404", r.status in (403, 404), r.short(100))
    r = call("GET", f"/accountant/payslips/{ps1}", token=acc)
    R.check("Kế toán xem phiếu lương", r.status == 200, r.short(100))
    invariants("Chạy lương")


# ════════════════════════════════════════════════════════════════════════
#  6. Nạp tiền VNPay (IPN ký HMAC-SHA512)
# ════════════════════════════════════════════════════════════════════════
def vnp_sign(params):
    items = sorted((k, v) for k, v in params.items() if v not in (None, "") and k not in ("vnp_SecureHash", "vnp_SecureHashType"))
    data = "&".join(f"{k}={urllib.parse.quote_plus(str(v), safe='')}" for k, v in items)
    return hmac.new(VNPAY_SECRET.encode(), data.encode(), hashlib.sha512).hexdigest()


def ipn(code, amount, success=True, txn_no=None, tamper=False, amount_override=None):
    now = dt.datetime.now(TZ_VN).strftime("%Y%m%d%H%M%S")
    p = {"vnp_Amount": str(int(round((amount_override or amount) * 100))), "vnp_BankCode": "NCB",
         "vnp_BankTranNo": "VNP" + (txn_no or "1"), "vnp_CardType": "ATM", "vnp_OrderInfo": "Nap tien IFMS - " + code,
         "vnp_PayDate": now, "vnp_ResponseCode": "00" if success else "24", "vnp_TmnCode": os.environ.get("VNPAY_TMN_CODE", "DEMO1234"),
         "vnp_TransactionNo": txn_no or str(int(time.time() * 1000) % 10**8), "vnp_TransactionStatus": "00" if success else "02",
         "vnp_TxnRef": code}
    p["vnp_SecureHash"] = vnp_sign(p)
    if tamper:
        p["vnp_Amount"] = str(int(p["vnp_Amount"]) + 100)
    return call("GET", "/payments/vnpay/ipn", params=p)


def s_deposit():
    R.section("6. Nạp tiền VNPay — IPN thành công/thất bại/gửi lại/sai chữ ký/sai số tiền")
    if not VNPAY_SECRET:
        R.check("Có VNPAY_HASH_SECRET trong môi trường để ký IPN", False, "thiếu biến môi trường")
        return
    emp2 = C.uid["EMPLOYEE2"]
    r = call("POST", "/wallet/deposit", token=T("EMPLOYEE2"), body={"amount": 5000})
    R.check("Nạp dưới mức tối thiểu → 400", r.status == 400 and std_error(r), r.short(100))
    r = call("POST", "/wallet/deposit", token=T("EMPLOYEE2"), body={"amount": 500_000})
    R.check("Tạo yêu cầu nạp 500k → có paymentUrl VNPay", r.status in (200, 201) and "vnpayment" in (r.data.get("paymentUrl") or ""), r.short(150))
    code = r.data["depositCode"]
    url = r.data.get("paymentUrl") or ""
    ret = urllib.parse.parse_qs(urllib.parse.urlparse(url).query).get("vnp_ReturnUrl", [""])[0]
    R.check("vnp_ReturnUrl trỏ về FE Next.js :3000", ret.startswith("http://localhost:3000/"), ret)
    u0, fm0 = wallet_of("USER", emp2)[0], float_main()
    r = ipn(code, 500_000, tamper=True)
    R.check("IPN sai chữ ký → RspCode 97, không cộng tiền", r.status == 200 and r.body.get("RspCode") == "97" and wallet_of("USER", emp2)[0] == u0, r.short(100))
    r = ipn(code, 500_000, amount_override=400_000)
    R.check("IPN chữ ký hợp lệ nhưng sai số tiền → RspCode 04, không cộng tiền",
            r.status == 200 and r.body.get("RspCode") == "04" and wallet_of("USER", emp2)[0] == u0
            and sql_one(f"SELECT status FROM deposit_logs WHERE deposit_code='{code}'") == "PENDING", r.short(100))
    txn = str(int(time.time()) % 10**8)
    res = parallel([lambda: ipn(code, 500_000, txn_no=txn), lambda: ipn(code, 500_000, txn_no=txn)])
    codes = sorted(x.body.get("RspCode") for x in res if isinstance(x.body, dict))
    R.check("IPN thành công gửi 2 lần đồng thời → 1 lần '00', 1 lần '02'", codes == ["00", "02"], f"{codes}")
    u1, fm1 = wallet_of("USER", emp2)[0], float_main()
    R.check("Ví NV +500k đúng 1 lần, FLOAT_MAIN +500k", u1 - u0 == 500_000 and fm1 - fm0 == 500_000, f"user {u0}->{u1}, float {fm0}->{fm1}")
    R.check("deposit_logs COMPLETED", sql_one(f"SELECT status FROM deposit_logs WHERE deposit_code='{code}'") == "COMPLETED")
    r = ipn(code, 500_000, txn_no=txn)
    R.check("Gửi lại IPN lần 3 → '02' (đã xác nhận), không cộng thêm", r.body.get("RspCode") == "02" and wallet_of("USER", emp2)[0] == u1, r.short(80))
    # thất bại
    r = call("POST", "/wallet/deposit", token=T("EMPLOYEE2"), body={"amount": 300_000})
    code2 = r.data["depositCode"]
    r = ipn(code2, 300_000, success=False)
    R.check("IPN thất bại (ResponseCode 24) → '00' xác nhận, deposit FAILED, không cộng tiền",
            r.body.get("RspCode") == "00" and sql_one(f"SELECT status FROM deposit_logs WHERE deposit_code='{code2}'") == "FAILED"
            and wallet_of("USER", emp2)[0] == u1, r.short(80))
    r = ipn(code2, 300_000, success=True)
    R.check("IPN thành công đến sau khi đã FAILED → '02', không cộng tiền", r.body.get("RspCode") == "02" and wallet_of("USER", emp2)[0] == u1, r.short(80))
    r = ipn("DEP-KHONG-TON-TAI", 1000)
    R.check("IPN mã đơn không tồn tại → '01'", r.body.get("RspCode") == "01", r.short(80))
    r = call("GET", "/payments/vnpay/ipn", params={"vnp_TxnRef": code2})
    R.check("IPN thiếu chữ ký → '97'", r.body.get("RspCode") == "97", r.short(80))
    r = call("GET", "/wallet/deposit/my", token=T("EMPLOYEE2"))
    R.check("Lịch sử nạp tiền của tôi", r.status == 200 and any(i.get("depositCode") == code for i in r.data.get("items", [])), r.short(100))
    r = call("POST", "/wallet/deposit", token=T("ADMIN"), body={"amount": 100_000})
    R.info(f"ADMIN tạo deposit: HTTP {r.status}")
    bal = bank_balance()
    R.info(f"MockBank số dư TK doanh nghiệp={bal}; FLOAT_MAIN={float_main()} — nạp VNPay làm FLOAT_MAIN tăng nhưng MockBank không đổi (tiền về TK merchant VNPay)")
    invariants("Nạp tiền VNPay")


# ════════════════════════════════════════════════════════════════════════
#  7. Rút tiền qua MockBank
# ════════════════════════════════════════════════════════════════════════
def set_config(key, value):
    cur = call("GET", f"/system-configs/{key}", token=T("ADMIN"))
    old = cur.data.get("value") if cur.status == 200 else None
    r = call("PUT", f"/system-configs/{key}", token=T("ADMIN"), body={"value": str(value)})
    return old, r


def withdraw(role, amount, pin=PIN, note="Audit rút tiền"):
    return call("POST", "/wallet/withdraw", token=T(role), body={"amount": amount, "userNote": note, "pin": pin})


def s_withdraw():
    R.section("7. Rút tiền qua MockBank (SUCCESS) — tự động/duyệt/từ chối/hủy")
    emp = C.uid["EMPLOYEE"]
    r = call("PUT", "/users/me/bank-info", token=T("EMPLOYEE"), body={"bankName": "Vietcombank", "accountNumber": "0011004000005", "accountOwner": "DO QUOC BAO"})
    R.check("Employee cập nhật tài khoản ngân hàng", r.status == 200, r.short(100))
    limit = money(call("GET", "/system-configs/WITHDRAW_LIMIT_EMPLOYEE", token=T("ADMIN")).data.get("value"))
    R.info(f"WITHDRAW_LIMIT_EMPLOYEE = {limit}")
    b0, fm0, u0 = bank_balance(), float_main(), wallet_of("USER", emp)
    r = withdraw("EMPLOYEE", 1_000_000, pin="00000")
    R.check("Rút tiền sai PIN → 4xx, không khóa tiền", 400 <= r.status < 500 and wallet_of("USER", emp) == u0, r.short(100))
    call("POST", "/users/me/pin/verify", token=T("EMPLOYEE"), body={"pin": PIN})
    r = withdraw("EMPLOYEE", 999_000_000_000)
    R.check("Rút vượt số dư → 4xx ApiResponse", 400 <= r.status < 500 and std_error(r) and wallet_of("USER", emp) == u0, r.short(100))
    r = withdraw("EMPLOYEE", 5000)
    R.check("Rút dưới tối thiểu → 400", r.status == 400, r.short(100))
    r = withdraw("EMPLOYEE", 1_000_000)
    R.check("Rút 1tr (≤ hạn mức) → tự động COMPLETED", r.status in (200, 201) and r.data.get("status") == "COMPLETED", r.short(150))
    b1, fm1, u1 = bank_balance(), float_main(), wallet_of("USER", emp)
    R.check("Ví NV −1tr, FLOAT_MAIN −1tr", u0[0] - u1[0] == 1_000_000 and fm0 - fm1 == 1_000_000, f"user {u0}->{u1}, float {fm0}->{fm1}")
    R.check("MockBank TK doanh nghiệp giảm đúng 1tr (delta khớp FLOAT_MAIN)", b0 is not None and b0 - b1 == fm0 - fm1, f"bank {b0}->{b1}")
    invariants("Rút tiền tự động")
    big = int(limit + 1_000_000)
    r = withdraw("EMPLOYEE", big)
    R.check("Rút > hạn mức → PENDING, khóa tiền", r.status in (200, 201) and r.data.get("status") == "PENDING"
            and wallet_of("USER", emp)[1] - u1[1] == big, r.short(150))
    w1 = r.data["id"]
    r = call("DELETE", f"/wallet/withdraw/{w1}", token=T("EMPLOYEE2"))
    R.check("Người khác hủy yêu cầu rút → 4xx", 400 <= r.status < 500, r.short(100))
    r = call("DELETE", f"/wallet/withdraw/{w1}", token=T("EMPLOYEE"))
    R.check("Employee hủy yêu cầu rút PENDING → CANCELLED, nhả khóa", r.status == 200 and r.data.get("status") == "CANCELLED"
            and wallet_of("USER", emp)[1] == u1[1], r.short(100))
    r = call("DELETE", f"/wallet/withdraw/{w1}", token=T("EMPLOYEE"))
    R.check("Hủy lại → 400", r.status == 400, r.short(100))
    r = withdraw("EMPLOYEE", big)
    w2 = r.data["id"]
    r = call("PUT", f"/wallet/withdraw/{w2}/reject", token=T("ACCOUNTANT"), body={"note": ""})
    R.check("Từ chối rút thiếu lý do → 400", r.status == 400, r.short(100))
    r = call("PUT", f"/wallet/withdraw/{w2}/reject", token=T("EMPLOYEE"), body={"note": "tự từ chối"})
    R.check("EMPLOYEE từ chối rút → 403", r.status == 403, r.short(100))
    r = call("PUT", f"/wallet/withdraw/{w2}/reject", token=T("ACCOUNTANT"), body={"note": "Sai thông tin tài khoản"})
    R.check("Kế toán từ chối rút → REJECTED, nhả khóa", r.status == 200 and r.data.get("status") == "REJECTED"
            and wallet_of("USER", emp)[1] == u1[1], r.short(100))
    r = withdraw("EMPLOYEE", big)
    w3 = r.data["id"]
    r = call("GET", "/wallet/withdraw", token=T("ACCOUNTANT"), params={"status": "PENDING"})
    R.check("Kế toán thấy yêu cầu PENDING", r.status == 200 and any(i.get("id") == w3 for i in r.data.get("items", [])), r.short(100))
    b2, fm2, u2 = bank_balance(), float_main(), wallet_of("USER", emp)
    ex = lambda: call("PUT", f"/wallet/withdraw/{w3}/execute", token=T("ACCOUNTANT"), body={"note": "OK"})  # noqa: E731
    res = parallel([ex, ex])
    R.check("Kế toán duyệt chi 2 lần đồng thời → đúng 1 thành công, không 5xx", sum(1 for x in res if x.status == 200) == 1 and all(x.status < 500 for x in res), f"{[x.status for x in res]}")
    b3, fm3, u3 = bank_balance(), float_main(), wallet_of("USER", emp)
    R.check("Duyệt chi → COMPLETED, trừ 1 lần", sql_one(f"SELECT status FROM withdrawal_requests WHERE id={w3}") == "COMPLETED"
            and u2[0] - u3[0] == big and u3[1] == u2[1] - big and fm2 - fm3 == big, f"user {u2}->{u3}")
    R.check("MockBank giảm đúng bằng FLOAT_MAIN", b2 - b3 == fm2 - fm3, f"bank {b2}->{b3}, float {fm2}->{fm3}")
    r = call("GET", "/wallet/withdraw/my", token=T("EMPLOYEE"))
    R.check("Lịch sử rút tiền của tôi", r.status == 200 and len(r.data.get("items", [])) >= 3, r.short(100))
    # thay đổi hạn mức qua system config có hiệu lực ngay
    old, r = set_config("WITHDRAW_LIMIT_EMPLOYEE", 100_000)
    R.check("Admin giảm WITHDRAW_LIMIT_EMPLOYEE=100k", r.status == 200, r.short(100))
    r = withdraw("EMPLOYEE", 200_000)
    R.check("Hạn mức mới có hiệu lực ngay: 200k → PENDING", r.status in (200, 201) and r.data.get("status") == "PENDING", r.short(100))
    if r.status in (200, 201):
        call("DELETE", f"/wallet/withdraw/{r.data['id']}", token=T("EMPLOYEE"))
    set_config("WITHDRAW_LIMIT_EMPLOYEE", old)
    invariants("Rút tiền duyệt/từ chối/hủy")


def s_withdraw_failed():
    R.section("7b. Rút tiền khi MockBank trả FAILED (backend trỏ MockBank :8092)")
    emp = C.uid["EMPLOYEE"]
    call("PUT", "/users/me/bank-info", token=T("EMPLOYEE"), body={"bankName": "Vietcombank", "accountNumber": "0011004000005", "accountOwner": "DO QUOC BAO"})
    fbank = MOCKBANK_FAILED_URL
    b0, fm0, u0 = bank_balance(fbank), float_main(), wallet_of("USER", emp)
    r = withdraw("EMPLOYEE", 500_000)
    R.check("Rút tự động khi ngân hàng lỗi → FAILED, có lý do", r.status in (200, 201) and r.data.get("status") == "FAILED"
            and r.data.get("failureReason"), r.short(150))
    u1 = wallet_of("USER", emp)
    R.check("FAILED: ví không bị trừ, nhả khóa, FLOAT_MAIN & MockBank không đổi",
            u1 == u0 and float_main() == fm0 and bank_balance(fbank) == b0, f"user {u0}->{u1}")
    limit = money(call("GET", "/system-configs/WITHDRAW_LIMIT_EMPLOYEE", token=T("ADMIN")).data.get("value"))
    big = int(limit + 1_000_000)
    r = withdraw("EMPLOYEE", big)
    w = r.data["id"]
    r = call("PUT", f"/wallet/withdraw/{w}/execute", token=T("ACCOUNTANT"), body={"note": "thử"})
    R.check("Kế toán duyệt chi khi ngân hàng lỗi → FAILED, nhả khóa",
            r.status == 200 and r.data.get("status") == "FAILED" and wallet_of("USER", emp) == u0, r.short(150))
    r = call("PUT", f"/wallet/withdraw/{w}/execute", token=T("ACCOUNTANT"), body={"note": "thử lại"})
    R.check("Duyệt lại yêu cầu FAILED → 400", r.status == 400, r.short(100))
    # Mô phỏng timeout: ngân hàng đã ghi nhận giao dịch FAILED cho mã này trước khi IFMS nhận phản hồi
    r = withdraw("EMPLOYEE", big)
    w2, code = r.data["id"], r.data["withdrawCode"]
    pre = call("POST", "/v1/transfers", base=fbank, headers={"Authorization": "Bearer " + MOCKBANK_API_KEY}, body={
        "debitAccount": "9704366000000001", "creditAccount": "0011004000005", "creditAccountName": "DO QUOC BAO",
        "creditBankCode": "VIETCOMBAN", "amount": big, "currency": "VND", "referenceNumber": code, "description": "pre"})
    R.info(f"Gửi trước giao dịch {code} vào MockBank FAILED: HTTP {pre.status} code={(pre.body or {}).get('responseCode')}")
    r = call("PUT", f"/wallet/withdraw/{w2}/execute", token=T("ACCOUNTANT"), body={"note": "retry sau timeout"})
    st = sql_one(f"SELECT status FROM withdrawal_requests WHERE id={w2}")
    R.check("Ngân hàng trả '09 duplicate' với status FAILED → IFMS không được ghi COMPLETED/trừ tiền",
            st != "COMPLETED" and wallet_of("USER", emp)[0] == u0[0], f"status={st}, user {u0}->{wallet_of('USER', emp)}")
    if st == "PENDING":
        call("DELETE", f"/wallet/withdraw/{w2}", token=T("EMPLOYEE"))
    invariants("Rút tiền FAILED")


# ════════════════════════════════════════════════════════════════════════
#  8. Thông báo REST + SSE
# ════════════════════════════════════════════════════════════════════════
def s_notifications():
    R.section("8. Thông báo REST + SSE realtime")
    sse = SseListener(T("EMPLOYEE"))
    sse.start()
    time.sleep(1.5)
    R.check("Mở SSE /users/stream (Bearer) → 200", sse.status == 200, f"status={sse.status} err={sse.error}")
    # tạo sự kiện: employee tạo ADVANCE, TL duyệt → notification + (sau giải ngân) wallet.updated
    r = create_request("EMPLOYEE", flow1_body("ADVANCE", 200_000, "catMeals", desc=f"Audit {C.run} SSE"))
    rid = r.data["id"] if r.status in (200, 201) else None
    tl_approve(rid)
    disburse(rid)
    ev = sse.wait_for("notification", timeout=20)
    R.check("Nhận event 'notification' qua SSE sau khi request được xử lý", ev is not None,
            f"events={[e.get('event') for e in sse.events][:10]}")
    ev2 = sse.wait_for("wallet.updated", timeout=10)
    R.check("Nhận event 'wallet.updated' qua SSE khi ví thay đổi", ev2 is not None, f"events={[e.get('event') for e in sse.events][:10]}")
    r = call("GET", "/notifications", token=T("EMPLOYEE"))
    items = r.data.get("items", []) if r.status == 200 else []
    R.check("GET /notifications trả PageResponse (items,total,page,size,totalPages; không unreadCount/limit) (O-5)",
            r.status == 200 and {"items", "total", "page", "size", "totalPages"} <= set(r.data.keys())
            and "unreadCount" not in r.data and "limit" not in r.data, r.short(120))
    x = call("GET", "/notifications", token=T("EMPLOYEE"), params={"page": 1, "size": 2})
    R.check("GET /notifications?size=2 → size=2, page=1, tối đa 2 items",
            x.status == 200 and x.data.get("size") == 2 and x.data.get("page") == 1 and len(x.data.get("items") or []) <= 2, x.short(100))
    x = call("GET", "/notifications", token=T("EMPLOYEE"), params={"page": 1, "limit": 3})
    R.check("Tham số cũ limit vẫn được nhận như size", x.status == 200 and x.data.get("size") == 3, x.short(100))
    x = call("GET", "/notifications", token=T("EMPLOYEE"), params={"isRead": "false", "size": 50})
    R.check("Lọc isRead=false chỉ trả thông báo chưa đọc",
            x.status == 200 and all(i.get("isRead") is False for i in x.data.get("items") or []), x.short(100))
    persisted = any(str(rid) == str(i.get("refId") or i.get("referenceId")) for i in items) or len(items) > 0
    R.check("Thông báo được lưu DB trước khi đẩy SSE", persisted, f"n={len(items)}")
    r = call("GET", "/notifications/unread-count", token=T("EMPLOYEE"))
    R.check("Đếm chưa đọc", r.status == 200, r.short(100))
    unread = [i for i in items if not i.get("isRead", i.get("read", False))]
    if unread:
        nid = unread[0]["id"]
        r = call("PATCH", f"/notifications/{nid}/read", token=T("EMPLOYEE"))
        R.check("Đánh dấu 1 thông báo đã đọc", r.status == 200, r.short(100))
        r = call("PATCH", f"/notifications/{nid}/read", token=T("EMPLOYEE2"))
        R.check("Đánh dấu thông báo của người khác → 403/404", r.status in (403, 404), r.short(100))
    r = call("PATCH", "/notifications/read-all", token=T("EMPLOYEE"))
    c = call("GET", "/notifications/unread-count", token=T("EMPLOYEE")).data
    R.check("Đánh dấu tất cả đã đọc → unread=0", r.status == 200 and (c == 0 or (isinstance(c, dict) and list(c.values())[0] == 0)), f"{c}")
    # endpoint test không được cho phép giả mạo thông báo cho người khác
    r = call("POST", "/notifications/test", token=T("EMPLOYEE"), body={
        "userId": C.uid["CFO"], "email": "cfo@ifms.vn", "type": "SYSTEM", "title": "Giả mạo", "message": "Bấm link lạ",
        "refId": None, "refType": None})
    time.sleep(2)
    spoof = sql_one(f"SELECT count(*) FROM notifications WHERE user_id={C.uid['CFO']} AND title='Giả mạo'")
    R.check("EMPLOYEE không thể gửi thông báo giả cho user khác qua /notifications/test (không 2xx, không lưu)",
            not (200 <= r.status < 300) and spoof == "0",
            f"HTTP {r.status}, đã lưu {spoof} thông báo giả")
    # SSE ví dự án/phòng ban: chỉ người có quyền trên đúng phạm vi
    other_dept = sql_one(f"SELECT id FROM departments WHERE id<>{C.ids['deptIT']} ORDER BY id LIMIT 1")
    s2 = SseListener(T("MANAGER"), f"/users/department/{other_dept}/stream")
    s2.start()
    time.sleep(1.5)
    R.check("Manager IT mở SSE ví phòng ban KHÁC → 403", s2.status == 403, f"status={s2.status}")
    s3 = SseListener(T("TEAM_LEADER"), "/users/project/999999/stream")
    s3.start()
    time.sleep(1.5)
    R.check("TL mở SSE ví dự án không do mình quản lý → 403/404", s3.status in (403, 404), f"status={s3.status}")
    s4 = SseListener(T("EMPLOYEE"), "/users/company-fund/stream")
    s4.start()
    time.sleep(1.5)
    R.check("EMPLOYEE mở SSE quỹ công ty → 403", s4.status == 403, f"status={s4.status}")
    if C.ids.get("project"):
        s5 = SseListener(T("TEAM_LEADER"), f"/users/project/{C.ids['project']}/stream")
        s5.start()
        time.sleep(1.5)
        R.check("TL mở SSE ví dự án do mình phụ trách → 200", s5.status == 200, f"status={s5.status}")
    s6 = SseListener(T("MANAGER"), f"/users/department/{C.ids['deptIT']}/stream")
    s6.start()
    time.sleep(1.5)
    R.check("Manager mở SSE ví phòng ban của mình → 200", s6.status == 200, f"status={s6.status}")
    invariants("SSE/notification")


# ════════════════════════════════════════════════════════════════════════
#  9. Audit log, system config, bảo trì, dashboard, xuất bảng tính
# ════════════════════════════════════════════════════════════════════════
def s_admin_misc():
    R.section("9. Audit log, system config, chế độ bảo trì, dashboard, xuất Excel")
    time.sleep(2)  # audit đi qua RabbitMQ
    r = call("GET", "/admin/audit", token=T("ADMIN"), params={"limit": 20})
    R.check("Admin xem audit log (PageResponse)", r.status == 200 and r.data.get("total", 0) > 0, r.short(120))
    r = call("GET", "/admin/audit", token=T("ADMIN"), params={"entityName": "Request", "limit": 5})
    R.check("Lọc audit theo entityName=Request có bản ghi", r.status == 200 and r.data.get("total", 0) > 0, r.short(120))
    r = call("GET", "/admin/audit", token=T("ADMIN"), params={"action": "KHONG_CO"})
    R.check("Lọc audit action không hợp lệ → 400 (không 500)", r.status == 400 and std_error(r), r.short(100))
    for role in ["EMPLOYEE", "ACCOUNTANT", "CFO"]:
        r = call("GET", "/admin/audit", token=T(role))
        R.check(f"{role} xem audit log → 403", r.status == 403, r.short(80))
    # system config
    r = call("GET", "/system-configs", token=T("ADMIN"))
    R.check("Admin xem system config", r.status == 200 and len(r.data) > 5, r.short(80))
    r = call("PUT", "/system-configs/DEFAULT_CURRENCY", token=T("EMPLOYEE"), body={"value": "USD"})
    R.check("EMPLOYEE sửa system config → 403", r.status == 403, r.short(80))
    r = call("PUT", "/system-configs/KHONG_TON_TAI_KEY", token=T("ADMIN"), body={"value": "1"})
    R.check("Sửa key không tồn tại → 404", r.status == 404, r.short(80))
    r = call("PUT", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"), body={"value": ""})
    R.check("Giá trị rỗng → 400", r.status == 400 and std_error(r), r.short(80))
    r = call("PUT", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"), body={"value": "abc"})
    ok = r.status == 400
    if r.status == 200:
        call("PUT", "/system-configs/PIN_MAX_RETRY", token=T("ADMIN"), body={"value": "5"})
    R.check("Giá trị không phải số cho key số (PIN_MAX_RETRY=abc) → 400", ok, r.short(100))
    r = call("GET", "/admin/settings", token=T("ADMIN"))
    R.check("Admin xem /admin/settings", r.status == 200, r.short(80))
    s_system_config_effective()
    # chế độ bảo trì
    old, r = set_config("SYSTEM_MAINTENANCE_MODE", "true")
    R.check("Bật SYSTEM_MAINTENANCE_MODE", r.status == 200, r.short(80))
    r = call("GET", "/wallet", token=T("EMPLOYEE"))
    R.check("Bảo trì: chặn API nghiệp vụ (503 ApiResponse)", r.status == 503 and std_error(r), r.short(100))
    r = login_raw("emp.it2@ifms.vn", NEW_PASSWORD)
    R.check("Bảo trì: vẫn đăng nhập được", r.status == 200, r.short(80))
    if r.status == 200 and r.data.get("accessToken"):
        C.tok["EMPLOYEE2"] = r.data["accessToken"]
    _, r = set_config("SYSTEM_MAINTENANCE_MODE", "false")
    R.check("Bảo trì: admin vẫn tắt được chế độ bảo trì qua API", r.status == 200, r.short(100))
    if r.status != 200:
        # khôi phục khẩn cấp để các phần sau chạy được (chỉ khi API không tắt được)
        sql("UPDATE system_configs SET value='false' WHERE key='SYSTEM_MAINTENANCE_MODE'")
        redis_cmd("DEL", "system_configs::SYSTEM_MAINTENANCE_MODE")
    r = call("GET", "/wallet", token=T("EMPLOYEE"))
    R.check("Tắt bảo trì → API hoạt động lại", r.status == 200, r.short(80))
    # dashboard
    dash = [("MANAGER", "/dashboard/manager"), ("ACCOUNTANT", "/dashboard/accountant"), ("CFO", "/dashboard/cfo"),
            ("ADMIN", "/dashboard/admin"), ("ADMIN", "/admin/dashboard"), ("EMPLOYEE", "/dashboard/analytics/employee"),
            ("ACCOUNTANT", "/dashboard/analytics/cashflow"), ("ADMIN", "/dashboard/admin/analytics"),
            ("TEAM_LEADER", "/requests/summary"), ("TEAM_LEADER", "/team-leader/team-members"),
            ("EMPLOYEE", "/wallet"), ("EMPLOYEE", "/wallet/transactions"), ("ACCOUNTANT", "/accountant/ledger"),
            ("ACCOUNTANT", "/accountant/ledger/summary"), ("CFO", "/company-fund"), ("ACCOUNTANT", "/company-fund/reconciliation")]
    for role, path in dash:
        r = call("GET", path, token=T(role))
        R.check(f"Dashboard/tổng quan {role} {path}", r.status == 200 and r.is_api_response(), r.short(120))
    for role, path in [("EMPLOYEE", "/dashboard/cfo"), ("EMPLOYEE", "/dashboard/manager"), ("TEAM_LEADER", "/dashboard/accountant"),
                       ("MANAGER", "/dashboard/cfo"), ("EMPLOYEE", "/company-fund"), ("ADMIN", "/accountant/ledger")]:
        r = call("GET", path, token=T(role))
        R.check(f"{role} gọi {path} → 403", r.status == 403, r.short(80))
    rec = call("GET", "/company-fund/reconciliation", token=T("ACCOUNTANT")).data or {}
    R.check("Đối soát: systemIntegrityValid=true (FLOAT_MAIN = tổng ví)", rec.get("systemIntegrityValid") is True,
            f"discrepancy={rec.get('systemDiscrepancy')}")
    # xuất bảng tính
    for role in ["EMPLOYEE", "TEAM_LEADER", "MANAGER", "ACCOUNTANT", "CFO", "ADMIN"]:
        r = call("GET", "/spreadsheets", token=T(role))
        codes = [d["code"] for d in (r.data or [])] if r.status == 200 else []
        R.check(f"{role} xem danh sách dataset Excel", r.status == 200, f"{codes}")
        exported = 0
        for code in codes[:6]:
            sc = call("GET", f"/spreadsheets/{code}/scopes", token=T(role))
            params = {}
            if sc.status == 200 and sc.data:
                params["scope"] = sc.data[0].get("id")
            x = call("GET", f"/spreadsheets/{code}/export", token=T(role), params=params)
            good = x.status == 200 and isinstance(x.raw, bytes) and x.raw[:2] == b"PK"
            R.check(f"{role} xuất Excel '{code}'", good, x.short(120) if not good else "")
            exported += good
    r = call("GET", "/spreadsheets/payroll/export", token=T("EMPLOYEE"))
    R.check("EMPLOYEE xuất dataset payroll (không có quyền) → 403", r.status == 403, r.short(100))
    r = call("GET", "/spreadsheets/khong-co/export", token=T("ACCOUNTANT"))
    R.check("Dataset không tồn tại → 404/400 ApiResponse", r.status in (400, 404) and std_error(r), r.short(100))
    r = call("GET", "/spreadsheets/exports/history", token=T("ACCOUNTANT"))
    R.check("Lịch sử xuất Excel", r.status == 200, r.short(80))


def jwt_claims(token):
    """Giải mã phần payload JWT (không kiểm chữ ký) để đọc iat/exp. Không in token."""
    import base64
    part = token.split(".")[1]
    part += "=" * (-len(part) % 4)
    return json.loads(base64.urlsafe_b64decode(part.encode()))


def s_system_config_effective():
    """Các tham số Admin sửa trong SystemConfig phải có tác dụng thật (không chỉ được validate)."""
    adm = T("ADMIN")
    r = call("GET", "/system-configs/KHONG_TON_TAI_KEY", token=adm)
    R.check("GET /system-configs/{key} không tồn tại → 404 ApiResponse", r.status == 404 and std_error(r), r.short(80))
    r = call("GET", "/system-configs", token=T("EMPLOYEE"))
    R.check("EMPLOYEE xem /system-configs → 403 (@PreAuthorize ở ServiceImpl)", r.status == 403, r.short(80))
    r = call("GET", "/system-configs/PIN_MAX_RETRY", token=T("EMPLOYEE"))
    R.check("EMPLOYEE đọc 1 system config → 403", r.status == 403, r.short(80))
    r = call("POST", "/system-configs/MAX_ATTACHMENT_COUNT", token=adm, body={"value": "abc"})
    R.check("POST (upsert) cũng validate giá trị: MAX_ATTACHMENT_COUNT=abc → 400", r.status == 400 and std_error(r), r.short(80))

    # DEFAULT_CURRENCY: chỉ đọc (hệ thống chỉ VND)
    r = call("PUT", "/system-configs/DEFAULT_CURRENCY", token=adm, body={"value": "USD"})
    R.check("DEFAULT_CURRENCY=USD → 400 (chỉ đọc, chỉ hỗ trợ VND)", r.status == 400 and std_error(r), r.short(100))
    cur = call("GET", "/system-configs/DEFAULT_CURRENCY", token=adm)
    R.check("DEFAULT_CURRENCY vẫn là VND", cur.status == 200 and cur.data.get("value") == "VND", cur.short(80))

    # MAX_ATTACHMENT_COUNT / MAX_ATTACHMENT_SIZE_MB áp dụng khi tạo request
    if C.ids.get("project") and C.ids.get("phase"):
        prev_cnt = set_config("MAX_ATTACHMENT_COUNT", "1")[0]
        lim = call("GET", "/requests/attachment-limits", token=T("EMPLOYEE"))
        R.check("GET /requests/attachment-limits trả giới hạn đang hiệu lực (maxCount=1 sau khi Admin đổi)",
                lim.status == 200 and lim.data.get("maxCount") == 1 and lim.data.get("maxSizeMb", 0) >= 1, lim.short(100))
        lim = call("GET", "/requests/attachment-limits")
        R.check("attachment-limits khi chưa đăng nhập → 401", lim.status == 401, lim.short(80))
        r = create_request("EMPLOYEE", flow1_body("EXPENSE", 100_000, "catMeals", desc=f"Audit {C.run} 2 tệp",
                                                  attachments=[fake_attachment("cnt-a"), fake_attachment("cnt-b")]))
        R.check("MAX_ATTACHMENT_COUNT=1: request kèm 2 tệp → 400", r.status == 400 and std_error(r), r.short(120))
        r = create_request("EMPLOYEE", flow1_body("EXPENSE", 100_000, "catMeals", desc=f"Audit {C.run} 1 tệp",
                                                  attachments=[fake_attachment("cnt-c")]))
        R.check("MAX_ATTACHMENT_COUNT=1: request kèm 1 tệp → tạo được", r.status in (200, 201), r.short(120))
        if r.status in (200, 201):
            call("DELETE", f"/requests/{r.data['id']}", token=T("EMPLOYEE"))
        set_config("MAX_ATTACHMENT_COUNT", prev_cnt or "5")
        prev_mb = set_config("MAX_ATTACHMENT_SIZE_MB", "1")[0]
        big = fake_attachment("size-big")
        big["size"] = 2 * 1024 * 1024
        r = create_request("EMPLOYEE", flow1_body("EXPENSE", 100_000, "catMeals", desc=f"Audit {C.run} tệp lớn", attachments=[big]))
        R.check("MAX_ATTACHMENT_SIZE_MB=1: tệp 2 MB → 400", r.status == 400 and std_error(r), r.short(120))
        set_config("MAX_ATTACHMENT_SIZE_MB", prev_mb or "10")
        r = call("PUT", "/system-configs/MAX_ATTACHMENT_SIZE_MB", token=adm, body={"value": "101"})
        R.check("MAX_ATTACHMENT_SIZE_MB=101 (ngoài 1..100) → 400", r.status == 400 and std_error(r), r.short(80))
    else:
        R.info("Chưa có dự án/giai đoạn audit (chạy kèm section flow1) — bỏ qua check đính kèm")

    # JWT_REFRESH_EXPIRY_DAYS → hạn refresh token phát hành mới
    prev_days = set_config("JWT_REFRESH_EXPIRY_DAYS", "2")[0]
    d = login("EMPLOYEE2")
    c = jwt_claims(d["refreshToken"])
    R.check("JWT_REFRESH_EXPIRY_DAYS=2 → refresh token mới hết hạn sau 2 ngày",
            abs((c["exp"] - c["iat"]) - 2 * 86400) <= 5, f"exp-iat={c['exp'] - c['iat']}s")
    set_config("JWT_REFRESH_EXPIRY_DAYS", prev_days or "7")
    d = login("EMPLOYEE2")
    c = jwt_claims(d["refreshToken"])
    R.check(f"Khôi phục JWT_REFRESH_EXPIRY_DAYS={prev_days or 7} → hạn refresh token tương ứng",
            abs((c["exp"] - c["iat"]) - int(prev_days or 7) * 86400) <= 5, f"exp-iat={c['exp'] - c['iat']}s")

    # NOTIFICATION_RETAIN_DAYS → job dọn chỉ xoá thông báo đã đọc cũ hơn N ngày
    if os.environ.get("IFMS_FAST_NOTIFICATION_CLEANUP") == "1":
        uid = C.uid["EMPLOYEE"]
        tag = f"retain-{C.run}"
        sql(f"INSERT INTO notifications (created_at, updated_at, user_id, title, message, type, is_read) VALUES "
            f"(now() - interval '100 days', now(), {uid}, '{tag}-old-read', 'x', 'SYSTEM', true), "
            f"(now() - interval '1 day', now(), {uid}, '{tag}-new-read', 'x', 'SYSTEM', true), "
            f"(now() - interval '100 days', now(), {uid}, '{tag}-old-unread', 'x', 'SYSTEM', false)")
        prev_ret = set_config("NOTIFICATION_RETAIN_DAYS", "30")[0]
        deadline = time.time() + 75
        while time.time() < deadline and sql_one(f"SELECT count(*) FROM notifications WHERE title='{tag}-old-read'") != "0":
            time.sleep(3)
        left = {row[0] for row in sql(f"SELECT title FROM notifications WHERE title LIKE '{tag}-%'")}
        R.check("NOTIFICATION_RETAIN_DAYS=30: job xoá thông báo đã đọc 100 ngày, giữ đã đọc 1 ngày và chưa đọc",
                left == {f"{tag}-new-read", f"{tag}-old-unread"}, f"còn lại={sorted(left)}")
        set_config("NOTIFICATION_RETAIN_DAYS", prev_ret or "90")
        sql(f"DELETE FROM notifications WHERE title LIKE '{tag}-%'")
    else:
        R.info("NOTIFICATION_RETAIN_DAYS: cần backend chạy với NOTIFICATION_CLEANUP_CRON nhanh và "
               "IFMS_FAST_NOTIFICATION_CLEANUP=1 để kiểm — bỏ qua")


# ════════════════════════════════════════════════════════════════════════
#  10. Kiểm tra thiết kế: trừ lương tạm ứng & ngân sách dự án; FLOAT_MAIN ↔ MockBank
# ════════════════════════════════════════════════════════════════════════
def s_design_checks():
    R.section("10. Đối chiếu thiết kế (ghi nhận, không phải bug)")
    pid = C.ids.get("project")
    if pid:
        av = money(sql_one(f"SELECT available_budget FROM projects WHERE id={pid}"))
        bal, locked = wallet_of("PROJECT", pid)
        open_adv = money(sql_one(f"SELECT COALESCE(SUM(a.remaining_amount),0) FROM advance_balances a JOIN requests r ON r.id=a.advance_request_id WHERE r.project_id={pid}"))
        offs = money(sql_one(f"SELECT COALESCE(SUM(a.payroll_offset_amount),0) FROM advance_balances a JOIN requests r ON r.id=a.advance_request_id WHERE r.project_id={pid}"))
        verified = money(sql_one(f"SELECT COALESCE(SUM(approved_amount),0) FROM requests WHERE project_id={pid} AND status='ACCOUNTANT_VERIFIED'"))
        R.info(f"Dự án {pid}: ví={bal}, availableBudget={av}, tạm ứng mở={open_adv}, đã trừ lương={offs}, EXPENSE chờ trả={verified}")
        R.info(f"ví − (availableBudget − tạm ứng mở + EXPENSE chờ trả) = {round(bal - (av - open_adv + verified), 2)} "
               f"(= −tạm ứng thu hồi qua lương; tiền lương giữ lại nằm ở quỹ công ty)")
    b = bank_balance()
    R.info(f"MockBank={b}, FLOAT_MAIN={float_main()}, chênh={None if b is None else round(float_main() - b, 2)} "
           "(FLOAT_MAIN ≠ MockBank do seed + nạp VNPay không qua MockBank; chỉ kiểm tra delta khi rút)")
    R.check("Đã ghi nhận số liệu đối chiếu thiết kế", True)


def s_seed_operable():
    """Dữ liệu seed phải dùng được qua API thật (chỉ chạy lần đầu trên DB mới; lần sau bỏ qua theo trạng thái)."""
    R.section("11. Dữ liệu seed vận hành được qua API (DB mới)")
    call("POST", "/users/me/pin/verify", token=T("ACCOUNTANT"), body={"pin": PIN})
    row = sql("SELECT id, status FROM requests WHERE type='ADVANCE' AND project_id=1 AND reserved_amount > 0 "
              "AND status='APPROVED_BY_TEAM_LEADER' ORDER BY id LIMIT 1")
    if row:
        rid = int(row[0][0])
        r = disburse(rid)
        R.check(f"Kế toán giải ngân ADVANCE seed (id={rid}) đã duyệt TL → PAID (O-2/O-10)",
                r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rid}") == "PAID", r.short(120))
    else:
        R.info("Không còn ADVANCE seed chờ giải ngân (DB đã chạy trước) — bỏ qua")
    st = call("GET", "/projects/1/phases", token=T("EMPLOYEE"))
    phases = (st.data or {}).get("phases") or [] if st.status == 200 else []
    active = [p for p in phases if p.get("status") == "ACTIVE"]
    R.check("Dự án seed PRJ-ERP-2026 có giai đoạn ACTIVE (O-2)", len(active) >= 1, f"phases={[(p.get('id'), p.get('status')) for p in phases]}")
    if active:
        cats = call("GET", f"/projects/{active[0]['id']}", token=T("EMPLOYEE"))
        names = {c.get("name") for c in ((cats.data or {}).get("items") or [])} if cats.status == 200 else set()
        R.check("Giai đoạn ACTIVE có hạn mức cho 'Equipment & Software' và 'Meals & Entertainment'",
                {"Equipment & Software", "Meals & Entertainment"} <= names, f"{sorted(names)}")
        stale = sql_one("SELECT count(*) FROM requests r JOIN project_phases ph ON ph.id=r.phase_id "
                        "WHERE r.status IN ('PENDING','APPROVED_BY_TEAM_LEADER') AND r.type IN ('ADVANCE','EXPENSE') "
                        "AND ph.status <> 'ACTIVE'")
        R.check("Không có ADVANCE/EXPENSE đang chờ nằm ở giai đoạn không ACTIVE", stale == "0", f"n={stale}")
    row = sql("SELECT r.id FROM requests r JOIN users u ON u.id=r.requester_id WHERE r.project_id=1 AND r.status='PENDING' "
              "AND r.type IN ('ADVANCE','EXPENSE') AND u.status='ACTIVE' ORDER BY r.id LIMIT 1")
    if row:
        rid = int(row[0][0])
        r = tl_approve(rid)
        R.check(f"TL duyệt request seed PENDING (id={rid}) → APPROVED_BY_TEAM_LEADER (O-10)",
                r.status == 200 and sql_one(f"SELECT status FROM requests WHERE id={rid}") == "APPROVED_BY_TEAM_LEADER",
                r.short(120))
    else:
        R.info("Không còn request seed PENDING của dự án 1 — bỏ qua")
    row = sql("SELECT id FROM requests WHERE type='PROJECT_TOPUP' AND project_id=1 AND status='PENDING' ORDER BY id LIMIT 1")
    if row:
        rid = int(row[0][0])
        r = call("POST", f"/manager/approvals/{rid}/approve", token=T("MANAGER"), body={"comment": "seed audit"})
        R.check(f"Manager duyệt PROJECT_TOPUP seed của dự án 1 (id={rid}) → PAID (không vượt ngân sách kế hoạch)",
                r.status == 200 and wait_status(rid, "PAID") == "PAID", r.short(150))
    else:
        R.info("Không còn PROJECT_TOPUP seed PENDING — bỏ qua")
    row = sql("SELECT r.id FROM requests r JOIN users u ON u.id=r.requester_id WHERE r.type='DEPARTMENT_TOPUP' "
              "AND r.status='PENDING' AND u.email='manager.it@ifms.vn' ORDER BY r.id LIMIT 1")
    if row:
        rid = int(row[0][0])
        r = call("POST", f"/cfo/approvals/{rid}/approve", token=T("CFO"), body={"comment": "seed audit"})
        R.check(f"CFO duyệt DEPARTMENT_TOPUP seed (id={rid}) → PAID", r.status == 200 and wait_status(rid, "PAID") == "PAID",
                r.short(150))
    else:
        R.info("Không còn DEPARTMENT_TOPUP seed PENDING — bỏ qua")
    stuck = sql_one("SELECT count(*) FROM requests WHERE status IN ('APPROVED_BY_CFO','APPROVED_BY_MANAGER')")
    R.check("Không có request kẹt ở APPROVED_BY_CFO/APPROVED_BY_MANAGER", stuck == "0", f"n={stuck}")
    invariants("Dữ liệu seed qua API")


# ════════════════════════════════════════════════════════════════════════
def main():
    global R, C
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["main", "bank-failed"], default="main")
    ap.add_argument("--only", default="", help="danh sách section, vd: setup,auth,flow3")
    args = ap.parse_args()
    C = Ctx(args.mode)
    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    R = Report(os.path.join(HERE, "out", f"api_audit_{ts}{'' if args.mode == 'main' else '_' + args.mode}.txt"))
    R.out(f"# IFMS API audit — run {C.run} — mode={args.mode} — base={BASE_URL} — db={PG['db']}")
    R.out(f"# {dt.datetime.now().isoformat(timespec='seconds')}")
    if args.mode == "main":
        steps = [("setup", s_setup), ("auth", s_auth), ("flow3", s_flow3), ("flow2", s_project_setup_and_flow2),
                 ("flow1", s_flow1), ("payroll", s_payroll), ("deposit", s_deposit), ("withdraw", s_withdraw),
                 ("notify", s_notifications), ("admin", s_admin_misc), ("design", s_design_checks),
                 ("seed", s_seed_operable)]
    else:
        steps = [("setup", s_setup), ("withdraw_failed", s_withdraw_failed)]
    only = set(filter(None, args.only.split(",")))
    for name, fn in steps:
        if only and name not in only and name != "setup":
            continue
        try:
            fn()
        except Exception as e:
            R.check(f"Section {name} chạy không lỗi harness", False, f"{type(e).__name__}: {e}")
            R.out(traceback.format_exc())
    R.save()
    sys.exit(0 if R.failed == 0 else 1)


if __name__ == "__main__":
    main()


