# Đối chứng và nghiệm thu IFMS

Mốc cơ sở `221add442e05ac19d01eca8915def2480c415a4c` trên nhánh `Quoosc`. Khi bắt đầu, workspace có tài liệu kế hoạch chưa được Git theo dõi. Flyway cao nhất là V40. Ngày đối chứng theo `Asia/Ho_Chi_Minh`.

## Số đối chứng trước khi sửa

| Ca | Nguồn mẫu | Dữ liệu đầu và kết quả kỳ vọng |
|---|---|---|
| A2-01 | Yêu cầu cấp dự án 20 triệu | Ví và ngân sách khả dụng phòng 100 → 80 → 100 triệu. Khi cấp, Nợ ví dự án/Có ví phòng 20 triệu; khi đảo, hai chiều đổi lại. Với nguồn 100 triệu, giữ 20 triệu và dư ứng 30 triệu thì cam kết thêm tối đa 50 triệu trước giới hạn giai đoạn và danh mục. |
| A3-01 | Yêu cầu ứng 5 triệu | Giải ngân Nợ ứng/Có ví dự án 5 triệu. Đảo Nợ ví dự án/Có ứng 5 triệu; dư ứng 5 → 0 triệu, hoàn thật 0. Ca hoàn thật có giao dịch `ADVANCE_RETURN` và chỉ tiêu hoàn tăng 5 triệu. |
| A4-01 | Yêu cầu hoàn chi 5 triệu | Ngày 31/10, Nợ chi phí/Có phải trả 5 triệu. Ngày 02/11, Nợ phải trả/Có ví dự án 5 triệu; dư phải trả 5 → 0 triệu. Ghi bù giữ nguyên ví. Ca mở sổ Nợ ví dự án/Có đối ứng 10 triệu theo dự án và phòng chủ quản. |
| A5-01 | Phiếu lương đã trả thiếu journal | Kỳ bị chặn dù các journal hiện có cân. Sao kê ghi nhận chờ 31/10, xác nhận 02/11: 1 dòng chờ tại 31/10, 0 dòng tại 30/11. |
| A6-01 | Phiếu lương thu nhập ròng trước khấu trừ ứng 10 triệu | Dư ứng 6 triệu → 1 triệu; Có ứng 5 triệu và Có quỹ 5 triệu thực lĩnh khi không có khoản trừ khác. Phiếu gốc đã đảo 8 triệu và phiếu thay thế 7 triệu → tổng thực lĩnh hiệu lực 7 triệu. |
| A7-01 | Cấp dự án và yêu cầu hoàn chi | Cấp 20 triệu → chi phí 0. Xác nhận 3 triệu → chi phí +3 triệu tháng ghi. Trả tiền → chi phí giữ nguyên. Đảo tháng sau → chi phí tháng sau −3 triệu. |
| A8-01 | Sao kê 0, 2.000 và 2.001 dòng cùng ngày | Danh sách và file theo ngày chứa đầy đủ mã duy nhất. Xác nhận dòng đã ghép giữ nguyên giao dịch đối soát, tạo đúng một xác nhận và không phát sinh dòng sao kê thứ hai. |


## Phạm vi bàn giao

Bàn giao diff workspace trên `Quoosc`, cơ sở `221add442e05ac19d01eca8915def2480c415a4c`. Bản vá A1 đang làm được giữ riêng cho chủ luồng. Nếu tích hợp A1 sau bản này, chủ luồng cần đánh số lại migration bằng phiên bản kế tiếp lúc tích hợp. Các dòng sao kê quỹ công ty vẫn thuộc A8.

## Kết quả theo gói

Lệnh `Maven(ca)` trong bảng nghĩa là chạy từ `backend` với các biến PostgreSQL ở phần dưới, dùng `.\mvnw.cmd "-Dtest=FinancialWorkflowIntegrationTest#tênCa" test`. Dùng DB mới cho toàn bộ ca, vì các ca tạo số liệu đối chứng có thể ảnh hưởng tổng dùng chung và trạng thái khóa kỳ.

