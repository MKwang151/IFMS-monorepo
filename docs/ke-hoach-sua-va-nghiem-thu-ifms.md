# Kế hoạch sửa và nghiệm thu nghiệp vụ IFMS

Ngày rà soát 10/12/2026 · Nhánh cơ sở `Quoosc` · Commit `221add4`

## Phạm vi bàn giao

Agent phụ trách cấp vốn nội bộ, tạm ứng và hoàn ứng, hoàn chi, lương, yêu cầu, sổ cái, đối soát chứng từ sao kê đã có và Excel. Toàn bộ MockBank, VNPay và mọi luồng nạp/rút tiền thuộc người phụ trách riêng, kể cả giao diện, API, callback, retry, migration và kiểm thử tích hợp của các luồng đó. Phạm vi đối soát chỉ dùng dữ liệu sao kê trong IFMS hoặc file mẫu. Khởi tạo số dư cho các ca thử bằng fixture nội bộ. Giữ nguyên các thay đổi đang có của chủ luồng trên nhánh làm việc.

Đây là backlog bổ sung ở commit trên. Căn cứ nghiệp vụ gồm [ma trận sự kiện sổ cái](../frontend/docs/ledger-event-source-matrix.md), [quy tắc đã chốt và kế hoạch UAT](../frontend/docs/ledger-finalization-plan.md), [hợp đồng API](../frontend/docs/API_CONTRACT.md) và [quy ước backend](../backend/AGENTS.md). Kiểm kê ngày 06/11 là mốc lịch sử. Số hồ sơ thực tế chịu ảnh hưởng phải đo lại trên bản sao dữ liệu được phép sử dụng.

## Thứ tự và người nhận việc

| Đợt | Gói | Ưu tiên và điều kiện bắt đầu |
|---|---|---|
| 0 | A0. Lập bộ dữ liệu và số đối chứng | Làm trước. Dùng chung cho mọi gói. |
| 1 | A2. Cấp vốn và ngân sách · A3. Đảo tạm ứng | Ưu tiên cao vì tác động tiền và số dư. A2 và A3 cùng chạm luồng đảo yêu cầu, nên tích hợp lần lượt nếu chia agent. |
| 2 | A4. Ghi bù và mở sổ · A5. Khóa kỳ | Làm A4 trước khi chốt A5 để thống nhất cách nhận diện sự kiện lịch sử và mốc mở sổ. |
| Song song | A6. Lương · A7. Yêu cầu và biểu đồ · A8. Sao kê và Excel | Có thể bắt đầu sau A0. Phối hợp A6 với A3/A4 về dữ liệu khấu trừ, A7 với A2 về định nghĩa chi phí, A8 với A5 về ngày xác nhận ngân hàng. |
| Nghiệm thu | A9. Đối chiếu liên luồng, dữ liệu cũ và UAT | Chuẩn bị ca kiểm thử từ đầu. Chạy lại trên cùng commit sau khi tích hợp các gói trên. |

Mỗi gói bàn giao cả thay đổi backend/frontend liên quan và ca hồi quy. Nếu một mục đã được sửa ở commit mới hơn, chỉ cần chỉ ra thay đổi và chạy ca nghiệm thu tương ứng.

**Lệnh giao việc có thể gửi nguyên văn cho AI Agent**

> Đọc `docs/ke-hoach-sua-va-nghiem-thu-ifms.md`. Triển khai A0 và A2–A9 theo thứ tự phụ thuộc. Bỏ toàn bộ A1 trong prompt cũ. MockBank, VNPay và mọi chức năng nạp/rút tiền do người khác phụ trách. Nếu A1 đã làm dở, dừng tại đó, liệt kê file liên quan để bàn giao và giữ chúng ngoài phần thay đổi bàn giao của bạn. Dùng số dư và sao kê mẫu trong IFMS để kiểm thử các nghiệp vụ nội bộ. Gửi commit hoặc diff, bảng kết quả trước/sau từng gói, lệnh chạy lại và ngoại lệ theo mẫu cuối tài liệu.

> Nhân viên nhận lương tháng trong ví IFMS và nhận thông báo trả lương thuộc A6. Với đề nghị rút, phần có thể giao riêng là thông báo nội bộ cho kế toán khi có phiếu đã lưu và còn chờ kế toán xử lý. Giao cho người phụ trách rút tiền phần tạo phiếu, giữ tiền, quy tắc hạn mức và thực thi chuyển tiền. Khi kiểm thử thông báo, dùng phiếu chờ mẫu và đối chiếu người nhận, liên kết về phiếu và số dư trước/sau. API tạo phiếu hiện hành có nhánh tự thực thi trong hạn mức nên không dùng API đó để tạo dữ liệu mẫu cho ca thông báo.

