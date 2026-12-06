# Tiến độ goal AI + audit (nhánh feat/ai-complete-audit)

Đặc tả: `backend/docs/goal-ai-audit.md`. Môi trường: Claude Code cloud (Postgres 16 :5432, Redis :6379,
RabbitMQ :5672 cài trực tiếp; MockBank :8081, Backend :8080, Frontend :3000). DB là DB mới, dữ liệu đến
từ migration + `DataInitializer` + `DataSeeder` (profile `demo`).

## Checklist 7 tiêu chí "XONG KHI"
- [x] 1. Backend compile + khởi động sạch, Flyway OK; FE build + lint sạch; MockBank chạy
- [x] 2. Mọi luồng Phần 1 qua API cho 6 vai trò + bất biến sổ cái + E2E trình duyệt; audit-report-2026-12.md
- [x] 3. Scan hóa đơn: ảnh + PDF, tự điền form, gợi ý category, đủ loại cảnh báo, hoàn ứng, kế toán thấy cảnh báo
- [x] 4. Chatbot theo từng vai trò: RAG trích nguồn, dữ liệu khớp DB, từ chối vượt quyền, nhiều lượt, thẻ hành động, fallback
- [x] 5. Giấu model: 0 lần lộ
- [x] 6. Tài liệu: chatbot-rag-architecture.md, API_Spec.md, chatbot-knowledge
- [x] 7. Báo cáo cuối trong chat

## Nhật ký
### Phiên 1
- Dựng hạ tầng cloud, compile backend OK.
- BUG-01: DataSeeder thất bại trên DB mới ("Insufficient wallet balance" khi seed rút tiền) vì V12 seed
  FLOAT_MAIN = 0 trước khi DataInitializer tạo COMPANY_FUND 50 tỷ → FLOAT_MAIN không được cộng vốn ban đầu.
  Sửa trong `DataInitializer.initCompanyFund()`.

## Bug đã tìm/sửa
| Mã | Mô tả | Trạng thái |
|---|---|---|
| BUG-01 | FLOAT_MAIN = 0 trên DB mới, seed demo lỗi | Đã sửa |
| BUG-02 | Seed ví dự án 500tr không có bút toán sổ cái (vi phạm I2) | Đã sửa (chuyển qua WalletService) |
| BUG-03 | VNPAY_RETURN_URL trỏ :5173, FE không có trang kết quả | Đã sửa (`/payment/vnpay/result`) |
| BUG-04 | FE lint 10 lỗi + 3 cảnh báo | Đã sửa |
| BUG-05 | Đường dẫn API không tồn tại trả 500 (NoResourceFoundException) | Đã sửa → 404 |
| BUG-06 | Đọc lại hoá đơn đã gắn request khác: cache trả về chính bản đọc cũ → request mới "cướp" bản đọc, mất cảnh báo trùng | Đã sửa (tạo bản đọc riêng + RECEIPT_REUSED, chặn relink) |
| BUG-07 | Tham số path sai kiểu (`/approvals/None/approve`) trả 500 | Đã sửa → 400 |
| BUG-08 | Engine đọc chứng từ timeout giữa lúc đọc body → RestClientException lọt ra thành 500 | Đã sửa → thử model kế, rồi "IFMS AI đang bận" |
| BUG-09 | Trích nguồn dạng `[1, 2]` không được nhận → câu trả lời RAG không có nguồn | Đã sửa (BE + FE) |
| BUG-10 | Engine tự viết link giả `[Mở trang…](navigate)` | Đã sửa (lọc đầu ra + dặn trong prompt) |
| BUG-11 | Engine bận → câu hỏi quy trình chỉ nhận "đang bận" | Đã sửa (fallback trích tài liệu + nguồn) |
| AUD-01..17 | Lỗi từ audit API Phần 1 (rút tiền đồng thời, IPN, PIN, SSE IDOR, bảo trì, token…) | Đã sửa — xem `audit-report-2026-12.md` |

### Phiên 1 (tiếp)
- Phần 2: bổ sung cảnh báo NOT_A_RECEIPT / IMAGE_BLURRY / IMAGE_UNREADABLE, RECEIPT_REUSED theo hash file, receiptChecks
  cho người tạo / TL / kế toán; bỏ `provider` khỏi `/ai/status`. Nghiệm thu mock:
  `python3 backend/scripts/ai/receipt_acceptance.py --out backend/scripts/ai/out/receipt-acceptance-mock.md` → ĐẠT.
- Phần 3: Trợ lý IFMS (V41 hội thoại, 12 tool, thẻ hành động, IntentRouter, fallback) — commit 0372b13; FE widget a1d42dd.

### Phiên 1 (tiếp 2)
- chatbot-knowledge: thêm 7 tài liệu (nạp/rút, quỹ & cấp vốn, kế toán giải ngân, quản trị, bảo mật, đọc hoá đơn,
  trợ lý), bổ sung "Quy trình chạy bảng lương"; 104 chunk.
- Truy hồi từ khoá: bigram + trọng số IDF + thưởng tiêu đề mục/tài liệu.
- `leak_sweep.py` (mock / key hỏng / hết quota / static FE+swagger): 0 lần lộ.
- `chatbot_qa_table.py` (mock): 26/26 dòng đạt, đối chiếu DB → `out/chatbot-qa-mock.md`.
- E2E Playwright `frontend/e2e/ifms-e2e.mjs`: 6 vai trò ĐẠT → `out/e2e-report.md`.
- FE `npm run lint` + `npm run build` sạch.

### Phiên 1 (tiếp 3) — gộp audit + nghiệm thu cuối
- Gộp nhánh audit Phần 1 (`audit-report-2026-12.md`, harness `backend/scripts/audit/`): chạy lại trên nhánh đã gộp
  359 PASS / 0 FAIL, `check-invariants.sh` → TONG_VI_PHAM=0 (`out/api_audit_final_4_merged_branch.txt`).
- Nghiệm thu với engine thật (DB mới): đọc chứng từ ĐẠT (`out/receipt-acceptance-gemini.md`), Q/A 26/26
  (`out/chatbot-qa-gemini.md`; 3 câu trả lời theo fallback RULE do 429), quét lộ 0 (`out/leak-sweep-gemini.md`).
- 429: engine trả 429 liên tục cho model chính (≈40 lần/lượt Q/A); model dự phòng gánh phần lớn. Lượt E2E trình
  duyệt với engine thật CHƯA ĐẠT (`out/e2e-report-gemini-429.md`): 429 + timeout 45s ở model dự phòng + proxy Next 30s;
  đã sửa proxyTimeout, link giả, check xoá hội thoại;
  E2E đầy đủ ĐẠT ở chế độ mock (`out/e2e-report.md`).
