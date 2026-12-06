# Chạy goal IFMS trên Claude Code cloud (claude.ai/code)

Monorepo gồm: `backend/` (Spring Boot :8080), `frontend/` (Next.js :3000), `mockbank/` (Spring Boot :8081).

## Bước 1. Quyền GitHub
Repo này nằm trên tài khoản của bạn: chỉ cần cài Claude GitHub App cho riêng repo này, hoặc dùng `/web-setup` trên CLI.

## Bước 2. Environment ở claude.ai/code
### Network
Chọn Limited, bật "Allow package managers", rồi thêm vào Allowed domains:
- generativelanguage.googleapis.com
- api.brevo.com
- api.cloudinary.com
- res.cloudinary.com
- sandbox.vnpayment.vn

### Environment variables
Chép giá trị từ `backend/.env` và `frontend/.env.local` trên máy bạn. Không commit.
- Hạ tầng, đổi về localhost của máy cloud:
  - `DATABASE_URL`: định dạng như trong `.env` của bạn, trỏ tới `localhost:5432/IFMSdb`
  - `DB_USERNAME=IFMSadmin`
  - `DB_PASSWORD=IFMS`
  - `REDIS_URL=redis://localhost:6379`
  - `RABBITMQ_PRIVATE_URL=amqp://guest:guest@localhost:5672`
- Chép nguyên từ `.env`: JWT_SECRET_KEY, JWT_EXPIRATION, JWT_REFRESH_EXPIRATION, PIN_LENGTH, PIN_MAX_RETRY, PIN_LOCK_MINUTES, SERVER_PORT, LOG_LEVEL, BREVO_API_KEY, MAIL_FROM_EMAIL, MAIL_FROM_NAME, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_ROOT_FOLDER, CLOUDINARY_ACCESS_MODE, VNPAY_TMN_CODE, VNPAY_HASH_SECRET, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODELS
- Frontend, chép từ `.env.local`: NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_API_URL, NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, NEXT_PUBLIC_CLOUDINARY_FOLDER, NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
- Để trống `AI_PROVIDER`.

### Setup script
```bash
#!/bin/bash
set -e
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get install -y rabbitmq-server
```
Máy cloud đã có sẵn Java 21 + Maven, Node 22, Docker, PostgreSQL 16, Redis 7 và Chrome (`$CHROME_PATH`).

## Bước 3. Mở phiên
Mở claude.ai/code, chọn repo này và environment vừa tạo. Có thể mở từ CLI: `claude --cloud "<prompt>"`, chạy trong thư mục monorepo và đứng ở nhánh `feat/ai-complete-audit` đã push.

## Bước 4. Prompt
Prompt goal nằm trong `docs/cloud-goal-prompt.md`.