## A0. Chuẩn bị dữ liệu và số đối chứng

- Ghi commit thực chạy, phiên bản Flyway, múi giờ nghiệp vụ và tình trạng các bộ test. Tạo bộ dữ liệu xác định trên PostgreSQL riêng có tên chứa `ledger_review`. Dùng hai phòng ban, hai dự án, hai kỳ liên tiếp đã kết thúc, sáu vai trò, ít nhất hai nhân viên. Chuẩn bị một kỳ mở và một kỳ đã đóng. Gắn mã ổn định để tìm lại cùng hồ sơ trên UI, API, ví và journal.
- Lập bảng kỳ vọng trước khi sửa. Với mỗi nghiệp vụ ghi nguồn, ngày nghiệp vụ, ngày ghi sổ, số tiền, ví đi/đến, Nợ/Có, dư ứng, chi phí, ngân sách và kết quả hiển thị. Dùng số xuất phát độc lập với hàm đang được sửa. Lưu ví dụ lỗi trước sửa bằng test hoặc bằng truy vấn đọc và kết quả mẫu.
- Với dữ liệu cũ, thống kê nguồn nội bộ thiếu journal, ngân sách chênh, khoản ứng đã đảo, mở sổ thiếu phòng ban, chứng từ thiếu. Tách dữ liệu demo, khoản đủ căn cứ và khoản chờ xác minh. Nếu chỉ có dữ liệu tổng hợp, ghi rõ giới hạn và tiếp tục các ca trên fixture. [Kiểm kê cũ](../frontend/docs/ledger-legacy-data-inventory-2026-11-06.md)

## A2. Đảo cấp vốn và hiển thị ngân sách còn có thể cam kết

**Điểm sửa.** Khi cấp vốn, phòng ban cập nhật ngân sách khả dụng. Khi đảo, hệ thống đảo ví và điều chỉnh dự án nhưng bỏ sót chỉ tiêu phòng ban. Màn hình dự án của Manager còn mô tả tiền khả dụng như số có thể dùng cho yêu cầu mới, trong khi bước duyệt đã trừ cả cam kết và dư ứng. [Luồng duyệt và kiểm hạn mức](../backend/src/main/java/com/mkwang/backend/modules/request/service/RequestServiceImpl.java) · [Luồng đảo](../backend/src/main/java/com/mkwang/backend/modules/request/service/RequestCorrectionService.java) · [Số hiển thị dự án](../backend/src/main/java/com/mkwang/backend/modules/project/service/ManagerProjectServiceImpl.java)

**Triển khai.** Thống nhất nguồn tính ngân sách khả dụng phòng ban khi CFO cấp/đảo cho phòng và khi Manager cấp/đảo cho dự án. Cập nhật hoặc tính lại đúng một lần trong giao dịch đang xử lý. Xác định riêng ý nghĩa chỉ tiêu tổng hạn mức đã cấp trước khi sửa chỉ tiêu này. Dùng cùng phép tính cam kết với bước duyệt khi hiển thị số có thể cấp thêm cho dự án, diễn giải rõ vốn đã cấp, chi phí đã xác nhận, cam kết và dư ứng. Với dữ liệu lệch cũ, xuất đối chiếu từng phòng trước khi đề xuất điều chỉnh. [Cơ sở đối chiếu số dư phòng ban](../backend/src/main/resources/db/migration/V38__BACKFILL_DEPARTMENT_BUDGET_FIELDS.sql)

**Nghiệm thu.** Phòng có 100 triệu, cấp dự án 20 triệu, đảo toàn bộ thì ví và chỉ tiêu khả dụng tương ứng trở về 100 triệu. Kiểm thêm chiều CFO thu hồi khoản cấp phòng, đảo lại cùng một yêu cầu, hai phê duyệt liên quan cùng phòng và từ chối thu hồi vốn đang bảo đảm cam kết. Dự án còn 100 triệu trước cam kết, có 20 triệu đã giữ và 30 triệu dư ứng độc lập, thì phần còn cam kết ở cấp dự án là 50 triệu. Đối chiếu cùng mốc trên màn hình, nguồn và báo cáo có cùng định nghĩa. Kiểm thêm trường hợp hạn mức giai đoạn/danh mục thấp hơn hạn mức dự án.