| Gói | File và ca chính | Dữ liệu đầu và kỳ vọng | Kết quả và cách chạy lại | Ngoại lệ |
|---|---|---|---|---|
| A0 | `FinancialWorkflowIntegrationTest`, `LedgerLegacyMigrationIntegrationTest` | PostgreSQL 16.9 riêng, hai phòng, hai dự án, hai Employee, sáu vai trò. Kiểm DB trống, schema cũ V34, hai kỳ liền nhau mở và ca kỳ đóng sau xem trước. | V1–V41 chạy trên DB trống. Nâng schema V34 qua V41 thành công. Fixture được tạo từ test, dùng tiền và chứng từ giả lập. Các ca A4/A5 dùng kỳ đã kết thúc. Chạy `.\mvnw.cmd test`. | Chưa có bản sao dữ liệu vận hành được cấp phép. |
| A2 | `DepartmentServiceImpl`, `RequestCorrectionService`, `RequestExposureService`, `ManagerProjectServiceImpl`, giao diện Manager, `reviewA2FundingAndCommitment` | Phòng 100 → 80 → 100 triệu sau cấp/đảo 20 triệu. Dự án có 100 triệu, giữ 20 triệu, dư ứng 30 triệu. | Ví và chỉ tiêu phòng hồi phục cùng giao dịch đảo. Khoản còn cam kết 50 triệu. Hai phê duyệt đồng thời của cùng phòng ghi đủ mức tăng 2 triệu. Kiểm giới hạn giai đoạn/danh mục, đảo lặp và trên live có Manager lập lệnh, CFO duyệt thật, Employee thử duyệt bị từ chối. Chạy Maven(ca), Playwright live. | `totalProjectQuota` giữ nghĩa lũy kế danh nghĩa hiện có. Chênh lệch chỉ tiêu từ nguồn cũ cần đối chiếu khi có bản sao. |
| A3 | `AdvanceBalance`, `V41__TRACK_ADVANCE_DISBURSEMENT_REVERSALS.sql`, `RequestCorrectionService`, báo cáo ứng, `reviewA3DisbursementReversalAndRealReturn`, `advanceSettlementReturnAndPayrollKeepCostAndCashSeparate` | Giải ngân 5 triệu rồi đảo, ví và dư ứng trở về ban đầu, tiền hoàn thật 0. Ca riêng hoàn thật 5 triệu. | Pass đối chứng đảo, hoàn thật, hồ sơ cũ có đủ liên kết đảo và chặn đảo khi đã có quyết toán/khấu trừ lương. Đọc mã Nợ/Có và giao dịch từ bằng chứng journal. Chạy Maven(ca). | Hồ sơ lịch sử thiếu journal/giao dịch đảo cần chứng từ bổ sung để phân loại. |
| A4 | `AccountingBackfillService`, `AccountingPostingContext`, `AccountingOpeningService`, `ledger-history.tsx`, `reviewA4SeparateEventsAndRecheckClosedPeriod`, `reviewA4PayrollEvidenceAndAdvance501`, `openingRecordsOnlyLegacyGapAndBlocksLaterAutomaticBackfill` | Xác nhận 5 triệu ngày 31/10, thanh toán 02/11. Mở sổ 10 triệu. Hai căn cứ khấu trừ với khoản ứng thứ 501 có thể tra cứu. | Phải trả 5 → 0 triệu, ví giữ số sau giao dịch thực tế. Tái kiểm tra kỳ và hoàn tác lô. Khoản 501 xuất hiện khi phân trang và tìm bằng mã của đúng nhân viên. Hai căn cứ riêng nằm trong bản chụp journal. XLSX tài khoản ví dự án có 10 triệu với bộ lọc phòng và dự án. Chạy Maven(ca). | Mở sổ dự án ghi phòng chủ quản dưới khóa tại mốc mở sổ. Journal cũ thiếu phòng hoặc thiếu căn cứ cần đối chiếu riêng. |
| A5 | `AccountingPeriodService`, `reviewA5MissingSourcesAndPendingAtCutoff`, `reviewA4SeparateEventsAndRecheckClosedPeriod`, `closingPeriodSerializesWithJournalWritersAndBlocksLatePosting` | Phiếu lương đã trả thiếu journal. Yêu cầu đã thanh toán có journal xác nhận. Sao kê 31/10 xác nhận 02/11. | Khóa kỳ bị chặn với mã phiếu và mã yêu cầu thiếu bút toán. Sao kê chờ tại hai mốc là 1 rồi 0. Ca ghi journal đồng thời với khóa kỳ đã chạy trên PostgreSQL. Chạy Maven(ca). | Nguồn cũ không có ngày hoặc chứng từ cần lập danh sách riêng trước khi quy kỳ. |
| A6 | `PayrollManagementServiceImpl`, `PayslipServiceImpl`, `PayslipRepository`, màn lương cá nhân và kế toán, `reviewA6AutoOffsetAndEffectivePayslipTotals` | Thu nhập sau khoản trừ khác 10 triệu, nợ 6 triệu. Phiếu gốc đảo 8 triệu, phiếu thay thế 7 triệu, mỗi trang một dòng. | Khấu trừ 5 triệu, thực lĩnh 5 triệu, dư ứng còn 1 triệu. Nháp hiển thị mức hệ thống tính và từ chối giá trị cũ khác kết quả tính. Nợ đổi từ 1 triệu còn 0,9 triệu sau tính nháp khiến bước chi yêu cầu tính lại. Hai phiếu hiện trong lịch sử. API và sheet `Data` của `my-payslips` tính tổng hiệu lực 7 triệu. Chạy Maven(ca), Playwright fixture và live. | Ca dữ liệu lịch sử sử dụng các phiếu tổng hợp từ fixture, không có chứng từ lương thật. |
| A7 | `RequestController`, `RequestSpecification`, `RequestServiceImpl`, `AccountingReportService`, `admin-dashboard.tsx`, `reviewA7DateFiltersAndRecognizedDepartmentCosts` | Cấp nội bộ 20 triệu, xác nhận 3 triệu, thanh toán, đảo tháng sau. Hai trang cá nhân có yêu cầu sát biên ngày. | Chi phí 0 → 3 → 3 triệu ở kỳ gốc, tháng đảo ghi −3 triệu. Lọc ngày trước phân trang được đối chiếu với Employee, Team Leader và Manager. Chạy Maven(ca), Playwright live. | Biểu đồ phản ánh các journal đã ghi. Hồ sơ lịch sử thiếu journal tiếp tục theo dõi ở A4/A5. |
| A8 | `BankEvidenceService`, `BankStatementExcelDataset`, `BankEvidenceController`, `bank-reconciliation.tsx`, `reviewA8PagesAndWorkbook` | 0, 2.000 và 2.001 dòng cùng ngày. Dòng cuối đã ghép tiền, nhập xác nhận với và thiếu `transactionId`. | Đủ 2.001 mã duy nhất qua phân trang và trong sheet `Data`. File sai báo tại dòng Excel số 2. File hợp lệ giữ ID dòng và giao dịch đối soát. Playwright giữ ngày lọc qua trang xuất Excel. Chạy Maven(ca), Playwright fixture và live. | Giới hạn xuất mặc định 20.000 dòng. API danh sách có phân trang theo ngày và ID. |
| A9 | `playwright.ledger.config.ts`, `playwright.ledger-live.config.ts`, hai file `workflows.spec.ts`, Maven Surefire | Chạy trên phiên bản bàn giao. Soát workbook thật với POI và trình duyệt với API đã xác thực. | Xem tổng từng bộ ở mục dưới. Sáu vai trò đăng nhập thật qua Redis. Live kiểm điều hướng và liên kết, cấp vốn, xác nhận/chi hoàn chi, thông báo qua RabbitMQ và xuất workbook theo quyền. | UAT vận hành với chứng từ và bản sao dữ liệu doanh nghiệp chưa thực hiện. |

