"""Tiny IFMS API client for the AI acceptance scripts (stdlib only).

Logs in seeded demo accounts; on a fresh DB completes first-login (new password + PIN) once.
Env: IFMS_BASE (default http://localhost:8080/api/v1), IFMS_NEW_PASSWORD, IFMS_PIN.
"""
import json, os, urllib.request, urllib.error, uuid

BASE = os.environ.get("IFMS_BASE", "http://localhost:8080/api/v1")
SEED_PASSWORD = "Ifms@2026"
NEW_PASSWORD = os.environ.get("IFMS_NEW_PASSWORD", "Ifms@2026x")
PIN = os.environ.get("IFMS_PIN", "24680")

ACCOUNTS = {
    "EMPLOYEE": "emp.it1@ifms.vn", "EMPLOYEE2": "emp.it2@ifms.vn", "TEAM_LEADER": "tl.it@ifms.vn",
    "MANAGER": "manager.it@ifms.vn", "ACCOUNTANT": "accountant@ifms.vn", "CFO": "cfo@ifms.vn",
    "ADMIN": "admin@ifms.vn",
}


def call(method, path, body=None, token=None, raw=False, headers=None, data=None, content_type=None):
    url = path if path.startswith("http") else BASE + path
    h = dict(headers or {})
    if token:
        h["Authorization"] = "Bearer " + token
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    elif content_type:
        h["Content-Type"] = content_type
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            payload = r.read()
            status, hdrs = r.status, dict(r.headers)
    except urllib.error.HTTPError as e:
        payload, status, hdrs = e.read(), e.code, dict(e.headers)
    if raw:
        return status, payload, hdrs
    try:
        return status, json.loads(payload or b"{}")
    except ValueError:
        return status, {"_raw": payload.decode(errors="replace")}


def multipart(path, field, filename, content, mime, token, params=""):
    boundary = uuid.uuid4().hex
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\n"
            f"Content-Type: {mime}\r\n\r\n").encode() + content + f"\r\n--{boundary}--\r\n".encode()
    return call("POST", path + params, token=token, data=body,
                content_type=f"multipart/form-data; boundary={boundary}")


_tokens = {}


def login(role_or_email):
    email = ACCOUNTS.get(role_or_email, role_or_email)
    if email in _tokens:
        return _tokens[email]
    for pw in (NEW_PASSWORD, SEED_PASSWORD):
        st, res = call("POST", "/auth/login", {"email": email, "password": pw})
        data = res.get("data") or {}
        if st == 200 and data.get("accessToken"):
            _tokens[email] = data["accessToken"]
            return _tokens[email]
        if st == 200 and data.get("requiresSetup"):
            st2, res2 = call("POST", "/auth/first-login/complete", {
                "setupToken": data["setupToken"], "newPassword": NEW_PASSWORD,
                "confirmPassword": NEW_PASSWORD, "pin": PIN})
            if st2 == 200:
                _tokens[email] = res2["data"]["accessToken"]
                return _tokens[email]
            raise RuntimeError(f"first-login failed for {email}: {st2} {res2}")
    raise RuntimeError(f"login failed for {email}")
