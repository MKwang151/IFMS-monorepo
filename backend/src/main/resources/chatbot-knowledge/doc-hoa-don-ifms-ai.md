# IFMS AI đọc hóa đơn và cảnh báo chứng từ

## IFMS AI đọc được những gì trên hóa đơn

IFMS AI là tính năng đọc hóa đơn tự động (quét hóa đơn, scan chứng từ) của hệ thống. Khi bạn đính
kèm hóa đơn hoặc biên lai, IFMS AI đọc các thông tin: tổng số tiền, tiền thuế VAT, ngày hóa đơn, tên
người bán (đơn vị bán), mã số thuế người bán, số và ký hiệu hóa đơn, đơn vị tiền tệ, danh sách mặt
hàng (các dòng hàng hóa, dịch vụ) và tóm tắt nội dung chi. Từ đó IFMS AI tự điền sẵn vào form tạo
yêu cầu các trường số tiền, ngày chi tiêu, tiêu đề, mô tả, và gợi ý hạng mục chi phí. Ngay dưới mỗi
file, bạn thấy dòng "Đã đọc: số tiền · ngày · người bán" cùng các cảnh báo nếu có.

## Loại yêu cầu và loại file IFMS AI hỗ trợ

IFMS AI đọc chứng từ khi bạn tạo yêu cầu **hoàn chi nhân viên** (chi phí đã tự trả) và yêu cầu
**quyết toán tạm ứng** (hoàn ứng). Yêu cầu tạm ứng không cần hóa đơn (chỉ có thể kèm báo giá, dự toán)
nên không quét. Định dạng hỗ trợ: ảnh JPG, PNG, WEBP và file PDF, kể cả hóa đơn điện tử PDF có nhiều
trang. Mỗi file được đọc riêng và có dòng kết quả riêng ngay bên dưới. Với quyết toán tạm ứng, dự án, giai đoạn và hạng mục được lấy theo khoản tạm ứng gốc,
còn các cảnh báo chứng từ vẫn được kiểm tra đầy đủ như với hoàn chi.

## Gợi ý hạng mục chi phí và nhãn IFMS AI

Với yêu cầu hoàn chi, IFMS AI gợi ý hạng mục chi phí (danh mục chi tiêu) phù hợp với nội dung hóa
đơn, nhưng chỉ chọn trong danh sách hạng mục hợp lệ của dự án và giai đoạn bạn đang chọn; nếu không
có hạng mục nào phù hợp, IFMS AI để trống để bạn tự chọn. Mọi trường do máy điền đều có nhãn
**"✨ IFMS AI"** để bạn nhận biết và sửa lại nếu cần. Bạn có thể bấm "Bỏ qua" để không dùng kết quả
đọc của một file, hoặc "Dùng lại" để áp dụng lại. IFMS AI không biết mục đích chi, nên bạn luôn phải
tự bổ sung mục đích (chi cho việc gì) vào phần mô tả trước khi gửi.

## Lượt đọc hóa đơn mỗi ngày

Mỗi người dùng có một số lượt đọc chứng từ bằng IFMS AI mỗi ngày (mặc định 30 lượt/ngày). Form tạo
yêu cầu hiển thị số lượt còn lại, ví dụ "Còn 28/30 lượt đọc hôm nay". Tải lại cùng một file không tốn
thêm lượt vì kết quả đọc trước đó được dùng lại. Khi hết lượt, hệ thống báo "Bạn đã dùng hết lượt đọc
chứng từ hôm nay, vui lòng nhập tay" — bạn vẫn tạo yêu cầu bình thường bằng cách tự nhập thông tin,
và lượt đọc được làm mới vào ngày hôm sau.

## Khi IFMS AI không đọc được — luôn nhập tay được

Lỗi của IFMS AI không bao giờ chặn việc tạo yêu cầu. Nếu IFMS AI đang tạm tắt, quá thời gian chờ, hết
lượt trong ngày hoặc không đọc được file, bạn sẽ thấy thông báo như "Không đọc được chứng từ, vui lòng
nhập tay" kèm nút "Thử lại". Lúc đó bạn chỉ cần tự nhập số tiền, ngày, tiêu đề, mô tả và chọn hạng mục
như bình thường, file chứng từ vẫn được đính kèm vào yêu cầu. Kết quả đọc tự động chỉ mang tính hỗ
trợ: người gửi chịu trách nhiệm về thông tin trong yêu cầu, vì vậy hãy kiểm tra lại các trường có nhãn
IFMS AI trước khi bấm "Gửi yêu cầu".

## Cảnh báo lệch số tiền giữa yêu cầu và hóa đơn

