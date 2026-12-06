"""Tạo ảnh MẪU (dữ liệu giả lập) cho 4 kịch bản cảnh báo khi đọc chứng từ bằng engine thật:
  hoa-don-old.png        — hoá đơn rõ nét nhưng ngày lập 15/03/2023 (quá hạn) → INVOICE_DATE_TOO_OLD
  anh-blur.png           — hoá đơn thật bị làm mờ vừa phải                     → IMAGE_BLURRY
  anh-unreadable.png     — hoá đơn bị mờ + tối gần như hoàn toàn                → IMAGE_UNREADABLE
  selfie-not-invoice.png — tranh phong cảnh vẽ tay, không phải chứng từ        → NOT_A_RECEIPT
  hoa-don-future.png / hoa-don-usd.png / hoa-don-no-amount.png / hoa-don-items-mismatch.png
                         — INVOICE_DATE_IN_FUTURE / CURRENCY_NOT_VND / AMOUNT_UNREADABLE / LINE_ITEMS_MISMATCH
Engine offline (mock) nhận diện theo tên file, nên cùng tên file dùng được cho cả hai chế độ."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "samples")
REAL = os.path.join(HERE, "..", "..", "receipt_img", "hoa-don-gtgt-vpp-thuc.png")
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
os.makedirs(OUT, exist_ok=True)


def font(size):
    return ImageFont.truetype(FONT, size)


def invoice(path, date_line, items, subtotal, vat, total_line, number="0000789", extra=None):
    img = Image.new("RGB", (900, 1100), "white")
    d = ImageDraw.Draw(img)
    rows = [(font(30), "HÓA ĐƠN GIÁ TRỊ GIA TĂNG"), (font(20), "(Bản mẫu kiểm thử — dữ liệu giả lập)"),
            (font(22), f"Ký hiệu: 1C23TBM     Số: {number}"), (font(22), date_line), (font(22), ""),
            (font(22), "Đơn vị bán: CỬA HÀNG VĂN PHÒNG PHẨM BÌNH MINH"), (font(22), "Mã số thuế: 0101234567"),
            (font(22), "Địa chỉ: 12 Phố Mẫu, Hà Nội"), (font(22), ""),
            (font(22), "STT  Tên hàng                 SL    Thành tiền")]
    rows += [(font(22), r) for r in items]
    rows += [(font(22), "")]
    if subtotal:
        rows.append((font(22), f"Cộng tiền hàng:                     {subtotal}"))
    if vat:
        rows.append((font(22), f"Thuế GTGT 10%:                        {vat}"))
    if total_line:
        rows.append((font(26), total_line))
    rows += [(font(22), e) for e in (extra or [])]
    y = 50
    for f, t in rows:
        d.text((50, y), t, fill="black", font=f)
        y += 50
    img.save(os.path.join(OUT, path))


ITEMS = ["1    Giấy in A4 (ram)          10       700.000", "2    Bút bi (hộp)               5       300.000"]
# 1. Hoá đơn cũ — rõ nét, ngày 2023
invoice("hoa-don-old.png", "Ngày 15 tháng 03 năm 2023", ITEMS, "1.000.000", "100.000",
        "TỔNG CỘNG THANH TOÁN:          1.100.000 đ")
# 5. Ngày lập trong tương lai (sau ngày kiểm thử 06/12/2026)
invoice("hoa-don-future.png", "Ngày 20 tháng 03 năm 2027", ITEMS, "1.000.000", "100.000",
        "TỔNG CỘNG THANH TOÁN:          1.100.000 đ", number="0000790")
# 6. Ngoại tệ — hoá đơn thanh toán bằng USD
invoice("hoa-don-usd.png", "Ngày 01 tháng 12 năm 2026",
        ["1    Software license (1 year)   1      USD 120.00", "2    Support plan                1       USD 30.00"],
        "USD 150.00", None, "TOTAL / TỔNG CỘNG:            USD 150.00", number="0000791",
        extra=["Currency / Loại tiền: USD (đô la Mỹ)"])
# 7. Tổng tiền bị nhoè mực, không đọc được (các dòng hàng không ghi thành tiền)
invoice("hoa-don-no-amount.png", "Ngày 01 tháng 12 năm 2026",
        ["1    Giấy in A4 (ram)          10", "2    Bút bi (hộp)               5"], None, None,
        "TỔNG CỘNG THANH TOÁN:", number="0000792")
_img = Image.open(os.path.join(OUT, "hoa-don-no-amount.png"))
_d = ImageDraw.Draw(_img)
for k in range(14):  # vệt mực đè lên ô số tiền tổng
    _d.ellipse((520 + k * 14, 735 + (k % 3) * 6, 600 + k * 14, 790 - (k % 2) * 8), fill=(25, 25, 60))
_img.save(os.path.join(OUT, "hoa-don-no-amount.png"))
# 8. Dòng hàng không khớp tổng (hàng 300.000 nhưng tổng ghi 5.500.000)
invoice("hoa-don-items-mismatch.png", "Ngày 01 tháng 12 năm 2026",
        ["1    Bút bi (hộp)               5       300.000"], None, None,
        "TỔNG CỘNG THANH TOÁN:          5.500.000 đ", number="0000793")

# 2. Ảnh mờ vừa — còn nhận ra bố cục, chữ khó đọc
real = Image.open(REAL).convert("RGB")
real.filter(ImageFilter.GaussianBlur(radius=max(real.size) / 140)).save(os.path.join(OUT, "anh-blur.png"))

# 3. Không đọc được — mờ nặng và gần như tối đen
dark = real.filter(ImageFilter.GaussianBlur(radius=max(real.size) / 45))
ImageEnhance.Brightness(dark).enhance(0.45).save(os.path.join(OUT, "anh-unreadable.png"))

# 4. Không phải chứng từ — phong cảnh
land = Image.new("RGB", (900, 600), (135, 196, 235))
d = ImageDraw.Draw(land)
d.ellipse((650, 60, 770, 180), fill=(255, 214, 64))
d.polygon([(0, 450), (220, 200), (430, 450)], fill=(90, 120, 90))
d.polygon([(300, 450), (560, 160), (820, 450)], fill=(70, 100, 75))
d.rectangle((0, 450, 900, 600), fill=(80, 170, 80))
for x in (120, 380, 700):
    d.rectangle((x, 400, x + 18, 470), fill=(110, 70, 40))
    d.ellipse((x - 35, 330, x + 53, 420), fill=(40, 130, 50))
land.save(os.path.join(OUT, "selfie-not-invoice.png"))
print("đã tạo 8 ảnh trong", OUT)
