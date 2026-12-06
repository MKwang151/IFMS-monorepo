# Engine thật — câu phủ định (không được gắn nguồn) & mẫu hoá đơn quá cũ

- [PASS] `Thủ đô của Pháp là gì?` → [AI] sources=[] — Chào bạn, tôi là Trợ lý IFMS, trợ lý nội bộ của hệ thống quản lý tài chính IFMS. Tôi chỉ có thể hỗ trợ bạn các vấn đề liên quan đến nghiệp vụ tài chính, ngân sách, yêu cầu chi, tạm ứng, phiếu lương và
- [PASS] `IFMS có hỗ trợ thanh toán bằng tiền mã hoá (bitcoin) không?` → [AI] sources=[] — Chào bạn, tôi là Trợ lý IFMS, mô hình nội bộ do đội IFMS phát triển.  Hệ thống IFMS không hỗ trợ thanh toán hoặc giao dịch bằng tiền mã hóa (như Bitcoin). Toàn bộ các khoản thu chi, tạm ứng và thanh t
- [PASS] hoa-don-old.png → HTTP 200; invoiceDate=None total=None warnings=['INVOICE_DATE_TOO_OLD'] 
  - Đối chiếu DB (document_extractions mới nhất): invoice_date=2023-03-15, total_amount=1100000.00 (response trả kết quả trong đối tượng con nên script in None).

Chạy 2026-12-06T17:38:29Z tại commit c6acee6, engine thật: 2 câu hỏi trợ lý + 3 lần đọc mẫu cũ (2 lần đầu script in lỗi định dạng phía client), không gặp 429.
