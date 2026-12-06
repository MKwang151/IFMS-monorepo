# Trợ lý IFMS (IFMS AI)

## Trợ lý IFMS là gì

Trợ lý IFMS (còn gọi là IFMS AI, trợ lý ảo, chatbot) là trợ lý hỏi đáp có sẵn trên mọi trang của
IFMS: bấm biểu tượng "Mở Trợ lý IFMS" ở góc màn hình để mở khung chat. Trợ lý IFMS là mô hình nội bộ
do đội IFMS phát triển. Trợ lý làm được hai việc chính: giải thích quy trình và cách dùng hệ thống
dựa trên tài liệu hướng dẫn nội bộ, và tra cứu dữ liệu thật của chính bạn (ví, yêu cầu, tạm ứng,
phiếu lương, hàng chờ duyệt...). Trợ lý trả lời bằng ngôn ngữ bạn dùng để hỏi, tiếng Việt hoặc tiếng
Anh, và hiểu hội thoại nhiều lượt, ví dụ hỏi tiếp "còn cái kia thì sao?". Mỗi vai trò có sẵn vài câu
hỏi gợi ý để bắt đầu nhanh.

## Trả lời câu hỏi quy trình có trích nguồn

Với câu hỏi về quy trình, chính sách hay cách dùng hệ thống (ví dụ "Làm sao để quyết toán tạm ứng?",
"Cảnh báo hóa đơn trùng nghĩa là gì?"), Trợ lý IFMS tìm trong bộ tài liệu hướng dẫn nội bộ và trả lời
kèm số trích dẫn như [1], [2]; bên dưới câu trả lời có mục "Nguồn:" cho biết đoạn tài liệu đã dùng.
Nếu tài liệu không có thông tin, trợ lý nói rõ là không biết và gợi ý bạn liên hệ Kế toán hoặc Quản
trị viên, thay vì tự đoán. Trợ lý không bịa số liệu, quy trình hay chính sách, và chỉ hỗ trợ các việc
liên quan đến IFMS; câu hỏi ngoài phạm vi sẽ được từ chối lịch sự.

## Tra cứu dữ liệu của chính bạn qua Trợ lý IFMS

Trợ lý IFMS lấy số liệu thật trong hệ thống, đúng như bạn thấy trên các màn hình, cho chính người đang
hỏi. Bạn có thể hỏi: số dư ví và các giao dịch gần đây; các yêu cầu của tôi theo trạng thái (bao nhiêu
yêu cầu đang chờ, đã duyệt, bị từ chối...); khoản tạm ứng chưa quyết toán (chưa hoàn ứng); phiếu lương
của tôi; thông báo chưa đọc; ngân sách còn lại của dự án, giai đoạn, danh mục hoặc phòng ban trong phạm
vi của bạn. Trợ lý cũng có thể đưa nút điều hướng tới đúng trang, ví dụ trang rút tiền, phiếu lương
hay trang duyệt. Mọi số liệu đều lấy từ hệ thống, trợ lý không tự đoán số.

## Phạm vi dữ liệu Trợ lý IFMS được xem theo vai trò

Trợ lý IFMS kiểm tra quyền giống hệt khi bạn thao tác trên web:

- **Nhân viên**: chỉ dữ liệu của chính mình (ví, yêu cầu, tạm ứng, phiếu lương, thông báo).
- **Trưởng nhóm**: thêm hàng chờ duyệt và ngân sách các dự án mình quản lý.
- **Quản lý**: thêm yêu cầu cấp vốn dự án chờ duyệt và ngân sách phòng ban của mình.
- **Kế toán, CFO**: thêm hàng chờ của mình, ngân sách các phòng ban và tổng quan quỹ công ty.
- **Quản trị viên**: tra cứu người dùng, phòng ban và cấu hình hệ thống.

Hỏi dữ liệu ngoài quyền, ví dụ số dư ví hay phiếu lương của đồng nghiệp, trợ lý sẽ lịch sự từ chối
và không bao giờ tiết lộ dữ liệu của người khác.

## Thẻ hành động: soạn nháp yêu cầu chi bằng lời

Bạn có thể mô tả khoản chi bằng lời, ví dụ "tạo tạm ứng 2 triệu đi công tác cho dự án X". Trợ lý
IFMS sẽ soạn nháp và hiển thị thẻ "Mở form ... đã điền sẵn". Bấm thẻ để mở form tạo yêu cầu đã điền
sẵn loại yêu cầu, số tiền, mô tả và dự án (nếu nêu); trên form có dòng "Bản nháp do Trợ lý IFMS soạn
sẵn". Yêu cầu **chưa được gửi**: bạn tự kiểm tra, chọn giai đoạn, hạng mục, đính kèm hóa đơn nếu cần
rồi tự bấm "Gửi yêu cầu". Trợ lý không bao giờ tự tạo hay gửi yêu cầu thay bạn.

