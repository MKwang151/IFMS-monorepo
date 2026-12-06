# IFMS — Internal Financial Management System (monorepo)

| Thư mục | Nội dung | Cổng mặc định |
|---|---|---|
| `backend/` | Spring Boot 3.4.1 (PostgreSQL, Redis, RabbitMQ, SSE) | 8080 |
| `frontend/` | Next.js 16 / React 19 | 3000 |
| `mockbank/` | MockBank — API ngân hàng giả lập để demo rút tiền | 8081 |

Gộp từ 3 repo cũ (giữ nguyên lịch sử commit bằng git subtree):
- backend ← ifms2026/IFMS (nhánh feat/ai-complete-audit)
- frontend ← Quoosc/INTERNAL_FINANCIAL_CASHFLOW_MANAGEMENT_SYSTEM_USING_INTERNAL_WALLET_MODEL_FRONTEND (nhánh feat/ai-complete-audit)
- mockbank ← akhim0709/Mockbank (main)

Hạ tầng local: `cd backend && docker compose up -d` (Postgres :5433, Redis :6379, RabbitMQ :5672).
Bí mật đặt trong `backend/.env` và `frontend/.env.local` (không commit).
