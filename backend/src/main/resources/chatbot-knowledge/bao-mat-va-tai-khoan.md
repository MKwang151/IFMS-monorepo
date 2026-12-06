# Bảo mật tài khoản, mật khẩu, mã PIN và thông báo

## Đăng nhập lần đầu: đặt mật khẩu mới và mã PIN giao dịch

Khi Quản trị viên tạo tài khoản, bạn nhận email chào mừng kèm mật khẩu tạm. Ở lần đăng nhập đầu tiên
bằng mật khẩu tạm, hệ thống chuyển bạn sang màn hình "Thiết lập tài khoản" (thiết lập lần đầu). Bạn
phải đặt **mật khẩu mới** (tối thiểu 8 ký tự, nhập lại để xác nhận) và **mã PIN giao dịch** (5 chữ
số, nhập lại để xác nhận), rồi bấm "Hoàn tất thiết lập". Phiên thiết lập chỉ có hiệu lực trong thời
gian ngắn; nếu báo hết hạn, hãy đăng nhập lại. Bước này áp dụng cho mọi vai trò nghiệp vụ, trừ Quản
trị viên. Sau khi Quản trị viên đặt lại mật khẩu cho bạn, bạn cũng phải làm lại bước thiết lập này.

## Quy tắc mã PIN giao dịch

Mã PIN giao dịch là mật mã riêng gồm đúng **5 chữ số**, khác với mật khẩu đăng nhập, dùng để xác nhận
các thao tác liên quan đến tiền: rút tiền về ngân hàng, và với Kế toán là giải ngân, xác nhận chứng
từ, thanh toán hoàn chi. PIN không được quá dễ đoán: hệ thống từ chối dãy số liên tiếp (ví dụ 12345)
hoặc các chữ số lặp lại (ví dụ 11111). Khi đổi PIN, PIN mới phải khác PIN hiện tại. Mã PIN chỉ nhập
vào ô PIN trên đúng màn hình nghiệp vụ hoặc trên thẻ xác nhận; không bao giờ gửi mã PIN qua khung
chat của Trợ lý IFMS, email hay tin nhắn cho bất kỳ ai.

## Nhập sai mã PIN và bị khóa PIN

Mỗi lần nhập sai mã PIN, hệ thống báo số lần thử còn lại. Nếu nhập sai liên tiếp quá số lần cho phép
(tham số "số lần nhập sai PIN tối đa", mặc định 5 lần), chức năng PIN bị **tạm khóa** trong thời gian
do Quản trị viên cấu hình (mặc định 30 phút); trong lúc bị khóa bạn
không thực hiện được các thao tác cần PIN như rút tiền hay giải ngân, kể cả khi nhập đúng. Hết thời
gian khóa, bạn có thể thử lại. Nhập đúng PIN sẽ đặt lại bộ đếm số lần sai. Nếu PIN đang bị khóa, hãy
chờ hết thời gian khóa rồi nhập lại thật cẩn thận; trên màn hình luôn báo số lần thử còn lại.

## Đổi mã PIN và quên mã PIN giao dịch

Để đổi mã PIN, vào Hồ sơ cá nhân, thẻ "Ngân hàng & Bảo mật", phần "Bảo mật": nhập PIN hiện tại, PIN
mới và xác nhận PIN mới rồi bấm "Cập nhật PIN". Việc đổi PIN luôn cần PIN hiện tại; nhập sai PIN hiện tại cũng bị tính vào số lần nhập sai. Nếu đã quên hẳn mã
PIN, bạn không thể tự đặt lại trong hệ thống. Hãy liên hệ Quản trị viên để được đặt lại mật khẩu tạm
(gửi qua email); ở lần đăng nhập tiếp theo, bạn sẽ được yêu cầu đặt lại cả mật khẩu mới và mã PIN
giao dịch mới. Trong lúc PIN đang bị tạm khóa vì nhập sai nhiều lần, bạn cũng không đổi được PIN.

