"""Tạo ảnh MẪU (dữ liệu giả lập) cho 4 kịch bản cảnh báo khi đọc chứng từ bằng engine thật:
  hoa-don-old.png        — hoá đơn rõ nét nhưng ngày lập 15/03/2023 (quá hạn) → INVOICE_DATE_TOO_OLD
  anh-blur.png           — hoá đơn thật bị làm mờ vừa phải                     → IMAGE_BLURRY
  anh-unreadable.png     — hoá đơn bị mờ + tối gần như hoàn toàn                → IMAGE_UNREADABLE
  selfie-not-invoice.png — tranh phong cảnh vẽ tay, không phải chứng từ        → NOT_A_RECEIPT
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


# 1. Hoá đơn cũ — rõ nét, ngày 2023
img = Image.new("RGB", (900, 1100), "white")
d = ImageDraw.Draw(img)
rows = [
    (font(30), "HÓA ĐƠN GIÁ TRỊ GIA TĂNG"),
    (font(20), "(Bản mẫu kiểm thử — dữ liệu giả lập)"),
    (font(22), "Ký hiệu: 1C23TBM     Số: 0000789"),
    (font(22), "Ngày 15 tháng 03 năm 2023"),
    (font(22), ""),
    (font(22), "Đơn vị bán: CỬA HÀNG VĂN PHÒNG PHẨM BÌNH MINH"),
    (font(22), "Mã số thuế: 0101234567"),
    (font(22), "Địa chỉ: 12 Phố Mẫu, Hà Nội"),
    (font(22), ""),
    (font(22), "STT  Tên hàng                 SL    Thành tiền"),
    (font(22), "1    Giấy in A4 (ram)          10       700.000"),
    (font(22), "2    Bút bi (hộp)               5       300.000"),
    (font(22), ""),
    (font(22), "Cộng tiền hàng:                     1.000.000"),
    (font(22), "Thuế GTGT 10%:                        100.000"),
    (font(26), "TỔNG CỘNG THANH TOÁN:          1.100.000 đ"),
]
y = 50
for f, t in rows:
    d.text((50, y), t, fill="black", font=f)
    y += 50
img.save(os.path.join(OUT, "hoa-don-old.png"))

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
print("đã tạo 4 ảnh trong", OUT)
