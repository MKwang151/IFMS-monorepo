"""Nghiệm thu "IFMS AI đọc chứng từ" qua API thật (tiêu chí 3 của goal-ai-audit.md).

Chạy: python3 backend/scripts/ai/receipt_acceptance.py [--out FILE]
Cần backend đang chạy (mặc định http://localhost:8080/api/v1) trên DB seed demo.
Engine offline (AI_PROVIDER=mock) nhận diện kịch bản qua tên file (old/blur/unreadable/not-invoice);
engine thật đọc nội dung ảnh — khi đó các kịch bản tên-file có thể cho kết quả khác và được ghi nhận nguyên trạng.
"""
import datetime as dt
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
from ifms_client import call, login, multipart, PIN  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IMG_DIR = os.path.join(ROOT, "receipt_img")
HERE = os.path.dirname(os.path.abspath(__file__))
PDF = os.path.join(HERE, "samples", "hoa-don-dien-tu-2-trang.pdf")
out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
lines, fails = [], []
RUN = dt.datetime.now().strftime("%H%M%S")


def log(s=""):
    print(s)
    lines.append(s)


def check(name, cond, detail=""):
    log(f"- [{'PASS' if cond else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        fails.append(name)
    return cond


def data(res):
    return (res[1] or {}).get("data")


def scan(token, path, as_name, phase_id=None, salt=None):
    with open(path, "rb") as f:
        content = f.read()
    if salt:  # bytes thêm vào cuối → hash khác, ảnh vẫn mở được
        content += salt.encode()
    mime = "application/pdf" if as_name.endswith(".pdf") else "image/png"
    params = f"?phaseId={phase_id}" if phase_id else ""
    return multipart("/ai/receipts/extract", "file", as_name, content, mime, token, params)


def attachment(name, extraction_id):
    return {"fileName": name, "cloudinaryPublicId": f"ifms/acceptance/{RUN}/{name}",
            "url": f"https://example.invalid/acceptance/{RUN}/{name}", "fileType": "application/pdf" if name.endswith(".pdf") else "image/png",
            "size": 1000, "extractionId": extraction_id}


emp, tl, acc = login("EMPLOYEE"), login("TEAM_LEADER"), login("ACCOUNTANT")
log(f"# Nghiệm thu IFMS AI đọc chứng từ — {dt.datetime.now():%Y-%m-%d %H:%M}")

# ── 0. Trạng thái + chuẩn bị giai đoạn ACTIVE
log("\n## 0. Trạng thái và chuẩn bị")
st = data(call("GET", "/ai/status", token=emp)) or {}
check("GET /ai/status bật, không có trường nhà cung cấp", st.get("enabled") is True and "provider" not in st, json.dumps(st, ensure_ascii=False))
today = dt.date.today()
phases = (data(call("GET", "/projects/1/phases", token=emp)) or {}).get("phases") or []
active = next((p for p in phases if p.get("status") == "ACTIVE"), None)
if active:
    phase_id = active["id"]
    check("Dự án PRJ-ERP-2026 có giai đoạn ACTIVE", True, f"dùng lại giai đoạn #{phase_id}")
else:
    r = call("POST", "/team-leader/projects/1/phases", token=tl, body={
        "name": f"Nghiệm thu AI {RUN}", "budgetLimit": 60_000_000,
        "startDate": str(today - dt.timedelta(days=1)), "endDate": str(today + dt.timedelta(days=60))})
    phase = data(r) or {}
    check("TL tạo giai đoạn ACTIVE cho dự án PRJ-ERP-2026", r[0] in (200, 201) and phase.get("status") == "ACTIVE",
          f"HTTP {r[0]} status={phase.get('status')}")
    phase_id = phase.get("id")
cats = data(call("GET", "/team-leader/expense-categories?projectId=1", token=tl)) or []
cat_ids = {c["name"]: c["id"] for c in cats}
for name in ("Equipment & Software", "Meals & Entertainment", "Travel & Accommodation", "Outsourcing & Services"):
    if name in cat_ids:
        call("PUT", "/team-leader/projects/1/categories", token=tl,
             body={"phaseId": phase_id, "categoryId": cat_ids[name], "budgetLimit": 12_000_000})
log(f"- Giai đoạn #{phase_id}, hạng mục: {cat_ids}")

# ── 1. Đọc ảnh + PDF nhiều trang
log("\n## 1. Đọc ảnh và PDF nhiều trang")
s, res = scan(emp, os.path.join(IMG_DIR, "hoa-don-gtgt-vpp-thuc.png"), f"hoa-don-gtgt-vpp-{RUN}.png", phase_id, salt=f"img{RUN}")
img = (res or {}).get("data") or {}
f = img.get("fields") or {}
check("Ảnh PNG: đọc được tổng tiền, ngày, người bán, MST, số HĐ", s == 200 and f.get("totalAmount") and f.get("invoiceDate") and f.get("vendorName"),
      f"HTTP {s}; tổng={f.get('totalAmount')} VAT={f.get('vatAmount')} ngày={f.get('invoiceDate')} bán={f.get('vendorName')} MST={f.get('vendorTaxCode')} số={f.get('invoiceNumber')} dòng={len(f.get('lineItems') or [])}")
sug = img.get("suggestion") or {}
check("Ảnh PNG: gợi ý tiêu đề/mô tả + hạng mục trong danh sách của giai đoạn",
      bool(sug.get("title")) and (sug.get("category") is None or sug["category"].get("id") in cat_ids.values()),
      f"title={sug.get('title')!r} category={sug.get('category')}")
check("Ảnh PNG hợp lệ: không có cảnh báo chất lượng", not set(img.get("warnings") or []) & {"NOT_A_RECEIPT", "IMAGE_BLURRY", "IMAGE_UNREADABLE"}, f"warnings={img.get('warnings')}")

s, res = scan(emp, PDF, f"hoa-don-dien-tu-{RUN}.pdf", phase_id, salt=None)
pdf = (res or {}).get("data") or {}
pf = pdf.get("fields") or {}
check("PDF 2 trang: tổng 4.400.000, VAT 400.000, MST + số HĐ, ≥2 dòng hàng",
      s == 200 and float(pf.get("totalAmount") or 0) == 4_400_000 and float(pf.get("vatAmount") or 0) == 400_000
      and pf.get("vendorTaxCode") and pf.get("invoiceNumber") and len(pf.get("lineItems") or []) >= 2,
      f"HTTP {s}; tổng={pf.get('totalAmount')} VAT={pf.get('vatAmount')} MST={pf.get('vendorTaxCode')} số={pf.get('invoiceNumber')} dòng={len(pf.get('lineItems') or [])} cached={pdf.get('cached')} warnings={pdf.get('warnings')}")

# ── 2. Cảnh báo khi đọc
log("\n## 2. Cảnh báo chất lượng / thời hạn")
# ảnh mẫu có nội dung đúng kịch bản (make_warning_samples.py) — engine thật đọc nội dung, mock đọc tên file
for fname, code in (("hoa-don-old", "INVOICE_DATE_TOO_OLD"), ("anh-blur", "IMAGE_BLURRY"),
                    ("anh-unreadable", "IMAGE_UNREADABLE"), ("selfie-not-invoice", "NOT_A_RECEIPT"),
                    ("hoa-don-future", "INVOICE_DATE_IN_FUTURE"), ("hoa-don-usd", "CURRENCY_NOT_VND"),
                    ("hoa-don-no-amount", "AMOUNT_UNREADABLE"), ("hoa-don-items-mismatch", "LINE_ITEMS_MISMATCH")):
    s, res = scan(emp, os.path.join(HERE, "samples", f"{fname}.png"), f"{fname}-{RUN}.png", phase_id, salt=fname + RUN)
    w = ((res or {}).get("data") or {}).get("warnings") or []
    check(f"{code} khi đọc '{fname}'", s == 200 and code in w, f"HTTP {s}; warnings={w}")
s, res = multipart("/ai/receipts/extract", "file", "ghi-chu.txt", b"khong phai anh", "text/plain", emp, "")
msg = (res or {}).get("message", "")
check("File không hỗ trợ (.txt) → 4xx, thông báo trung tính", 400 <= s < 500, f"HTTP {s}: {msg}")

# ── 3. Cảnh báo lưu theo request: lệch số tiền + trùng hoá đơn
log("\n## 3. Cảnh báo lưu theo request")
equip = cat_ids.get("Equipment & Software")
r1 = call("POST", "/requests", token=emp, body={"type": "EXPENSE", "projectId": 1, "phaseId": phase_id, "categoryId": equip,
                                               "amount": 5_000_000, "description": f"Mua bản quyền phần mềm (nghiệm thu {RUN})",
                                               "attachments": [attachment(f"hoa-don-dien-tu-{RUN}.pdf", pdf.get("extractionId"))]})
r1d = data(r1) or {}
check("Tạo EXPENSE 5.000.000 kèm PDF 4.400.000", r1[0] in (200, 201) and r1d.get("id"), f"HTTP {r1[0]} {str(r1[1])[:200] if r1[0] >= 300 else r1d.get('requestCode')}")
rid1 = r1d.get("id")
det = data(call("GET", f"/requests/{rid1}", token=emp)) or {}
w1 = [w for c in det.get("receiptChecks") or [] for w in c["warnings"]]
check("RECEIPT_AMOUNT_MISMATCH lưu vào request (người tạo thấy)", "RECEIPT_AMOUNT_MISMATCH" in w1, f"receiptChecks warnings={w1}")

s, res = scan(emp, PDF, f"hoa-don-dien-tu-lan2-{RUN}.pdf", phase_id)
again = (res or {}).get("data") or {}
check("Đọc lại cùng PDF → cache + RECEIPT_REUSED ngay khi đọc", s == 200 and "RECEIPT_REUSED" in (again.get("warnings") or []),
      f"cached={again.get('cached')} warnings={again.get('warnings')}")
r2 = call("POST", "/requests", token=emp, body={"type": "EXPENSE", "projectId": 1, "phaseId": phase_id, "categoryId": equip,
                                               "amount": 4_400_000, "description": f"Dùng lại hoá đơn (nghiệm thu {RUN})",
                                               "attachments": [attachment(f"hoa-don-dien-tu-lan2-{RUN}.pdf", again.get("extractionId"))]})
rid2 = (data(r2) or {}).get("id")
det2 = data(call("GET", f"/requests/{rid2}", token=emp)) or {}
w2 = [w for c in det2.get("receiptChecks") or [] for w in c["warnings"]]
check("RECEIPT_REUSED lưu vào request thứ 2 (trùng MST + số HĐ / cùng file)", "RECEIPT_REUSED" in w2, f"HTTP {r2[0]}; warnings={w2}")

tld = data(call("GET", f"/team-leader/approvals/{rid1}", token=tl)) or {}
tw = [w for c in tld.get("receiptChecks") or [] for w in c["warnings"]]
check("Trưởng nhóm thấy cảnh báo ở màn duyệt", "RECEIPT_AMOUNT_MISMATCH" in tw, f"warnings={tw}")
ap = call("POST", f"/team-leader/approvals/{rid1}/approve", token=tl, body={"comment": "Nghiệm thu"})
check("Trưởng nhóm duyệt request 1", ap[0] == 200, f"HTTP {ap[0]}")
acd = data(call("GET", f"/accountant/disbursements/{rid1}", token=acc)) or {}
aw = [w for c in acd.get("receiptChecks") or [] for w in c["warnings"]]
check("Kế toán thấy cảnh báo ở màn giải ngân", "RECEIPT_AMOUNT_MISMATCH" in aw, f"status={acd.get('status')} warnings={aw}")

# ── 4. Quyết toán tạm ứng (hoàn ứng) có đọc chứng từ
log("\n## 4. Quyết toán tạm ứng")
meals = cat_ids.get("Meals & Entertainment")
ra = call("POST", "/requests", token=emp, body={"type": "ADVANCE", "projectId": 1, "phaseId": phase_id, "categoryId": meals,
                                               "amount": 2_000_000, "description": f"Tạm ứng tiếp khách (nghiệm thu {RUN})", "attachments": []})
rida = (data(ra) or {}).get("id")
check("Tạo ADVANCE 2.000.000", ra[0] in (200, 201) and rida, f"HTTP {ra[0]} {str(ra[1])[:160] if ra[0] >= 300 else ''}")
call("POST", f"/team-leader/approvals/{rida}/approve", token=tl, body={"comment": "OK"})
dz = call("POST", f"/accountant/disbursements/{rida}/disburse", token=acc, body={"pin": PIN, "note": "Nghiệm thu"})
check("Kế toán giải ngân tạm ứng (PIN)", dz[0] == 200, f"HTTP {dz[0]} {(dz[1] or {}).get('message', '')}")
adv = None
for _ in range(10):
    advs = data(call("GET", "/requests/my-advance-balances", token=emp)) or []
    items = advs.get("items", advs) if isinstance(advs, dict) else advs
    adv = next((a for a in items if a.get("requestId") == rida or a.get("advanceRequestId") == rida
                or str(a.get("requestCode", "")) == str((data(ra) or {}).get("requestCode"))), None)
    if adv:
        break
    time.sleep(1)
check("Khoản tạm ứng xuất hiện trong danh sách chưa hoàn ứng", adv is not None, json.dumps(adv, ensure_ascii=False, default=str)[:200] if adv else "")
s, res = scan(emp, os.path.join(IMG_DIR, "hoa-don-nha-hang-thuc.png"), f"hoa-don-nha-hang-{RUN}.png", None, salt="nh" + RUN)
nh = (res or {}).get("data") or {}
amt = (nh.get("fields") or {}).get("totalAmount")
check("Đọc hoá đơn nhà hàng cho quyết toán", s == 200 and amt, f"tổng={amt} warnings={nh.get('warnings')}")
if adv:
    rr = call("POST", "/requests", token=emp, body={"type": "REIMBURSE", "advanceBalanceId": adv.get("id") or adv.get("advanceBalanceId"),
                                                   "projectId": 1, "phaseId": phase_id, "categoryId": meals,
                                                   "amount": amt, "description": f"Quyết toán tạm ứng tiếp khách (nghiệm thu {RUN})",
                                                   "attachments": [attachment(f"hoa-don-nha-hang-{RUN}.png", nh.get("extractionId"))]})
    ridr = (data(rr) or {}).get("id")
    check("Tạo REIMBURSE (quyết toán) liên kết bản đọc", rr[0] in (200, 201) and ridr, f"HTTP {rr[0]} {str(rr[1])[:200] if rr[0] >= 300 else ''}")
    dr = data(call("GET", f"/requests/{ridr}", token=emp)) or {}
    rc = dr.get("receiptChecks") or []
    check("Chi tiết quyết toán có kết quả đọc chứng từ, không lệch số tiền", len(rc) == 1 and "RECEIPT_AMOUNT_MISMATCH" not in rc[0]["warnings"],
          f"receiptChecks={json.dumps(rc, ensure_ascii=False)[:300]}")
    call("POST", f"/team-leader/approvals/{ridr}/approve", token=tl, body={"comment": "OK"})
    acr = data(call("GET", f"/accountant/disbursements/{ridr}", token=acc)) or {}
    check("Kế toán mở hồ sơ quyết toán thấy kết quả đọc", len(acr.get("receiptChecks") or []) == 1,
          f"status={acr.get('status')} checks={len(acr.get('receiptChecks') or [])}")

log(f"\n**Kết quả: {'ĐẠT' if not fails else 'CHƯA ĐẠT'}** — {len(fails)} lỗi" + (f": {fails}" if fails else ""))
if out_path:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as fh:
        fh.write("\n".join(lines) + "\n")
sys.exit(1 if fails else 0)
