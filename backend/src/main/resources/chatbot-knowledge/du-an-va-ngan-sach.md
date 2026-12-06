# Dự án và ngân sách

## Cấu trúc một dự án

Mỗi dự án có một mã riêng (ví dụ PRJ-ERP-2026), một Trưởng nhóm phụ trách, và một ngân sách kế
hoạch (tổng số tiền tối đa dự kiến sẽ được cấp cho dự án trong suốt vòng đời của nó). Dự án được
chia thành nhiều giai đoạn (phase) theo thời gian, mỗi giai đoạn có ngân sách riêng theo từng danh
mục chi tiêu (ví dụ: đi lại, thiết bị, dịch vụ thuê ngoài...).

## Ba con số ngân sách quan trọng

- **Ngân sách kế hoạch (totalBudget)**: tổng mức trần được duyệt cho dự án, ít khi thay đổi.
- **Ngân sách khả dụng (availableBudget)**: số tiền dự án hiện đang có thể dùng để chi, tăng lên
  mỗi khi được cấp thêm vốn (Flow 2), giảm xuống mỗi khi có chi phí được duyệt chi.
- **Đã chi (totalSpent)**: tổng số tiền đã thực sự chi ra từ dự án.

Ngân sách khả dụng cộng với đã chi luôn phản ánh tổng số tiền đã từng được rót vào dự án tính đến
thời điểm hiện tại — con số này không được vượt quá ngân sách kế hoạch. Đây cũng là lý do một yêu
cầu xin cấp thêm vốn có thể bị từ chối dù ngân sách khả dụng đang thấp: nếu cấp thêm sẽ khiến tổng
tiền đã rót vào vượt ngân sách kế hoạch, hệ thống sẽ không cho duyệt.

## Trạng thái dự án

Một dự án có thể ở trạng thái: **đang lập kế hoạch**, **đang hoạt động**, **tạm dừng**, hoặc **đã
đóng**. Chỉ dự án đang hoạt động mới có thể xin cấp thêm vốn hoặc tạo yêu cầu chi tiêu mới. Dự án
tạm dừng hoặc đã đóng sẽ không nhận thêm giao dịch tài chính nào.

## Danh mục chi tiêu và giai đoạn

Mỗi giai đoạn của dự án được cấp ngân sách riêng cho từng danh mục chi tiêu (đi lại, thiết bị, ăn
uống tiếp khách, dịch vụ thuê ngoài, văn phòng phẩm...). Khi nhân viên tạo yêu cầu chi phí, họ phải
chọn đúng giai đoạn và danh mục, và số tiền xin chi không được vượt quá ngân sách còn lại của đúng
danh mục đó trong giai đoạn đó — chứ không phải ngân sách chung của cả dự án.

## Phòng ban chủ quản dự án

Mỗi dự án thuộc về một phòng ban. Khi Trưởng nhóm xin cấp thêm vốn cho dự án (Flow 2), tiền được
chuyển từ ví của chính phòng ban chủ quản đó sang ví dự án — vì vậy một dự án không thể nhận vốn
từ phòng ban khác với phòng ban đang quản lý nó.
