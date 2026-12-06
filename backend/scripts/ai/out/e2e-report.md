# E2E trình duyệt — 2026-12-06T16:18:36.289Z
FE http://localhost:3000 · API http://localhost:8080/api/v1 · Chrome /usr/bin/google-chrome · qua proxy
Chuẩn bị: giai đoạn ACTIVE #3, tạm ứng chờ giải ngân REQ-IT-1226-062

## Nhân viên
- [PASS] Đăng nhập → dashboard
- [PASS] Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI)
- [PASS] Số tiền được điền từ hoá đơn (mock 1.250.000 / tổng thật trên ảnh 1.026.000) — ô số tiền = "1.026.000"
- [PASS] Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết — http://localhost:3000/requests/33
- [PASS] Chi tiết request hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Widget Trợ lý IFMS có câu gợi ý theo vai trò
- [PASS] Hỏi số dư → trả lời có số tiền — Số dư ví của bạn: 27.000.000 ₫ (khả dụng 27.000.000 ₫, đang khóa 0 ₫).  Giao dịch gần đây:  +1.000.000 ₫ · TXN-F1E55313 
- [PASS] Hỏi quy trình → có trích nguồn tài liệu — Theo tài liệu IFMS: Khi nhân viên xin tạm ứng một khoản tiền để chi cho công việc (ví dụ đi công tác), khoản tiền đó đượ
- [PASS] Soạn nháp → có thẻ hành động
- [PASS] Thẻ nháp mở form điền sẵn (banner + số tiền 2.000.000) — ô số tiền = "2.000.000"
- [PASS] Lịch sử hội thoại hiển thị — 30 hội thoại
- [PASS] Xóa một hội thoại — tổng 44 → 43

## Trưởng nhóm
- [PASS] Đăng nhập → dashboard
- [PASS] Màn duyệt hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chat 'Duyệt REQ…' → thẻ Duyệt — REQ-IT-1226-063: Mình đã chuẩn bị thẻ duyệt cho REQ-IT-1226-063 (1.026.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ.  Duyệt REQ-IT-1226-063  REQ-IT-122
- [PASS] Bấm xác nhận trên thẻ → gọi endpoint duyệt thành công
- [PASS] Trạng thái request trong DB đổi sau khi duyệt bằng thẻ — APPROVED_BY_TEAM_LEADER

## Kế toán
- [PASS] Đăng nhập → dashboard
- [PASS] Màn giải ngân hiển thị panel IFMS AI kiểm tra chứng từ
- [PASS] Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN
- [PASS] Nhập PIN trong thẻ → giải ngân thành công
- [PASS] PIN không xuất hiện trong lịch sử chat/DB hội thoại

## MANAGER
- [PASS] Đăng nhập → dashboard
- [PASS] Chat "Có request nào đang chờ tôi duyệt?" — Có 2 yêu cầu đang chờ bạn duyệt:  REQ-IT-1226-006 · cấp vốn dự án · 20.000.000 ₫ · Hoàng Minh Tuấn REQ-IT-1226-005 · cấp
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## CFO
- [PASS] Đăng nhập → dashboard
- [PASS] Chat "Tổng quan quỹ công ty" — Quỹ công ty hiện có 49.019.500.000 ₫ (tình trạng: HEALTHY).  Ví phòng ban: 200.000.000 ₫ Ví dự án: 556.500.000 ₫ Ví nhân
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## ADMIN
- [PASS] Đăng nhập → dashboard
- [PASS] Chat "Có bao nhiêu người dùng bị khóa?" — Tìm thấy 1 tài khoản trạng thái LOCKED:  Phạm Văn Đức · emp.sales1@ifms.vn · EMPLOYEE · Phòng Kinh Doanh · LOCKED
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## Console / network
- [PASS] Không có tên engine/nhà cung cấp trong console, lỗi trang, response API; PIN không gửi vào chatbot

**Kết quả: ĐẠT** — 0 lỗi
Ảnh chụp: /tmp/claude-0/s/056130942383/scratchpad/e2e
