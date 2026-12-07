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

### Phiên 1 (tiếp 4) — đóng các mục còn mở + nghiệm thu cuối
- Gộp nhánh sửa O-1..O-11 (seed giai đoạn ACTIVE, đổi mật khẩu thu hồi phiên khác, Excel 400, PageResponse thông báo,
  quy ước code, bỏ secret mặc định, 5 cấu hình hệ thống nay có hiệu lực, 4 test tích hợp Excel FAIL sẵn trên main đã sửa).
- Thêm lỗi sửa: BUG-12 lập chỉ mục tri thức thất bại khi embedding 429 → trợ lý không có tài liệu (nay hạ cấp chỉ mục từ
  khoá); BUG-13 thẻ duyệt/giải ngân phụ thuộc engine gọi tool (nay tất định); BUG-14 proxy Next 30s ngắt đọc chứng từ
  (nay 120s); BUG-15 prompt đọc chứng từ: ảnh tài liệu mờ bị coi "không phải hoá đơn", engine tự cộng tổng.
- Nghiệm thu cuối, chế độ mock trên DB mới: E2E 43/43, đọc chứng từ ĐẠT (10/10 mã cảnh báo), Q/A 26/26, audit 388/0,
  sổ cái 0 vi phạm, quét lộ 0 (mock/static, key hỏng, quota=1), `mvn test` 32/32 (gồm 20 test tích hợp DB riêng).
- Engine thật trên DB mới: E2E trình duyệt ĐẠT (`out/e2e-report-gemini.md`); đọc chứng từ 30/31, 1 ảnh trả "đang bận"
  do mọi model 429 (47 lần 429 trong lượt) — ảnh này đạt ở các lượt trước; 4 ảnh vừa sửa prompt đạt khi thử lẻ.
  Dừng gọi thêm theo chỉ dẫn.