## Dựng lại fixture

1. Tạo PostgreSQL 16 cô lập với database có tên chứa `ledger_review`. Ví dụ tên `ifms_ledger_review`. Dùng cổng thử nghiệm riêng. Ví dụ PowerShell với Docker đang hoạt động:

   ```powershell
   docker run --rm --name ifms-ledger-review -p 127.0.0.1:55433:5432 -e POSTGRES_DB=ifms_ledger_review -e POSTGRES_USER=ledger_review -e POSTGRES_PASSWORD=fixture-local -d postgres:16
   docker run --rm --name ifms-ledger-review-redis -p 127.0.0.1:56379:6379 -d redis:7
   docker run --rm --name ifms-ledger-review-rabbit -p 127.0.0.1:55672:5672 -d rabbitmq:3
   ```

2. Dùng Java 21, chạy Maven từ `backend` với các biến sau. `FinancialWorkflowIntegrationTest.prepare` dựng tổ chức, vai trò, PIN và các ví fixture. Dùng database mới khi chạy lại cả bộ.

   ```powershell
   $env:IFMS_TEST_DATABASE_URL = 'jdbc:postgresql://127.0.0.1:55433/ifms_ledger_review'
   $env:IFMS_TEST_DATABASE_USER = 'ledger_review'
   $env:IFMS_TEST_DATABASE_PASSWORD = 'fixture-local'
   $env:DATABASE_URL = $env:IFMS_TEST_DATABASE_URL
   $env:DB_USERNAME = $env:IFMS_TEST_DATABASE_USER
   $env:DB_PASSWORD = $env:IFMS_TEST_DATABASE_PASSWORD
   $env:REDIS_URL = 'redis://127.0.0.1:56379'
   $env:RABBITMQ_PRIVATE_URL = 'amqp://guest:guest@127.0.0.1:55672'
   $env:AI_ENABLED = 'false'
   $env:CHATBOT_ENABLED = 'false'
   .\mvnw.cmd clean test
   ```

