# Ví điện tử và dòng tiền trong hệ thống

## Các loại ví

Mỗi đối tượng trong hệ thống (nhân viên, dự án, phòng ban, công ty) đều có một ví điện tử riêng để
theo dõi số dư:

- **Ví cá nhân**: số dư khả dụng của từng nhân viên, nhận tiền tạm ứng, tiền hoàn chi (chi phí
  nhân viên đã tự trả) và lương, có thể rút về tài khoản ngân hàng. Hoàn ứng (quyết toán tạm ứng)
  chỉ tất toán khoản đã tạm ứng, không chuyển thêm tiền vào ví.
- **Ví dự án**: số dư ngân sách khả dụng của từng dự án, nhận vốn từ ví phòng ban chủ quản, giảm
  dần khi có chi phí được duyệt chi trong dự án đó.
- **Ví phòng ban**: số dư quota khả dụng của phòng ban, nhận quota từ quỹ công ty, giảm khi cấp
  vốn cho các dự án trực thuộc.
- **Quỹ công ty**: số dư tiền vận hành thực tế của công ty, là nguồn gốc của mọi dòng tiền trong
  hệ thống.

## Số dư khả dụng và số dư bị khóa

Ví cá nhân có hai loại số dư:

- **Số dư khả dụng**: tiền có thể dùng ngay, ví dụ để rút về ngân hàng.
- **Số dư bị khóa (tạm giữ)**: phần tiền tạm thời bị giữ lại, ví dụ khi bạn vừa gửi một lệnh rút
  tiền đang chờ xử lý. Số tiền này chưa rời khỏi ví nhưng không dùng được cho việc khác.

Khi lệnh rút tiền hoàn tất, phần tạm giữ được trừ hẳn khỏi ví; nếu lệnh rút bị hủy, bị từ chối hoặc
thất bại, phần tạm giữ được trả lại số dư khả dụng. Khoản tạm ứng chưa quyết toán được theo dõi riêng ở
trang "Tạm ứng & quyết toán", không làm khóa số dư ví.

## Nạp tiền và rút tiền

Nhân viên có thể nạp tiền vào ví cá nhân qua cổng thanh toán, và rút tiền về tài khoản ngân hàng.
Mỗi vai trò có một hạn mức rút tiền tự động khác nhau — nếu số tiền rút nằm trong hạn mức, lệnh rút
được xử lý ngay; nếu vượt hạn mức, lệnh rút sẽ ở trạng thái chờ và cần Kế toán duyệt thủ công trước
khi tiền được chuyển đi. Mọi giao dịch rút tiền quan trọng đều yêu cầu nhập mã PIN giao dịch cá
nhân để xác nhận.

## Mã PIN giao dịch

Mỗi nhân viên có một mã PIN giao dịch riêng gồm 5 chữ số (khác với mật khẩu đăng nhập), được đặt ở
lần đăng nhập đầu tiên và dùng để xác nhận các thao tác nhạy cảm như rút tiền; Kế toán còn dùng PIN khi
giải ngân. Nạp tiền vào ví không cần PIN. Nếu nhập sai mã PIN quá số lần quy định (mặc định 5 lần),
chức năng PIN sẽ tạm thời bị khóa trong một khoảng thời gian để bảo vệ an toàn. Có thể đổi PIN trong
Hồ sơ cá nhân, mục "Ngân hàng & Bảo mật".

## Đối soát quỹ công ty

Kế toán và CFO định kỳ đối chiếu số dư quỹ công ty trong hệ thống với số dư thực tế trên sao kê
ngân hàng, để đảm bảo tiền trong hệ thống khớp với tiền thật trong tài khoản ngân hàng của công ty.
Nếu có chênh lệch, hệ thống sẽ hiển thị rõ để Kế toán kiểm tra lại.