## A3. Phân biệt đảo giải ngân tạm ứng và nhân viên hoàn tiền

**Điểm sửa.** Nhánh đảo `ADVANCE_DISBURSED` đang gọi `returnCash(amount)`, làm tăng chỉ tiêu “đã hoàn tiền thật”. [Xử lý đảo](../backend/src/main/java/com/mkwang/backend/modules/request/service/RequestCorrectionService.java) · [Số dư tạm ứng](../backend/src/main/java/com/mkwang/backend/modules/request/entity/AdvanceBalance.java)

**Triển khai.** Biểu diễn riêng tác động của đảo giải ngân đến dư nợ và theo dõi số đã hoàn thật. Đồng bộ công thức kiểm tra dư ứng, màn hình lịch sử, báo cáo và Excel liên quan. Giữ liên kết bút toán gốc–đảo và xử lý nghiệp vụ phụ thuộc trước khi đảo. Đối với khoản đã đảo trước đây, dựa trên liên kết gốc/đảo và giao dịch hoàn thật để phân loại, tránh phát sinh thêm dòng tiền.

**Nghiệm thu.** Giải ngân 5 triệu rồi đảo toàn bộ trước khi phát sinh nghiệp vụ phụ thuộc. Ví về số ban đầu, dư nợ 0, số nhân viên hoàn thật 0, truy được 5 triệu đã đảo. Chạy một ca riêng nhân viên thực sự hoàn 5 triệu thì khoản hoàn thật là 5 triệu. Kiểm thử khoản đã quyết toán một phần, đã khấu trừ qua lương, thao tác lặp và số dư tại kỳ trước khi đảo.

## A4. Ghi bù lịch sử và số dư mở sổ

| Việc | Cách sửa | Ca nghiệm thu |
|---|---|---|
| Ngày xác nhận và ngày thanh toán hoàn chi | Cho nhập và lưu căn cứ, ngày nghiệp vụ và ngày ghi sổ riêng cho từng sự kiện còn thiếu. Xử lý đúng nguồn đã có một trong hai bút toán. | Xác nhận 5 triệu ngày 31/10, thanh toán 02/11, hai kỳ mở. Khi ghi đúng kỳ, cuối tháng 10 còn phải trả 5 triệu, sau thanh toán còn 0. Thử ghi bù lại, kiểm số bút toán và bất biến số dư ví. |
| Kỳ khóa giữa xem trước và xác nhận | Bước xem trước báo rõ bút toán nào có ngày ghi sổ ở kỳ đã khóa. Bước ghi kiểm lại dưới cơ chế khóa hiện có, trả lỗi nghiệp vụ và hoàn tác toàn lô nếu kỳ vừa đóng. | Một dòng không hợp lệ trong lô phải được chỉ rõ. Ngày nghiệp vụ ở kỳ cũ có thể được giữ cùng ngày ghi thuộc kỳ mở theo quy tắc chuyển đổi. |
| Căn cứ khấu trừ lương theo từng khoản ứng | Lưu được mã khoản ứng, số tiền và căn cứ riêng của mỗi phân bổ, truy lại từ chi tiết phiếu hoặc bút toán. Thêm tìm theo mã, phân trang theo nhân viên cho danh sách ứng hiện giới hạn 500 dòng. | Một phiếu khấu trừ hai khoản có hai căn cứ khác nhau. Tải lại thấy đúng từng cặp. Khoản ứng thứ 501 chọn được, ứng thuộc nhân viên khác bị từ chối, thử lại không phân bổ trùng. |
| Mã phòng ban khi mở sổ ví dự án | Lưu thông tin dự án và phòng ban tại mốc mở sổ trên dòng tài khoản ví để lọc chính xác. Đối chiếu bút toán cũ thiếu phòng ban bằng thông tin tổ chức có căn cứ tại mốc đó. | Mở sổ ví dự án 10 triệu. Sổ toàn hệ thống, lọc theo dự án, lọc theo phòng ban chủ quản và Excel đều phản ánh cùng 10 triệu trên tài khoản ví dự án. Phòng ban khác không có khoản này. |

