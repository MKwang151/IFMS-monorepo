# Engine thật — câu phủ định (không được gắn nguồn) & mẫu hoá đơn quá cũ

- [PASS] `Thủ đô của Pháp là gì?` → [AI] sources=[] — Chào bạn, tôi là Trợ lý IFMS, trợ lý nội bộ của hệ thống quản lý tài chính IFMS. Tôi chỉ có thể hỗ trợ bạn các vấn đề liên quan đến nghiệp vụ tài chính, ngân sách, yêu cầu chi, tạm ứng, phiếu lương và
- [PASS] `IFMS có hỗ trợ thanh toán bằng tiền mã hoá (bitcoin) không?` → [AI] sources=[] — Chào bạn, tôi là Trợ lý IFMS, mô hình nội bộ do đội IFMS phát triển.  Hệ thống IFMS không hỗ trợ thanh toán hoặc giao dịch bằng tiền mã hóa (như Bitcoin). Toàn bộ các khoản thu chi, tạm ứng và thanh t
- [PASS] hoa-don-old.png → HTTP 200; invoiceDate=None total=None warnings=['INVOICE_DATE_TOO_OLD'] 
  - Đối chiếu DB (document_extractions mới nhất): invoice_date=2023-03-15, total_amount=1100000.00 (response trả kết quả trong đối tượng con nên script in None).

Chạy 2026-12-06T17:38:29Z tại commit c6acee6, engine thật: 2 câu hỏi trợ lý + 3 lần đọc mẫu cũ (2 lần đầu script in lỗi định dạng phía client), không gặp 429.

## Câu khẳng định RAG (phải trích đúng tài liệu) — sau BUG-16

- [PASS] (EMPLOYEE) `Làm sao để quyết toán tạm ứng?` → [AI] nguồn: [3] Tạm ứng và hoàn ứng (quyết toán tạm ứng) — Hoàn ứng (quyết toán tạm ứng) thế nào?; [5] Kế toán giải ngân và xử lý chứng từ — Kế toán xử lý yêu cầu quyết toán tạm ứng (hoàn ứng) — Để quyết toán tạm ứng (hoàn ứng), bạn thực hiện theo các bước sau [3]:  1. **Tạo yêu cầu:** Vào phần tạo yêu cầu mới và chọn loại **Quyết toán tạm ứng** (hoàn ứ
- [PASS] (ACCOUNTANT) `Quy trình chạy bảng lương thế nào?` → [AI] nguồn: [1] Bảng lương và phiếu lương — Quy trình chạy bảng lương (dành cho Kế toán); [2] Bảng lương và phiếu lương — Cấn trừ nợ tạm ứng khi chi lương — Quy trình chạy bảng lương hằng tháng trên trang "Quản lý bảng lương" gồm các bước sau [1], [2]:  1. **Tạo kỳ lương**: Kế toán tạo kỳ lương mới cho tháng cần chi
- [PASS] (ADMIN) `Cách mở khóa tài khoản người dùng?` → [AI] nguồn: [1] Quản trị hệ thống dành cho Quản trị viên (Admin) — Khóa, mở khóa và đặt lại mật khẩu tài khoản người dùng; [2] Quản trị hệ thống dành cho Quản trị viên (Admin) — Quản lý phòng ban — Theo quy định trong hệ thống, Quản trị viên có thể mở khóa tài khoản trong danh sách nhân sự (danh sách người dùng) hoặc tại trang chi tiết của người dùng đó để

Chạy 2026-12-06T17:47:09Z tại commit 9bdd97f, engine thật, 3 câu, không gặp 429 ở bước trả lời. Lúc khởi động, tạo embedding bị giới hạn lượt gọi → chỉ mục tự chuyển sang từ khoá (BUG-12) — truy hồi vẫn đúng tài liệu.