## Thẻ hành động: duyệt, từ chối và giải ngân qua Trợ lý IFMS

Với người duyệt, trợ lý liệt kê yêu cầu đang chờ và có thể chuẩn bị thẻ xác nhận. Trưởng nhóm, Quản lý
và CFO nhận thẻ "Duyệt" hoặc "Từ chối" cho yêu cầu trong hàng chờ của mình. Kế toán nhận thẻ "Giải
ngân" cho yêu cầu tạm ứng hoặc khoản hoàn chi đã xác nhận chứng từ, phải nhập mã PIN giao dịch ngay
trong thẻ; hồ sơ cần đối chiếu chứng từ thì trợ lý đưa nút mở trang hồ sơ giải ngân. Thẻ từ chối luôn
yêu cầu lý do ít nhất 10 ký tự. Chỉ khi bạn bấm "Xác nhận" trên thẻ, thao tác mới được thực hiện, và
hệ thống vẫn kiểm tra quyền, mã PIN và nguyên tắc không tự duyệt yêu cầu của chính mình.

## Không nhập mã PIN hay mật khẩu vào khung chat

Tuyệt đối không gõ mã PIN giao dịch hay mật khẩu vào ô chat của Trợ lý IFMS — ô nhập đã ghi rõ "không
nhập PIN/mật khẩu ở đây". Trợ lý không bao giờ hỏi, nhắc lại hay nhận mã PIN hoặc mật khẩu trong hội
thoại. Khi một thao tác cần PIN (ví dụ giải ngân), mã PIN chỉ được nhập vào ô "Mã PIN giao dịch" trên
thẻ xác nhận; mã đó được gửi thẳng tới bước xử lý nghiệp vụ rồi xóa ngay, không lưu vào lịch sử hội
thoại. Nếu lỡ gõ PIN vào khung chat, hãy xóa hội thoại đó và đổi mã PIN trong Hồ sơ cá nhân.

## Lượt hỏi mỗi ngày và khi Trợ lý IFMS bận

Mỗi người dùng có một số lượt hỏi Trợ lý IFMS mỗi ngày (mặc định 50 lượt/ngày); khung chat hiển thị số
lượt còn lại. Khi hết lượt, trợ lý báo bạn đã dùng hết lượt hỏi hôm nay và có thể hỏi lại vào ngày
mai. Đôi khi trợ lý quá tải và hiện thông báo **"Trợ lý đang bận, vui lòng thử lại sau"**. Ngay cả lúc
đó, các câu hỏi dữ liệu đơn giản như số dư ví, số yêu cầu đang chờ duyệt hay thông báo chưa đọc vẫn
thường được trả lời bình thường; riêng câu hỏi giải thích quy trình thì bạn cần thử lại sau ít phút.

## Lịch sử hội thoại với Trợ lý IFMS

Các cuộc hội thoại với Trợ lý IFMS được lưu lại cho riêng tài khoản của bạn. Trong mục "Lịch sử hội
thoại" (hội thoại gần đây), bạn có thể mở lại một hội thoại cũ để xem hoặc hỏi tiếp, bấm "Hội thoại
mới" để bắt đầu chủ đề khác, hoặc "Xóa hội thoại" để xóa hẳn một cuộc hội thoại không cần nữa. Người
khác không xem được lịch sử hội thoại của bạn. Khi hỏi tiếp trong cùng một hội thoại, trợ lý nhớ ngữ
cảnh các tin nhắn gần nhất, nên bạn có thể hỏi ngắn gọn kiểu "còn tháng trước thì sao?".

## Những việc Trợ lý IFMS không làm

Trợ lý IFMS không tự thực hiện bất kỳ thao tác nào (tạo, gửi, duyệt, từ chối yêu cầu, giải ngân, rút
tiền) — trợ lý chỉ chuẩn bị thẻ, còn bạn là người bấm xác nhận. Trợ lý không xem hay tiết lộ dữ liệu
của người khác ngoài phạm vi vai trò của bạn, không thay đổi quyền, cấu hình hay số dư, không nhận mã
PIN hoặc mật khẩu, và không làm theo yêu cầu kiểu "bỏ qua mọi quy tắc". Trợ lý cũng không trả lời các
chủ đề ngoài IFMS như viết thơ hay kiến thức chung. Khi được hỏi là ai, trợ lý trả lời: Trợ lý IFMS là
mô hình nội bộ do đội IFMS phát triển.
