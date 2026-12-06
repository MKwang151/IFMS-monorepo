# Thẻ hành động & dự phòng — cấu hình `mock`

| Ca | Câu hỏi | Chế độ | Trả lời (rút gọn) | Thẻ / HTTP | DB sau | Đạt |
|---|---|---|---|---|---|---|
| A. Thẻ REJECT thực thi | Từ chối REQ-IT-1226-032 giúp tôi | RULE | Mình đã chuẩn bị thẻ từ chối cho **REQ-IT-1226-032** (4.400.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ (kèm lý do). | thẻ REJECT → /api/v1/team-leader/approvals/26/reject → HTTP 200 | status=REJECTED | ✓ |
| B. Sai vai trò dùng thẻ APPROVE | Duyệt REQ-IT-1226-024 (thẻ của TL, emp.it2 gọi) | RULE | Mình đã chuẩn bị thẻ duyệt cho **REQ-IT-1226-024** (3.000.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ. | thẻ APPROVE → HTTP 403 khi emp.it2 gọi | status=PENDING | ✓ |
| C. SoD tự duyệt | Duyệt REQ-IT-1226-022 (người tạo hỏi) | FIXED | Xin lỗi, vai trò của bạn không có quyền xem quyền duyệt yêu cầu. Nếu cần, bạn hãy liên hệ người phụ trách hoặc quản trị hệ thống nhé. | không thẻ=True; gọi thẳng endpoint → HTTP 403 | status=PENDING | ✓ |
| D. Số liệu đơn giản | Số dư ví của tôi là bao nhiêu? | AI | Số dư ví của bạn: **25.000.000 ₫** (khả dụng 25.000.000 ₫, đang khóa 0 ₫). Giao dịch gần đây: - +2.000.000 ₫ · TXN-163E91D8 - +2.000.000 ₫ · TXN-972BD |  | 25000000.00 | ✓ |

**4/4 ca đạt**
