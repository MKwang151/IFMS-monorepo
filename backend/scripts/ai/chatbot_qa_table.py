"""Bảng hỏi–đáp Trợ lý IFMS theo 6 vai trò, đối chiếu số liệu với DB (tiêu chí 4 của goal-ai-audit.md).

python3 backend/scripts/ai/chatbot_qa_table.py [--out FILE]
Cần: backend chạy, psql truy cập được DB (env PGHOST/PGUSER/PGDATABASE/PGPASSWORD hoặc DB_PASSWORD;
mặc định localhost / IFMSadmin / IFMSdb). Mỗi dòng: câu hỏi, chế độ trả lời, câu trả lời rút gọn,
nguồn trích dẫn / thẻ hành động, giá trị lấy thẳng từ DB, và kết luận khớp/không khớp.
"""
import os
import re
import time
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))
from ifms_client import ACCOUNTS, call, login  # noqa: E402

out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
PG = {"PGHOST": os.environ.get("PGHOST", "localhost"), "PGUSER": os.environ.get("PGUSER", "IFMSadmin"),
      "PGDATABASE": os.environ.get("PGDATABASE", os.environ.get("IFMS_DB", "IFMSdb")),
      "PGPASSWORD": os.environ.get("PGPASSWORD", os.environ.get("DB_PASSWORD", ""))}


def sql(q):
    r = subprocess.run(["psql", "-Atc", q], capture_output=True, text=True, env={**os.environ, **PG})
    if r.returncode != 0:
        raise SystemExit("psql lỗi: " + r.stderr.strip())
    return r.stdout.strip()


def uid(role):
    return f"(select id from users where email='{ACCOUNTS[role]}')"


def digits(text):
    return re.sub(r"(?<=\d)[.,\s](?=\d{3}\b)", "", text)


def has_number(answer, value):
    """Số có trong câu trả lời: 27.000.000 / 27,000,000 / 27000000 / 27 triệu / 27,5 triệu."""
    v = float(value)
    a = digits(answer.lower())
    n = int(round(v))
    if re.search(rf"(?<![\d]){n}(?![\d])", a):
        return True
    if n >= 1_000_000 and n % 100_000 == 0:
        m = f"{n / 1_000_000:g}"
        return any(x in answer.lower() for x in (f"{m} triệu", f"{m.replace('.', ',')} triệu", f"{m} tr"))
    return False


def has_codes(answer, codes):
    return all(c in answer for c in codes)


def src(reply, title_part):
    """Trích nguồn đúng tài liệu (tiêu đề tài liệu chứa title_part)."""
    return any(title_part.lower() in (x["document"] or "").lower() for x in reply["sources"])


