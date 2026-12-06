"""Thư viện HTTP tối giản (stdlib) cho harness kiểm thử API IFMS.

Chỉ dùng urllib/json — không cần cài thêm gì. Dùng chung cho api_audit.py.
"""
import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE_URL = os.environ.get("IFMS_BASE_URL", "http://localhost:8090/api/v1")
DEFAULT_PASSWORD = os.environ.get("IFMS_DEFAULT_PASSWORD", "Ifms@2026")
# Mật khẩu/PIN cố định harness đặt cho mọi user khi đi qua first-login.
NEW_PASSWORD = os.environ.get("IFMS_AUDIT_PASSWORD", "Audit@2026x")
PIN = os.environ.get("IFMS_AUDIT_PIN", "48261")

PG = {
    "host": os.environ.get("PGHOST", "localhost"),
    "port": os.environ.get("PGPORT", "5432"),
    "user": os.environ.get("PGUSER", os.environ.get("DB_USERNAME", "IFMSadmin")),
    "password": os.environ.get("PGPASSWORD", os.environ.get("DB_PASSWORD", "")),  # chỉ đọc từ env
    "db": os.environ.get("PGDATABASE", "IFMSdb_audit"),
}
REDIS_DB = os.environ.get("IFMS_REDIS_DB", "1")


class Resp:
    def __init__(self, status, body, raw, headers):
        self.status = status
        self.body = body
        self.raw = raw
        self.headers = headers

    @property
    def data(self):
        return self.body.get("data") if isinstance(self.body, dict) else None

    @property
    def message(self):
        return self.body.get("message") if isinstance(self.body, dict) else None

    def is_api_response(self):
        """ApiResponse chuẩn: có 'success' (bool) và 'message'."""
        return isinstance(self.body, dict) and isinstance(self.body.get("success"), bool) and "message" in self.body

    def short(self, n=220):
        txt = self.raw if isinstance(self.raw, str) else repr(self.raw)[:n]
        return f"HTTP {self.status} {txt[:n]}"


def call(method, path, token=None, body=None, params=None, headers=None, raw_body=None,
         content_type=None, timeout=60, base=None):
    url = (base or BASE_URL) + path
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(
            {k: v for k, v in params.items() if v is not None}, doseq=True)
    hdrs = {"Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    if raw_body is not None:
        data = raw_body
        hdrs["Content-Type"] = content_type or "application/octet-stream"
    if token:
        hdrs["Authorization"] = "Bearer " + token
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            status, content, rh = r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        status, content, rh = e.code, e.read(), dict(e.headers or {})
    except Exception as e:  # mạng lỗi
        return Resp(0, None, f"NETWORK ERROR {e}", {})
    ctype = rh.get("Content-Type", "")
    if "json" in ctype or content[:1] in (b"{", b"["):
        try:
            txt = content.decode("utf-8")
            return Resp(status, json.loads(txt), txt, rh)
        except Exception:
            pass
    return Resp(status, None, content, rh)


def multipart(fields, files):
    """fields: {name: str}; files: {name: (filename, bytes, ctype)} → (body, content_type)."""
    boundary = "----ifmsaudit" + uuid.uuid4().hex
    out = bytearray()
    for k, v in (fields or {}).items():
        out += f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode()
    for k, (fn, content, ct) in (files or {}).items():
        out += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"; filename=\"{fn}\"\r\n"
                f"Content-Type: {ct}\r\n\r\n").encode()
        out += content + b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return bytes(out), "multipart/form-data; boundary=" + boundary


def sql(query):
    """Chạy SQL trên DB audit, trả về list các dòng (list cột dạng str)."""
    env = dict(os.environ, PGPASSWORD=PG["password"])
    out = subprocess.run(["psql", "-h", PG["host"], "-p", PG["port"], "-U", PG["user"], "-d", PG["db"],
                          "-X", "-q", "-A", "-t", "-F", "\t", "-c", query],
                         capture_output=True, text=True, env=env, timeout=60)
    if out.returncode != 0:
        raise RuntimeError("psql: " + out.stderr.strip())
    return [line.split("\t") for line in out.stdout.splitlines() if line.strip()]


def sql_one(query):
    rows = sql(query)
    return rows[0][0] if rows and rows[0] else None


def redis_cmd(*args):
    out = subprocess.run(["redis-cli", "-n", REDIS_DB, "--raw", *args], capture_output=True, timeout=30)
    return out.stdout
