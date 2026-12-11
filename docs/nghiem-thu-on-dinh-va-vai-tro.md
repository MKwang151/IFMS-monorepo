# Nghiệm thu IFMS trên dữ liệu thử

## Điều kiện và thứ tự

Gói tài chính cũ được đối chiếu theo [tám mục R1–R8](./ket-qua-nghiem-thu-ifms-vong-1.md). Bản bàn giao có 48 ca backend, 25 ca giao diện dùng phản hồi mô phỏng và 18 ca giao diện dùng API thật. Số ca trong các lần chạy sau có thể bao gồm lại những ca này.

Phạm vi tài chính gồm các nghiệp vụ nội bộ IFMS, nhận lương và hiển thị thông báo kế toán cho phiếu rút đã lưu ở trạng thái chờ. Phần thực hiện nạp hoặc rút qua VNPay và MockBank thuộc người phụ trách tích hợp. Thông báo từ lúc tạo phiếu rút phụ thuộc vào việc phần lưu phiếu phát sự kiện theo [hợp đồng hiện có](../frontend/docs/API_CONTRACT.md).

## Năm vấn đề ổn định

| Vấn đề | Điều kiện đối chiếu | Bằng chứng trong repo |
|---|---|---|
| Phiên đăng nhập | Hai tab cùng hết hạn token chỉ gửi một yêu cầu làm mới. Lỗi mạng tạm thời giữ được biểu mẫu. Phiên cũ trả kết quả muộn không ghi đè lần đăng nhập mới. | [Ca API client](../frontend/tests/stability/api-client.test.mjs), [ca hai tab](../frontend/tests/ledger/session-maintenance.spec.ts) |
| Thông báo | Đánh dấu đã đọc thất bại giữ nguyên mục và số chưa đọc. Lần thử lại cập nhật cả hai tab. Sau mất mạng, mục bỏ lỡ xuất hiện một lần. Phản hồi cũ không lấn át số đếm mới. | [Ba ca thông báo](../frontend/tests/ledger/notification-sync.spec.ts) |
| Nhân sự và phòng ban | Khi Admin điều chuyển nhân sự, hồ sơ, danh sách thành viên và chức vụ trưởng phòng phải khớp sau khi tải lại. Bàn giao chức vụ trước khi chuyển trưởng phòng. Gỡ phòng có chủ đích và chỉnh sửa đồng thời phải giữ đúng phân công cuối cùng. | [Ca PostgreSQL](../backend/src/test/java/com/mkwang/backend/organization/StaffAssignmentIntegrationTest.java), [ca giao diện Admin](../frontend/tests/ledger/staff-assignment.spec.ts) |
| Chứng từ OCR | Hai yêu cầu dùng cùng kết quả quét có hai liên kết tệp độc lập. Kiểm lại số hóa đơn và cảnh báo sau tải lại. Khi sửa số tiền ở yêu cầu thứ hai, hệ thống giữ nguyên tệp và cập nhật cảnh báo chênh lệch. | Ca `cachedReceiptRemainsTraceableOnBothRequestsAfterReload` trong [bộ kiểm thử nghiệp vụ](../backend/src/test/java/com/mkwang/backend/accounting/FinancialWorkflowIntegrationTest.java). Dữ liệu quét đầu vào được tạo trong PostgreSQL. |
| Bảo trì | Phiên đã đăng nhập vào được màn hình bảo trì. Nút thử lại đưa người dùng trở về app khi hệ thống hoạt động. Lỗi 503 riêng lẻ giữ người dùng ở màn hình đang thao tác. | [Ca điều hướng trình duyệt](../frontend/tests/ledger/session-maintenance.spec.ts), [ca Spring MVC](../backend/src/test/java/com/mkwang/backend/config/MaintenanceRoutingTest.java) |

Kết quả sau năm thay đổi là **57/57 ca Maven**, gồm 7 ca nhân sự PostgreSQL, **32/32 ca Chromium** dùng API mô phỏng trên bản build production và **5/5 ca Node** cho API client. Một lần chạy trung gian phát hiện vòng lặp khi ghi người thực hiện thay đổi nhân sự theo email. Bản sửa tra ID bằng JDBC trong callback ghi nhật ký. Ca hồi quy kiểm tra cả giá trị `updatedBy` đã lưu.

Để chạy lại 5 ca Node từ thư mục `frontend`, dùng `node --experimental-transform-types --test tests/stability/api-client.test.mjs` với Node 22. Các bộ Maven và Playwright dùng hướng dẫn trong [báo cáo R1–R8](./ket-qua-nghiem-thu-ifms-vong-1.md).

## Chạy lại bộ kiểm thử theo vai trò

1. Chạy toàn bộ Maven với PostgreSQL thử mới. Giữ một bản mẫu sau khi Maven hoàn tất và dùng một bản sao mới cho mỗi lượt Playwright. Các ca bảng lương, duyệt phiếu và đăng nhập lần đầu tiêu thụ trạng thái ban đầu của dữ liệu thử.
2. Chạy backend tại `127.0.0.1:8080` với Redis và RabbitMQ cục bộ. Build frontend production với `NEXT_PUBLIC_API_URL=http://127.0.0.1:8080`. Tắt nhà cung cấp AI, cô lập các kết nối ra ngoài, dùng địa chỉ `@integration.invalid` để các sự kiện gửi thư chỉ đi qua hàng đợi thử.
3. Lấy hậu tố từ email người nhận phiếu lương có mã `R5-%`. Đăng nhập sáu tài khoản thuộc cùng hậu tố và lưu phần `data` theo khóa `ADMIN`, `CFO`, `ACCOUNTANT`, `MANAGER`, `TEAM_LEADER`, `EMPLOYEE` vào file JSON tạm của `IFMS_LIVE_AUTH_FILE`. Các tài khoản và PIN kiểm thử nằm trong [FinancialWorkflowIntegrationTest](../backend/src/test/java/com/mkwang/backend/accounting/FinancialWorkflowIntegrationTest.java).
4. Thêm khóa `ONBOARDING` gồm `user.email` và `temporaryPassword` của tài khoản `employee-alt.<hậu tố>@integration.invalid`. Trên bản sao vừa tạo, đặt `is_first_login = true` cho riêng tài khoản này. Nhân viên thử đã có hồ sơ và ví. Thêm khóa `OCR` gồm phiên đăng nhập của người sở hữu hai yêu cầu trong ca `cachedReceiptRemainsTraceableOnBothRequestsAfterReload`, cùng mảng `requests` chứa ID yêu cầu gốc và yêu cầu dùng lại theo thứ tự. Có thể tìm cặp này trong bảng `document_extractions` bằng `provider='fixture'`, `file_name='receipt.pdf'`, cùng `user_id` và `file_hash`, hai `request_id` khác nhau.
5. Thêm khóa `PAYROLL_EMPLOYEE` chứa phiên của một nhân viên thử riêng có hồ sơ, ví và dư tạm ứng bằng 0. Lượt này dùng cùng tài khoản với `OCR`. Đặt `IFMS_LIVE_FIXTURE_PIN` theo fixture Maven và chạy `npx playwright test -c playwright.ledger-live.config.ts` trong `frontend`. Python 3 dùng thư viện chuẩn để điền workbook mẫu. Có thể chỉ định đường dẫn Python qua `IFMS_TEST_PYTHON`. Cấu hình Playwright tự chạy frontend ở cổng 3100. Nếu đã chạy Next.js riêng, dùng cấu hình Playwright tương đương trỏ đến frontend đó. Xóa file phiên tạm sau khi chạy.

## Nghiệp vụ đối chiếu theo vai trò