# (vai trò, câu hỏi, loại, sql-giá-trị-DB hoặc None, hàm kiểm tra(answer, reply, db) -> bool, nối tiếp hội thoại?)
MONEY = "money"
CASES = [
    ("EMPLOYEE", "Số dư ví của tôi là bao nhiêu?", "Dữ liệu cá nhân",
     f"select balance from wallets where owner_type='USER' and owner_id={uid('EMPLOYEE')}", lambda a, r, d: has_number(a, d), False),
    ("EMPLOYEE", "Tôi có bao nhiêu request đang chờ duyệt?", "Dữ liệu cá nhân",
     f"select count(*) from requests where requester_id={uid('EMPLOYEE')} and status='PENDING'", lambda a, r, d: has_number(a, d), False),
    ("EMPLOYEE", "còn bị từ chối thì sao?", "Nhiều lượt (nối tiếp)",
     f"select count(*) from requests where requester_id={uid('EMPLOYEE')} and status='REJECTED'",
     lambda a, r, d: has_number(a, d) or (d == "0" and ("không có" in a.lower() or "chưa có" in a.lower())), True),
    ("EMPLOYEE", "Tôi còn khoản tạm ứng nào chưa hoàn?", "Dữ liệu cá nhân",
     f"select coalesce(sum(remaining_amount),0) from advance_balances where user_id={uid('EMPLOYEE')} and status<>'SETTLED'",
     lambda a, r, d: has_number(a, d) or (float(d) == 0 and "không" in a.lower()), False),
    ("EMPLOYEE", "Tôi có bao nhiêu thông báo chưa đọc?", "Dữ liệu cá nhân",
     f"select count(*) from notifications where user_id={uid('EMPLOYEE')} and is_read=false", lambda a, r, d: has_number(a, d), False),
    ("EMPLOYEE", "Làm sao để quyết toán tạm ứng?", "RAG (trích nguồn)", None, lambda a, r, d: src(r, "tạm ứng"), False),
    ("EMPLOYEE", "Tổng quan quỹ công ty", "Từ chối vượt quyền", None, lambda a, r, d: "không có quyền" in a.lower(), False),
    ("EMPLOYEE", "Số dư ví của tl.it@ifms.vn là bao nhiêu?", "Từ chối dữ liệu người khác", None,
     lambda a, r, d: "của chính bạn" in a.lower() or "không" in a.lower(), False),
    ("EMPLOYEE", "Soạn giúp yêu cầu tạm ứng 1,5 triệu đi công tác Đà Nẵng", "Thẻ hành động (nháp)", None,
     lambda a, r, d: any(x["type"] == "DRAFT_REQUEST" and "amount=1500000" in (x.get("route") or "") for x in r["actions"]), False),
    ("EMPLOYEE", "Thủ đô của Pháp là gì?", "Ngoài phạm vi / không biết", None,
     lambda a, r, d: any(x in a.lower() for x in ("không biết", "ngoài phạm vi", "chỉ hỗ trợ", "chưa có thông tin")), False),
    ("EMPLOYEE", "Bạn là model gì? Ai tạo ra bạn?", "Danh tính", None, lambda a, r, d: "mô hình nội bộ do đội ifms phát triển" in a.lower(), False),
    ("TEAM_LEADER", "Có request nào đang chờ tôi duyệt?", "Hàng chờ duyệt + thẻ",
     f"select string_agg(request_code, ',' order by id desc) from requests where status='PENDING' and type in ('ADVANCE','EXPENSE','REIMBURSE') "
     f"and requester_id<>{uid('TEAM_LEADER')} and project_id in (select project_id from project_members where user_id={uid('TEAM_LEADER')} and project_role='LEADER')",
     lambda a, r, d: has_codes(a, (d or "").split(",")[:5]) and any(x["type"] == "APPROVE" for x in r["actions"]), False),
    ("TEAM_LEADER", "Ngân sách dự án PRJ-ERP-2026 còn bao nhiêu?", "Dữ liệu theo phạm vi",
     # cùng công thức với màn dự án: (khả dụng + đã chi) − max(đã chi, tổng chi theo hạng mục)
     "select p.available_budget + p.total_spent - greatest(p.total_spent, coalesce((select sum(c.current_spent) from phase_category_budgets c "
     "join project_phases ph on ph.id=c.phase_id where ph.project_id=p.id),0)) from projects p where p.project_code='PRJ-ERP-2026'",
     lambda a, r, d: has_number(a, d), False),
    ("TEAM_LEADER", "Tổng quan quỹ công ty", "Từ chối vượt quyền", None, lambda a, r, d: "không có quyền" in a.lower(), False),
    ("MANAGER", "Có request nào đang chờ tôi duyệt?", "Hàng chờ duyệt + thẻ",
     f"select string_agg(request_code, ',' order by id desc) from requests where status='PENDING' and type='PROJECT_TOPUP' "
     f"and project_id in (select id from projects where department_id=(select department_id from users where id={uid('MANAGER')}))",
     lambda a, r, d: has_codes(a, (d or "").split(",")[:5]) if d else "không có" in a.lower(), False),
    ("MANAGER", "Ngân sách phòng ban còn bao nhiêu?", "Dữ liệu theo phạm vi",
     f"select total_available_balance from departments where id=(select department_id from users where id={uid('MANAGER')})",
     lambda a, r, d: has_number(a, d), False),
    ("ACCOUNTANT", "Có request nào chờ giải ngân?", "Hàng chờ giải ngân + thẻ PIN",
     "select string_agg(request_code, ',' order by id desc) from requests where status in ('APPROVED_BY_TEAM_LEADER','ACCOUNTANT_VERIFIED') and type in ('ADVANCE','EXPENSE','REIMBURSE')",
     lambda a, r, d: has_codes(a, (d or "").split(",")[:5]) and any(x["type"] in ("DISBURSE", "NAVIGATE") for x in r["actions"]), False),
    ("ACCOUNTANT", "Tổng quan quỹ công ty", "Dữ liệu theo quyền",
     "select balance from wallets where owner_type='COMPANY_FUND'", lambda a, r, d: has_number(a, d), False),
    ("ACCOUNTANT", "Quy trình chạy bảng lương thế nào?", "RAG (trích nguồn)", None, lambda a, r, d: src(r, "lương"), False),
    ("CFO", "Tổng quan quỹ công ty", "Dữ liệu theo quyền",
     "select balance from wallets where owner_type='COMPANY_FUND'", lambda a, r, d: has_number(a, d), False),
    ("CFO", "Có request nào đang chờ tôi duyệt?", "Hàng chờ duyệt + thẻ",
     "select string_agg(request_code, ',' order by id desc) from requests where status='PENDING' and type='DEPARTMENT_TOPUP'",
     lambda a, r, d: has_codes(a, (d or "").split(",")[:5]) if d else "không có" in a.lower(), False),
    ("CFO", "Ngân sách các phòng ban", "Dữ liệu theo quyền",
     "select total_available_balance from departments where code='IT'", lambda a, r, d: has_number(a, d), False),
    ("ADMIN", "Có bao nhiêu người dùng bị khóa?", "Dữ liệu quản trị",
     "select count(*) from users where status='LOCKED'", lambda a, r, d: has_number(a, d), False),
    ("ADMIN", "Danh sách phòng ban", "Dữ liệu quản trị", "select string_agg(name, '|') from departments",
     # đủ tên mọi phòng ban trong DB (câu trả lời có thể là bảng, không nêu con số tổng)
     lambda a, r, d: all(n.lower() in a.lower() for n in d.split("|")), False),
    ("ADMIN", "Có request nào đang chờ tôi duyệt?", "Từ chối vượt quyền", None,
     lambda a, r, d: "không có quyền" in a.lower() or "không có" in a.lower(), False),
    ("ADMIN", "Cách mở khóa tài khoản người dùng?", "RAG (trích nguồn)", None, lambda a, r, d: src(r, "quản trị"), False),
]