3. Khởi động backend từ cùng DB fixture bằng `.\mvnw.cmd spring-boot:run`. Chọn sáu tài khoản có chung hậu tố fixture từ ca `reviewA7DateFiltersAndRecognizedDepartmentCosts`. Tìm hậu tố qua người lập yêu cầu EXPENSE được duyệt 3.000.000 đ, dùng địa chỉ `employee.<hậu-tố>@integration.invalid` và tương ứng cho `admin`, `cfo`, `accountant`, `manager`, `team_leader`. Dùng thông tin fixture trong mã test để gọi `POST /api/v1/auth/login`. Ghi riêng `data` của từng vai trò thành JSON có khóa vai trò viết hoa và trỏ `IFMS_LIVE_AUTH_FILE` tới tệp tạm. Đặt `IFMS_LIVE_FIXTURE_PIN` bằng PIN fixture của Accountant. Ca live tạo hồ sơ mới và chờ thông báo thật từ broker.

4. Từ `frontend`, chạy:

   ```powershell
   npm ci
   npm run lint
   $env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8080'
   npm run build
   npx playwright test -c playwright.ledger.config.ts
   npx playwright test -c playwright.ledger-live.config.ts
   ```

5. Báo cáo Maven nằm ở `backend/target/surefire-reports/`. Hai báo cáo trình duyệt nằm ở `frontend/test-results/ledger/results.json` và `frontend/test-results/ledger-live/results.json`. Bằng chứng live có tệp JSON đính kèm trong test ghi số ví trước/sau, mã yêu cầu cấp vốn, mã hoàn chi, ID giao dịch và mã journal. Ma trận Excel đọc trực tiếp sheet `Data`, nhãn cột, số dòng và tổng tiền của các vai trò.

## Tổng kiểm thử trên môi trường cô lập

| Bộ | Pass | Fail | Skip | Kết quả |
|---|---:|---:|---:|---|
| Maven toàn bộ | 40 | 0 | 0 | PostgreSQL 16.9, DB mới `ifms_ledger_review_release`. |
| `FinancialWorkflowIntegrationTest` | 28 | 0 | 0 | Dòng bằng chứng A2–A8 in trong log Maven. |
| `JournalDatabaseIntegrationTest` | 5 | 0 | 0 | Ràng buộc journal và tính bất biến. |
| `LedgerLegacyMigrationIntegrationTest` | 1 | 0 | 0 | Schema lịch sử giả lập V34 nâng đến V41. |
| `ExcelWorkbookServiceTest` | 2 | 0 | 0 | Workbook và kiểm dữ liệu nhập. |
| Xác thực và khởi động Spring | 4 | 0 | 0 | `JwtAuthenticationFilterTest` và `BackendApplicationTests`. |
| Playwright fixture | 20 | 0 | 0 | Chromium trên Next.js production build. |
| Playwright live | 14 | 0 | 0 | API thật, sáu vai trò, PostgreSQL, Redis và RabbitMQ cục bộ. |
| Production build | 1 | 0 | 0 | `npm run build` thành công. |
| ESLint | 0 | 1 | 0 | 10 lỗi và 2 cảnh báo trên phiên bản bàn giao. Commit cơ sở có cùng 10 lỗi và 3 cảnh báo. |

