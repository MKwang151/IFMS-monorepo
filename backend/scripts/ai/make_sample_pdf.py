"""Tạo hoá đơn điện tử MẪU 2 trang (dữ liệu giả lập, chỉ để kiểm thử đọc chứng từ PDF nhiều trang).
Tổng 4.400.000 ₫ = 4.000.000 + VAT 10% 400.000 — khớp mẫu của engine offline."""
import os, sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
pdfmetrics.registerFont(TTFont("DV", FONT))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "samples", "hoa-don-dien-tu-2-trang.pdf")
c = canvas.Canvas(out, pagesize=A4)
w, h = A4

def line(y, text, size=11, x=50):
    c.setFont("DV", size); c.drawString(x, y, text)

line(h - 60, "HÓA ĐƠN GIÁ TRỊ GIA TĂNG (HÓA ĐƠN ĐIỆN TỬ) — BẢN MẪU KIỂM THỬ", 13)
line(h - 85, "Ký hiệu: C26TSM   Số: 00001234   Ngày 02 tháng 12 năm 2026")
line(h - 120, "Đơn vị bán: CÔNG TY CP PHẦN MỀM SAO MAI (dữ liệu giả lập)")
line(h - 138, "Mã số thuế: 0108123456")
line(h - 156, "Địa chỉ: Số 1 Đường Mẫu, Quận Mẫu, Hà Nội")
line(h - 190, "Đơn vị mua: CÔNG TY IFMS DEMO")
line(h - 230, "STT  Tên hàng hóa, dịch vụ                     SL   Thành tiền", 11)
line(h - 250, "1    Bản quyền phần mềm quản lý dự án (12 tháng)  2    3.000.000")
line(h - 268, "2    Dịch vụ cài đặt, hướng dẫn sử dụng           1    1.000.000")
line(80, "(Tiếp trang 2)", 9)
c.showPage()
line(h - 60, "HÓA ĐƠN SỐ 00001234 — TRANG 2/2", 12)
line(h - 100, "Cộng tiền hàng:                      4.000.000 ₫")
line(h - 118, "Thuế suất GTGT 10% — Tiền thuế:        400.000 ₫")
line(h - 136, "TỔNG CỘNG TIỀN THANH TOÁN:          4.400.000 ₫", 12)
line(h - 160, "Số tiền viết bằng chữ: Bốn triệu bốn trăm nghìn đồng.")
line(h - 200, "Người bán hàng (ký điện tử)          Người mua hàng")
c.showPage()
c.save()
print(out)
