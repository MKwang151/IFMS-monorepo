# Bàn giao nghiệm thu IFMS vòng 1

Nhánh `Quoosc` tại `221add4`. Phạm vi thực hiện theo [yêu cầu R1–R8](nghiem-thu-ifms-vong-1.md), trên diff A0 và A2–A9 đã bàn giao. Toàn bộ số liệu và định danh dưới đây thuộc bộ fixture trên PostgreSQL tách biệt.

## Kết quả theo mã ca

| Ca | Thao tác và kết quả | Định danh đối chứng |
|---|---|---|
| R1 | Accountant thấy hai dòng căn cứ riêng sau khi tải lại journal qua backend thật. PostgreSQL xác nhận mỗi phân bổ 500 đồng và lưu căn cứ riêng. Fixture trình duyệt dùng hai mức tiền khác nhau và kiểm cả thông báo khi snapshot cũ thiếu căn cứ. | `JRN-20261210-5EB119D3` ID 19, phiếu lương ID 2, hai khoản `REQ-TFDD18533-1226-012` và `REQ-TFDD18533-1226-013`. |
| R2 | PostgreSQL có journal mở sổ, một nguồn đã xác nhận trước mốc và một nguồn đủ chứng từ phát sinh sau mốc. Kỳ tháng 10 ban đầu bị chặn. Ghi bổ sung tạo đúng một journal 110 đồng, giữ tiền ví và chi phí dự án ở 190 đồng, sau đó đóng kỳ. Nguồn trước mốc và kỳ đã khóa bị từ chối. Gửi lại nguồn đã ghi trả `alreadyRecorded`. Playwright fixture bấm từ ngoại lệ sang đúng nguồn ghi bổ sung, xác nhận lô và quay lại kiểm tra kỳ. | `JRN-R2-OPEN-0d713fd0`, `REQ-T0D713FD0-1226-054`, `JRN-20031031-89687EB1`, kỳ `2003-10`. |
| R3 | Apache POI tạo lô có hai mã sao kê khác nhau cùng ghép một giao dịch 42 đồng. Preview báo dòng Excel 3 đã dùng giao dịch của dòng 2. Hai giao dịch riêng ghi đủ lô. Với lô kế tiếp, giao dịch bị ghép sau preview khiến xác nhận trả lỗi dòng 3 và cả hai dòng của lô vẫn chưa ghi. | Nhóm `R3-810b94ea`, giao dịch 87–90. |
| R4 | Dòng 153 đồng ở trạng thái `PENDING` tại 31/10, chuyển `BOOKED` ngày 02/11. Tháng 10 có một dòng chờ và tháng 11 có 0 dòng chờ. Browser live bấm từ preview đóng tháng 10 vào đúng dòng, xem căn cứ ở hai mốc, rồi bấm tải workbook tháng 11. POI kiểm đúng một bản ghi và đúng trạng thái trong mỗi workbook. | `ST-1-60cafa04`, ID 2550, ngày 31/10/2005 và 02/11/2005. |
| R5 | Accountant gọi API thật để chốt lương 10 triệu với dư ứng 6 triệu. Khấu trừ 5 triệu, ví Employee tăng từ 6 lên 11 triệu đúng một lần. Employee thấy số thông báo trên chuông, bấm `SALARY_PAID` mở đúng phiếu và tải lại thành công. Fixture phiếu rút phát sự kiện hai lần. Một thông báo đến Accountant được kiểm, Employee nhận 0 và truy cập API chi tiết bị từ chối. Accountant bấm thông báo mở đúng phiếu, ví giữ 11 triệu và tiền giữ 100.000 đồng. | `R5-a4ca0c9e`, kỳ ID 6, phiếu ID 7, thông báo 12, giao dịch 206, `JRN-20261210-8112975E`. Phiếu rút `WD-R5-a4ca0c9e` ID 1, thông báo 11. |
| R6 | PostgreSQL đối chiếu tổng và số chờ Employee 4/2, Team Leader 6/3, Manager 7/4. Mỗi vai trò có một phiếu đã xác nhận và một phiếu đã đảo trong fixture backend. Ba ca Playwright fixture độc lập dùng tổng/số chờ 12/2, 13/3 và 14/4, rồi bấm đổi trạng thái, lọc ngày, qua trang và tải lại. Bảng dùng bộ lọc, thẻ dùng toàn bộ lịch sử cá nhân. | Mã fixture tiền tố `R6-EMPLOYEE`, `R6-TEAM_LEADER` và `R6-MANAGER`. |
| R7 | Hai lượt Manager duyệt 20 và 30 triệu cho cùng dự án có đủ ngân sách. Ví, bộ đếm và journal ghi tăng đúng 50 triệu. Với kế hoạch 40 triệu, duy nhất yêu cầu 20 triệu thành công trong lượt chạy cuối. Dư ứng cuối 31/10 là 5 triệu, về 0 sau đảo ngày 02/11. Tiền nhân viên hoàn thật bằng 0. | Hai yêu cầu tại dự án 6 là `REQ-TEE927F23-1226-008` / `JRN-20261210-44572C5A` và `REQ-TEE927F23-1226-009` / `JRN-20261210-BB7BBDAA`. Dự án 70 ghi `REQ-TC39CFD06-1226-111` / `JRN-20261210-8298A337`. Tạm ứng ID 643, journal gốc ID 189, đảo `JRN-R-8aa45f76-d6ed-4f60-9`. |
| R8 | POI đọc workbook thật và kiểm mã, số dòng, phạm vi phòng ban và tiền từ fixture độc lập. Kết hợp bảng A6 với phiếu gốc/đảo và số hiệu lực 7 triệu, bảng A8 có đủ 2.001 mã cùng ngày và workbook R4 cho hai mốc. | Phòng `T1c3c07db`, dự án `IT1c3c07db`, hoàn chi ID 614 / `JRN-20261210-2FFB4B50`, tạm ứng `REQ-T1C3C07DB-1226-099`. Phòng bị loại ID 63. |