### 2026-12-06 (tiếp 5) — rà soát cuối theo advisor
- BUG-16: bỏ cơ chế tự gắn `[1]` khi engine không trích nguồn (00f72ad). Engine thật: 2 câu phủ định → `sources=[]`; mẫu hoá đơn 2023 → `INVOICE_DATE_TOO_OLD` (`scripts/ai/out/gemini-final-probes.md`).
- BUG-17: test tích hợp đảo bút toán dùng ngày theo UTC → sửa theo giờ VN; `mvn test` 32/32 tại HEAD (f0fe26e).
- Thêm `backend/.env.example` (JWT_SECRET_KEY bắt buộc). docker-compose chỉ dựng hạ tầng (Postgres/Redis/RabbitMQ); app tự nạp `backend/.env` qua `spring.config.import: optional:file:.env[.properties]` (env OS ưu tiên).
- Thêm `chatbot_card_checks.py`: thẻ REJECT thực thi, thẻ APPROVE bị vai trò khác gọi → 403, SoD (Manager tự duyệt DEPARTMENT_TOPUP của mình) → không thẻ + 403/404, nhân viên không có quyền duyệt → từ chối theo vai trò, số liệu đơn giản khi engine lỗi — 5/5 ở mock và key sai.
- Lượt mock sạch tại HEAD: lint/build exit 0, E2E 43/43 + TONG_VI_PHAM=0, hoá đơn ĐẠT, Q/A 26/26, quét lộ 0.
- Tài liệu: chatbot-rag-architecture (thẻ tất định, dự phòng chỉ mục, quy tắc trích dẫn, proxyTimeout), API_Spec §10 (mã lỗi không nằm trong body), quan-tri-he-thong (tham số có hiệu lực, tiền tệ chỉ đọc), audit report §8.
- BUG-18: nhật ký kiểm toán (Admin xem được) lưu `provider`/`model` của bản đọc chứng từ → lộ tên engine. Sửa: không ghi các trường này (và embedding của tri thức) khi audit, lọc cả dòng cũ khi trả API (9bdd97f). `leak_sweep.py` quét thêm `/admin/audit` và hồ sơ giải ngân → 0.
- Engine thật, 3 câu RAG khẳng định → trích đúng tài liệu sau khi bỏ tự gắn nguồn (`gemini-final-probes.md`).
- BUG-19: engine thật xếp ảnh mờ + tối là "mờ" dù không đọc được trường nào → luật tất định: `BLURRY` mà không có tổng tiền/ngày/đơn vị bán/số hoá đơn → `IMAGE_UNREADABLE` (8bda369). Nghiệm thu hoá đơn **engine thật tại HEAD: ĐẠT, 0 lỗi**, đủ 8 mã cảnh báo đọc + cảnh báo theo request (`receipt-acceptance-gemini.md`); mock vẫn ĐẠT.
- Q/A engine thật tại HEAD: 98 lỗi 429 + 2 lỗi 503 → đã dừng gọi theo chỉ dẫn; chế độ dự phòng trả đúng 25/26 (`chatbot-qa-gemini-head-429.md`). Bản đo trọn với engine thật vẫn là 26/26 (`chatbot-qa-gemini.md`).
- `backend/.claude/CLAUDE.md` (2 dòng `/notifications/stream`): commit file trong `.claude/` bị chặn theo quy tắc đặc tả → để chủ repo sửa thành `/users/stream`.
- Khi quota hồi (giới hạn theo phút), chạy lại tại HEAD với engine thật, giãn nhịp `QA_DELAY=10`: **Q/A 26/26** (21 AI / 5 FIXED, 429 được model dự phòng đỡ), **thẻ 5/5**, **quét lộ 0** (`chatbot-qa-gemini.md`, `chatbot-cards-gemini.md`, `leak-sweep-gemini.md`).
- Engine thật tại HEAD: E2E trình duyệt **43/43** (`e2e-report-gemini.md`); quét lộ khoá sai + quota=1 chạy lại có bước audit log → 0.
- O-7 đóng hẳn: người dùng cho phép sửa `backend/.claude/CLAUDE.md` → 2 dòng SSE đổi thành `/users/stream` (a768bce).
- Engine thật tại HEAD 010c2d8: thẻ hành động **5/5** (`chatbot-cards-gemini.md`).
- Người dùng chốt: nợ quy ước có sẵn trên main để nguyên, ghi nhận; tự đổi secret ở môi trường triển khai.
- Chạy lại Q/A engine thật tại HEAD aa47d65 (sau mọi thay đổi code; DB mới, `QA_DELAY=10`): **26/26** (21 AI / 5 FIXED) → `out/chatbot-qa-gemini.md`.
- Đo lại engine thật tại HEAD 4ee8dc8 trên DB mới: đọc chứng từ **ĐẠT** (29 PASS, 0 lỗi; PDF 2 trang tổng 4.400.000 / VAT 400.000), quét lộ model **0** (kể cả --static) → `out/receipt-acceptance-gemini.md`, `out/leak-sweep-gemini.md`.
- Ghi danh sách chi tiết nợ quy ước có sẵn (21 file / 54 import chéo domain, 8 endpoint page=0) vào `docs/convention-debt.md` thay cho task dọn nợ (công cụ tạo task timeout).
- Refactor bỏ toàn bộ inject repository chéo domain (2ad3cb2), đo lại trên DB mới, chế độ mock: harness **390/0** (13 × TONG_VI_PHAM=0) → `audit/out/api_audit_final_9_refactor.txt`; bank-failed **21/0** → `api_audit_final_10_bank_failed_refactor.txt`; `mvn test` **32/32**; E2E **45/45** + TONG_VI_PHAM=0.
- BUG-20 (e2b629b): engine trả câu dẫn không số liệu sau khi đã gọi công cụ → nối dữ liệu công cụ. Đo lại tại e2b629b: harness **390/0** (`api_audit_final_11_head.txt`), `mvn test` **32/32**, E2E **45/45**; engine thật Q/A **26/26**, thẻ **5/5**, đọc chứng từ **ĐẠT**, quét lộ **0**. Nợ quy ước chéo domain: **đã xử lý** (`docs/convention-debt.md`).
- Refactor seed (feacc3d): `DataInitializer`/`DataSeeder` gọi qua `XxxSeedService` của 10 domain → **0 tham chiếu repository nằm ngoài domain của nó trong toàn bộ `src/main`**. Đo lại tại cf4e133: harness **390/0** (`api_audit_final_13_head.txt`), bank-failed **21/0** (`api_audit_final_14_bank_failed_head.txt`), `mvn test` **32/32**, E2E mock **45/45**, Q/A mock **26/26**, thẻ mock **5/5**, đọc chứng từ mock **ĐẠT**, quét lộ **0**.
- Engine thật tại cf4e133: quota hết (83 × 429, vẫn 429 sau 3 phút; thử lại sau 5 phút cũng cạn giữa chừng) → dừng gọi, ghi `chatbot-qa-gemini-head-429.md` (dự phòng 25/26). Từ e2b629b đến cf4e133 `backend/src` chỉ đổi seed + `*SeedService`, mã chatbot/đọc chứng từ không đổi → bằng chứng engine thật tại e2b629b (Q/A 26/26, thẻ 5/5, chứng từ ĐẠT, quét lộ 0) áp dụng. E2E engine thật lần cuối 43/43 (`e2e-report-gemini.md`, trước refactor) — chưa chạy lại được do quota.
- Tại 94551c6: key sai — thẻ **5/5**, quét lộ **0**; quota = 1 — quét lộ **0** (`chatbot-cards-bad-key.md`, `leak-sweep-bad-key.md`, `leak-sweep-quota-1.md`). Engine thật: hết quota NGÀY (20 lượt/ngày/model, gói miễn phí; chờ ~11,8 giờ) → đã dừng gọi; hẹn chạy lại Q/A, E2E, thẻ, chứng từ, quét lộ engine thật khi quota hồi.
- 2026-12-07, quota ngày hồi: Q/A engine thật tại 2fba2e7 **26/26** (21 AI / 5 FIXED, 0 RULE) → `out/chatbot-qa-gemini.md`.
- E2E engine thật tại 20e7578 **45/45** + TONG_VI_PHAM=0 → `out/e2e-report-gemini.md` (lượt đầu hỏng vì E2E chỉ chờ đọc hoá đơn 30s trong khi engine mất ~48s; nâng lên 90s, 20e7578).
- Engine thật tại 7cd6687 (2026-12-07): thẻ **5/5**, quét lộ **0**, đọc chứng từ **ĐẠT** (29 PASS; lượt đầu 1 ảnh 502 do 429/503 ở mọi model, chạy lại ĐẠT). Cùng Q/A 26/26 và E2E 45/45 ở trên → tiêu chí 3, 4, 5 có bằng chứng engine thật tại HEAD.
