# Bảng lương và phiếu lương

## Kỳ lương

Mỗi tháng, Kế toán tạo một kỳ lương mới, nhập hoặc nhập khẩu (từ file Excel) dữ liệu lương của
từng nhân viên, kiểm tra lại số liệu, rồi chốt và chi lương hàng loạt cho toàn bộ nhân viên trong
kỳ đó. Sau khi chi lương, mỗi nhân viên có một phiếu lương (payslip) riêng ghi rõ lương gộp, các
khoản khấu trừ, và lương thực nhận.

## Quy trình chạy bảng lương (dành cho Kế toán)

Các bước chạy bảng lương hằng tháng trên trang "Quản lý bảng lương":
1. **Tạo kỳ lương** cho tháng cần chi — kỳ mới ở trạng thái Nháp (DRAFT).
2. **Nhập dữ liệu lương**: tải mẫu Excel, điền lương của từng nhân viên rồi nhập khẩu (import); nếu kỳ
   đã có dữ liệu, hệ thống hỏi xác nhận trước khi ghi đè. Có thể sửa tay từng dòng phiếu lương.
3. **Cấn trừ tạm ứng tự động** (auto-netting): hệ thống tính phần lương dùng để trừ nợ tạm ứng chưa
   hoàn ứng của từng nhân viên.
4. **Kiểm tra lại số liệu** lương gộp, khấu trừ, thực nhận.
5. **Chạy chi lương**: hệ thống chuyển tiền lương thực nhận từ quỹ công ty vào ví từng nhân viên,
   ghi sổ cái, tạo phiếu lương và gửi thông báo; kỳ lương chuyển sang Đã hoàn thành (COMPLETED).

## Cấn trừ nợ tạm ứng khi chi lương

Nếu một nhân viên đang có khoản tạm ứng chưa hoàn ứng xong tại thời điểm chi lương, hệ thống có
thể tự động trừ một phần lương để cấn trừ khoản nợ đó trước khi chuyển phần còn lại vào ví nhân
viên. Nhờ vậy công ty không cần nhắc hoàn ứng thủ công cho từng người — khoản nợ tạm ứng sẽ tự
giảm dần qua các kỳ lương.

## Xem phiếu lương

Nhân viên vào mục "Bảng lương" để xem danh sách các kỳ lương đã nhận và tải phiếu lương chi tiết
của từng kỳ (dạng PDF) để lưu trữ hoặc đối chiếu. Khi lương được chi, tiền lương được chuyển vào ví
cá nhân và bạn nhận thông báo lương đã được chi. Mỗi người chỉ xem được phiếu lương của chính mình.
Bạn cũng có thể hỏi Trợ lý IFMS "Phiếu lương của tôi" để xem nhanh các phiếu lương gần đây.

## Nhập khẩu dữ liệu lương bằng Excel

Kế toán có thể tải mẫu file Excel, điền thông tin lương của nhiều nhân viên cùng lúc, rồi nhập lại
vào hệ thống thay vì nhập tay từng người. Hệ thống sẽ kiểm tra dữ liệu trước khi chấp nhận — ví dụ
báo lỗi nếu mã nhân viên trong file không tồn tại trong hệ thống, để Kế toán sửa lại trước khi
chốt lương.
