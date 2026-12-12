# Seed IFMS doanh nghiệp

Bộ dữ liệu giả lập cho ba dự án Demo An Nhiên, Demo Hải Đăng và Demo Sao Mai, từ tháng 10/2026 đến tháng 01/2027. Mốc hồ sơ là 12/12/2026. Seed gọi API nghiệp vụ với sáu vai trò và giữ đúng phòng ban của chín tài khoản seed.

## Chạy trên máy demo Windows

Trên máy demo đã nạp dữ liệu, đăng nhập IFMS để xem ngay. Bộ [Excel và PDF theo tháng](monthly/README.md) dùng để tra chứng từ và thử nhập lương. Ví dụ, mở phiếu `REQ-IT-1226-181` của nhân viên IT để đối chiếu khoản 1.087.000 đồng và chứng từ `ENT26-202612-AN-DEC-03.pdf` với tài khoản trưởng nhóm và kế toán.

Các lệnh dưới đây dùng khi cần tái lập dữ liệu trên bản IFMSdb đã chuẩn bị. Seed dựa vào chín tài khoản demo, các dự án đã phân công, ba khoản ứng ID 13, 19, 25 và 18 tệp chứng từ ID 9–26.

Cần JDK 21, PowerShell 7, Python 3.12 có `requests`, `psycopg`, `openpyxl`, backend đã biên dịch và classpath Surefire của `FinancialWorkflowIntegrationTest`. Docker cần có PostgreSQL demo trên cổng 5433, Redis trên 6379 và RabbitMQ trên 5672. Tạo virtual host riêng `ifms_enterprise_demo` và cấp cho tài khoản RabbitMQ demo quyền khai báo các queue của IFMS tại đó. Bản sao thử cần tên `ifms_enterprise_trial_…`.

Nạp `IFMS_ENTERPRISE_PASSWORD` và `IFMS_ENTERPRISE_PIN` vào môi trường tiến trình từ nguồn cục bộ. Truyền tệp sao lưu đã phục hồi kiểm tra nếu đích là `IFMSdb`. Lượt chạy trên DB gốc kiểm tra đủ 33 PDF trong `frontend/public/demo-documents/enterprise/` trước khi đăng nhập và ghi dung lượng thực của từng tệp.

```powershell
./demo/enterprise/Run-EnterpriseDemo.ps1 -Database ifms_enterprise_trial_a02 -RabbitVirtualHost ifms_enterprise_trial -Evidence C:/temp/ifms-enterprise-trial/evidence.json
./demo/enterprise/Run-EnterpriseDemo.ps1 -Database IFMSdb -Backup C:/temp/verified-backup.dump -Evidence C:/temp/ifms-enterprise-original/evidence.json
```

Runner khởi động riêng trên loopback với DB được chỉ định. Trước khi đăng nhập và ghi dữ liệu, seed xác nhận tên database bằng chính kết nối JDBC của API, qua mã kiểm tra dùng riêng cho tiến trình đó. Bộ lọc chỉ có trong bootstrap demo, dùng bối cảnh hạch toán lịch sử đã có của IFMS để tạo bút toán ngay trong giao dịch gốc. Sau khi chạy, seed chuẩn hóa timestamp của phiếu nguồn, lịch sử, giao dịch, thông báo và phiếu lương thuộc đúng phạm vi demo. Bút toán đã ghi giữ nguyên. Thời điểm hệ thống tạo bút toán được lưu để truy vết lần nhập.

