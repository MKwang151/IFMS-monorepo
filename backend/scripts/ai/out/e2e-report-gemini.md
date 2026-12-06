# E2E trình duyệt — 2026-12-06T17:09:38.017Z
FE http://localhost:3000 · API http://localhost:8080/api/v1 · Chrome /usr/bin/google-chrome · qua proxy
Chuẩn bị: giai đoạn ACTIVE #2, tạm ứng chờ giải ngân REQ-IT-1226-031

## Nhân viên
- [PASS] Đăng nhập → dashboard
- [PASS] Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI)
- [PASS] Số tiền được điền từ hoá đơn (mock 1.250.000 / tổng thật trên ảnh 1.026.000) — ô số tiền = "1.026.000"
- [PASS] Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết — http://localhost:3000/requests/26
- [PASS] Chi tiết request hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Widget Trợ lý IFMS có câu gợi ý theo vai trò
- [FAIL] Hỏi số dư → trả lời có số tiền — Số dư ví cá nhân của bạn hiện tại là 23.000.000 VND (toàn bộ đều là số dư khả dụng, không có số dư đang bị khóa).  ➜ Mở 
- [FAIL] Hỏi quy trình → có trích nguồn tài liệu — Để quyết toán tạm ứng trong hệ thống IFMS, bạn thực hiện theo các bước sau:  Vào mục Tạo yêu cầu mới (hoặc chọn tab liên
- [PASS] Soạn nháp → có thẻ hành động
- [PASS] Thẻ nháp mở form điền sẵn (banner + số tiền 2.000.000) — ô số tiền = "2.000.000"
- [PASS] Lịch sử hội thoại hiển thị — 1 hội thoại
- [PASS] Xóa một hội thoại — tổng 1 → 0

## Trưởng nhóm
- [PASS] Đăng nhập → dashboard
- [PASS] Màn duyệt hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chat 'Duyệt REQ…' → thẻ Duyệt — REQ-IT-1226-032: Tôi đã chuẩn bị thẻ xác nhận cho yêu cầu REQ-IT-1226-032. Bạn vui lòng bấm nút xác nhận trên thẻ để hoàn tất quá trình duyệt.  Duyệt REQ-IT-
- [PASS] Bấm xác nhận trên thẻ → gọi endpoint duyệt thành công
- [PASS] Trạng thái request trong DB đổi sau khi duyệt bằng thẻ — APPROVED_BY_TEAM_LEADER

## Kế toán
- [PASS] Đăng nhập → dashboard
- [PASS] Màn giải ngân hiển thị panel IFMS AI kiểm tra chứng từ
- [FAIL] Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN

## Ví nhân viên (nạp / rút)
- [PASS] Đăng nhập → dashboard
- [PASS] Nạp tiền: tạo liên kết thanh toán VNPay
- [PASS] Rút tiền 100.000 ₫ (PIN) → có mã yêu cầu + trạng thái — WD-2026-000006 COMPLETED

## MANAGER
- [PASS] Đăng nhập → dashboard
- [PASS] MANAGER: có yêu cầu chờ duyệt trên trang
- [PASS] MANAGER: duyệt REQ-IT-1226-006 trên trang → tiền được chuyển — trạng thái PAID
- [PASS] Chat "Có request nào đang chờ tôi duyệt?" — Bạn hiện có 1 yêu cầu đang chờ duyệt:  Mã yêu cầu: REQ-IT-1226-005 Người gửi: Hoàng Minh Tuấn Loại: Nạp bổ sung dự án (P
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## CFO
- [PASS] Đăng nhập → dashboard
- [PASS] CFO: có yêu cầu chờ duyệt trên trang
- [PASS] CFO: duyệt REQ-IT-1226-003 trên trang → tiền được chuyển — trạng thái PAID
- [FAIL] Chat "Tổng quan quỹ công ty" — Dưới đây là tổng quan quỹ công ty hiện tại:  Số dư quỹ công ty: 48.969.500.000 VND Số dư thực tế tại ngân hàng: 50.000.0
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## ADMIN
- [PASS] Đăng nhập → dashboard
- [PASS] ADMIN: tìm thấy người dùng emp.fin1
- [PASS] ADMIN: khóa rồi mở khóa tài khoản trên trang — LOCKED → ACTIVE
- [PASS] ADMIN: trang nhật ký kiểm toán hiển thị bản ghi — 8 dòng
- [PASS] Chat "Có bao nhiêu người dùng bị khóa?" — Tìm thấy 1 tài khoản trạng thái LOCKED:  Phạm Văn Đức · emp.sales1@ifms.vn · EMPLOYEE · Phòng Kinh Doanh · LOCKED
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## Sổ cái sau các luồng tiền trên trình duyệt
- [PASS] check-invariants.sh → TONG_VI_PHAM=0 — TONG_VI_PHAM=0

## Console / network
- [PASS] Không có tên engine/nhà cung cấp trong console, lỗi trang, response API; PIN không gửi vào chatbot

**Kết quả: CHƯA ĐẠT** — 4 lỗi: Hỏi số dư → trả lời có số tiền; Hỏi quy trình → có trích nguồn tài liệu; Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN; Chat "Tổng quan quỹ công ty"
Ảnh chụp: /tmp/claude-0/s/056130942383/scratchpad/e2e-gemini
