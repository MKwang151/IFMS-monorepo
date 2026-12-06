# Quản trị hệ thống dành cho Quản trị viên (Admin)

## Vai trò của Quản trị viên trong IFMS

Quản trị viên (Admin) phụ trách phần vận hành hệ thống: quản lý tài khoản người dùng, phân vai trò,
quản lý phòng ban, cấu hình tham số hệ thống và xem nhật ký kiểm toán (audit log). Quản trị viên
**không** tham gia nghiệp vụ tài chính: không duyệt yêu cầu chi, không giải ngân, không xem hay thao
tác quỹ công ty. Quản trị viên vẫn có ví cá nhân như mọi người, nhưng hạn mức rút tiền tự động mặc
định của Quản trị viên là 0, nghĩa là mọi lệnh rút tiền đều phải chờ Kế toán xử lý. Khác với các vai
trò nghiệp vụ, tài khoản Quản trị viên không phải qua bước thiết lập lần đầu khi đăng nhập.

## Tạo tài khoản người dùng mới

Trong trang "Quản lý nhân sự" (danh sách người dùng), Quản trị viên tạo tài khoản mới bằng cách nhập
họ tên, email, chọn vai trò và phòng ban. Nhân viên và Trưởng nhóm bắt buộc phải được gán phòng ban.
Email không được trùng với tài khoản đã có. Sau khi tạo, hệ thống tự cấp mã nhân viên và gửi email
chào mừng (email onboarding) chứa thông tin tài khoản và mật khẩu tạm. Ở lần đăng nhập đầu tiên,
người dùng phải đổi mật khẩu và đặt mã PIN giao dịch. Quản trị viên cũng có thể nhập danh sách nhân
sự hàng loạt từ file Excel bằng nút "Nhập nhân sự".

## Khóa, mở khóa và đặt lại mật khẩu tài khoản người dùng

Trong danh sách người dùng hoặc trang chi tiết người dùng, Quản trị viên có thể **khóa tài khoản**
(người bị khóa không đăng nhập được nữa) và **mở khóa** để cho phép đăng nhập trở lại. Danh sách lọc
được theo trạng thái: đang hoạt động, đã khóa, chờ kích hoạt. Khi người dùng quên mật khẩu hoặc quên
mã PIN, Quản trị viên dùng chức năng đặt lại mật khẩu: hệ thống tạo mật khẩu tạm và gửi qua email;
lần đăng nhập kế tiếp người dùng phải đặt lại mật khẩu mới và mã PIN mới. Trang chi tiết còn cho
thấy thông tin ví, đã có PIN chưa, số lần nhập sai PIN và PIN đang bị khóa đến khi nào.

## Quản lý phòng ban

Trang "Quản lý phòng ban" cho phép Quản trị viên tạo phòng ban mới (tên, mã phòng ban), chỉ định
trưởng phòng (Quản lý) và chỉnh sửa thông tin phòng ban. Khi tạo phòng mới, người được chọn làm
trưởng phòng phải có vai trò Quản lý và chưa thuộc phòng ban nào. Mỗi phòng ban có quota ngân sách
dùng làm giới hạn ngân sách cho các dự án thuộc phòng ban đó; quota không được là số âm. Trang hiển
thị số nhân sự, quota đã dùng và số khả dụng của từng phòng ban, có ô tìm kiếm theo mã, tên phòng ban
hoặc trưởng phòng, và hỗ trợ nhập danh sách phòng ban từ Excel.

## Vai trò hệ thống và ma trận quyền

IFMS có 6 vai trò: Nhân viên, Trưởng nhóm, Quản lý, Kế toán, Giám đốc tài chính (CFO) và Quản trị
viên. Trang "Vai trò hệ thống" hiển thị ma trận quyền mặc định theo nhóm chức năng, dấu tích cho biết
vai trò nào đang được cấp quyền tương ứng. Quyền của mỗi người được xác định theo vai trò được gán
cho tài khoản; Quản trị viên đổi vai trò của người dùng trong phần sửa thông tin người dùng. Khi
người dùng hỏi vì sao không thấy một chức năng, nguyên nhân thường là vai trò hiện tại không có quyền
đó, và hệ thống luôn kiểm tra quyền ở phía máy chủ chứ không chỉ ẩn nút trên giao diện.

## Cấu hình hệ thống (system config)

Trang "Cấu hình hệ thống" cho phép Quản trị viên xem và sửa các tham số vận hành, chia theo nhóm
Bảo mật và Vận hành. Danh sách tham số hiển thị trên trang gồm: số lần nhập sai PIN tối đa, thời gian
khóa PIN, chế độ bảo trì, dung lượng và số tệp đính kèm tối đa, thời hạn phiên đăng nhập, thời gian
lưu thông báo, hạn mức rút tiền tự động của từng vai trò và ngưỡng sức khỏe quỹ công ty.

Các thay đổi về số lần nhập sai PIN tối đa, thời gian khóa PIN, hạn mức rút tiền tự động, ngưỡng sức khỏe
quỹ công ty và chế độ bảo trì được áp dụng ngay cho các thao tác tiếp theo mà không cần khởi động lại hệ
thống. Hệ thống kiểm tra giá trị nhập vào (ví dụ phải là số dương) trước khi lưu. Khi bật chế độ bảo trì,
mọi người dùng khác bị chặn thao tác và thấy thông báo "Hệ thống đang trong chế độ bảo trì"; riêng Quản
trị viên vẫn đăng nhập và thao tác được (để tắt chế độ bảo trì), và cổng thanh toán vẫn gửi được kết quả
nạp tiền về hệ thống.

Các tham số sau cũng có hiệu lực thật: dung lượng và số tệp đính kèm tối đa được kiểm tra khi tạo hoặc
sửa yêu cầu chi tiêu; thời hạn phiên đăng nhập (số ngày của refresh token) quyết định sau bao lâu người dùng
phải đăng nhập lại; thời gian lưu thông báo quyết định sau bao nhiêu ngày thông báo đã đọc được dọn đi; tham
số cấn trừ tạm ứng vào lương, nếu tắt, thì kỳ lương không tự trừ khoản tạm ứng chưa hoàn. Đơn vị tiền tệ mặc
định là VND và chỉ để xem, không sửa được.

## Nhật ký kiểm toán (audit log)

Trang "Nhật ký kiểm toán" ghi lại các thay đổi dữ liệu quan trọng trong hệ thống để phục vụ kiểm
soát nội bộ và truy vết: ai thực hiện, lúc nào, trên đối tượng nào, hành động gì (tạo, cập nhật,
khóa tài khoản, gán vai trò, cập nhật cấu hình, cấp quỹ phòng ban, cấp quỹ dự án, cập nhật yêu cầu,
xuất dữ liệu...). Quản trị viên lọc theo bộ lọc truy vết, rồi bấm vào một bản ghi để xem chi tiết
giá trị trước và sau thay đổi cùng các trường đã thay đổi. Nhật ký kiểm toán chỉ được ghi thêm,
không sửa hay xóa được, nên luôn giữ đúng lịch sử thao tác.