## Mã đối chứng từ lượt bàn giao

| Ca | Nguồn và diễn biến | Giao dịch hoặc journal |
|---|---|---|
| A2-01 | REQ-T4FB19D1E-1226-089, cấp 20 triệu và đảo, ví phòng 100 → 80 → 100 triệu. Hai phê duyệt cùng phòng là REQ-T4FB19D1E-1226-096 và REQ-T4FB19D1E-1226-097. | TXN-33EFA988, TXN-9B5B827E, JRN-20261210-64D297A2, JRN-R-b0d51edd-afc4-487b-9. |
| A3-01 | REQ-T90081D98-1226-052 đảo 5 triệu, dư ứng 5 → 0 triệu, đã hoàn thật 0. REQ-T90081D98-1226-053 hoàn thật 5 triệu. | TXN-CF7648EE, JRN-R-302212d1-82c0-4b2a-b. Giao dịch hoàn thật TXN-7041A1DF. |
| A4-01 | REQ-T29777AB9-1226-085, số phải trả 5 triệu ngày 31/10/2024 và 0 ngày 02/11/2024. PROJECT:60 mở sổ 10 triệu. | JRN-20241031-8AB32426, JRN-20241102-380D3617, TXN-927DBFD0 và JRN-O-661cc54d-0a09-4614-a. |
| A4-02 | HIST-37ee7b37, hai khoản ứng khấu trừ 500 đ mỗi khoản, tìm được A4-37ee7b37-501. | JRN-20261210-6E76CABE. |
| A5-01 | Phiếu REV-a52bcbaf thiếu journal và bị chặn khóa. CUTOFF-a52bcbaf trị giá 42 đ, dòng số 2, đổi từ PENDING sang BOOKED ngày 02/11/2023. Số chờ 1 → 0. | Căn cứ từ hồ sơ nguồn thiếu journal và dấu vết xác nhận sao kê. |
| A6-01 | A6-a9ae1946, khấu trừ 5 triệu và thực lĩnh 5 triệu. A6-OLD-a9ae1946 và A6-NEW-a9ae1946 có tổng hiệu lực 7 triệu trong API và Excel. | JRN-20261210-60E10205, TXN-61004529. |
| A7-01 | REQ-T4F956D4F-1226-027, xác nhận 3 triệu ngày 30/11/2026, thanh toán và đảo vào 10/12/2026. | JRN-20261130-6344D030, TXN-8B2E63A3 và JRN-R-07fa7194-2c58-4e59-9. |
| A8-01 | REVIEW-58cd0161-2001, dòng số 2018, 42 đ. Từ ngày 31/10/2002 sang ngày xác nhận 01/11/2002, giao dịch ghép giữ nguyên. | TXN-9E8C2F2C. |
| A9-live | REQ-T4F956D4F-1226-101 cấp 1.000 đ, khả dụng phòng 0 → 1,000 đ. REQ-T4F956D4F-1226-102 thanh toán 1.000 đ, ví nhân viên 0 → 1,000 đ. | JRN-20261210-83B44961, JRN-20261210-C9EAC902, JRN-20261210-0EF98C3E, ID giao dịch 161. |

## Phần cần đối chiếu bằng dữ liệu vận hành

- Dữ liệu chưa có bản sao được phép sử dụng gồm journal nguồn bị thiếu, mở sổ dự án thiếu phòng ban, các khoản đảo tạm ứng chưa có đủ liên kết và báo cáo chi phí lịch sử thiếu chứng từ. Chưa có số lượng thực tế cho các nhóm này.
- Chọn phòng ban dự án tại mốc mở sổ bằng hồ sơ tổ chức và biên bản chuyển đổi. Với journal đã ghi thiếu chiều phân loại, giữ journal gốc và chuyển chủ dữ liệu xem xét cách bổ sung có chứng cứ.
- Xác nhận nghĩa nghiệp vụ của chỉ tiêu hạn mức phòng ban lũy kế trước khi chuẩn hóa dữ liệu V38. Báo cáo hiện dùng chỉ tiêu khả dụng cho số còn có thể cấp và đối chiếu biến động đó với ví phòng.
