# Kế toán giải ngân và xử lý chứng từ

## Hàng chờ giải ngân của Kế toán

Sau khi Trưởng nhóm duyệt một yêu cầu tạm ứng, hoàn chi nhân viên (chi phí) hoặc quyết toán tạm ứng
(hoàn ứng), yêu cầu đó chuyển sang hàng chờ giải ngân của Kế toán, ở trang "Giải ngân". Quyết định
duyệt chi do Trưởng nhóm đưa ra; Kế toán là người kiểm soát và thực hiện chi trả: kiểm tra hồ sơ,
chứng từ, ngân sách rồi thực hiện đúng bước chi trả, hoặc từ chối giải ngân kèm lý do nếu hồ sơ không
hợp lệ. Mỗi hồ sơ giải ngân hiển thị luồng phê duyệt (ai đã
xử lý, đang ở bước nào), thông tin người nhận (ngân hàng, số tài khoản, chủ tài khoản), dự án, giai
đoạn, hạng mục, số tiền đã duyệt và chứng từ đính kèm. Yêu cầu cấp vốn dự án và cấp quota phòng ban
không đi qua hàng chờ này vì được chuyển tiền tự động khi duyệt.

## Giải ngân tạm ứng cho nhân viên

Với yêu cầu tạm ứng, Kế toán chỉ cần một bước: "Xác nhận giải ngân tạm ứng" bằng mã PIN giao dịch.
Tiền được chuyển từ ví dự án sang ví cá nhân của nhân viên và hệ thống mở một khoản tạm ứng chưa
quyết toán cho người đó. Tạm ứng là tiền cấp trước khi chi, nên báo giá hoặc dự toán đính kèm chỉ để
tham khảo mục đích và mức tiền, không bắt buộc phải có hóa đơn trước khi giải ngân. Khoản tạm ứng còn
treo tiếp tục chiếm ngân sách dự án cho tới khi nhân viên quyết toán (hoàn ứng) hoặc hoàn trả tiền.

## Xác nhận chứng từ và thanh toán hoàn chi nhân viên

Hoàn chi nhân viên (chi phí nhân viên đã tự trả) gồm hai bước, mỗi bước đều nhập mã PIN:

1. **Xác nhận chứng từ hoàn chi**: Kế toán đối chiếu hóa đơn, biên nhận (số tiền, ngày, đơn vị bán,
   nội dung chi), nhập đủ thông tin chứng từ và phân bổ đúng tổng tiền được duyệt. Khi xác nhận, chi
   phí được ghi nhận vào dự án và yêu cầu chuyển sang "Chứng từ đã xác nhận · chờ thanh toán". Yêu cầu
   không có chứng từ đính kèm thì không thể xác nhận.
2. **Thanh toán hoàn chi**: chuyển tiền từ ví dự án vào ví nhân viên. Bước này không ghi thêm chi phí
   lần nữa.

## Kế toán xử lý yêu cầu quyết toán tạm ứng (hoàn ứng)

Với yêu cầu quyết toán tạm ứng, Kế toán kiểm tra chứng từ chứng minh nhân viên đã chi khoản tạm ứng
đúng mục đích, rồi xác nhận "Quyết toán tạm ứng" bằng mã PIN. Bước này **không chuyển thêm tiền** cho
nhân viên — tiền đã được chuyển từ lúc giải ngân tạm ứng — mà chuyển phần tạm ứng còn treo thành chi
phí đã xác nhận, giảm số tạm ứng còn phải quyết toán của nhân viên và không trừ ngân sách lần hai. Khi
quyết toán đủ số đã tạm ứng, khoản tạm ứng được tất toán. Nhân viên nhận thông báo chứng từ quyết
toán đã được ghi nhận.

## Kiểm tra chứng từ và ngân sách trước khi giải ngân

Trước khi xác nhận, Kế toán nên xem hai phần trên hồ sơ giải ngân. Thứ nhất là ngân sách: số liệu
theo dự án, giai đoạn và hạng mục, gồm khả dụng trước yêu cầu và "còn sau xử lý", kèm các cảnh báo
như vượt ngân sách, không đúng danh mục, số tiền không hợp lý hoặc thiếu chứng từ. Khi xác nhận, hệ
thống kiểm tra lại ngân sách mới nhất. Thứ hai là khung "IFMS AI kiểm tra chứng từ": thông tin IFMS AI
đọc được từ hóa đơn và các cảnh báo đã lưu, ví dụ số tiền đề nghị lệch so với hóa đơn hay hóa đơn
nghi trùng. Đây là thông tin tham khảo, Kế toán vẫn phải tự đối chiếu chứng từ gốc.

## Mã PIN khi giải ngân và từ chối ở bước Kế toán

Mọi thao tác chi trả của Kế toán (giải ngân tạm ứng, xác nhận chứng từ, thanh toán hoàn chi, quyết
toán tạm ứng) đều yêu cầu nhập mã PIN giao dịch 5 chữ số của chính Kế toán. Nhập sai, hệ thống báo
số lần thử còn lại; sai quá số lần cho phép thì PIN bị tạm khóa. Nếu hồ sơ không hợp lệ, Kế toán chọn
"Từ chối giải ngân" và bắt buộc nhập lý do từ chối **ít nhất 10 ký tự**. Chỉ từ chối được khi yêu cầu
đang chờ giải ngân sau bước Trưởng nhóm duyệt; yêu cầu bị từ chối sẽ kết thúc và người tạo cần gửi
yêu cầu mới nếu vẫn cần chi.

## Sổ cái, bút toán và kỳ kế toán

Trang "Sổ cái" giúp Kế toán theo dõi tiền thực tế qua các ví, bút toán theo tài khoản kế toán và số
tạm ứng còn phải quyết toán. Ngoài ra có các trang: lịch sử sổ cái, sổ theo tài khoản, chi tiết từng
bút toán (journal) và hồ sơ nguồn của yêu cầu, "Kỳ kế toán" (kỳ đã đóng không nhận thêm bút toán,
tạm ứng còn mở được theo dõi tiếp ở kỳ sau), "Đối soát ngân hàng" và đối soát chi phí. Bút toán được
ghi cho tạm ứng, hoàn chi, quyết toán tạm ứng, hoàn trả tạm ứng và lương; còn nạp, rút và cấp vốn nội
bộ chỉ là biến động ví. Trang "Dữ liệu & báo cáo" cho phép xuất dữ liệu ra bảng tính theo quyền.

## Các việc khác của Kế toán

Ngoài giải ngân, Kế toán còn: xử lý lệnh rút tiền vượt hạn mức tự động ở trang "Yêu cầu rút tiền";
quản lý kỳ lương (tạo kỳ lương, nhập dữ liệu lương bằng Excel, kiểm tra, chốt và chi lương hàng loạt,
có cấn trừ nợ tạm ứng nếu được bật); nạp tiền từ ngân hàng vào quỹ công ty và cập nhật số dư sao kê
để đối soát; xem số dư và lịch sử giao dịch của mọi loại ví. Kế toán có thể hỏi Trợ lý IFMS "Có
request nào chờ giải ngân?" để xem nhanh hàng chờ; với tạm ứng hoặc hoàn chi đã xác nhận chứng từ,
trợ lý có thể chuẩn bị thẻ giải ngân (PIN chỉ nhập trong thẻ), còn hồ sơ cần đối chiếu chứng từ thì
trợ lý đưa nút mở hồ sơ giải ngân.