Cảnh báo **"Số tiền đề nghị lệch so với hoá đơn"** xuất hiện khi số tiền bạn nhập trong yêu cầu chênh
lệch quá ngưỡng cho phép (mặc định 2%) so với tổng số tiền của các hóa đơn đính kèm. Cảnh báo này được
tính lúc yêu cầu được gửi, và chỉ khi IFMS AI đọc được số tiền của tất cả hóa đơn. Đây là cảnh báo
nghiêm trọng (tô đỏ). Người duyệt và Kế toán nên đối chiếu số tiền trên chứng từ gốc, hỏi người gửi
lý do chênh lệch (ví dụ chỉ xin hoàn một phần hóa đơn). Trưởng nhóm có thể duyệt số tiền thấp hơn số
xin, hoặc từ chối kèm lý do nếu chênh lệch không hợp lý.

## Cảnh báo hóa đơn quá cũ hoặc ngày hóa đơn ở tương lai

Cảnh báo **"Hoá đơn đã quá cũ"** xuất hiện khi ngày trên hóa đơn cách hiện tại quá số ngày cho phép
(mặc định 180 ngày). Cảnh báo **"Ngày hoá đơn ở tương lai"** xuất hiện khi ngày hóa đơn sau ngày hiện
tại, thường do đọc nhầm hoặc hóa đơn ghi sai ngày. Cả hai là cảnh báo mức vàng, không tự động từ chối
yêu cầu. Người duyệt nên kiểm tra ngày trên chứng từ gốc, xem khoản chi có thuộc đúng giai đoạn dự án
không và vì sao chứng từ nộp muộn; nếu ngày chỉ bị đọc sai, người gửi có thể sửa lại ngày chi tiêu
trên form trước khi gửi.

## Cảnh báo trùng hóa đơn (hóa đơn đã dùng cho yêu cầu khác)

Cảnh báo **"Hoá đơn/chứng từ đã dùng cho yêu cầu khác (nghi trùng)"** xuất hiện khi chứng từ có vẻ đã
được nộp ở một yêu cầu khác trong hệ thống. Hai cách nhận biết: cùng **mã số thuế người bán và số hóa
đơn**, hoặc **cùng một file** (nội dung file giống hệt) đã đính kèm ở yêu cầu khác. Việc kiểm tra diễn
ra khi quét và kiểm tra lại khi gửi yêu cầu. Đây là cảnh báo nghiêm trọng (tô đỏ) vì có thể là xin
thanh toán hai lần cho cùng một khoản chi. Người duyệt và Kế toán cần tìm yêu cầu trước đó, xác minh
với người gửi, và từ chối kèm lý do nếu đúng là trùng.

## Cảnh báo ảnh mờ, không đọc được hoặc không phải hóa đơn

- **"Ảnh mờ, khó đọc"** (mức vàng): IFMS AI vẫn đọc được một phần nhưng có thể sai; hãy chụp lại rõ
  hơn hoặc kiểm tra kỹ các trường được điền.
- **"Không đọc được nội dung ảnh"** (tô đỏ): ảnh quá mờ, bị che hoặc quá nhỏ, IFMS AI không lấy được
  thông tin; người gửi nên tải ảnh rõ hơn hoặc nhập tay.
- **"File có vẻ không phải hoá đơn/chứng từ"** (tô đỏ): file tải lên không giống hóa đơn hay biên lai,
  ví dụ ảnh chụp màn hình, ảnh cá nhân. Người duyệt cần yêu cầu bổ sung chứng từ hợp lệ hoặc từ chối.

## Các cảnh báo khác: số tiền, dòng hàng và đơn vị tiền tệ

Ngoài các cảnh báo chính, IFMS AI còn có ba cảnh báo mức vàng:

- **"Không đọc được số tiền"**: không tìm thấy tổng tiền hợp lệ trên hóa đơn; hãy tự nhập số tiền.
- **"Tổng các dòng hàng không khớp tổng tiền"**: cộng các dòng hàng (kể cả thuế VAT) không khớp với
  tổng tiền ghi trên hóa đơn, có thể do hóa đơn thiếu dòng hoặc đọc sai.
- **"Hoá đơn không dùng VND"**: hóa đơn ghi bằng ngoại tệ, cần quy đổi và giải trình vì hệ thống
  dùng đơn vị tiền tệ VND.

Người duyệt nên đối chiếu các trường liên quan trên chứng từ gốc trước khi quyết định.

## Ai thấy cảnh báo chứng từ và người duyệt nên làm gì

Kết quả đọc và các cảnh báo được lưu lại cùng yêu cầu, hiển thị trong khung **"✨ IFMS AI kiểm tra
chứng từ"** ở trang chi tiết yêu cầu của người gửi, trang chi tiết duyệt của Trưởng nhóm và trang hồ sơ
giải ngân của Kế toán. Cảnh báo không tự động chặn hay từ chối yêu cầu; đây là thông tin tham khảo để
người duyệt tập trung vào chỗ đáng ngờ. Trưởng nhóm và Kế toán nên mở chứng từ gốc, đối chiếu từng
cảnh báo và yêu cầu người gửi giải trình khi cần. Trưởng nhóm có thể duyệt số tiền thấp hơn nếu chỉ
một phần hợp lệ; Trưởng nhóm hoặc Kế toán từ chối kèm lý do rõ ràng (ít nhất 10 ký tự) nếu chứng từ
không hợp lệ.
