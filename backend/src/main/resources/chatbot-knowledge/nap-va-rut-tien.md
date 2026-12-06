# Nạp tiền và rút tiền ví cá nhân

## Nạp tiền vào ví cá nhân qua cổng thanh toán VNPay

Nạp tiền (deposit, nạp ví) là cách chuyển tiền từ tài khoản ngân hàng của bạn vào ví cá nhân trong
IFMS. Mọi vai trò đều có thể nạp tiền vào ví của chính mình. Cách làm: vào "Ví của tôi", chọn trang
"Nạp tiền qua VNPay", nhập số tiền muốn nạp (tối thiểu 10.000 ₫) rồi bấm "Tạo thanh toán". Hệ thống
tạo một **mã nạp tiền** (có nút sao chép để bạn lưu lại) và chuyển bạn sang cổng thanh toán VNPay để
thanh toán. Liên kết thanh toán chỉ có hiệu lực trong thời gian ngắn (mặc định khoảng 15 phút), quá
thời gian đó bạn cần tạo thanh toán mới. Nạp tiền không cần nhập mã PIN giao dịch.

## Trang kết quả thanh toán và khi nào ví được cộng tiền nạp

Sau khi thanh toán xong trên VNPay, bạn được đưa về trang kết quả của IFMS với thông báo "Thanh toán
thành công" hoặc "Thanh toán không thành công". Số dư ví được cộng khi hệ thống nhận được xác nhận
trực tiếp từ cổng thanh toán, không phải do trang kết quả, nên đôi khi số dư cập nhật chậm hơn một
chút so với lúc bạn thấy trang kết quả. Nếu giao dịch bị hủy hoặc thất bại, ví của bạn không bị trừ
tiền. Nếu trang báo "Không xác minh được giao dịch", hãy mở "Lịch sử nạp tiền" để kiểm tra trạng
thái thật của lần nạp đó.

## Lịch sử nạp tiền và các trạng thái nạp tiền

Trang "Lịch sử nạp tiền" liệt kê các lần nạp tiền qua VNPay, có thể lọc theo trạng thái và khoảng
ngày (từ ngày, đến ngày). Mỗi lần nạp tiền có một trong ba trạng thái:

- **Đang chờ**: đã tạo liên kết thanh toán nhưng hệ thống chưa nhận được xác nhận từ cổng thanh toán.
- **Thành công**: cổng thanh toán đã xác nhận, tiền đã được cộng vào số dư khả dụng của ví.
- **Thất bại**: thanh toán không thành công hoặc bị hủy, ví không thay đổi.

Hãy giữ lại mã nạp tiền để tra cứu khi cần hỗ trợ về một lần nạp tiền cụ thể.

## Rút tiền từ ví cá nhân về tài khoản ngân hàng

Rút tiền (withdraw, rút ví) chuyển tiền từ ví cá nhân IFMS về tài khoản ngân hàng của bạn. Trước khi
rút, bạn phải khai báo đủ thông tin ngân hàng trong Hồ sơ cá nhân, mục "Ngân hàng & Bảo mật": tên
ngân hàng, số tài khoản và họ tên chủ tài khoản — thiếu một trong ba, hệ thống sẽ từ chối lệnh rút.
Sau đó vào trang "Rút tiền", nhập số tiền (tối thiểu 10.000 ₫ và không vượt quá số dư khả dụng),
ghi chú nếu muốn, nhập mã PIN giao dịch 5 chữ số rồi bấm "Gửi yêu cầu rút tiền". Ngay khi gửi, số
tiền rút được tạm giữ (chuyển sang số dư bị khóa) cho đến khi lệnh rút được xử lý xong.

## Hạn mức rút tiền tự động theo vai trò

Mỗi vai trò có một hạn mức rút tiền tự động. Nếu số tiền rút không vượt hạn mức, lệnh rút được xử lý
tự động ngay sau khi bạn xác nhận bằng mã PIN. Nếu vượt hạn mức, lệnh rút ở trạng thái "Đang chờ" để
Kế toán xử lý thủ công. Hạn mức mặc định:

- Nhân viên: 5.000.000 ₫
- Trưởng nhóm: 20.000.000 ₫
- Quản lý: 50.000.000 ₫
- Kế toán: 100.000.000 ₫
- Giám đốc tài chính (CFO): 500.000.000 ₫
- Quản trị viên: 0 ₫ (luôn phải chờ duyệt)

Quản trị viên có thể thay đổi các hạn mức rút tiền này trong trang "Cấu hình hệ thống", nên con số
thực tế có thể khác giá trị mặc định ở trên.

## Trạng thái lệnh rút tiền và cách hủy lệnh rút

Lệnh rút tiền có mã riêng và đi qua các trạng thái hiển thị trong "Lịch sử yêu cầu rút tiền":

- **Đang chờ**: vừa tạo, đang chờ Kế toán xử lý (khi vượt hạn mức tự động).
- **Đang xử lý**: đang chuyển khoản sang ngân hàng.
- **Hoàn tất**: ngân hàng đã chuyển thành công, số dư ví bị trừ chính thức.
- **Thất bại**: ngân hàng báo lỗi, tiền tạm giữ được trả lại số dư khả dụng.
- **Từ chối**: Kế toán từ chối kèm lý do, tiền tạm giữ được trả lại.
- **Đã hủy**: bạn tự hủy, tiền tạm giữ được trả lại.

Bạn chỉ tự hủy được lệnh rút tiền khi nó còn ở trạng thái "Đang chờ".

## Kế toán xử lý lệnh rút tiền vượt hạn mức

Các lệnh rút tiền vượt hạn mức tự động được tập trung ở trang "Yêu cầu rút tiền" dành cho Kế toán
(Giám đốc tài chính cũng có quyền duyệt rút tiền). Người xử lý xem danh sách theo trạng thái, kiểm tra
người rút, số tiền, ngân hàng và số tài khoản nhận, rồi chọn thực hiện chuyển khoản hoặc từ chối.
Khi từ chối bắt buộc phải nhập lý do. Nếu ngân hàng báo lỗi trong lúc chuyển, lệnh rút chuyển sang
"Thất bại" và tiền được hoàn lại số dư khả dụng của người rút, không bị trừ hai lần. Người rút tiền
theo dõi kết quả ngay trong lịch sử rút tiền của mình.