| Vai trò | Thao tác và dữ liệu được đối chiếu | Bên nhìn thấy kết quả |
|---|---|---|
| Admin | So ma trận quyền với cơ sở dữ liệu. Tạo tài khoản và mã nhân viên, cập nhật hồ sơ, khóa/mở, cấp lại mật khẩu, chuyển hoặc gỡ phòng. Tạo phòng, bàn giao trưởng phòng. Lưu cấu hình và tìm đúng bản ghi audit, người thực hiện, giá trị trước/sau. | Manager và Trưởng nhóm tìm lại người đó bằng email và thấy tên mới. Admin mở lại hồ sơ và tải Excel theo bộ lọc audit. [Ca Admin](../frontend/tests/ledger-live/admin-roles.spec.ts) |
| CFO | Duyệt hoặc từ chối phiếu xin cấp ngân sách phòng ban. Theo dõi số tiền thực duyệt và lý do từ chối. | Manager thấy quyết định trên cùng mã phiếu. Với phiếu được duyệt, ngân sách phòng tăng, quỹ công ty giảm cùng số tiền và Kế toán thấy bút toán. [Ca duyệt](../frontend/tests/ledger-live/project-roles.spec.ts), [đối chiếu sổ](../frontend/tests/ledger-live/workflows.spec.ts) |
| Manager | Lập và cập nhật dự án, phân công trưởng nhóm, kiểm thành viên phòng, giải quyết yêu cầu cấp vốn dự án. Khi tự xin ngân sách, màn hình nêu đúng CFO là người duyệt. | Trưởng nhóm thấy dự án và khoản cấp vốn. CFO thấy đề nghị của phòng. Sau khi Manager hủy, hồ sơ của Manager lưu trạng thái đã hủy. [Ca dự án](../frontend/tests/ledger-live/project-roles.spec.ts), [ca hủy phiếu](../frontend/tests/ledger-live/role-navigation.spec.ts) |
| Trưởng nhóm | Quản lý giai đoạn, hạn mức danh mục và thành viên. Duyệt/từ chối yêu cầu cá nhân. Theo dõi phiếu đã duyệt cả lúc Kế toán mới xác nhận chứng từ. | Nhân viên thấy dự án theo phân công, trạng thái và lý do của đúng phiếu. Kế toán thấy phiếu được duyệt trong hàng chờ. [Ca dự án và duyệt](../frontend/tests/ledger-live/project-roles.spec.ts), [ca hoàn chi](../frontend/tests/ledger-live/workflows.spec.ts) |
| Kế toán | Lọc hàng chờ, xác nhận chứng từ hoàn chi, thanh toán và kiểm hai bút toán. Chạy kỳ lương, khấu trừ tạm ứng, đối chiếu phiếu gốc/đảo/thay thế. Truy nguồn từ sổ đến phiếu, kiểm kỳ kế toán, sao kê và xuất Excel. Mở thông báo của phiếu rút đã tồn tại. | Nhân viên nhận đúng lương vào ví một lần, có thông báo liên kết đúng phiếu lương. Khi mở thông báo phiếu rút, số dư và số tiền khóa giữ nguyên. [Ca tài chính](../frontend/tests/ledger-live/workflows.spec.ts), [đối chiếu workbook](./ket-qua-nghiem-thu-ifms-vong-1.md) |
| Nhân viên | Đăng nhập lần đầu, đặt mật khẩu và PIN, chỉnh hồ sơ, đăng xuất hai tab. Tra dự án, giai đoạn và dư ứng. Gửi rồi hủy yêu cầu tạm ứng. Tải lại hai hồ sơ dùng cùng hóa đơn. Tra giao dịch theo số tiền có dấu và kiểm phiếu lương. | Trưởng nhóm thấy đúng mã/tiền trong hàng chờ và thấy phiếu rời hàng chờ sau khi hủy. Hai hồ sơ giữ hai tệp riêng. Ví và chi tiết giao dịch khớp chiều tiền. [Ca cá nhân](../frontend/tests/ledger-live/shared-roles.spec.ts), [ca hóa đơn](../frontend/tests/ledger-live/role-navigation.spec.ts) |

Ngoài các thao tác trên, 57 lượt mở mục ở thanh điều hướng đã được đối chiếu với API nghiệp vụ tương ứng. Admin 10, CFO 8, Kế toán 10, Manager 10, Trưởng nhóm 10, Nhân viên 9. Một trang dùng chung được tính một lượt cho mỗi vai trò mở trang đó. Ca mở thông báo phiếu rút của Kế toán được kiểm riêng.

## Chứng từ từ các lượt trước quy tắc 1.000 đồng

Các mã dưới đây thuộc lượt Chromium 41/41 ban đầu trên cùng một bản sao PostgreSQL. Mỗi lần tạo lại dữ liệu thử sinh mã mới.

| Nguồn | Kết quả sau khi bên nhận tải lại |
|---|---|
| Phiếu lương `R5-d95ea609`, ID 7 | Khấu trừ tạm ứng 5.000.000 đồng, ví tăng từ 6.000.000 lên 11.000.000 đồng. Giao dịch 211, bút toán `JRN-20261211-28AC523A`, thông báo 131 mở đúng phiếu. Chạy trả lương lần hai giữ nguyên số dư. |
| Phiếu rút đã lưu `WD-R5-d95ea609` | Kế toán mở từ thông báo 11 đến phiếu 1. Số dư 11.000.000 đồng và tiền khóa 100.000 đồng giữ nguyên. |
| Hoàn chi `REQ-TD95EA609-1226-153` | Bước xác nhận chứng từ giữ nguyên ví. Bước thanh toán tăng ví từ 11.000.000 lên 11.001.000 đồng, ghi giao dịch 213. Hai bút toán `JRN-20261211-F873A527` và `JRN-20261211-D1CF75D3` truy được về yêu cầu 658. |
| Cấp ngân sách `REQ-TD95EA609-1226-146` | Số khả dụng của phòng từ 1.000 lên 2.000 đồng. Quỹ từ 112.088.596 về 112.087.596 đồng. Kế toán đọc được bút toán `JRN-20261211-EB4570A0`. |
| Dự án `PRJ-UATPROJECT-2026-011` | Manager, Trưởng nhóm và Nhân viên thấy cùng mã. Khi thử lưu hạn mức 0 và 25.000 trong giai đoạn hạn mức 20.000, hệ thống từ chối và giữ nguyên cả hai dòng 10.000. Lưu lại 0 và 20.000 thành công. Các thao tác thêm, sửa vị trí và gỡ thành viên đã đi qua giao diện. |

Ca bàn giao chạy thêm trên một bản sao mới. Manager chuyển dự án `PRJ-UATHANDOVE-2026-011` từ Trưởng nhóm 75 sang 259. Người mới tạo được giai đoạn `PH-HANDOVERPH-11`. Người cũ vẫn xem được trong phạm vi thành viên, và dự án rời danh sách họ quản lý.

Bộ live đầy đủ trước khi áp dụng ngưỡng mới đạt 48 ca, 0 lỗi, 0 bỏ qua. Các mã và số dư ở mục này dùng để đối chiếu lượt cũ.

Các nhánh bổ sung đã đối chiếu được trong cùng luồng:

- CFO duyệt 700 đồng cho phòng, Manager duyệt 300 đồng cho dự án. Người gửi, số dư và bút toán ghi đúng số thực duyệt. Từ chối cấp dự án giữ nguyên ngân sách. Trưởng nhóm duyệt 70 đồng cho một đề nghị tạm ứng, sau đó Kế toán từ chối và giải phóng đúng 70 đồng đã giữ. [Các ca phê duyệt](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- Nhân viên nhận 2.500 đồng tạm ứng, quyết toán chứng từ 1.000 đồng và hoàn 1.500 đồng qua màn tạm ứng nội bộ. Sổ ghi nhận ba sự kiện riêng. Liên kết thông báo cũ của Kế toán mở lại được chính chứng từ đã xử lý ở chế độ chỉ đọc. Mã sai và hồ sơ ngoài phạm vi giữ đúng trạng thái. Lỗi máy chủ có thể thử lại. [Ca quyết toán](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca liên kết cũ](../frontend/tests/ledger/disbursement-history.spec.ts)
- Kế toán tạo kỳ thử còn trống vào tháng 01/2100, tải mẫu Excel, nhập một nhân viên, sửa thưởng từ 200 lên 700 đồng và chi 1.900 đồng đúng một lần. Nhân viên mở cùng phiếu từ thông báo. Kiểm nút in và chế độ in của Chromium với mã phiếu hiện rõ, thanh điều hướng được ẩn. [Ca tạo và chi kỳ lương](../frontend/tests/ledger-live/payroll-entry.spec.ts)

## Ngưỡng tiền của yêu cầu

Khi lập phiếu mới hoặc đổi số tiền của phiếu đang chờ, số tiền tối thiểu là **1.000 đồng**. Với `REIMBURSE`, nhân viên được quyết toán khoản dư dương dưới mức này bằng đúng toàn bộ số dư của khoản ứng mình sở hữu, đúng dự án, giai đoạn và danh mục. Ví dụ, khi còn 600 đồng, số hợp lệ là 600 đồng. Cả 599 đồng và 601 đồng đều bị từ chối. Phiếu thông thường vẫn có thể được duyệt một phần dưới 1.000 đồng. [Hợp đồng API](../frontend/docs/API_CONTRACT.md)

Migration V43 đánh dấu phiếu quyết toán mới hoặc đã đổi số tiền dưới ngưỡng để kiểm lại toàn bộ dư tại bước duyệt và ghi sổ. Hồ sơ trước quy tắc giữ số tiền cũ khi chỉ sửa mô tả. Khi dư thay đổi giữa các bước, phiếu yêu cầu đủ dư cũ bị từ chối. Ca Excel xác nhận số dòng lỗi và cả lô chưa ghi khi một dòng dưới ngưỡng. [Ca PostgreSQL](../backend/src/test/java/com/mkwang/backend/accounting/FinancialWorkflowIntegrationTest.java)

Lượt hồi quy đầu với quy tắc mới đạt 49 ca live và phát hiện một lỗi ở ô sửa tiền. Khi trình duyệt chọn cả số đã định dạng `1.200` và điền `1000`, ô đổi định dạng lúc nhận focus, làm mất vùng chọn. API nhận `12001000` trên bản sao thử. Ô nhập trong biểu mẫu yêu cầu nay giữ nguyên giá trị khi nhận focus. Ca hồi quy kiểm cả số tiền được gửi trong yêu cầu PUT và số tiền đã lưu. [Ca sửa phiếu tạm ứng](../frontend/tests/ledger-live/approval-outcomes.spec.ts)

### Chứng từ quyết toán ở lượt chốt ngưỡng ngày 11/12/2026

Hai ca đi qua trình duyệt với Nhân viên, Trưởng nhóm và Kế toán trên cùng một bản sao sạch của `ifms_ledger_review_min02`. Nhân viên lập và sửa phiếu, Trưởng nhóm duyệt đủ dư, Kế toán nhập đúng số tiền chứng từ và ghi sổ. API từ chối số 999 đồng ở phiếu tạm ứng mới, các mức 599 và 601 đồng ở ca thứ nhất, các mức 600,49 và 600,51 đồng ở ca thứ hai, cùng yêu cầu từ một nhân viên khác. Quyền sở hữu được kiểm bằng một tài khoản fixture đã hoàn tất thiết lập. Hai ca dùng cùng dự án 24, giai đoạn 12 và danh mục 1. Bước tải tệp dùng phản hồi Cloudinary mô phỏng. [Ca live](../frontend/tests/ledger-live/settlement-remainder.spec.ts)

| Dư trước quyết toán | Phiếu tạm ứng | Phiếu quyết toán | Dư ứng và bút toán | Ví ngay trước và sau ghi sổ |
|---:|---|---|---|---:|
| 600 đồng | `REQ-T4E03F4C5-1226-168` (ID 682) | `REQ-T4E03F4C5-1226-169` (ID 683) | Dư ID 519 về 0. Một `REIMBURSE_SETTLED` 600 đồng, `JRN-20261211-5C71E176` (ID 231). | 6.001.600 → 6.001.600 đồng |
| 600,50 đồng | `REQ-T4E03F4C5-1226-177` (ID 684) | `REQ-T4E03F4C5-1226-178` (ID 685) | Dư ID 520 về 0. Một `REIMBURSE_SETTLED` 600,50 đồng, `JRN-20261211-D765DA33` (ID 234). | 6.002.200,50 → 6.002.200,50 đồng |

Lượt cuối cũng kiểm số duyệt một phần 700 đồng của CFO, 300 đồng của Manager và phần giữ 70 đồng từ duyệt của Trưởng nhóm. Phiếu lương `R5-4e03f4c5` (ID 7) khấu trừ 5 triệu, ví tăng đúng 5 triệu một lần và thông báo 494 mở đúng phiếu. Giao dịch 236 khớp bút toán `JRN-20261211-BC3BA8EB`. Accountant mở phiếu rút chờ đã lưu `WD-R5-4e03f4c5` (ID 1) từ thông báo 12. Ví giữ 11.002.200,50 đồng và tiền khóa giữ 100.000 đồng.

### Kết quả hồi quy của lượt chốt ngưỡng

| Bộ kiểm thử | Đạt | Lỗi | Bỏ qua | Tệp kết quả |
|---|---:|---:|---:|---|
| Maven/PostgreSQL | 61 | 0 | 0 | `maven-61-passed-min02.log` |
| Node | 5 | 0 | 0 | `node-stability.log` |
| Chromium với API mô phỏng | 35 | 0 | 0 | `stability-browser-results.json`, `stability-browser.log` |
| Chromium với API thật, đủ sáu vai trò | 50 | 0 | 0 | `role-browser-results.json`, `round1-playwright-live.log` |

Production build đạt. ESLint trên bốn tệp frontend sửa trong lượt chốt có 0 lỗi và 0 cảnh báo. Kết quả ESLint toàn frontend trước bản sửa ô nhập ghi 10 lỗi và 2 cảnh báo đã có từ bản cơ sở. Kết quả Maven được tái sử dụng vì lượt chốt chỉ sửa giao diện và các ca trình duyệt. Hai bộ Chromium đều chạy lại trên build cuối.

Tệp tổng hợp máy đọc `final-summary.json` và bằng chứng hai ca `settlement-remainder-evidence.json` nằm cùng các log trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/minimum-final/`. Thư mục cũng có `next-production.log`, `eslint-minimum-files.json` và hai runner. Từ gốc repo, `Run-StabilityUi.ps1` build và chạy Chromium mô phỏng. `Run-RoleReviewLive.ps1 -Database ifms_ledger_review_min02` tự tạo bản sao fixture sạch và chạy bộ sáu vai trò.

## Đối chiếu bổ sung dashboard và cấu hình

`totalWalletBalance` của Admin tiếp tục là tổng số dư tất cả ví `USER`. Thẻ mang nhãn “Tổng số dư ví cá nhân”. Khi API chính gặp lỗi, Admin vẫn đọc tài khoản, phòng ban và audit bằng các endpoint của mình. Thẻ ví báo chưa tải được và có nút thử lại. CFO và Kế toán đọc quỹ công ty theo quyền hiện có. [Hợp đồng dashboard gốc](../backend/docs/project_1/DASHBOARD_API.md) · [Hợp đồng frontend](../frontend/docs/API_CONTRACT.md)

| Cấu hình | Đối chứng PostgreSQL cục bộ |
|---|---|
| Giới hạn số tệp và dung lượng | Hồ sơ ID 646 có hai tệp khi chính sách cũ cho phép. Sau khi hạ còn một tệp, tối đa 1 MiB, sửa mô tả giữ đủ hai tệp. Tạo hoặc thay danh sách vượt giới hạn bị từ chối. Thay bằng một tệp đúng 1.048.576 byte thành công. |
| Tuổi thông báo đã đọc | Khi giữ ba ngày, dọn 0 bản. Khi hạ xuống một ngày, chỉ xóa bản ID 13 đã đọc hai ngày. Bản ID 14 vừa đọc và hai bản ID 15–16 chưa đọc được giữ. Bấm đọc hết rồi dọn lại xóa 0 bản. V44 bắt đầu thời hạn tại lúc nâng cấp cho bản đã đọc cũ thiếu ngày đọc. |
| PIN, refresh token và đơn vị tiền | Admin thấy giá trị có hiệu lực ở chế độ chỉ đọc. PIN và thời hạn refresh đọc từ cấu hình triển khai, đơn vị tiền là VND. Gửi cập nhật các khóa này trực tiếp cũng bị từ chối. |

### Kiểm tra bổ sung theo vai trò

| Vai trò | Thao tác và đối chứng cục bộ |
|---|---|
| Admin | Đối chiếu thẻ ví cá nhân với API chính và quyền quỹ công ty. Khi mô phỏng lỗi của riêng API dashboard, các nguồn dự phòng theo quyền vẫn hiện số, thẻ ví báo chưa tải được và nút thử lại khôi phục số gốc. Khóa tài khoản thử trên UI khiến lần đăng nhập thường trả 401. Mở khóa cho đăng nhập lại và Manager thấy cùng phân công. |
| CFO | Duyệt thực cấp 700 đồng từ phiếu 1.000 đồng. Tổng đã duyệt tháng tăng 700 đồng, quỹ công ty giảm 700 đồng. Xem dòng sao kê đã được Kế toán ghép qua Excel. |
| Kế toán | Thẻ số dư quỹ giảm cùng 700 đồng. Thử sai chiều và xác nhận dòng đúng chiều trong workbook sao kê. Chi tiết phiếu lương hiển thị bốn số cuối tài khoản của Nhân viên. |
| Manager | Duyệt thực cấp 300 đồng từ phiếu 1.000 đồng. Thẻ ngân sách khả dụng của phòng thể hiện phần tăng ròng 400 đồng sau hai lượt cấp. |
| Trưởng nhóm | Thẻ số dư cá nhân khớp endpoint ví của Trưởng nhóm. Người gửi thấy số thực cấp 300 đồng trên đúng phiếu cấp vốn dự án. |
| Nhân viên | Thẻ số dư cá nhân khớp endpoint ví của Nhân viên. Sau khi Admin đổi giới hạn tệp, biểu mẫu lập phiếu lấy giới hạn mới và chặn tệp thử vượt dung lượng. Lưu thông tin nhận lương giả trong hồ sơ, tải lại đối chiếu. Admin đọc dữ liệu đầy đủ qua API đang được cấp quyền. Giao diện chi tiết tài khoản Admin hiện chưa có trường ngân hàng. |

Ca dashboard, khóa tài khoản và giới hạn tệp nằm trong [bộ Chromium đối chiếu bổ sung](../frontend/tests/ledger-live/zz-role-review.spec.ts). Ca thực cấp và thẻ số liệu dùng [bộ duyệt một phần](../frontend/tests/ledger-live/approval-outcomes.spec.ts). Ca tài khoản lương và sao kê dùng [bộ nhập và chi kỳ lương](../frontend/tests/ledger-live/payroll-entry.spec.ts).

Ca chạy đích của Manager, Trưởng nhóm và Nhân viên đã đạt. Trưởng nhóm tạo hai danh mục trên giai đoạn `PH-UATPHASE1E-12` của dự án `PRJ-UATPROJECT-2026-011`. Sau khi ghi chứng từ `REQ-T77DA1D99-1226-173` qua API nghiệp vụ, màn Trưởng nhóm chặn gỡ danh mục 7 đã có chi tiêu và cho gỡ danh mục 6 chưa dùng. Nhân viên tải lại, thấy danh mục 6 biến mất khỏi biểu mẫu và vẫn tra được danh mục 7 trong phiếu cũ. Manager thấy 1.000 đồng chi phí đã xác nhận. Tổng chi phí dự án theo phòng của Admin tăng đúng 1.000 đồng từ −3.000.000 lên −2.999.000 đồng trong bộ dữ liệu có bút toán đảo. [Ca dự án và danh mục](../frontend/tests/ledger-live/project-roles.spec.ts)

### Phạm vi đối chứng sổ và Excel

| Luồng | Qua giao diện Chromium | Qua API và dữ liệu thử |
|---|---|---|
| Sổ và nguồn chứng từ | Kế toán lần theo phiếu, giao dịch và journal, xem khấu trừ lương, xem căn cứ sao kê ở hai thời điểm và tải workbook. Nhánh từ ngoại lệ đóng kỳ sang ghi bổ sung nguồn thiếu journal đã được thao tác qua Chromium với API mô phỏng. | PostgreSQL kiểm đóng kỳ sau khi ghi bổ sung đúng một journal, giữ số dư và chi phí, chặn nguồn trước mốc mở sổ, trả `alreadyRecorded` khi lặp lại. [Kết quả R1, R2 và R4](./ket-qua-nghiem-thu-ifms-vong-1.md) |
| Xuất Excel | `/data-exchange` cho tải bộ dữ liệu theo quyền và bộ lọc. Các ca live kiểm điều hướng, quyền và thao tác tải. Nhập Excel nằm ở màn nghiệp vụ tương ứng. | Apache POI đọc workbook thực để đối chiếu mã và số tiền, phiếu gốc/đảo/thay thế, phạm vi phòng và đủ 2.001 dòng sao kê. [Kết quả R8](./ket-qua-nghiem-thu-ifms-vong-1.md) |
| Nhập lương và sao kê | Từ màn nghiệp vụ Kế toán, tải mẫu, nhập và chi kỳ lương. Từ màn đối chiếu, thử workbook sao kê sai chiều, sửa đúng chiều và xác nhận. CFO mở cùng dòng đã ghi qua màn đối chiếu của mình. | Cả hai API theo vai trò trả cùng dòng `MATCHED` và giao dịch được ghép. Bộ PostgreSQL và POI kiểm thêm lô trùng giao dịch hoặc dữ liệu đổi sau preview, gồm trường hợp cả lô dừng ghi. [Ca live](../frontend/tests/ledger-live/payroll-entry.spec.ts) · [Kết quả R3](./ket-qua-nghiem-thu-ifms-vong-1.md) |

Tại lượt đối chiếu bổ sung, ghi bổ sung nguồn từ ngoại lệ rồi đóng kỳ và ghép sao kê thủ công vẫn chờ thử qua trình duyệt với API thật. Lượt nghiệm thu thao tác sổ cái bên dưới bổ sung đối chứng cho hai đường thao tác này. Luồng ghép theo mã giao dịch qua nhập workbook có bằng chứng live ở cả hai lượt.

### Chốt hồi quy bổ sung ngày 11/12/2026

Lượt live dùng một bản sao mới của `ifms_ledger_review_docs02`, với PostgreSQL, Redis, RabbitMQ, backend và bản build production trên localhost. Runner giới hạn phân giải tên miền của JVM cho dịch vụ cục bộ. Lượt chạy đích ban đầu đạt 6/7. Ca danh mục cần tải lại giai đoạn đã cập nhật và kiểm đúng hành vi nút gỡ hiện tại là báo lý do giữ danh mục đã có chi tiêu. Sau khi chỉnh ca kiểm thử, lượt chạy đích đạt 1/1 và ca này tiếp tục đạt trong bộ đầy đủ.

| Bộ kiểm thử | Đạt | Lỗi | Bỏ qua | Tệp kết quả |
|---|---:|---:|---:|---|
| Maven/PostgreSQL | 63 | 0 | 0 | `round1-maven.log` |
| Chromium với API mô phỏng | 35 | 0 | 0 | `stability-browser-results.json`, `stability-browser.log` |
| Chromium với API thật, đủ sáu vai trò | 54 | 0 | 0 | `role-browser-results.json`, `round1-playwright-live.log` |

Build production đạt. ESLint trên tám tệp frontend của đợt bổ sung có 0 lỗi và 0 cảnh báo. Kết quả Node 5/5 ở lượt chốt ngưỡng được dùng lại cho API client. Tệp tổng hợp `role-review-evidence.json`, các log trên, `next-production.log`, `eslint-addendum.json` và runner nằm trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/role-addendum/`.

| Đối chứng | Mã và số liệu của bộ đầy đủ |
|---|---|
| Dashboard Admin và tài khoản | Tổng ví cá nhân 62.019.710,50 đồng, quỹ công ty 112.111.996 đồng. Admin nhận 403 từ API quỹ công ty. Khóa tài khoản thử 83 trả 401 khi đăng nhập, mở khóa cho đăng nhập và giữ phân công dự án 24. |
| Thực cấp từng cấp | `REQ-T77DA1D99-1226-171` cấp phòng 700 đồng và `REQ-T77DA1D99-1226-172` cấp dự án 300 đồng. Tổng tháng CFO 368.210.000 → 368.210.700 đồng. Quỹ công ty 117.118.596 → 117.117.896 đồng. Ngân sách phòng còn 400 đồng sau hai phiếu. |
| Danh mục và chi phí | Dự án `PRJ-UATPROJECT-2026-013`, giai đoạn `PH-UATPHASEDC-21`, gỡ danh mục 6, giữ danh mục 7 đã dùng trên `REQ-T77DA1D99-1226-176`. Manager thấy 1.000 đồng chi phí xác nhận. API thống kê phòng của Admin từ −2.999.000 lên −2.998.000 đồng. |
| Lương và sao kê | `PSL-EM0fd03aa1-0100` trả 1.900 đồng, journal `JRN-20261211-17077A2A`. Kế toán nhập sao kê giả `UAT-BOOKED-0BE4C72C` (ID 2572), CFO và Kế toán cùng thấy `MATCHED` với `TXN-DB86483B` (ID 235). Phiếu lương hiển thị đuôi tài khoản `1926`. |
| Lương khấu trừ và thông báo | `R5-77da1d99` khấu trừ 5 triệu đồng, ví tăng đúng 5 triệu đồng một lần. Journal `JRN-20261211-E91D7F18`, thông báo 612. Kế toán mở đúng phiếu rút chờ đã lưu `WD-R5-77da1d99` từ thông báo 12. Ví vẫn 11.003.200,50 đồng và tiền khóa 100.000 đồng. |

Khi chạy lại quy tắc quyết toán, cả hai phiếu đạt trạng thái `PAID`, dư ứng về 0 và ví giữ nguyên tại bước ghi sổ.

| Dư trước quyết toán | Phiếu tạm ứng | Phiếu quyết toán | Dư ứng và bút toán | Ví trước và sau ghi sổ |
|---:|---|---|---|---:|
| 600 đồng | `REQ-T77DA1D99-1226-178` (ID 690) | `REQ-T77DA1D99-1226-194` (ID 691) | Dư ID 519 về 0. `REIMBURSE_SETTLED` 600 đồng, `JRN-20261211-63E392CE` (ID 241). | 6.002.600 → 6.002.600 đồng |
| 600,50 đồng | `REQ-T77DA1D99-1226-195` (ID 692) | `REQ-T77DA1D99-1226-180` (ID 693) | Dư ID 520 về 0. `REIMBURSE_SETTLED` 600,50 đồng, `JRN-20261211-D27970F7` (ID 244). | 6.003.200,50 → 6.003.200,50 đồng |

## Nghiệm thu thao tác sổ cái ngày 11/12/2026

Ca kiểm dùng bản sao PostgreSQL mới của `ifms_ledger_review_close01`, cùng backend, Redis, RabbitMQ và bản build frontend production trên localhost. SQL dựng trạng thái lịch sử thiếu bút toán và dữ liệu đầu vào giả. Kế toán thao tác ghi bổ sung, đóng kỳ, ghép thủ công, đảo chứng từ và thay phiếu lương từ giao diện qua API thật. Các ca dùng API và SQL để đối chiếu bản ghi đã lưu, tiền và chi phí. Workbook được tải từ giao diện tương ứng và kiểm tra trực tiếp nội dung dòng đã xuất.

Hai lỗi truy vết được sửa trong đợt này. Liên kết từ kỳ sang nguồn hoặc bút toán giữ kỳ để quay lại. Bút toán đảo quay về bút toán gốc rồi về đúng danh sách đang lọc. Journal lương mở được phiếu nguồn với đường quay lại. Màn chi tiết sao kê cho CFO và Kế toán cùng thấy mã giao dịch IFMS đã ghép và lý do lưu lúc xác nhận. API trả lỗi nghiệp vụ khi dòng đã được ghép trước đó.

Chạy lại từ gốc repo với `Run-RoleReviewLive.ps1 -Database ifms_ledger_review_close01`. Runner sao DB mẫu, cấp phiên cho từng vai trò và truyền đường dẫn JDBC và chương trình đọc SQL thử riêng qua `IFMS_LIVE_FIXTURE_DB_JAR` và `IFMS_LIVE_FIXTURE_DB_READER`. Bộ thử sổ cái giới hạn thao tác SQL ở DB clone `ifms_ledger_review_run…` trên cổng 55439. [Bộ Chromium sổ cái](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts) · [Hợp đồng API](../backend/docs/project_2/ledger-api-contract.md)

Các lượt chạy đích lần lượt sửa cách đọc UTF-8 từ PostgreSQL và cách chọn nút, ô tiền, trạng thái trên Chromium. Một lượt dừng khi backend thử khởi động lâu hơn giới hạn 60 giây. Runner tăng mốc chờ lên 180 giây. Lượt đầy đủ trước khi cập nhật ca ghép đạt 57/58. Dòng thử nằm trên trang 2 của ngày có 63 dòng sao kê. Ca sửa dùng nút **Trang sau** của Kế toán và đối chiếu cùng trang sau tải lại ở CFO.

### Kết quả trên bản sao sạch

| Ca | Thao tác và số liệu đối chứng |
|---|---|
| Ghi bổ sung và đóng kỳ | Kỳ `2003-10` báo thiếu journal cho `REQ-TBCB5C2E1-1226-200` (ID 697). Kế toán mở nguồn, quay lại kỳ, chọn ghi bổ sung, điền chứng từ `REC-5155786D` và căn cứ, xem trước, xác nhận rồi quay lại đóng kỳ. Tải lại thấy **Đã đóng**. Journal `JRN-20031031-FE5A4698` (ID 250) có Nợ = Có = 1.100 đồng. Có đúng một phân bổ 1.100 đồng (ID 19). Gửi lại trả `alreadyRecorded`. Ví dự án giữ 14.001.799,50 đồng, ví nhân viên giữ 11.004.200,50 đồng và chi phí giữ 4.300,50 đồng. Workbook nhật ký theo đúng ngày và nguồn có hai dòng cân bằng. |
| Ghép sao kê thủ công | Từ trang 2, Kế toán chọn `TXN-076148C2` (ID 248) và nhập căn cứ cho dòng `UAT-MANUAL-914836AA` (ID 2573, `OUT` 2.360 đồng). Sau tải lại, CFO và Kế toán cùng xem mã, căn cứ và `MATCHED`. Dòng sai chiều 2574 và dòng thử dùng trùng giao dịch 2575 bị từ chối, cùng với lần thử ghép lại dòng 2573. Ví nhân viên giữ 4.260 đồng, quỹ giữ 112.109.636 đồng. Sổ giữ 241 journal và tổng Nợ = Có = 1.460.997.462 đồng. Workbook xác nhận đúng ngày, chiều, ID giao dịch và trạng thái ghép. |
| Đảo hoàn chi | Từ phiếu `REQ-TBCB5C2E1-1226-203` (ID 698), Kế toán mở journal thanh toán và bấm **Đảo toàn phần nghiệp vụ**. Journal thanh toán `JRN-20261211-51F90D63` (ID 253) và xác nhận `JRN-20261211-CF0ED6A3` (ID 252) có hai journal đảo tương ứng ID 254 và 255. Mỗi journal có Nợ = Có = 1.230 đồng. Phân bổ chứng từ ID 20 có dòng đảo ID 21. Chi phí 4.300,50 → 5.530,50 → 4.300,50 đồng và cả hai ví về số trước thanh toán. Nhân viên mở lại và thấy phiếu đã đảo. Thử lại giữ nguyên bốn bút toán. Workbook theo nguồn có đủ bốn journal. |
| Thay phiếu lương | Từ journal `JRN-20261211-D60DA8C3` (ID 256), Kế toán bấm **Điều chỉnh phiếu lương**, thêm thưởng 330 đồng và nhập căn cứ. Phiếu gốc `PSL-LEDGER-828B18F7` (ID 16) giữ số 2.890 đồng ở trạng thái đã đảo. Phiếu `PSL-C-16-3aa25054` (ID 17) thực lĩnh 3.220 đồng. Kỳ `PR-2091-04` (ID 13) tính đúng 3.220 đồng. Journal đảo ID 257 và journal thay ID 258 lần lượt cân bằng 2.890 và 3.220 đồng. Ví nhân viên 7.150 → 7.480 đồng, quỹ giảm đúng 330 đồng. Gửi lại nhận cùng ID 17. Hai vai trò tra được lịch sử và workbook của Nhân viên ghi hiệu lực 0 và 3.220 đồng. |

### Hồi quy và bằng chứng máy đọc

| Bộ kiểm thử | Đạt | Lỗi | Bỏ qua |
|---|---:|---:|---:|
| Maven/PostgreSQL | 63 | 0 | 0 |
| Chromium với API mô phỏng | 35 | 0 | 0 |
| Chromium với API thật, đủ sáu vai trò | 58 | 0 | 0 |

Build production đạt. Hai ca quyết toán 600 và 600,50 đồng cũng đạt trong lượt live. Kết quả Node 5/5 của API client được dùng lại. ESLint ghi hai lỗi `react-hooks/set-state-in-effect` có trước đợt này ở trang chi tiết bút toán. Các tệp còn lại trong lần lint theo phạm vi đều đạt.

Thư mục `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/ledger-completion/` có `ledger-completion-evidence.json`, `role-browser-results.json`, `round1-playwright-live.log`, `round1-maven.log`, `stability-browser-results.json` và kết quả ESLint. Bốn workbook kiểm trực tiếp nằm dưới `role-browser-artifacts/` và có đường dẫn trong báo cáo Playwright. Ca thay phiếu lương dùng nhân viên thử có dư ứng bằng 0. Khấu trừ ứng khi chi lương được đối chiếu riêng bởi ca R5 trên cùng lượt live.

### Kiểm tra riêng sau khi sửa lint trang chi tiết bút toán

Trang chi tiết lấy đường quay lại trực tiếp từ URL. Khi đổi mã bút toán hoặc bấm **Thử lại**, trang khởi tạo lượt tải mới. Phản hồi của lượt đã rời bỏ không ghi đè màn hình hiện tại. Hai lỗi ESLint nêu ở lượt 58 ca đã được xử lý bằng cấu hình lint hiện hành.

| Kiểm tra sau sửa | Kết quả | Tệp kết quả |
|---|---|---|
| ESLint trên trang chi tiết bút toán | 0 lỗi, 0 cảnh báo | `eslint-journal-detail.json` |
| TypeScript trong build production | Đạt | `next-production.log` |
| Chromium mô phỏng theo phạm vi | 3 đạt, 0 lỗi, 0 bỏ qua | `stability-browser-results.json`, `stability-browser.log` |
| Chromium với API thật theo phạm vi | 4 đạt, 0 lỗi, 0 bỏ qua | `role-browser-results.json`, `round1-playwright-live.log` |

Ca mô phỏng kiểm chuỗi HTTP 500 → 404 → tải thành công khi thử lại, chuyển nhanh giữa journal khi phản hồi cũ đến muộn, quay về đúng kỳ và giữ bộ lọc danh sách. Ca live kiểm tổng tài khoản, căn cứ khấu trừ sau tải lại, đường quay từ journal đảo về bản gốc và danh sách theo phiếu, cùng đường từ journal lương qua phiếu nguồn về danh sách theo nhân viên. Lượt kiểm riêng dùng lại backend và bản sao dữ liệu thử của lượt 58/58. Các log nằm trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/journal-detail-lint/`.

## Nghiệm thu thao tác theo màn và liên phiên ngày 11/12/2026

Các ca mới dùng Chromium, bản build production, API, RabbitMQ, Redis và một bản sao PostgreSQL cục bộ từ `ifms_ledger_review_close01`. Các bên đọc lại kết quả bằng tài khoản riêng theo vai trò. Với hồ sơ hoàn chi, chỉ phản hồi tải chứng từ lên Cloudinary được thay bằng dữ liệu thử. Với mở sổ, đồng bộ chi phí và khai báo đối soát, ca kiểm tạo trạng thái đầu vào trên DB clone để thao tác nút ghi thật. Số sao kê và thông tin tài khoản đều là dữ liệu giả.

| Thao tác ghi qua giao diện | Vai trò và đối chứng |
|---|---|
| Cấp vốn phòng ban và dự án | Manager gửi từ dashboard, CFO duyệt. Trưởng nhóm gửi từ chi tiết dự án, Manager duyệt. Kiểm mã phiếu, số đề nghị và số thực cấp, số dư theo cấp, phạm vi dự án của Nhân viên và journal cân của Kế toán. [Ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts) |
| Hoàn chi `EXPENSE` | Nhân viên gửi từ biểu mẫu, Trưởng nhóm duyệt, Kế toán xác nhận chi phí rồi trả tiền. Kiểm hồ sơ nguồn, trạng thái, ví và hai bút toán ghi nhận/thanh toán. [Ca hoàn chi](../frontend/tests/ledger-live/zz-acceptance-expense.spec.ts) |
| Nhập Excel theo màn | Admin nhập phòng ban và nhân sự. Manager nhập dự án. Trưởng nhóm nhập giai đoạn, thành viên và hạn mức danh mục trên cùng dự án. Nhân viên nhập yêu cầu ở `/requests`. Kiểm lượt tải mẫu, xem trước, xác nhận ghi, đọc lại và quyền người nhận. Ca sai dùng giai đoạn ngoài dự án và yêu cầu 999 đồng. Lương và sao kê đã có ca riêng ở trên. [Ca Excel theo vai trò](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts) |
| Mở sổ có căn cứ và đồng bộ chi phí | Kế toán xem trước và xác nhận từng thao tác. Kiểm một journal mở sổ, số Nợ/Có, phạm vi và số dư nguồn. Kiểm bộ đếm chi phí khớp journal, Manager đọc lại cùng chi phí và ví giữ nguyên. [Ca thao tác sổ](../frontend/tests/ledger-live/zz-acceptance-ledger.spec.ts) |
| Phạm vi sao kê và số chốt | Kế toán xác nhận phạm vi tài khoản tại đối soát và lưu số chốt ở màn quỹ hệ thống. CFO và Kế toán cùng đọc lại thông tin đối soát. [Ca thao tác sổ](../frontend/tests/ledger-live/zz-acceptance-ledger.spec.ts) |

### Bộ lọc và biểu đồ theo vai trò

| Vai trò | Điều khiển và phạm vi bằng chứng |
|---|---|
| Admin | Dashboard có dòng tiền theo 6 tháng, năm nay và năm 2025, chi phí dự án theo phòng trong tháng và bảng dư ứng tồn. Nhật ký có bộ lọc tài khoản, hành động, ngày, phân trang và xuất tập kết quả, đã có ca mô phỏng kiểm danh sách và workbook. Lượt này lọc Nhân sự theo vai trò, trạng thái và email, đối chiếu một tài khoản theo API. Phòng ban có tìm và phân trang. Kiểm ghi và đọc lại Excel trên hai màn. |
| CFO | Dashboard có thẻ vốn và số đã duyệt. Duyệt ngân sách phòng có tab trạng thái, tìm kiếm và phân trang. Lượt này bấm Đã duyệt, tìm đúng mã, đối chiếu API theo quyền và tải lại. Đối soát có khoảng ngày, căn cứ ngày, thời điểm chốt và chỉ khoản chờ, dùng lại bằng chứng cùng dòng và trạng thái với Kế toán từ các ca sổ cái. |
| Kế toán | Dashboard có bộ chọn kỳ như Admin, trục dòng tiền theo triệu đồng. Sổ cái lọc theo tab, kỳ/ngày, sự kiện và nguồn. Sổ theo tài khoản có thêm tài khoản, nhân viên, phòng ban, dự án, giai đoạn và danh mục. Các ca trước đã kiểm kỳ, nguồn, chiều dữ liệu, điều hướng và xuất theo phạm vi. Giải ngân có tab, loại và tìm mã. Lương có năm/trạng thái. Đối soát dùng các bộ lọc chung với CFO, thêm tìm giao dịch ứng viên khi ghép. |
| Manager | Dashboard có thẻ cấp vốn, ngân sách phòng và dự án. Màn dự án có trạng thái, tìm kiếm và phân trang. Lượt này bấm Đang hoạt động và tìm đúng mã, đối chiếu phạm vi API. Phòng ban lọc theo vai trò Nhân viên và email. Màn duyệt vốn có tab/tìm kiếm, mã duyệt đã kiểm liên vai trò và chưa có ca riêng cho tổ hợp tab/tìm kiếm trên màn này. |
| Trưởng nhóm | Dashboard có thẻ đội/dự án và phiếu. Màn duyệt có tab, loại chi, mã/tên và phân trang. Lượt này bấm Đã duyệt và Chi phí, tìm mã, đối chiếu API và tải lại. Nhóm của tôi lọc theo dự án và email nhân viên. Màn dự án có trạng thái và tìm kiếm, hai bộ lọc này chưa có ca đối chứng riêng trong lượt. |
| Nhân viên | Dashboard có chi tiêu và tạm ứng cá nhân sáu tháng, không có bộ chọn kỳ. Yêu cầu của tôi có trạng thái, loại, ngày và phân trang; ca R6 kiểm thẻ và bảng có lọc/phân trang khi tải lại. Lương có năm/trạng thái. Thông báo có lọc chưa đọc, kiểm hai tab ở lượt liên phiên. |

[Ca biểu đồ và bộ lọc](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts) · [Ca lọc và khôi phục URL](../frontend/tests/ledger/workflows.spec.ts)

Báo cáo & xuất Excel dùng bộ dữ liệu, phạm vi, khoảng ngày và các chiều riêng của từng bộ. Bằng chứng trước đã kiểm workbook thực theo vai trò và khôi phục lựa chọn sau tải lại. Lịch sử ví cá nhân dùng khoảng ngày và phân trang, đọc lại dòng giao dịch thử qua [ca theo vai trò](../frontend/tests/ledger-live/shared-roles.spec.ts). Chưa đối chứng riêng các tổ hợp còn lại của nhật ký Admin, năm/trạng thái lương trên từng vai trò và mọi cặp chiều lọc trên sổ.

Các ca đích cho những bộ lọc còn thiếu ở mốc này được ghi tại [lượt kiểm bộ lọc và thông báo bỏ lỡ](#kiểm-đích-bộ-lọc-và-thông-báo-bỏ-lỡ-ngày-11122026).

### Liên phiên và lỗi đã sửa

- Vai trò trong tab đang mở từng giữ nguyên sau khi Admin lưu. Sau commit, backend phát sự kiện tới chính tài khoản được đổi. Tab đọc lại `/auth/me` khi nhận sự kiện hoặc khi kết nối lại, rồi cập nhật menu và điều hướng theo vai trò hiện hành. Ca chạy dùng cùng phiên tài khoản thử 232 qua Nhân viên → Trưởng nhóm → Nhân viên. Danh sách duyệt trả 200 lúc là Trưởng nhóm và 403 sau khi trở lại Nhân viên.
- Trước sửa, kết nối trực tiếp backend nhận ngay khung `connected`. Qua Next, HTTP 200 trả `Content-Encoding: gzip` nhưng phần thân chưa đến trong thời gian kiểm. Endpoint luồng người dùng trả `Cache-Control: no-cache, no-transform` để trung gian chuyển nguyên dữ liệu SSE. Ca hai tab xác nhận đã nhận khung mở kết nối mới sau khi ngắt, sau đó mỗi tab nhận một sự kiện nghiệp vụ. API và PostgreSQL đối chiếu cùng một thông báo cho đúng người nhận, thời điểm đọc và số chưa đọc. [Ca liên phiên](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts)
- Admin 78 bật/tắt bảo trì khi Nhân viên 83 đang điền phiếu. Nhân viên được đưa sang màn bảo trì, **Thử lại** báo còn bảo trì, rồi về dashboard và mở lại danh sách yêu cầu sau khi Admin tắt. Admin tải lại được màn cấu hình trong thời gian bảo trì.

### Kết quả lượt chốt

| Bộ kiểm thử | Đạt | Lỗi | Bỏ qua | Tệp |
|---|---:|---:|---:|---|
| Maven trên PostgreSQL mới `ifms_ledger_review_sessiondec11` | 63 | 0 | 0 | `round1-maven.log` |
| Chromium với API mô phỏng | 36 | 0 | 0 | `stability-browser-results.json`, `stability-browser.log` |
| Lượt đích cuối sau khi sửa cách chọn dự án thử | 4 | 0 | 0 | `acceptance-ui-final-focused.json`, `acceptance-ui-final-focused.log` |
| Chromium với API thật, đủ sáu vai trò, clone `ifms_ledger_review_rune4adf71a` | 71 | 0 | 0 | `role-browser-results.json`, `round1-playwright-live.log` |

Build production và TypeScript đạt theo `next-production.log`. ESLint trên chín tệp frontend thuộc phạm vi phiên và các ca mới có 0 lỗi, 0 cảnh báo theo `eslint-acceptance.json`. Lượt đầy đủ trước đó đạt 68/70. Hai ca dùng dự án đầu danh sách và chọn nhầm dự án cấp vốn chưa có giai đoạn. Sau khi cả hai dùng mã dự án thử xác định, lượt đích và lượt đầy đủ đều đạt. Lỗi chọn phần tử SVG ở ca biểu đồ được sửa tại test sau khi đối chiếu nhóm nhãn mà Recharts thực sự hiển thị. `acceptance-ui-sse-diagnostic.json` giữ bằng chứng nén luồng trước sửa, còn các lượt kiểm trước được giữ với tên riêng.

| Đối chứng | Mã và số liệu trên clone của lượt 71 ca |
|---|---|
| Manager → CFO → Kế toán | `REQ-TBCB5C2E1-1226-171` đề nghị 1.000 đồng, thực cấp 700. Quỹ công ty từ 117.118.596 xuống 117.117.896 đồng. Journal `JRN-20261211-21FC76EB` ghi Nợ và Có cùng 700 đồng. |
| Trưởng nhóm → Manager → Nhân viên và Kế toán | `REQ-TBCB5C2E1-1226-172` đề nghị 1.000 đồng, thực cấp 300. Số khả dụng phòng từ 0 lên 400 đồng sau hai lượt cấp. Journal `JRN-20261211-CAF2B109` ghi Nợ và Có cùng 300 đồng. |
| Nhân viên → Trưởng nhóm → Kế toán | `REQ-TBCB5C2E1-1226-205` hoàn chi 1.350 đồng, kết thúc ở `PAID`. Chi phí từ 4.300,50 lên 5.650,50 đồng khi xác nhận và giữ nguyên khi trả tiền. Ví từ 11.004.200,50 lên 11.005.550,50 đồng đúng lúc thanh toán. Journal ghi nhận `JRN-20261211-4D6FA901` và journal thanh toán `JRN-20261211-0AD0B6FA` cân 1.350 đồng mỗi bút toán. |
| Admin, Manager và Trưởng nhóm nhập Excel | Phòng ban `X0E1BABFF` (106), nhân sự 333, dự án `PRJ-DNEXCEL882-2026-012` (96), giai đoạn 48, thành viên 83 và danh mục 1 với hạn mức 17.000 đồng. Từng lô có mã trong ba tệp đính kèm `excel-*.json` của báo cáo Playwright. |
| Nhân viên nhập Excel → Trưởng nhóm | Phiếu `REQ-TBCB5C2E1-1226-190` (699) chờ duyệt với 1.500 đồng. Lượt xem trước 999 đồng bị từ chối. |
| Mở sổ và đồng bộ chi phí | Dự án 97 ghi một journal mở sổ `JRN-O-5f25c4c2-192b-48f2-b` (261), Nợ và Có cùng 1.350 đồng. Số nguồn giữ 1.350 đồng, chênh lệch giảm về 0. Dự án `PRJ-ICHIUCHIPH-2026-013` đồng bộ bộ đếm 1.350 về 1.100 đồng theo journal của phiếu 703, ví giữ 2.000 đồng, nhật ký đồng bộ 2. |
| Đối soát Kế toán → CFO | Xác nhận tài khoản thử `IFMS-TEST`, lưu số chốt 11.223.344 đồng lúc 03:57 ngày 11/12/2026 giờ Việt Nam. Hai vai trò thấy `VERIFIED_SCOPE` và chênh 435.191.652 đồng trên cùng mốc. Ví quỹ giữ 112.103.066 đồng. |
| Bảng, biểu đồ và bộ lọc | Dòng tiền tháng từ PostgreSQL là 593.436.396 đồng vào và 481.331.980 đồng ra. Ba kỳ hiển thị đúng trục trên Admin và Kế toán. Chi tiêu và tạm ứng của Nhân viên 83 trong tháng lần lượt là 5.550,50 và 6.005.700,50 đồng. Admin, Manager và Trưởng nhóm cùng tìm đúng Nhân viên 83 trong phạm vi của mình. |
| SSE và đồng bộ đã đọc | Trưởng nhóm từ chối `REQ-TBCB5C2E1-1226-207`. Sau khi kết nối lại, hai tab Nhân viên 83 đều nhận một sự kiện cho thông báo 934. Số chưa đọc là 18 → 19 → 18. PostgreSQL có một bản ghi đúng người nhận và có thời điểm đọc. |
| Hồi quy quyết toán dưới ngưỡng | `REQ-TBCB5C2E1-1226-195` quyết toán đúng 600 đồng, dư ứng 519 về 0, ví giữ 6.002.600 đồng, journal `JRN-20261211-908AB8DE`. `REQ-TBCB5C2E1-1226-199` quyết toán đúng 600,50 đồng, dư ứng 520 về 0, ví giữ 6.003.200,50 đồng, journal `JRN-20261211-EAD2BB42`. |

Tệp `acceptance-evidence.json` có số đạt/lỗi/bỏ qua, số liệu trước/sau, mã bút toán và dữ liệu đối chứng từng ca, gồm các lượt hồi quy ghi bổ sung/đóng kỳ, ghép thủ công, đảo hoàn chi và thay phiếu lương. `role-browser-results.json` giữ báo cáo Playwright gốc và đường dẫn các workbook.

### Cách chạy lại trên dữ liệu thử

Runner, log và tệp JSON nằm trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/browser-acceptance/`. Từ thư mục gốc repo, truyền đường dẫn đầy đủ của runner và dùng DB mẫu cục bộ. Runner tự tạo clone mới và dọn thông tin đăng nhập thử sau khi kết thúc.

```powershell
$review = 'C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/browser-acceptance'
& "$review/Run-RoleReviewLive.ps1" -Database ifms_ledger_review_close01 -Filter 'Browser sessions|Browser funding|Browser acceptance|Browser Excel|Browser ledger|Browser reports'
& "$review/Run-RoleReviewLive.ps1" -Database ifms_ledger_review_close01
& "$review/Collect-BrowserAcceptance.ps1"
```

Hai lệnh Playwright ghi cùng tên tệp kết quả. Chạy riêng hoặc sao lưu kết quả từng lượt trước lệnh tiếp theo. Chạy lệnh tổng hợp sau lượt đầy đủ để lấy mã chứng từ, kết quả theo từng ca và số đạt/lỗi/bỏ qua.

## Kiểm đích bộ lọc và thông báo bỏ lỡ ngày 11/12/2026

Lượt này dùng cùng bản build của lượt 71 ca và clone mới từ `ifms_ledger_review_close01`. Dữ liệu lịch sử lương và nhật ký được nạp vào clone để tạo dòng trúng bộ lọc và dòng đối chứng. Cấp vốn và xác nhận hoàn chi dùng API nghiệp vụ để tạo nguồn trước khi thử điều khiển qua Chromium. Hồ sơ hoàn chi dùng metadata tệp thử.

[Ca bộ lọc](../frontend/tests/ledger-live/zz-filter-followup.spec.ts) · [Ca thông báo bỏ lỡ](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts)

Lượt đích trên clone `ifms_ledger_review_run65d149cc` đạt **12 ca, 0 lỗi, 0 bỏ qua**. Lượt thử đầu đạt 7/11. Bốn ca cần chỉnh dữ liệu nguồn để dự án còn hạn mức cấp vốn, đối chiếu đúng trường trong phản hồi API và tìm đúng ô chọn trên màn sổ. Lượt này chỉ bổ sung ca kiểm thử và tài liệu, dùng lại bằng chứng 71 ca live, 36 ca mô phỏng và 63 ca Maven của bản ứng dụng đang chạy.

| Màn và vai trò | Điều khiển và bằng chứng sau tải lại |
|---|---|
| Duyệt vốn của Manager | Bấm **Đã duyệt** và tìm đúng mã `REQ-TBCB5C2E1-1226-172` (676). Danh sách còn một phiếu `PAID`, 1.000 đồng, thuộc dự án `PRJ-DNKIMLCE59-2026-011`. |
| Dự án của Trưởng nhóm | Bấm **Đang hoạt động** và tìm `ITbcb5c2e1`. Giao diện và API trả duy nhất dự án 24 trong phạm vi Trưởng nhóm, giữ bộ lọc qua tải lại. |
| Phiếu lương cá nhân | Chọn 2025 và **Đã thanh toán** ở màn dùng chung `/payroll`. Sáu tài khoản chỉ thấy phiếu của mình. Mã thử `11-FILTER-78` đến `11-FILTER-83`, thực lĩnh tương ứng 1.478 đến 1.483 đồng. Admin và CFO mở đường dẫn trực tiếp vì menu của hai vai trò không có mục này. |
| Kỳ lương của Kế toán | Chọn 2025 và **Đã hoàn tất**. Kỳ `UAT-FILTER-COMPLETE` (11) có 8.883 đồng thực lĩnh theo PostgreSQL. |
| Nhật ký của Admin | Lọc người thực hiện 78, `UPDATE`, ngày 14–15/02/2025. Trang 1 có 20 dòng, trang 2 có 3 dòng và giữ khi tải lại. Workbook tải từ trang 2 chứa đủ đúng 23 cặp mã đối tượng và mã truy vết, từ `FILTER-dc5eef7c-1` đến `FILTER-dc5eef7c-23`, khớp dữ liệu PostgreSQL. Ba bản ghi khác người, hành động hoặc ngày đều bị loại. |
| Sổ theo tài khoản của Kế toán | Chọn tài khoản `PROJECT_EXPENSE`, ngày 11/12/2026, nghiệp vụ `EXPENSE_VERIFIED` và năm chiều Nhân viên 83, Phòng ban 23, Dự án 24, Giai đoạn 12, Danh mục 1. Đầu kỳ 3.000.000 đồng, một dòng Nợ 1.780 đồng từ `JRN-20261211-6BD8D065` của phiếu `REQ-TBCB5C2E1-1226-182`, cuối kỳ 3.001.780 đồng. Đổi nghiệp vụ sang `PAYROLL_SETTLEMENT` trong cùng phạm vi trả 0 dòng và các số đều 0, giữ sau tải lại. |
| Hai tab Nhân viên mất mạng | Trưởng nhóm từ chối `REQ-TBCB5C2E1-1226-171` khi cả hai tab đang ngắt. API đã thấy thông báo 18 của Nhân viên 83 trước khi nối lại. Sau khi hai tab nhận khung kết nối mới, mỗi tab đọc được đúng một dòng từ danh sách đã lưu. Số chưa đọc **0 → 1 → 0** và PostgreSQL có một bản ghi với thời điểm đọc. Ca này kiểm đọc bù qua API. Lượt 71 ca ở trên có bằng chứng riêng cho sự kiện SSE được phát sau khi nối lại. |

Mỗi tổ hợp đại diện dùng dữ liệu có kết quả và đọc lại đúng phạm vi. Màn sổ kiểm thêm tổ hợp rỗng và đường chuyển sang Excel mang bộ lọc, còn workbook được đọc trực tiếp trong ca nhật ký Admin.

Lượt kiểm riêng trên clone `ifms_ledger_review_run86ef74cc` đạt **3 ca, 0 lỗi, 0 bỏ qua**. Hai ca thông báo kiểm phát sau khi nối lại và phát trong lúc mất mạng. Ca sổ so số ngay khi bấm chọn danh mục và sau tải lại, với journal `JRN-20261211-B27B97A2`. TypeScript đạt. ESLint trên hai tệp kiểm thử có 0 lỗi và 0 cảnh báo.

Runner và kết quả riêng của lượt này nằm trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/filter-followup/`. `filter-followup-evidence.json` có số liệu và mã đối chứng của hai lượt. `role-browser-results.json` giữ đường dẫn workbook và `round1-playwright-live.log` giữ log lượt 12 ca. Thư mục `recheck/` giữ JSON và log lượt 3 ca. Có thể chạy lại từ gốc repo bằng runner trong thư mục này với `-Database ifms_ledger_review_close01 -Filter 'Filter follow-up|Offline follow-up'`.

## Giới hạn để quyết định nghiệm thu vận hành

- Email mời tạo tài khoản, cấp lại mật khẩu và OTP quên mật khẩu cần được nhận ở hộp thư thử của nhà cung cấp. Cờ đăng nhập lần đầu, đổi mật khẩu, PIN, phiên đăng nhập và nhật ký reset đã được kiểm trên máy.
- Chứng từ OCR có đầu vào lưu sẵn hoặc metadata thử. Giới hạn dung lượng dùng kích thước tệp do trình duyệt đọc trước khi tải và metadata do API nhận khi lưu phiếu. Kiểm kích thước thực tại nơi lưu, tải ảnh/PDF thật qua Cloudinary, tải lại URL ký và kiểm chất lượng nhận dạng cần môi trường tích hợp. Ảnh đại diện cũng dùng Cloudinary. Chatbot đã được kiểm ở chế độ dịch vụ tắt, quan sát người dùng tiếp tục dùng biểu mẫu.
- Các số dư, phiếu và bút toán trong báo cáo thuộc dữ liệu thử. Đối soát số dư đầu kỳ và chứng từ lịch sử của dữ liệu vận hành cần bản sao có phép và tài liệu nguồn.
- Đầu nhận sự kiện phiếu rút đã kiểm đến màn hình của Kế toán. Chủ luồng rút phụ trách việc phát sự kiện sau khi lưu phiếu và các bước giao dịch tại VNPay/MockBank.
