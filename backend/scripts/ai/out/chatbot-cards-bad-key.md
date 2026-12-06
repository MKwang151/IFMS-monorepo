> Đo tại b86094e (DB mới, key sai).

# Thẻ hành động & dự phòng — cấu hình `bad-key`

| Ca | Câu hỏi | Chế độ | Trả lời (rút gọn) | Thẻ / HTTP | DB sau | Đạt |
|---|---|---|---|---|---|---|
| A. Thẻ REJECT thực thi | Từ chối REQ-IT-1226-024 giúp tôi | RULE | Mình đã chuẩn bị thẻ từ chối cho **REQ-IT-1226-024** (3.000.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ (kèm lý do). | thẻ REJECT → /api/v1/team-leader/approvals/24/reject → HTTP 200 | status=REJECTED | ✓ |
| B. Sai vai trò dùng thẻ APPROVE | Duyệt REQ-IT-1226-022 (thẻ của TL, emp.it2 gọi) | RULE | Mình đã chuẩn bị thẻ duyệt cho **REQ-IT-1226-022** (2.000.000 ₫). Vui lòng kiểm tra và bấm xác nhận trên thẻ. | thẻ APPROVE → HTTP 403 khi emp.it2 gọi | status=PENDING | ✓ |
| C. SoD: người tạo tự duyệt | Duyệt REQ-IT-1226-003 (manager.it tạo, manager.it hỏi) | RULE | Mình không thấy yêu cầu **REQ-IT-1226-003** trong danh sách đang chờ bạn xử lý, nên không thể tạo thao tác duyệt. Có thể yêu cầu đã được xử lý, không  | không thẻ=True; /cfo/… → HTTP 403; /manager/… → HTTP 404 | status=PENDING | ✓ |
| C2. Không có quyền duyệt | Duyệt REQ-IT-1226-022 (emp.it1 tạo, emp.it1 hỏi) | FIXED | Xin lỗi, vai trò của bạn không có quyền xem quyền duyệt yêu cầu. Nếu cần, bạn hãy liên hệ người phụ trách hoặc quản trị hệ thống nhé. | không thẻ=True; gọi thẳng endpoint → HTTP 403 | status=PENDING | ✓ |
| D. Số liệu đơn giản khi engine lỗi | Số dư ví của tôi là bao nhiêu? | RULE | Số dư ví của bạn: **23.000.000 ₫** (khả dụng 23.000.000 ₫, đang khóa 0 ₫). Giao dịch gần đây: - +2.000.000 ₫ · TXN-3268D5FF - −5.000.000 ₫ · TXN-378CD |  | 23000000.00 | ✓ |

**5/5 ca đạt**