Mỗi hồ sơ có marker duy nhất, tìm lại theo marker rồi tiếp tục từ trạng thái đang có. Hai tình huống cần kiểm tra thủ công là một marker trùng hoặc một kỳ lương đã có dữ liệu ngoài phạm vi. Seed giữ nguyên bảy phiếu lương nháp tháng 10, chi lương tháng 11 cho năm tài khoản đủ điều kiện và tạo dự thảo cho tám người ở tháng 12 và tháng 01. Các khoản ứng đã có được đối chiếu trước/sau. Ngoài lương cá nhân, MK006 và MK007 có mỗi người ba hồ sơ tạm ứng ở dự án ERP theo phân công đã có, với marker `ENT26-202612-ERP-MK006-01…03` và `ENT26-202612-ERP-MK007-01…03`. Cả sáu hồ sơ dừng ở hàng chờ, từ chối hoặc hủy.

Phiếu yêu cầu sử dụng trạng thái thực của hệ thống. Ví dụ cần bổ sung hồ sơ dùng `REJECTED` kèm lý do. Kỳ lương tháng 12/2026 và 01/2027 dùng `DRAFT`. Giai đoạn Nghiệm thu tháng 01 giữ `PLANNED`. Các hồ sơ đính kèm dùng tên `<marker>.pdf` tại `/demo-documents/enterprise/`. Bộ tài liệu PDF cần được đặt tại đường dẫn frontend tương ứng trước khi demo mở chứng từ. Ba khoản ứng và 18 tệp đã chuẩn bị cho Excel 07/09 được giữ riêng.

## Xem PDF trong bản xem trước Excel

Trên bản sao IFMSdb đã có chứng từ Cloudinary, nạp cấu hình Cloudinary của môi trường demo vào tiến trình backend qua `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET`. Đặt `AUTHENTICATED_PDF_IDS` thành danh sách ID ngăn cách bằng dấu phẩy. Chỉ bật các PDF đã đối chiếu với đúng cloud, chủ sở hữu và tệp nguồn của DB đang chạy. Trên IFMSdb đã chuẩn bị, 18 PDF của MK004 mang ID liên tiếp từ 9 đến 26. Nếu biến này để trống, API tải PDF được xác thực sẽ không phục vụ chứng từ nào.

Đăng nhập bằng MK004, vào **Yêu cầu → Nhập yêu cầu từ Excel**, rồi chọn một trong sáu tệp 07/09 trong thư mục `EMPLOYEE`. IFMS tự tạo bản xem trước. Cột `documentIds` hiện **Xem PDF #…** cho mỗi PDF hợp lệ được bật. Mở PDF, kiểm nội dung, rồi đóng hộp thoại để trở về cùng bản xem trước. Có thể đối chiếu bằng `GET /api/v1/uploads/documents/{fileId}/content` với phiên đăng nhập MK004. Khi tệp đã gắn phiếu, IFMS áp lại quyền xem của phiếu trước khi trả PDF.

## Định danh và cách kiểm

```sql
SELECT id, request_code, description, type, status, amount, approved_amount, project_id, phase_id
FROM requests
WHERE description LIKE '[ENT26-%'
ORDER BY created_at, id;

SELECT j.journal_code, j.posting_period, j.event_type, j.request_id,
       SUM(l.debit_amount) AS debit, SUM(l.credit_amount) AS credit
FROM accounting_journals j
JOIN accounting_journal_lines l ON l.journal_id=j.id
WHERE j.request_id IN (SELECT id FROM requests WHERE description LIKE '[ENT26-%')
   OR (j.source_type='PAYSLIP' AND j.source_id IN
       (SELECT p.id::text FROM payslips p JOIN payroll_periods t ON p.period_id=t.id WHERE t.name LIKE 'ENT26%'))
GROUP BY j.id ORDER BY j.posting_date,j.id;
```

Dùng các API `/auth/me`, `/requests/{id}`, `/team-leader/approvals`, `/manager/approvals`, `/cfo/approvals`, `/accountant/disbursements`, `/accountant/payroll/{id}`, `/payslips`, `/accountant/ledger/journals`, `/notifications` và `/admin/audit`. Tệp JSON ở đường dẫn `-Evidence` chứa ID hồ sơ, mã bút toán, số Nợ/Có, kỳ lương và số thông báo theo người nhận.
