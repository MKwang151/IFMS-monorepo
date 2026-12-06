# Quỹ công ty, quota phòng ban và cấp vốn dự án

## Quỹ công ty là gì và ai quản lý quỹ công ty

Quỹ công ty (còn gọi là quỹ hệ thống) là nơi giữ tiền vận hành thực tế của công ty trong IFMS và là
điểm xuất phát của mọi dòng tiền: quỹ công ty cấp quota cho phòng ban, phòng ban cấp vốn cho dự án,
dự án chi cho nhân viên qua quy trình duyệt chi. Quỹ công ty cũng là nguồn chi lương. Chỉ **Kế toán**
và **Giám đốc tài chính (CFO)** được xem và thao tác với quỹ công ty tại trang "Quỹ hệ thống".
Quản trị viên (Admin) không có quyền truy cập quỹ công ty vì không tham gia nghiệp vụ tài chính.

## Nạp tiền vào quỹ công ty từ ngân hàng

Khi công ty có tiền thật chuyển vào tài khoản ngân hàng vận hành, Kế toán hoặc CFO ghi nhận khoản
tiền đó vào IFMS bằng chức năng "Nạp tiền từ ngân hàng" trên trang "Quỹ hệ thống": nhập số tiền, mô
tả giao dịch rồi bấm "Xác nhận nạp". Thao tác này làm tăng số dư quỹ công ty ngay lập tức và được ghi
sổ đầy đủ. Đây là cách duy nhất để đưa tiền mới vào quỹ công ty; còn việc chia tiền cho phòng ban, dự
án chỉ là chuyển nội bộ và không làm thay đổi tổng tiền của công ty.

## Cấp quota cho phòng ban (Flow 3) — Quản lý xin, CFO duyệt

Khi ví phòng ban sắp cạn, Quản lý phòng ban tạo yêu cầu "Xin cấp vốn phòng ban" (cấp quota phòng
ban, cấp ngân sách phòng ban) từ trang tổng quan dành cho Quản lý. Yêu cầu được gửi tới Giám đốc tài
chính (CFO). CFO có thể duyệt toàn bộ số tiền, duyệt một phần thấp hơn số xin, hoặc từ chối kèm lý
do (ít nhất 10 ký tự). Ngay khi CFO duyệt, hệ thống tự động chuyển tiền từ quỹ công ty sang ví phòng
ban, không cần bước giải ngân thủ công. Quản lý nhận thông báo kết quả duyệt hoặc từ chối.

## Cấp vốn cho dự án (Flow 2) — Trưởng nhóm xin, Quản lý duyệt

Khi ngân sách khả dụng của dự án sắp hết, Trưởng nhóm tạo yêu cầu xin cấp vốn dự án (cấp thêm ngân
sách dự án) ngay tại màn hình chi tiết của dự án mình phụ trách. Quản lý phòng ban chủ quản duyệt
toàn bộ, duyệt một phần, hoặc từ chối kèm lý do. Khi duyệt, hệ thống kiểm tra lại: dự án phải đang
hoạt động (không tạm dừng, không đóng) và tổng vốn đã cấp cho dự án không được vượt ngân sách kế
hoạch. Nếu hợp lệ, tiền được chuyển ngay từ ví phòng ban sang ví dự án; nếu không, yêu cầu bị chặn
dù Quản lý đã bấm duyệt.

## Phân bổ ngân sách giai đoạn và danh mục trong dự án

Tiền trong ví dự án được Trưởng nhóm chia tiếp cho từng giai đoạn (phase) và từng danh mục chi tiêu
(hạng mục chi phí) của giai đoạn đó, ví dụ đi lại, ăn uống, thiết bị. Trưởng nhóm quản lý danh sách
giai đoạn, danh mục và mức ngân sách của từng danh mục. Khi nhân viên tạo yêu cầu chi, số tiền phải
nằm trong ngân sách còn lại của danh mục ở giai đoạn đang chọn. Phần đã giữ cho các yêu cầu khác và
các khoản tạm ứng chưa quyết toán vẫn chiếm ngân sách cho tới khi được xử lý xong, nên ngân sách
"còn lại" có thể thấp hơn bạn nghĩ.

## Đối soát quỹ công ty với sao kê ngân hàng

Đối soát (reconciliation) là việc so khớp số dư quỹ công ty trong IFMS với số dư thật trên sao kê
ngân hàng. Trên trang "Quỹ hệ thống", Kế toán hoặc CFO chọn "Cập nhật số dư ngân hàng", nhập thời
điểm chốt sao kê, mã hoặc tài liệu sao kê và số dư ngân hàng thực tế; hệ thống tự tính chênh lệch.
Báo cáo đối soát cho biết tiền công ty đang nằm ở đâu (quỹ công ty, ví phòng ban, ví dự án), có kiểm
tra toàn vẹn hệ thống (khớp hay lệch) và chênh lệch với sao kê. Trang "Đối soát ngân hàng" giúp xác
nhận đúng tài khoản tiền vận hành trước khi cập nhật.

## Tình trạng sức khỏe quỹ công ty

Trên trang tổng quan của CFO, quỹ công ty được xếp một trong ba mức tình trạng dựa trên số dư hiện
tại: **khỏe mạnh**, **thấp** hoặc **nguy cấp**. Ngưỡng mặc định: từ 500.000.000 ₫ trở lên là khỏe
mạnh; từ 100.000.000 ₫ đến dưới 500.000.000 ₫ là thấp; dưới 100.000.000 ₫ là nguy cấp. Các ngưỡng này
nằm trong cấu hình hệ thống nên có thể được điều chỉnh. CFO và Kế toán cũng có thể hỏi Trợ lý IFMS
"Tổng quan quỹ công ty" để xem nhanh số dư quỹ, tình trạng sức khỏe quỹ và số tiền đang nằm ở ví
phòng ban, ví dự án, ví nhân viên.
