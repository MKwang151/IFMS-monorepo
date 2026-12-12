# Tài liệu demo doanh nghiệp

Mốc trình diễn là ngày 12/12/2026. Mỗi thư mục chứa sổ lương và bảng kê Excel, phiếu lương PDF theo mã nhân viên và tệp lương đúng định dạng nhập của IFMS. Các số liệu thuộc bộ dữ liệu mô phỏng.

| Kỳ | Dùng khi demo |
| --- | --- |
| [10/2026](2026-10/) | Đối chiếu hồ sơ đã xử lý và bảy phiếu lương nháp có sẵn. |
| [11/2026](2026-11/) | Tra hồ sơ đã chi, bút toán và năm phiếu lương đã thanh toán. Tệp Excel lương tháng này dành cho đối chiếu lịch sử. |
| [12/2026](2026-12/) | Mở các hàng chờ duyệt và thanh toán, đối chiếu lương nháp và xem dự toán các hoạt động cuối tháng. |
| [01/2027](2027-01/) | Xem lương dự kiến và lịch hoạt động đến ngày 31/01. Các dự toán là tài liệu lập kế hoạch. |

## Mở bộ tài liệu

- **Kế toán** mở `So_luong_va_bang_ke.xlsx`. Trang Sổ lương tính thực lĩnh từ lương cơ bản, thưởng, phụ cấp và hai khoản khấu trừ. Để thử nhập, chọn đúng kỳ đang ở trạng thái nháp trong IFMS, chọn `Nhap_luong_ban_nhap.xlsx` và bấm **Xem trước**. Thao tác Ghi sẽ thay danh sách lương nháp của kỳ đã chọn.
- **Nhân viên** dùng mã nhân viên để chọn PDF trong `Phieu_luong`. Thư mục này có cả phiếu dự kiến để đối chiếu với kế toán. Màn Phiếu lương cá nhân hiển thị theo trạng thái mà ứng dụng cho phép.
- **Nhân viên, trưởng nhóm và kế toán** có thể đối chiếu mã `ENT26-…` trong mô tả phiếu với Bảng kê hồ sơ. Chọn **Xem trước** ở chi tiết phiếu hoàn chi hoặc quyết toán để mở đúng PDF. Các PDF này nằm trong [kho chứng từ demo của frontend](../../../frontend/public/demo-documents/enterprise/).
- **Quản lý và CFO** tra mã phiếu cấp vốn trong Bảng kê hồ sơ và mở yêu cầu ở hàng chờ tương ứng. Thư mục `Ho_so_noi_bo` có các bản đề nghị tạm ứng và cấp vốn để trình bày khi demo.
- **Quản trị viên** vào Nhật ký hệ thống để tra hành động trên các phiếu bằng loại đối tượng và ID hồ sơ.

Các khoản đã giải ngân có thể truy theo mã phiếu trong sổ và nhật ký. Các PDF `Ke_hoach` dùng số dự toán; khoản chi thực tế chỉ phát sinh sau khi hồ sơ đi qua đúng quy trình của IFMS.