## Workbook đối chiếu độc lập

| Dataset | Vai trò và dữ liệu kiểm |
|---|---|
| `department-budgets` | Manager, CFO, Accountant. Một phòng, ngân sách 20.015.000 đồng, ví phòng 10 triệu, ví dự án 8.005.000 đồng, chi phí 3 triệu và dư ứng 2 triệu. |
| `department-employees` | Manager, CFO, Accountant. Sáu mã nhân viên đúng phòng. Một Employee có dư 2 triệu. Manager lọc phòng ngoài phạm vi nhận 0 dòng. |
| `project-cost-details` | Manager, Team Leader, CFO, Accountant. Một dòng đúng mã dự án và giai đoạn. Chi phí ở bộ đếm và journal cùng 3 triệu, chênh lệch 0. |
| `advance-balances` | Admin, CFO, Accountant, Manager, Team Leader, Employee. Một dòng đúng mã khoản ứng và phòng, giải ngân và còn dư 2 triệu, tiền hoàn thật bằng 0. |
| `journals`, `account-balances` | Accountant. Hai dòng có cùng mã journal và đúng nguồn, Nợ và Có đều 3 triệu. Tài khoản `PROJECT_EXPENSE` ghi số đầu 0, Nợ 3 triệu, Có 0, số cuối 3 triệu. |
| `my-payslips`, `bank-statements` | Employee đọc số hiệu lực riêng cho phiếu đảo và phiếu thay thế. Accountant đọc đúng danh sách 2.001 mã và đúng dòng tại hai kỳ R4. Bộ kiểm tra quyền live tải workbook từ catalog theo vai trò, còn các khẳng định nội dung dựa vào POI. |

## Chạy lại

- Backend từ `backend/` với Java 21, PostgreSQL 16 và DB có tên chứa `ledger_review`. Đặt `IFMS_TEST_DATABASE_URL`, `IFMS_TEST_DATABASE_USER` và `IFMS_TEST_DATABASE_PASSWORD`, rồi chạy `mvnw.cmd -o test`. Flyway chạy trên DB trống và ca schema cũ giả lập. Kết quả 48 đạt, 0 lỗi, 0 bỏ qua.
- Frontend từ `frontend/`. `npm.cmd run build` đạt với `NEXT_PUBLIC_API_URL=http://127.0.0.1:8080`. `npx.cmd playwright test -c playwright.ledger.config.ts` đạt 25 ca fixture, 0 lỗi, 0 bỏ qua.
- Live dùng Next.js cổng 3100 và backend cổng 8080, Redis và RabbitMQ cục bộ. Seed PostgreSQL qua bộ Maven rồi chạy `npx.cmd playwright test -c playwright.ledger-live.config.ts`. File cấp danh tính `IFMS_LIVE_AUTH_FILE` chỉ dùng lúc chạy và được xóa sau đó. `IFMS_LIVE_FIXTURE_PIN` dùng riêng cho ca hoàn chi fixture. Kết quả 18 đạt, 0 lỗi, 0 bỏ qua.
- `npm.cmd run lint` ghi 10 lỗi và 2 cảnh báo đã có trong bản cơ sở. Bộ đếm ESLint vòng này bằng bộ đếm cơ sở. `git diff --check` đạt.

## Phạm vi bàn giao

- Chủ luồng rút tiếp nhận hợp đồng [sự kiện thông báo](../frontend/docs/API_CONTRACT.md#thông-báo-nội-bộ-cho-phiếu-rút-chờ). Producer phát `WithdrawalPendingRecorded(withdrawalId)` trong giao dịch lưu phiếu chờ. Ca R5 sử dụng producer fixture, kiểm phần đọc phiếu và thông báo nội bộ. Bản nháp A1 được giữ trong patch bàn giao riêng.
- Khi kết nối realtime bị ngắt, chuông cập nhật số chưa đọc qua API ngay khi tab hiển thị lại và tối đa mỗi 15 giây trong tab đang mở. Lượt live cuối đi qua đường cập nhật này.
- Thống kê hồ sơ vận hành chờ bản sao có phép và chứng từ tương ứng. Năm vấn đề ổn định chung và nghiệm thu toàn bộ chức năng theo sáu vai trò thuộc giai đoạn sau.
