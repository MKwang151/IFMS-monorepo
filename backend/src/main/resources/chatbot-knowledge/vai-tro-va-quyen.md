# Vai trò và quyền hạn chi tiết

## Nhân viên (Employee)

Có thể: xem và cập nhật hồ sơ cá nhân, đặt/đổi mã PIN giao dịch, xem ví và lịch sử giao dịch cá
nhân, nạp/rút tiền trong hạn mức của mình, xem dự án đang hoạt động để tạo yêu cầu, tạo yêu cầu
tạm ứng/chi phí/hoàn ứng, xem trạng thái các yêu cầu mình đã gửi, xem phiếu lương của mình.

## Trưởng nhóm (Team Leader)

Có toàn bộ quyền của Nhân viên, cộng thêm: duyệt hoặc từ chối yêu cầu chi tiêu (Flow 1) của các
thành viên trong dự án mình phụ trách, quản lý danh mục chi tiêu và ngân sách từng giai đoạn
(phase) của dự án, thêm/xóa thành viên dự án, gửi yêu cầu xin cấp thêm vốn cho dự án (Flow 2).
Trưởng nhóm không được tự duyệt yêu cầu do chính mình gửi.

## Quản lý (Manager)

Có thêm quyền: xem toàn bộ yêu cầu và ngân sách của phòng ban mình quản lý, tạo dự án mới, chỉ
định Trưởng nhóm cho dự án, tạm dừng hoặc đóng dự án, duyệt hoặc từ chối yêu cầu cấp vốn dự án
(Flow 2) do Trưởng nhóm gửi, xem báo cáo dashboard của cả phòng ban, gửi yêu cầu xin cấp thêm
quota cho phòng ban (Flow 3).

## Kế toán (Accountant)

Có quyền: thực hiện giải ngân cho các yêu cầu Flow 1 đã được Trưởng nhóm duyệt, duyệt các lệnh rút
tiền lớn hoặc bị treo, xem số dư và lịch sử giao dịch của mọi loại ví trong hệ thống, quản lý kỳ
lương (tạo kỳ lương mới, nhập dữ liệu, kiểm tra), thực hiện chốt và chi lương hàng loạt, nạp tiền
vào quỹ công ty từ ngân hàng, xem và đối soát sổ cái.

## Giám đốc tài chính (CFO)

Có quyền: duyệt hoặc từ chối yêu cầu cấp quota cho phòng ban (Flow 3), xem toàn bộ yêu cầu trong
hệ thống, xem dashboard tổng quan dòng tiền và công nợ toàn công ty, xem và đối soát quỹ công ty.
CFO tập trung vào giám sát tài chính tầm công ty, không tham gia duyệt chi tiêu cấp dự án hay cấp
nhân viên.

## Quản trị viên (Admin)

Phụ trách phần vận hành hệ thống chứ không tham gia duyệt chi: tạo/khóa/mở khóa tài khoản người
dùng, đặt lại mật khẩu tạm, phân quyền vai trò, quản lý danh sách phòng ban và trưởng phòng, cấu hình
tham số hệ thống (hạn mức rút tiền, số lần nhập sai PIN, chế độ bảo trì...), xem nhật ký hệ thống
(audit log). Quản trị viên không xem được quỹ công ty, không duyệt hay giải ngân yêu cầu, và hạn mức
rút tiền tự động mặc định bằng 0 nên mọi lệnh rút tiền của Quản trị viên đều chờ Kế toán xử lý.
