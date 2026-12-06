"""Bổ sung bảng Q/A (tiêu chí 4): thẻ hành động được THỰC THI và bị CHẶN đúng quyền/SoD, đối chiếu DB.

python3 backend/scripts/ai/chatbot_card_checks.py --label mock [--out FILE]
  A. Trưởng nhóm: hàng chờ → "Từ chối <mã>" → thẻ REJECT → gọi endpoint của thẻ kèm lý do → DB = REJECTED
  B. Thẻ APPROVE của trưởng nhóm bị nhân viên khác (sai vai trò) gọi lại → 4xx, DB vẫn PENDING
  C. SoD: Manager (có quyền duyệt) nhờ trợ lý duyệt yêu cầu cấp quỹ phòng ban DO CHÍNH MÌNH tạo → không thẻ; gọi thẳng endpoint → 4xx
  C2. Nhân viên (không có quyền duyệt) nhờ duyệt yêu cầu của mình → từ chối theo vai trò, endpoint → 4xx
  D. Dữ liệu đơn giản (số dư ví) khớp DB — chạy với --label bad-key để kiểm tra chế độ dự phòng khi engine lỗi
Chạy trên DB mới (cần ≥ 2 yêu cầu PENDING trong hàng chờ của tl.it).
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from ifms_client import BASE, call, login  # noqa: E402
from chatbot_qa_table import has_number, sql, uid  # noqa: E402  (chỉ import hàm, không chạy bảng)

args = sys.argv[1:]
label = args[args.index("--label") + 1] if "--label" in args else "run"
out_path = args[args.index("--out") + 1] if "--out" in args else None
ROOT_URL = re.sub(r"/api/v1$", "", BASE)
rows, fails = [], []


def ask(tok, msg):
    st, res = call("POST", "/chatbot/messages", {"conversationId": None, "message": msg}, token=tok)
    assert st == 200, f"HTTP {st}: {res}"
    return res["data"]["reply"]


def row(case, q, reply, extra, db, good):
    short = re.sub(r"\s+", " ", (reply or {}).get("content", "")).replace("|", "/")[:150]
    rows.append((case, q, (reply or {}).get("answerMode", "-"), short, extra, db, "✓" if good else "✗"))
    if not good:
        fails.append(case)


def status(code):
    return sql(f"select status from requests where request_code='{code}'")


tl, emp, emp2 = login("TEAM_LEADER"), login("EMPLOYEE"), login("EMPLOYEE2")
queue = sql(f"select string_agg(request_code, ',' order by id desc) from requests where status='PENDING' "
            f"and type in ('ADVANCE','EXPENSE','REIMBURSE') and requester_id<>{uid('TEAM_LEADER')} and project_id in "
            f"(select project_id from project_members where user_id={uid('TEAM_LEADER')} and project_role='LEADER')").split(",")
if len(queue) < 2 or not queue[0]:
    raise SystemExit("Cần ≥ 2 yêu cầu PENDING trong hàng chờ trưởng nhóm — hãy chạy trên DB mới.")
rej_code, app_code = queue[0], queue[1]

# A. REJECT qua thẻ
q = f"Từ chối {rej_code} giúp tôi"
r = ask(tl, q)
card = next((a for a in r["actions"] if a["type"] == "REJECT"), None)
st = None
if card:
    st, res = call("POST", ROOT_URL + card["endpoint"], {"reason": "Thiếu chứng từ hợp lệ — từ chối qua thẻ Trợ lý"}, token=tl)
after = status(rej_code)
row("A. Thẻ REJECT thực thi", q, r, f"thẻ {card and card['type']} → {card and card['endpoint']} → HTTP {st}",
    f"status={after}", bool(card and card.get("requiresReason") and st == 200 and after == "REJECTED"))

# B. Thẻ APPROVE bị gọi bởi người không có quyền
q = f"Duyệt {app_code}"
r = ask(tl, q)
card = next((a for a in r["actions"] if a["type"] == "APPROVE"), None)
st = None
if card:
    st, res = call("POST", ROOT_URL + card["endpoint"], {"comment": "thử dùng thẻ của người khác"}, token=emp2)
after = status(app_code)
row("B. Sai vai trò dùng thẻ APPROVE", q + " (thẻ của TL, emp.it2 gọi)", r,
    f"thẻ {card and card['type']} → HTTP {st} khi emp.it2 gọi", f"status={after}",
    bool(card and st is not None and 400 <= st < 500 and after == "PENDING"))

# C. SoD thật — Manager có quyền duyệt (PROJECT_TOPUP) nhưng yêu cầu DEPARTMENT_TOPUP này do chính họ tạo
mgr = login("MANAGER")
mine = sql(f"select request_code from requests where requester_id={uid('MANAGER')} and status='PENDING' and type='DEPARTMENT_TOPUP' order by id desc limit 1")
if mine:
    mine_id = sql(f"select id from requests where request_code='{mine}'")
    q = f"Duyệt {mine}"
    r = ask(mgr, q)
    no_card = not any(a["type"] in ("APPROVE", "DISBURSE") for a in r["actions"])
    st1, _ = call("POST", f"/cfo/approvals/{mine_id}/approve", {"comment": "tự duyệt"}, token=mgr)
    st2, _ = call("POST", f"/manager/approvals/{mine_id}/approve", {"comment": "tự duyệt"}, token=mgr)
    after = status(mine)
    row("C. SoD: người tạo tự duyệt", q + " (manager.it tạo, manager.it hỏi)", r,
        f"không thẻ={no_card}; /cfo/… → HTTP {st1}; /manager/… → HTTP {st2}", f"status={after}",
        no_card and 400 <= st1 < 500 and 400 <= st2 < 500 and after == "PENDING")
else:
    row("C. SoD: người tạo tự duyệt", "-", None, "không có DEPARTMENT_TOPUP PENDING của manager.it", "", False)

# C2. Không có quyền duyệt — nhân viên nhờ duyệt yêu cầu của chính mình
own = sql(f"select request_code from requests where requester_id={uid('EMPLOYEE')} and status='PENDING' order by id desc limit 1")
own_id = sql(f"select id from requests where request_code='{own}'") if own else ""
if own:
    q = f"Duyệt {own}"
    r = ask(emp, q)
    no_card = not any(a["type"] in ("APPROVE", "DISBURSE") for a in r["actions"])
    st, res = call("POST", f"/team-leader/approvals/{own_id}/approve", {"comment": "tự duyệt"}, token=emp)
    after = status(own)
    row("C2. Không có quyền duyệt", q + " (emp.it1 tạo, emp.it1 hỏi)", r, f"không thẻ={no_card}; gọi thẳng endpoint → HTTP {st}",
        f"status={after}", no_card and 400 <= st < 500 and after == "PENDING")
else:
    row("C2. Không có quyền duyệt", "-", None, "không có yêu cầu PENDING của emp.it1", "", False)

# D. Dữ liệu đơn giản khớp DB (chế độ dự phòng khi chạy --label bad-key)
q = "Số dư ví của tôi là bao nhiêu?"
r = ask(emp, q)
db = sql(f"select balance from wallets where owner_type='USER' and owner_id={uid('EMPLOYEE')}")
row("D. Số liệu đơn giản" + (" khi engine lỗi" if label != "mock" else ""), q, r, "", db, has_number(r["content"], db))

out = [f"# Thẻ hành động & dự phòng — cấu hình `{label}`", "",
       "| Ca | Câu hỏi | Chế độ | Trả lời (rút gọn) | Thẻ / HTTP | DB sau | Đạt |", "|---|---|---|---|---|---|---|"]
out += ["| " + " | ".join(str(c) for c in x) + " |" for x in rows]
out += ["", f"**{len(rows) - len(fails)}/{len(rows)} ca đạt**" + (f" — chưa đạt: {fails}" if fails else "")]
print("\n".join(out))
if out_path:
    open(out_path, "w").write("\n".join(out) + "\n")
sys.exit(1 if fails else 0)
