# E2E trình duyệt — 2026-12-06T19:17:05.776Z
FE http://localhost:3000 · API http://localhost:8080/api/v1 · Chrome /usr/bin/google-chrome · qua proxy
Chuẩn bị: giai đoạn ACTIVE #2, tạm ứng chờ giải ngân REQ-IT-1226-031

## Nhân viên
- [PASS] Đăng nhập → dashboard
- [PASS] Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI)
- [PASS] Số tiền được điền từ hoá đơn (mock 1.250.000 / tổng thật trên ảnh 1.026.000) — ô số tiền = "1.250.000"
- [PASS] Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết — http://localhost:3000/requests/26
- [PASS] Chi tiết request hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chọn 6 tệp → chặn trước, báo tối đa 5 tệp
- [PASS] Tệp 11 MB → chặn trước, báo vượt quá 10 MB
- [PASS] Widget Trợ lý IFMS có câu gợi ý theo vai trò
- [PASS] Hỏi số dư → trả lời có số tiền — Số dư ví của bạn: 23.000.000 ₫ (khả dụng 23.000.000 ₫, đang khóa 0 ₫).  Giao dịch gần đây:  +2.000.000 ₫ · TXN-96376C78 
- [PASS] Hỏi quy trình → có trích nguồn tài liệu — Theo tài liệu IFMS: Khi nhân viên xin tạm ứng một khoản tiền để chi cho công việc (ví dụ đi công tác), khoản tiền đó đượ
- [PASS] Soạn nháp → có thẻ hành động
- [PASS] Thẻ nháp mở form điền sẵn (banner + số tiền 2.000.000) — ô số tiền = "2.000.000"
- [PASS] Lịch sử hội thoại hiển thị — 1 hội thoại
- [PASS] Xóa một hội thoại — tổng 1 → 0

## Trưởng nhóm
- [PASS] Đăng nhập → dashboard
- [PASS] Màn duyệt hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chat 'Duyệt REQ…' → thẻ Duyệt — REQ-IT-1226-041: Mình đã chuẩn bị thẻ duyệt cho REQ-IT-1226-041 (1.250.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ.  Duyệt REQ-IT-1226-041  REQ-IT-122
- [PASS] Bấm xác nhận trên thẻ → gọi endpoint duyệt thành công
- [PASS] Trạng thái request trong DB đổi sau khi duyệt bằng thẻ — APPROVED_BY_TEAM_LEADER

## Kế toán
- [PASS] Đăng nhập → dashboard
- [PASS] Màn giải ngân hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN
- [PASS] Nhập PIN trong thẻ → giải ngân thành công
- [PASS] PIN không xuất hiện trong lịch sử chat/DB hội thoại

## Ví nhân viên (nạp / rút)
- [PASS] Đăng nhập → dashboard
- [PASS] Nạp tiền: tạo liên kết thanh toán VNPay
- [PASS] Rút tiền 100.000 ₫ (PIN) → có mã yêu cầu + trạng thái — WD-2026-000006 COMPLETED

## MANAGER
- [PASS] Đăng nhập → dashboard
- [PASS] MANAGER: có yêu cầu chờ duyệt trên trang
- [PASS] MANAGER: duyệt REQ-IT-1226-006 trên trang → tiền được chuyển — trạng thái PAID
- [PASS] Chat "Có request nào đang chờ tôi duyệt?" — Có 1 yêu cầu đang chờ bạn duyệt:  REQ-IT-1226-005 · cấp vốn dự án · 40.000.000 ₫ · Hoàng Minh Tuấn  Bạn có thể bấm thẻ b
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## CFO
- [PASS] Đăng nhập → dashboard
- [PASS] CFO: có yêu cầu chờ duyệt trên trang
- [PASS] CFO: duyệt REQ-IT-1226-003 trên trang → tiền được chuyển — trạng thái PAID
- [PASS] Chat "Tổng quan quỹ công ty" — Quỹ công ty hiện có 48.969.500.000 ₫ (tình trạng: HEALTHY).  Ví phòng ban: 230.000.000 ₫ Ví dự án: 580.500.000 ₫ Ví nhân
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

**Kết quả: ĐẠT** — 0 lỗi
Ảnh chụp: /tmp/ifms-e2e
