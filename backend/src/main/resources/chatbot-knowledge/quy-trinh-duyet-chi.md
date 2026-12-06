# Các quy trình duyệt chi (Flow 1, 2, 3)

Hệ thống có 3 luồng duyệt chính, khác nhau ở loại tiền và người duyệt.

## Flow 1 — Chi tiêu cá nhân (tạm ứng / hoàn chi / hoàn ứng)

Áp dụng khi một nhân viên cần tạm ứng tiền trước khi chi, hoặc đã chi và cần hoàn lại, hoặc xin
duyệt một khoản chi phí đã phát sinh.

- **Tạm ứng**: xin ứng trước một khoản tiền để chi cho công việc, sẽ phải hoàn ứng sau.
- **Hoàn chi nhân viên (chi phí)**: xin duyệt một khoản đã chi, có chứng từ kèm theo.
- **Hoàn ứng (quyết toán tạm ứng)**: nộp chứng từ chứng minh đã chi đúng mục đích để tất toán một
  phần hoặc toàn bộ khoản đã tạm ứng trước đó.

Quy trình: **Nhân viên tạo yêu cầu → Trưởng nhóm của dự án duyệt → Kế toán xử lý**. Với tạm ứng, Kế
toán chuyển tiền vào ví nhân viên; với hoàn chi, Kế toán xác nhận chứng từ rồi thanh toán vào ví; với
hoàn ứng, Kế toán chỉ ghi nhận chứng từ quyết toán, không chuyển thêm tiền. Trưởng nhóm không được duyệt yêu cầu do chính mình gửi — nếu Trưởng nhóm cũng
cần tạm ứng/chi phí, yêu cầu đó phải chờ một Trưởng nhóm khác hoặc Quản lý xử lý.

## Flow 2 — Cấp vốn dự án

Khi ngân sách khả dụng của một dự án sắp hết, Trưởng nhóm dự án đó gửi yêu cầu xin cấp thêm vốn.

Quy trình: **Trưởng nhóm gửi yêu cầu → Quản lý phòng ban duyệt → hệ thống tự động chuyển tiền**
từ ví phòng ban sang ví dự án ngay khi được duyệt (không cần thêm bước giải ngân thủ công). Quản
lý sẽ kiểm tra số tiền xin cấp có vượt quá ngân sách kế hoạch (tổng ngân sách đã duyệt cho dự án)
hay không trước khi duyệt — nếu cấp thêm sẽ khiến tổng tiền đã rót vào dự án vượt ngân sách kế
hoạch thì hệ thống sẽ từ chối, kể cả khi Quản lý bấm duyệt.

Yêu cầu cấp vốn cũng sẽ bị từ chối nếu dự án đó đang ở trạng thái tạm dừng hoặc đã đóng — chỉ dự
án đang hoạt động mới được cấp thêm vốn.

## Flow 3 — Cấp quota phòng ban

Khi ví của một phòng ban sắp cạn, Quản lý phòng ban đó gửi yêu cầu xin cấp thêm quota từ quỹ công
ty.

Quy trình: **Quản lý gửi yêu cầu → CFO duyệt → hệ thống tự động chuyển tiền** từ quỹ công ty sang
ví phòng ban ngay khi được duyệt. CFO có thể duyệt toàn bộ số tiền xin cấp hoặc chỉ duyệt một phần
thấp hơn nếu thấy cần thiết.

## Điểm chung của cả 3 luồng

- Mỗi yêu cầu đều có mã riêng (ví dụ REQ-IT-0926-001) để dễ tra cứu.
- Người duyệt luôn phải nhập lý do khi từ chối yêu cầu.
- Toàn bộ lịch sử xử lý (ai duyệt, ai từ chối, lúc nào, lý do gì) được lưu lại và có thể xem trong
  phần chi tiết của từng yêu cầu.
- Flow 2 và Flow 3 là tự động chi tiền ngay khi duyệt (không qua bước giải ngân riêng), còn Flow 1
  phải qua thêm bước giải ngân của Kế toán sau khi Trưởng nhóm duyệt.