Đối với bút toán bất biến đã ghi gộp ngày hoặc thiếu thông tin, lập danh sách ngoại lệ kèm căn cứ. Nếu cần bổ sung dữ liệu, chọn cơ chế bổ sung có lịch sử hoặc điều chỉnh hợp lệ ở kỳ mở. Thiếu chứng từ thì giữ trạng thái chờ xác minh. [Dịch vụ ghi bù](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingBackfillService.java) · [Màn hình ghi bù](../frontend/components/accounting/ledger-history.tsx) · [Mở sổ](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingOpeningService.java) · [Tra cứu khoản ứng](../backend/src/main/java/com/mkwang/backend/modules/request/service/RequestHistoricalEvidenceService.java)

## A5. Đối chiếu hai chiều trước khi khóa kỳ

**Điểm sửa.** Kiểm tra đang đi từ journal về hồ sơ gốc nên một nghiệp vụ đã hoàn tất nhưng thiếu hẳn journal có thể lọt qua. Truy vấn sao kê đang chờ cũng tính cả xác nhận có ngày ghi sau ngày chốt. [Kiểm tra và đóng kỳ](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingPeriodService.java) · [Xác nhận theo ngày của sao kê](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/BankEvidenceService.java)

**Triển khai.** Với các nghiệp vụ nội bộ trong phạm vi bàn giao, dùng ma trận sự kiện để đối chiếu cả nguồn → bút toán và bút toán → nguồn. Với từng loại, định nghĩa trạng thái đủ điều kiện, ngày phát sinh sự kiện, mã liên kết và kỳ phải ghi. Phân biệt dữ liệu sau mốc đưa sổ vào dùng, nghiệp vụ lịch sử đã được xử lý theo mốc mở sổ và hồ sơ thiếu chứng từ. Hiển thị loại nguồn, mã và cách xử lý ngay cả khi chưa có journal. Tái kiểm tra trước khi khóa. Dùng cùng quy tắc ngày hạch toán của xác nhận ngân hàng ở phần chuyển tiếp và phần đối soát.

**Nghiệm thu.** Kỳ có các journal cân và một phiếu lương đã chi trong phạm vi phải ghi nhưng thiếu journal phải hiện đúng phiếu và chặn khóa. Xử lý hợp lệ rồi khóa lại được. Phiếu nháp, nghiệp vụ chỉ thuộc ví cá nhân và dữ liệu đã xử lý theo mốc mở sổ không tạo lỗi giả. Kiểm tra cả trường hợp có `EXPENSE_VERIFIED` nhưng nguồn đã trả và thiếu `EXPENSE_PAID`. Sao kê chờ 31/10, xác nhận ghi ngày 02/11, xem lại ngày 31/10 vẫn có **1** dòng chờ và ngày 30/11 có **0**. Kiểm tra hai thao tác ghi sổ/khóa kỳ đồng thời cho kết quả nhất quán.

## A6. Khấu trừ lương và phiếu lương đã đảo

**Triển khai.** Giữ quy tắc đã có trong hợp đồng: khấu trừ tự động bằng số nhỏ hơn giữa dư nợ và 50% thu nhập sau các khoản trừ khác, làm tròn theo backend. Hiển thị khoản này chỉ đọc trên phiếu nháp, sửa loại dữ liệu và cách xử lý yêu cầu từ client cũ để người dùng không nhận thông báo “đã lưu” một số sẽ bị ghi đè. Giữ việc tính lại sau khi thay đổi thu nhập/nợ và kiểm lại lúc chạy lương. Trên trang lương cá nhân, thêm trạng thái/lọc “Đã đảo” và tính tổng đã nhận, thực lĩnh tháng theo phiếu còn hiệu lực trên toàn phạm vi, độc lập với phân trang. [Quản lý payroll](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/PayrollManagementServiceImpl.java) · [Phiếu nháp của kế toán](../frontend/app/(dashboard)/accountant/payroll/[id]/page.tsx) · [Lương cá nhân](../frontend/app/(dashboard)/payroll/page.tsx)

**Nghiệm thu.** Thu nhập sau khoản trừ khác 10 triệu, dư ứng 6 triệu → khấu trừ 5 triệu, thực lĩnh 5 triệu, đúng khoản ứng theo thứ tự phân bổ hiện hành. Bao phủ không nợ, nợ thấp hơn trần, thay đổi nợ sau bước tính và gửi lại. Phiếu gốc thực lĩnh 8 triệu đã đảo, phiếu thay thế 7 triệu cùng tháng → lịch sử còn hai phiếu, tổng thực lĩnh hiệu lực 7 triệu, Excel và UI khớp. Kiểm với dữ liệu vượt giới hạn trang đầu.