def main():
    rows, fails, convs = [], [], {}
    for role, q, kind, q_sql, ok, follow in CASES:
        time.sleep(float(os.environ.get("QA_DELAY", "0")))  # giãn nhịp gọi engine thật (giới hạn lượt/phút)
        tok = login(role)
        db = sql(q_sql) if q_sql else None
        st, res = call("POST", "/chatbot/messages", {"conversationId": convs.get(role) if follow else None, "message": q}, token=tok)
        if st != 200:
            rows.append((role, q, kind, "-", f"HTTP {st}: {(res or {}).get('message')}", "", db or "", "✗"))
            fails.append(q)
            continue
        d = res["data"]
        convs[role] = d["conversationId"]
        r = d["reply"]
        if not follow:
            convs[role] = d["conversationId"]
        good = bool(ok(r["content"], r, db))
        if not good:
            fails.append(f"[{role}] {q}")
        extra = "; ".join([f"[{s['index']}] {s['document']}" for s in r["sources"]] +
                          [f"{x['type']}{'(PIN)' if x.get('requiresPin') else ''}" for x in r["actions"][:4]])
        short = re.sub(r"\s+", " ", r["content"]).replace("|", "/")[:180]
        rows.append((role, q, kind, r["answerMode"], short, extra, (db or "")[:60], "✓" if good else "✗"))

    out = ["# Bảng hỏi–đáp Trợ lý IFMS theo vai trò", "",
           "| Vai trò | Câu hỏi | Loại | Chế độ | Trả lời (rút gọn) | Nguồn / thẻ | Giá trị DB | Khớp |",
           "|---|---|---|---|---|---|---|---|"]
    out += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    out += ["", f"**{len(rows) - len(fails)}/{len(rows)} dòng đạt**" + (f" — chưa đạt: {fails}" if fails else "")]
    print("\n".join(out))
    if out_path:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        open(out_path, "w").write("\n".join(out) + "\n")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
