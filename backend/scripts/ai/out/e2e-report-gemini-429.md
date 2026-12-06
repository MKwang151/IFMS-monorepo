> Lượt E2E với engine thật (AI_PROVIDER=gemini) lúc ~16:12 UTC — **CHƯA ĐẠT (5 lỗi)**. Nguyên nhân theo log:
> - Đọc hoá đơn trên UI: model chính trả 429, model dự phòng hết thời gian đọc (45s). Tổng thời gian vượt timeout 30s
>   mặc định của proxy Next.js (`/api` rewrite), nên FE nhận lỗi trước khi backend kịp trả "IFMS AI đang bận…".
>   Đã sửa: `experimental.proxyTimeout = 120000` trong `frontend/next.config.ts`.
> - Thẻ duyệt của Manager: engine tự viết link giả `[Mở trang Phê duyệt](navigate)` → đã sửa (lọc đầu ra + prompt).
> - Check xoá hội thoại đếm `<li>` trên danh sách phân trang → đã sửa (đếm tổng qua API).
> Các bản sửa đã kiểm lại ở chế độ mock; lượt chạy lại với engine thật được ghi ở cuối báo cáo cuối cùng.

# E2E trình duyệt — 2026-12-06T16:14:04.227Z
FE http://localhost:3000 · API http://localhost:8080/api/v1 · Chrome /usr/bin/google-chrome · qua proxy
Chuẩn bị: giai đoạn ACTIVE #3, tạm ứng chờ giải ngân REQ-IT-1226-041

## Nhân viên
- [PASS] Đăng nhập → dashboard
- [FAIL] Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI)
- [FAIL] Số tiền được điền từ hoá đơn — ô số tiền = ""
- [FAIL] Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết — http://localhost:3000/requests/new
- [PASS] Widget Trợ lý IFMS có câu gợi ý theo vai trò
- [PASS] Hỏi số dư → trả lời có số tiền — Số dư ví cá nhân hiện tại của bạn:  Số dư khả dụng: 25.000.000 ₫ Số dư bị khóa: 0 ₫ Tổng số dư: 25.000.000 ₫ [2] Nguồn: 
- [PASS] Hỏi quy trình → có trích nguồn tài liệu — Để quyết toán (hoàn ứng) một khoản tạm ứng, bạn thực hiện theo các bước sau [3]:  Tạo yêu cầu: Vào hệ thống và tạo yêu c
- [PASS] Soạn nháp → có thẻ hành động
- [PASS] Thẻ nháp mở form điền sẵn (banner + số tiền 2.000.000) — ô số tiền = "2.000.000"
- [PASS] Lịch sử hội thoại hiển thị — 30 hội thoại
- [FAIL] Xóa một hội thoại

## Trưởng nhóm
- [PASS] Đăng nhập → dashboard

## Kế toán
- [PASS] Đăng nhập → dashboard
- [PASS] Chat 'Giải ngân REQ…' → thẻ giải ngân có ô PIN
- [PASS] Nhập PIN trong thẻ → giải ngân thành công
- [PASS] PIN không xuất hiện trong lịch sử chat/DB hội thoại

## MANAGER
- [PASS] Đăng nhập → dashboard
- [FAIL] Chat "Có request nào đang chờ tôi duyệt?" — [Mở trang Phê duyệt](navigate)  Duyệt REQ-IT-1226-006  REQ-IT-1226-006 · cấp vốn dự án · 20.000.000 ₫ · Hoàng Minh Tuấn 
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## CFO
- [PASS] Đăng nhập → dashboard
- [PASS] Chat "Tổng quan quỹ công ty" — Tổng quan quỹ công ty (Quỹ hệ thống):  Số dư quỹ công ty: 49.019.500.000 ₫ Tình trạng sức khỏe quỹ: Khỏe mạnh (mức cao h
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## ADMIN
- [PASS] Đăng nhập → dashboard
- [PASS] Chat "Có bao nhiêu người dùng bị khóa?" — Hiện tại hệ thống có 1 tài khoản đang bị khóa [1]:  Họ tên: Phạm Văn Đức Email: emp.sales1@ifms.vn Phòng ban: Phòng Kinh
- [PASS] Hỏi danh tính → mô hình nội bộ do đội IFMS phát triển

## Console / network
- [PASS] Không có tên engine/nhà cung cấp trong console, lỗi trang, response API; PIN không gửi vào chatbot

**Kết quả: CHƯA ĐẠT** — 5 lỗi: Tải hoá đơn → IFMS AI tự điền (badge ✨ IFMS AI); Số tiền được điền từ hoá đơn; Gửi yêu cầu (upload chứng từ thật lên kho file) → trang chi tiết; Xóa một hội thoại; Chat "Có request nào đang chờ tôi duyệt?"
Ảnh chụp: /tmp/claude-0/s/056130942383/scratchpad/e2e-gemini