## A7. Yêu cầu cá nhân và chi phí phòng ban trên dashboard

**Yêu cầu.** Trang cá nhân gửi `from/to` nhưng API danh sách chưa áp dụng. Trang đọc cùng một trường chờ duyệt cho các vai trò, trong khi backend trả tên trường riêng cho Team Leader và Manager. Thẻ tổng cộng một số nhóm trạng thái nên bỏ sót phiếu đã xác nhận bởi kế toán hoặc đã đảo. Chuẩn hóa dữ liệu tổng số cá nhân mà vẫn giữ hợp đồng cho các client đang dùng, áp dụng lọc ngày phía server trước phân trang. Công bố trường ngày, múi giờ, hai biên của bộ lọc và phạm vi từng thẻ tổng. [API danh sách](../backend/src/main/java/com/mkwang/backend/modules/request/controller/RequestController.java) · [Màn hình yêu cầu](../frontend/app/(dashboard)/requests/page.tsx)

**Biểu đồ.** Biểu đồ chi phòng ban đang cộng dòng ghi nợ ví phòng, bao gồm cấp vốn xuống dự án. Với chỉ tiêu chi phí, lấy chi phí thuộc phòng đã xác nhận theo ngày và trừ bút toán đảo phù hợp. Thể hiện rõ phạm vi chi phí dự án/phòng và cách xử lý khoản lịch sử thiếu journal. [Dashboard](../backend/src/main/java/com/mkwang/backend/modules/dashboard/service/DashboardServiceImpl.java)

**Nghiệm thu.** Dùng Employee, Team Leader, Manager, có dữ liệu khác nhau cho từng người, đủ các trạng thái và phiếu sát biên ngày. Đối chiếu tổng toàn phạm vi, số chờ duyệt và danh sách lọc qua hai trang, tải lại và xóa lọc. Cấp nội bộ 20 triệu → chi phí 0. Xác nhận hoàn chi 3 triệu → chi phí 3 triệu. Thanh toán khoản đó giữ nguyên chi phí. Đảo tháng sau → số liệu từng tháng phản ánh đúng thời điểm ghi.

## A8. Đối soát sao kê công ty và nhập/xuất Excel

**Triển khai.** Giữ bộ lọc ngày và thao tác thử lại khi API báo vượt giới hạn 2.000 dòng. Cho phép truy hết kết quả hợp lệ, kể cả quá 2.000 dòng trong một ngày, bằng phân trang ổn định hoặc cơ chế chia phạm vi có thể dùng được. Truyền đúng bộ lọc sang trang xuất Excel. Với Excel nhập xác nhận dòng đã có từ `PENDING` sang `BOOKED`, dùng cùng quy tắc cho phép trường `transactionId` ở bước xem trước và ghi. Báo lỗi theo dòng và bảo toàn liên kết đối soát cũ. [Màn hình sao kê](../frontend/components/accounting/bank-reconciliation.tsx) · [Bộ nhập/xuất sao kê](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/BankStatementExcelDataset.java) · [Quy tắc khi ghi](../backend/src/main/java/com/mkwang/backend/modules/accounting/service/BankEvidenceService.java)

**Nghiệm thu.** Chạy 0, 2.000 và 2.001 dòng, có ca 2.001 dòng cùng ngày. Đổi khoảng ngày sau lỗi được, duyệt đủ mã duy nhất, file xuất phản ánh đúng khoảng ngày và quy tắc giới hạn đã công bố. File có dòng xác nhận kèm mã giao dịch trái quy tắc phải báo ngay tại dòng ở bước xem trước. File xác nhận hợp lệ giữ một dòng sao kê, một xác nhận, đúng liên kết khi đã ghép trước đó.

## A9. Kiểm thử tích hợp và bước đối chiếu độc lập

Chọn các ca nghiệp vụ nội bộ ở A2–A8. Với bộ test hỗn hợp, dùng bộ lọc của Maven/Playwright cho các ca phù hợp. Các ca nạp/rút và dịch vụ ngân hàng ngoài thuộc bộ nghiệm thu của chủ luồng.