## Quên mật khẩu đăng nhập và đặt lại bằng mã OTP

Ở màn hình đăng nhập, chọn "Quên mật khẩu". Nhập email đã đăng ký, mật khẩu mới (tối thiểu 8 ký tự) và
xác nhận mật khẩu mới, rồi bấm "Gửi mã OTP". Nếu email có trong hệ thống, một mã OTP gồm 6 chữ số được gửi
tới email đó (vì lý do bảo mật, màn hình luôn báo đã gửi, kể cả khi email không tồn tại). Nhập mã và bấm
"Xác nhận đặt lại mật khẩu". Mã OTP có hiệu lực 5 phút, chỉ dùng được một lần và bị hủy sau 5 lần nhập sai;
nếu báo "Mã OTP không hợp lệ hoặc đã hết hạn", hãy làm lại để nhận mã mới. Sau khi đặt lại mật khẩu, mọi phiên
đăng nhập cũ trên các thiết bị khác đều bị đăng xuất. Nếu không tự đặt lại được, hãy nhờ Quản trị
viên đặt lại mật khẩu tạm.

## Phiên đăng nhập và chỉ một phiên tại một thời điểm

IFMS chỉ cho phép mỗi tài khoản có **một phiên đăng nhập** hoạt động tại một thời điểm. Khi bạn đăng
nhập trên một thiết bị hoặc trình duyệt mới, phiên cũ ở nơi khác sẽ tự động hết hiệu lực và bị đăng
xuất. Phiên đăng nhập được gia hạn tự động trong lúc bạn sử dụng; sau một thời gian dài không dùng
(mặc định 7 ngày, Quản trị viên chỉnh được trong cấu hình hệ thống) bạn cần đăng nhập lại. Đổi mật khẩu
(mật khẩu mới tối thiểu 8 ký tự) hoặc được đặt lại mật khẩu làm các phiên ở thiết bị khác hết hiệu lực; khi
tự đổi mật khẩu, phiên hiện tại của bạn vẫn tiếp tục. Tài khoản bị Quản trị viên khóa sẽ không đăng nhập được cho tới khi được mở khóa.

## Thông báo trong hệ thống

Mục "Thông báo" gom các cập nhật liên quan đến bạn: yêu cầu được gửi, được duyệt, bị từ chối hoặc đã
được chi tiền; yêu cầu cấp vốn dự án hay cấp quota phòng ban được duyệt hoặc từ chối; lương đã được
chi; cảnh báo bảo mật và thông báo hệ thống. Thông báo mới hiện ra theo thời gian thực, không cần tải
lại trang; nếu bạn đang ngoại tuyến, thông báo vẫn được lưu và hiển thị khi bạn quay lại. Bạn có thể
lọc thông báo chưa đọc, đánh dấu từng thông báo hoặc "Đánh dấu tất cả đã đọc". Thông báo đã đọc được
hệ thống dọn dẹp định kỳ. Trợ lý IFMS cũng trả lời được câu hỏi "Tôi có thông báo nào chưa đọc?".

## Hồ sơ cá nhân và thông tin ngân hàng

Trang "Hồ sơ cá nhân" có hai thẻ. Thẻ "Thông tin cá nhân" để cập nhật họ tên, số điện thoại, ngày
sinh, địa chỉ và ảnh đại diện (ảnh nhỏ hơn 5 MB); mã nhân viên, vai trò và phòng ban chỉ hiển thị để
xem. Thẻ "Ngân hàng & Bảo mật" gồm thông tin ngân hàng (ngân hàng, số tài khoản, chủ tài khoản) — đây
là tài khoản nhận tiền khi bạn rút tiền từ ví — và phần đổi mã PIN giao dịch. Hãy khai báo thông tin
ngân hàng chính xác trước khi rút tiền, vì hệ thống chuyển tiền theo đúng thông tin đã lưu và sẽ từ
chối lệnh rút nếu thiếu thông tin ngân hàng.
