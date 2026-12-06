# Chạy goal IFMS trên Claude Code cloud (claude.ai/code)

## Bước 1. Cho Claude truy cập 3 repo
Phải cấp quyền cho cả 3 repo:
- ifms2026/IFMS
- Quoosc/INTERNAL_FINANCIAL_CASHFLOW_MANAGEMENT_SYSTEM_USING_INTERNAL_WALLET_MODEL_FRONTEND
- akhim0709/Mockbank

Có 2 cách:
- Cách A: cài Claude GitHub App cho cả 3 repo. Ba repo thuộc 3 chủ khác nhau, nên với repo không phải của bạn thì chủ repo (Quoosc, akhim0709, owner org ifms2026) phải cài hoặc duyệt.
- Cách B: dùng token gh của bạn, không cần App, miễn tài khoản của bạn có quyền ghi vào cả 3 repo. Trong Windows Terminal chạy `gh auth login`, rồi chạy `claude` và gõ `/web-setup`.

## Bước 2. Tạo environment ở claude.ai/code
### Network access
Chọn Limited, bật "Allow package managers", rồi thêm vào Allowed domains:
- generativelanguage.googleapis.com
- api.brevo.com
- api.cloudinary.com
- res.cloudinary.com
- sandbox.vnpayment.vn

Nếu gặp lỗi bị chặn mạng thì chuyển sang Full.

### Environment variables
Chép giá trị từ `D:\IFMS\.env` và `.env.local` của FE. Không dán vào chat, không commit.
- Hạ tầng, đổi về localhost của máy cloud:
  - `DATABASE_URL=jdbc:postgresql://localhost:5432/IFMSdb` (giữ đúng định dạng như trong `.env` của bạn)
  - `DB_USERNAME=IFMSadmin`
  - `DB_PASSWORD=IFMS`
  - `REDIS_URL=redis://localhost:6379`
  - `RABBITMQ_PRIVATE_URL=amqp://guest:guest@localhost:5672`
- Chép nguyên từ `.env`: JWT_SECRET_KEY, JWT_EXPIRATION, JWT_REFRESH_EXPIRATION, PIN_LENGTH, PIN_MAX_RETRY, PIN_LOCK_MINUTES, SERVER_PORT, LOG_LEVEL, BREVO_API_KEY, MAIL_FROM_EMAIL, MAIL_FROM_NAME, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_ROOT_FOLDER, CLOUDINARY_ACCESS_MODE, VNPAY_TMN_CODE, VNPAY_HASH_SECRET, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODELS
- Frontend, chép từ `.env.local`: NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_API_URL, NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, NEXT_PUBLIC_CLOUDINARY_FOLDER, NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
- Để trống `AI_PROVIDER`. Phiên cloud sẽ tự đặt `mock` khi phát triển và `gemini` khi nghiệm thu.

Ghi chú: biến môi trường của environment thì ai dùng chung environment đều đọc được. Environment này chỉ mình bạn dùng nên chấp nhận được.

### Setup script
```bash
#!/bin/bash
set -e
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get install -y rabbitmq-server
```
Môi trường cloud đã có sẵn: Java 21 + Maven, Node 22, Docker, PostgreSQL 16, Redis 7 và Chrome (`$CHROME_PATH`). Các dịch vụ này đã cài nhưng chưa chạy; phiên cloud phải tự khởi động mỗi lần.

## Bước 3. Mở phiên với cả 3 repo
Link chọn sẵn 3 repo:
https://claude.ai/code?repositories=ifms2026/IFMS,Quoosc/INTERNAL_FINANCIAL_CASHFLOW_MANAGEMENT_SYSTEM_USING_INTERNAL_WALLET_MODEL_FRONTEND,akhim0709/Mockbank

Chọn environment vừa tạo, rồi dán prompt ở Bước 4. Lệnh `claude --cloud` trên CLI chỉ chạy được với 1 repo, nên phải mở từ giao diện web.

## Bước 4. Prompt
Thử gửi kèm tiền tố `/goal ` trước. Tài liệu chưa xác nhận `/goal` có chạy trên cloud hay không; nếu không chạy thì gửi prompt như tin nhắn thường, vì prompt đã có sẵn điều kiện dừng.

(Prompt nằm trong tin nhắn chat.)