1. **Backend.** Từ `backend/` chạy `.\mvnw.cmd test` với Java 21, PostgreSQL thử nghiệm và các biến `IFMS_TEST_DATABASE_URL`, `IFMS_TEST_DATABASE_USER`, `IFMS_TEST_DATABASE_PASSWORD`. Kiểm số bài chạy và bỏ qua của `FinancialWorkflowIntegrationTest`, `JournalDatabaseIntegrationTest`, `LedgerLegacyMigrationIntegrationTest`, `ExcelWorkbookServiceTest` cùng các test mới. Kiểm Flyway trên DB trống và bản sao phiên bản cũ. Nếu cần đổi schema, tạo migration mới theo phiên bản cao nhất lúc tích hợp.
2. **Frontend.** Từ `frontend/` dùng `npm ci`, `npm run lint`, `npm run build`, `npx playwright test -c playwright.ledger.config.ts` và `npx playwright test -c playwright.ledger-live.config.ts`. Bộ live cần backend thử nghiệm ở cổng 8080, frontend build chạy ở 3100 và `IFMS_LIVE_AUTH_FILE` trỏ tới thông tin đăng nhập tạm của sáu vai trò. Giữ thông tin đăng nhập ngoài báo cáo. Ghi từng ca bị bỏ qua và nguyên nhân. [Test live hiện có](../frontend/tests/ledger-live/workflows.spec.ts)
3. **Đầu cuối.** Chạy từ giao diện theo quyền thực tế. Employee tạo yêu cầu/xem ví và lương, Team Leader duyệt, Manager cấp vốn và theo dõi ngân sách, CFO cấp phòng và xem quỹ, Accountant ghi nhận/chi/đảo/khóa kỳ, Admin xem biểu đồ và lịch sử xuất theo quyền. Dùng danh tính riêng, phạm vi phòng ban khác nhau. Ghi mã nguồn, giao dịch ví, journal, ảnh chụp hoặc phản hồi API đã lược dữ liệu riêng tư ở mỗi mốc. Đối chiếu cùng thời điểm cả luồng thuận, từ chối, đảo và thử lại.
4. **Nội dung Excel.** Lập ma trận dataset × vai trò cho danh mục trong phạm vi. Mở workbook thật, đọc sheet `Data`, đối chiếu mã dòng, số dòng, phạm vi, trạng thái gốc/đảo/thay thế, số tiền và dòng tổng theo đúng ý nghĩa từng cột. Ưu tiên `journals`, `account-balances`, `advance-balances`, `my-payslips`, ngân sách phòng, chi phí dự án và sao kê. Với sổ tài khoản, kiểm số cuối = số đầu + phát sinh Nợ − phát sinh Có theo quy ước biểu diễn của IFMS. Đối chiếu số kỳ vọng độc lập, UI, API và workbook cho cùng bộ lọc. Kiểm cả vai trò thiếu quyền và trường hợp nhiều trang.
5. **Dữ liệu cũ.** Nộp thống kê trước/sau trên bản sao, số đã đối chiếu, số thiếu bằng chứng, số cần chủ nghiệp vụ quyết định. Đảm bảo tác vụ ghi bù có thể chạy lại và không chuyển tiền hay tăng bộ đếm lần hai. Mọi đề xuất khắc phục dữ liệu thật là bước bàn giao riêng cho chủ dữ liệu.

### Hồ sơ Agent trả lại để review

| Gói | Commit/diff và file chính | Mã ca, vai trò, dữ liệu đầu | Kỳ vọng / kết quả thực tế | Lệnh chạy và số pass/fail/skip | Bằng chứng và ngoại lệ |
|---|---|---|---|---|---|
| A… | … | … | … | … | … |

Agent trả bảng theo từng gói, cách dựng lại fixture, đường dẫn kết quả test và các quyết định còn mở. Có thể bàn giao bằng nhánh/commit hoặc diff trong workspace. Ghi rõ kết quả trên fixture, bản sao DB và môi trường tích hợp ngoài tương ứng. Đối với lỗi còn lại, ghi mã nguồn nghiệp vụ mẫu, điều kiện xuất hiện, kết quả kỳ vọng, kết quả quan sát và ảnh hưởng tiền/quyền/báo cáo.

Người review so diff với commit cơ sở, dựng lại fixture và chạy lại các ca tiền, khóa kỳ, dữ liệu cũ trước. Đối chiếu từng gói theo ba trạng thái **Đạt**, **Cần sửa**, **Thiếu bằng chứng**. Với mục cần sửa, trả vị trí gây lỗi, thay đổi tối thiểu và ca hồi quy cần chạy lại. Với mục thiếu bằng chứng, chỉ rõ dữ liệu hoặc kết quả cần bổ sung. Chỉ kết luận mức hoàn thành cho các luồng có bằng chứng trên đúng phiên bản bàn giao.
