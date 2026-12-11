# Checklist IFMS theo vai trò trước khi cập nhật tài liệu

**Ngày đối chiếu 11/12/2026 · Nhánh `Quoosc` · Dữ liệu nghiệm thu cục bộ.** Cả năm vấn đề ổn định đã qua kiểm thử. Lượt đầy đủ đạt **71/71 ca Chromium với API thật cho sáu vai trò, 36/36 ca Chromium với API mô phỏng và 63/63 ca backend với PostgreSQL**. Cả ba bộ có 0 lỗi và 0 ca bỏ qua. Hai bộ Chromium có 0 ca phải chạy lại mới đạt. TypeScript và build production đạt. Lượt bổ sung trên cùng bản build đạt **12/12 ca** bộ lọc và thông báo bỏ lỡ. Lượt kiểm lại đạt **3/3 ca**. Năm ca Node của API client đã đạt ở lượt trước. [Báo cáo và mã chứng từ](./nghiem-thu-on-dinh-va-vai-tro.md)

Trong các bảng, **liên vai trò** nghĩa là đã đối chiếu lại dữ liệu dưới danh tính của bên nhận, bằng giao diện hoặc API như ghi ở từng dòng. **Mở màn hình** nghĩa là đã vào được trang và nhận được dữ liệu từ API. Có 57 lượt mở mục theo vai trò, gồm 10 Admin, 8 CFO, 10 Kế toán, 10 Manager, 10 Trưởng nhóm và 9 Nhân viên. Bằng chứng cho các nút ghi, duyệt và thanh toán nằm ở từng ca nghiệp vụ riêng. [Ca điều hướng](../frontend/tests/ledger-live/role-navigation.spec.ts)

Hai lỗi tái hiện trong lượt kiểm liên phiên đã được sửa. Khi Admin đổi vai trò, tab đang mở từng giữ menu cũ. Khi kết nối thông báo qua Next, lớp nén từng giữ sự kiện khiến tab nhận chậm. Các ca kiểm sau sửa đã xác nhận quyền thay đổi ngay trong phiên, thông báo đến trực tiếp và thông báo bỏ lỡ được đọc bù. [Bằng chứng trước/sau sửa](./nghiem-thu-on-dinh-va-vai-tro.md#liên-phiên-và-lỗi-đã-sửa)

## Năm vấn đề đã sửa

- [x] **Phiên đăng nhập.** Khi hai tab cùng hết hạn, chỉ một yêu cầu làm mới phiên được gửi. Lỗi mạng tạm thời giữ nội dung đang nhập. Đăng xuất lan sang tab kia. Phản hồi muộn của phiên cũ bị bỏ qua. [API client](../frontend/tests/stability/api-client.test.mjs), [hai tab trên Chromium](../frontend/tests/ledger/session-maintenance.spec.ts)
- [x] **Đồng bộ thông báo.** Lỗi đánh dấu đã đọc giữ trạng thái và số đếm cũ. Khi nối lại, hai tab đọc bù thông báo đã lưu trong lúc mất mạng. Nếu sự kiện phát sau khi nối lại, mỗi tab nhận sự kiện trực tiếp đúng một lần. Cả hai trường hợp đều có bằng chứng từ Chromium, API và PostgreSQL. [Ca lỗi/thử lại](../frontend/tests/ledger/notification-sync.spec.ts), [Ca hai tab](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts)
- [x] **Nhân sự và phòng ban.** Gán/gỡ phòng, bàn giao trưởng phòng, cập nhật đồng thời và danh tính người sửa trong nhật ký đã qua PostgreSQL. Giao diện Admin giữ biểu mẫu khi lưu bị từ chối. [Ca tổ chức](../backend/src/test/java/com/mkwang/backend/organization/StaffAssignmentIntegrationTest.java), [ca giao diện](../frontend/tests/ledger/staff-assignment.spec.ts)
- [x] **Dùng lại hóa đơn OCR.** Hai yêu cầu dùng cùng hóa đơn vẫn truy được đúng tệp của từng yêu cầu sau khi tải lại. Đổi số tiền cập nhật cảnh báo chênh lệch và giữ tệp. Đầu vào nhận dạng của ca này là kết quả thử đã lưu. [Ca PostgreSQL](../backend/src/test/java/com/mkwang/backend/accounting/FinancialWorkflowIntegrationTest.java), [ca tải lại hai yêu cầu](../frontend/tests/ledger-live/role-navigation.spec.ts)
- [x] **Điều hướng khi bảo trì.** Admin bật bảo trì khi Nhân viên đang lập phiếu. Nhân viên thấy màn bảo trì, thử lại khi còn bảo trì, vào lại dashboard và danh sách yêu cầu khi hệ thống mở. Admin vẫn vào được cấu hình. Đã kiểm riêng trường hợp một tác vụ trả 503. [Ca liên phiên](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts), [ca xử lý 503](../frontend/tests/ledger/session-maintenance.spec.ts)

## Checklist chức năng theo vai trò

✅ Đạt trên môi trường thử với hành vi ghi ở từng dòng. 🌐 Cần dịch vụ hoặc dữ liệu thật. **Lỗi nội bộ đang mở trong phạm vi đã kiểm: 0.** Mỗi dòng là một nhóm thao tác. Chức năng dùng chung được ghi một lần. Cùng nghiệp vụ xuất hiện ở hai vai trò khi mỗi bên thực hiện một bước riêng.

| Dùng chung | Admin | CFO | Manager | Trưởng nhóm | Kế toán | Nhân viên | Tổng nhóm đã đạt |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 6 | 7 | 4 | 6 | 7 | 9 | 8 | **47** |

### Dùng chung

- ✅ **Vào ứng dụng theo danh tính.** Sáu tài khoản mở dashboard, hồ sơ, ví cá nhân, báo cáo và thông báo theo vai trò. Đăng nhập lần đầu, đổi mật khẩu/PIN và đăng xuất hai tab được thao tác trực tiếp bằng tài khoản Nhân viên. [Điều hướng sáu vai trò](../frontend/tests/ledger-live/role-navigation.spec.ts), [ca phiên đăng nhập](../frontend/tests/ledger-live/shared-roles.spec.ts)
- ✅ **Xem và xuất báo cáo được phép.** Catalog Excel thay đổi theo vai trò. File được đối chiếu theo mã, số tiền và phạm vi phòng/dự án/cá nhân. [Workbook thực theo vai trò](./ket-qua-nghiem-thu-ifms-vong-1.md)
- ✅ **Đọc và lọc phiếu lương cá nhân.** Nhân viên, Trưởng nhóm, Manager và Kế toán mở từ menu. Admin và CFO đã được kiểm bằng đường dẫn trực tiếp `/payroll`. Cả sáu tài khoản lọc theo năm và trạng thái, sau tải lại chỉ thấy phiếu của mình. Nhân viên tra chi tiết, in và xuất đúng số hiệu lực. [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts), [ca phiếu lương](../frontend/tests/ledger-live/payroll-entry.spec.ts)
- ✅ **Nhận thông báo qua hai tab khi mất kết nối.** Khi thông báo 18 được tạo lúc cả hai tab đang ngắt, mỗi tab đọc bù đúng một dòng sau khi nối lại. Đọc ở một tab đưa số chưa đọc của cả hai từ 1 về 0. Với thông báo 934 phát sau khi nối lại, mỗi tab nhận một sự kiện trực tiếp. Cả hai ca đều xác nhận một bản ghi có thời điểm đọc. [Ca hai tab](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts)
- ✅ **Đổi ảnh đại diện.** Cả sáu vai trò chọn tệp, lưu, tải lại và thấy ảnh mới. API hồ sơ và PostgreSQL lưu đúng ảnh của từng tài khoản. Phản hồi tải lên và phục vụ ảnh của Cloudinary dùng dữ liệu mô phỏng. [Ca ảnh đại diện](../frontend/tests/ledger-live/zz-account-followup.spec.ts)
- ✅ **Quên mật khẩu qua OTP.** Tài khoản thử nhận mã trong hộp thư cục bộ. OTP sai bị từ chối, OTP đúng đổi được mật khẩu. Mật khẩu trước đó bị từ chối và mật khẩu mới vào được dashboard. [Ca OTP](../frontend/tests/ledger-live/zz-account-followup.spec.ts)

### Admin

- ✅ **Quản lý tài khoản.** Tạo mã nhân viên, sửa hồ sơ, cấp lại mật khẩu, khóa và mở khóa. Khi khóa, đăng nhập bị từ chối. Khi mở lại, Manager thấy đúng phân công cũ. Tài khoản thử đăng nhập bằng mật khẩu trong thư mời, sau đó bằng mật khẩu tạm mới. Mật khẩu tạm cũ bị từ chối. [Quản trị nhân sự](../frontend/tests/ledger-live/admin-roles.spec.ts), [khóa/mở](../frontend/tests/ledger-live/zz-role-review.spec.ts), [ca thư cục bộ](../frontend/tests/ledger-live/zz-account-followup.spec.ts)
- ✅ **Phòng ban và điều chuyển.** Tạo phòng, gán/gỡ thành viên và bàn giao trưởng phòng. Manager và Trưởng nhóm tìm lại nhân viên bằng email và đọc đúng tên. [Ca liên vai trò](../frontend/tests/ledger-live/admin-roles.spec.ts)
- ✅ **Ma trận quyền và gán vai trò.** Ma trận hiển thị quyền đã lưu của sáu vai trò. Sau khi cập nhật, hồ sơ nhân sự phản ánh vai trò mới. [Ca phân quyền](../frontend/tests/ledger-live/admin-roles.spec.ts)
- ✅ **Cấu hình và nhật ký.** Giới hạn chứng từ áp dụng lên phiếu của Nhân viên. Dọn thông báo theo số ngày lưu. Admin xem cấu hình PIN/phiên, người sửa và giá trị trước/sau. Khi lọc nhật ký theo người, hành động và ngày, trang 1 có 20 dòng, trang 2 có 3 dòng. Xuất từ trang 2 thu đúng 23 bản ghi của bộ lọc. [Ca chính sách](../frontend/tests/ledger-live/admin-roles.spec.ts), [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts)
- ✅ **Đọc tổng số dư ví cá nhân trên dashboard.** Tổng ví cá nhân đã được đối chiếu riêng với quỹ công ty. Thử lại sau lỗi khôi phục đúng số. [Ca dashboard](../frontend/tests/ledger-live/zz-role-review.spec.ts)
- ✅ **Đổi quyền và bảo trì khi người khác đang dùng app.** Admin đổi tài khoản đang mở từ Nhân viên lên Trưởng nhóm rồi đổi lại. Menu và quyền đọc danh sách duyệt đổi theo trong cùng phiên. Khi Admin bật/tắt bảo trì, Nhân viên trở lại ứng dụng. [Ca liên phiên](../frontend/tests/ledger-live/zz-acceptance-sessions.spec.ts)
- ✅ **Nhập nhân sự, phòng ban bằng Excel và lọc dashboard.** Đã tải mẫu, xem trước, ghi và đọc lại phòng 106, nhân sự 333. Manager tìm được người vừa nhập. Ba kỳ của biểu đồ dòng tiền được đối chiếu với dữ liệu nguồn. [Ca nhập Excel](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts), [Ca biểu đồ](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts)

### CFO

- ✅ **Duyệt hoặc từ chối ngân sách phòng.** Duyệt 700 trên đề nghị 1.000 đồng làm quỹ giảm 700, phòng tăng 700 và sổ ghi một bút toán. Manager thấy đúng số hoặc lý do từ chối. [Ca duyệt một phần](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca từ chối](../frontend/tests/ledger-live/project-roles.spec.ts)
- ✅ **Xem quỹ, tổng thực duyệt và lịch sử quyết định.** Thẻ tháng tăng theo số thực duyệt. CFO và Kế toán thấy cùng số dư quỹ. CFO lọc tab Đã duyệt, tìm theo mã và tải lại đúng phiếu. [Ca thẻ số liệu](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca tìm phiếu](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts)
- ✅ **Đối chiếu sao kê.** CFO xem lại cùng dòng đã khớp với Kế toán, đúng mã giao dịch, trạng thái, căn cứ và ngày báo cáo sau cả ghép thủ công và nhập Excel. [Ghép thủ công](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts), [nhập qua Excel](../frontend/tests/ledger-live/payroll-entry.spec.ts)
- ✅ **Xem phạm vi tài khoản và số chốt sao kê nội bộ.** Sau khi Kế toán xác nhận phạm vi và lưu mức 11.223.344 đồng, CFO đọc lại cùng số, cùng mốc, trạng thái đã xác nhận và chênh lệch. [Ca ghi sổ và đối soát](../frontend/tests/ledger-live/zz-acceptance-ledger.spec.ts)

### Manager

- ✅ **Quản lý dự án.** Tạo, cập nhật, tạm dừng, mở lại, đóng dự án và bàn giao Trưởng nhóm. Người mới tạo được giai đoạn, người cũ rời danh sách phụ trách. [Ca dự án](../frontend/tests/ledger-live/project-roles.spec.ts)
- ✅ **Tìm dự án, phòng và thành viên.** Manager lọc dự án đang hoạt động theo mã, tìm thấy đúng nhân viên trong phòng theo vai trò và email, đối chiếu tên mới sau khi Admin cập nhật. [Ca bộ lọc](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts), [ca nhân sự](../frontend/tests/ledger-live/admin-roles.spec.ts)
- ✅ **Duyệt vốn dự án và tìm phiếu đã duyệt.** Duyệt toàn bộ, một phần và từ chối. Trưởng nhóm thấy quyết định. Khi cấp 300 đồng, phòng giảm 300, dự án tăng 300, Kế toán đọc được bút toán. Tại tab Đã duyệt, tìm theo mã chỉ trả đúng phiếu thuộc phạm vi sau tải lại. [Ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts)
- ✅ **Theo dõi ngân sách, chi phí và yêu cầu của phòng.** Thẻ khả dụng phản ánh cả vốn nhận và vốn cấp đi. Chi phí tăng khi chứng từ được xác nhận. Lịch sử yêu cầu có trạng thái và người duyệt CFO, hủy phiếu chờ cập nhật lại danh sách. [Ca ngân sách](../frontend/tests/ledger-live/project-roles.spec.ts), [ca hủy phiếu](../frontend/tests/ledger-live/role-navigation.spec.ts)
- ✅ **Xin cấp vốn phòng từ dashboard.** Manager gửi phiếu 1.000 đồng từ nút “Xin cấp vốn PB”. CFO duyệt 700 đồng. Quỹ giảm 700, phòng nhận 700 và Kế toán thấy bút toán cân đúng số thực cấp. [Ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- ✅ **Nhập dự án bằng Excel.** Manager tải mẫu, xem trước, xác nhận nhập và mở lại dự án 96. Trưởng nhóm được giao mở đúng dự án bằng tài khoản riêng. [Ca nhập Excel](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts)

### Trưởng nhóm

- ✅ **Dự án, giai đoạn và hạn mức.** Lọc dự án đang hoạt động và tìm theo mã giữ đúng dự án được giao sau tải lại. Giai đoạn, trạng thái cũ và hạn mức danh mục cũng khớp sau tải lại. Lưu hạn mức vượt tổng không ghi dở các dòng. [Ca dự án](../frontend/tests/ledger-live/project-roles.spec.ts), [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts)
- ✅ **Đội dự án.** Thêm thành viên, đổi vị trí, gỡ thành viên. Manager và Nhân viên thấy dự án trong đúng phạm vi phân công. [Ca bàn giao và thành viên](../frontend/tests/ledger-live/project-roles.spec.ts)
- ✅ **Danh mục chi.** Tạo/gỡ danh mục chưa dùng, giữ danh mục có phát sinh. Nhân viên thấy danh sách mới và vẫn đọc được danh mục trên phiếu cũ. [Ca danh mục](../frontend/tests/ledger-live/project-roles.spec.ts)
- ✅ **Duyệt và tra yêu cầu cá nhân.** Duyệt toàn bộ, duyệt một phần hoặc từ chối. Phiếu Nhân viên hủy rời hàng chờ. Khi Kế toán từ chối, khoản đã giữ được giải phóng. Trưởng nhóm lọc phiếu đã duyệt theo loại và mã, tìm thành viên theo dự án và email. [Ca quyết định](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca lọc theo phạm vi](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts)
- ✅ **Theo dõi đề nghị vốn và ví của mình.** Tra đúng số Manager cấp cho dự án, đúng lý do từ chối và số dư cá nhân trên dashboard. [Ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca dashboard](../frontend/tests/ledger-live/zz-role-review.spec.ts)
- ✅ **Xin vốn từ chi tiết dự án.** Trưởng nhóm gửi đề nghị 1.000 đồng. Manager duyệt 300 đồng, Kế toán đọc bút toán cân 300 đồng. Sau hai lần cấp, phòng còn 400 đồng từ 700 đồng đã nhận. [Ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- ✅ **Nhập giai đoạn, thành viên và hạn mức bằng Excel.** Trên dự án 96, từng lô được xem trước, ghi và đọc lại. Nhân viên mở đúng dự án và giai đoạn 48. Hạn mức danh mục lưu đúng 17.000 đồng. Dòng dùng giai đoạn ngoài dự án bị chặn. [Ca nhập Excel](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts)

### Kế toán

- ✅ **Hàng chờ, tạm ứng và quyết toán.** Lọc phiếu, giải ngân tạm ứng, từ chối và giải phóng khoản giữ, ghi nhận chứng từ. Quyết toán toàn bộ phần dư 600 hoặc 600,50 đồng giảm dư về 0 và giữ nguyên ví tại bước ghi sổ. [Ca hàng chờ](../frontend/tests/ledger-live/approval-outcomes.spec.ts), [ca dư nhỏ](../frontend/tests/ledger-live/settlement-remainder.spec.ts)
- ✅ **Lương tháng.** Mở kỳ, tải/nhập mẫu, chỉnh thưởng, khấu trừ tạm ứng, chi lương một lần. Nhân viên nhận đúng tiền và mở đúng phiếu từ thông báo. Kế toán lọc danh sách kỳ theo năm và trạng thái, đọc đúng tổng 8.883 đồng của kỳ thử sau tải lại. [Ca lương](../frontend/tests/ledger-live/payroll-entry.spec.ts), [ca khấu trừ](../frontend/tests/ledger-live/workflows.spec.ts), [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts)
- ✅ **Tra sổ và xuất Excel.** Đối chiếu tổng Nợ/Có, chi tiết, lịch sử, chứng từ nguồn và đường quay về kỳ đang xem. Sổ theo tài khoản lọc theo ngày, nghiệp vụ, nhân viên, phòng, dự án, giai đoạn và danh mục. Đầu kỳ 3.000.000 đồng cộng 1.780 đồng phát sinh Nợ bằng cuối kỳ 3.001.780 đồng. Đổi sang nghiệp vụ không có số liệu trả về 0 dòng, tổng bằng 0. [Ca tra sổ](../frontend/tests/ledger-live/workflows.spec.ts), [ca truy nguồn](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts), [Ca bộ lọc theo vai trò](../frontend/tests/ledger-live/zz-filter-followup.spec.ts)
- ✅ **Ghi bổ sung và đóng kỳ.** Từ ngoại lệ ghi đúng một bút toán, kiểm tra lại, khóa kỳ và tải lại. Số dư và chi phí giữ nguyên. [Ca đóng kỳ](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts)
- ✅ **Đối soát sao kê nội bộ.** Nhập Excel, ghép thủ công, chặn sai chiều và trùng. CFO và Kế toán đọc cùng mã và lý do ghép. [Ca sao kê Excel](../frontend/tests/ledger-live/payroll-entry.spec.ts), [ca ghép thủ công](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts)
- ✅ **Đảo hoàn chi và thay phiếu lương.** Giữ chứng từ gốc, liên kết bút toán đảo/thay, khôi phục chi phí và số dư đúng số tiền. Workbook Nhân viên chỉ tính phiếu lương còn hiệu lực. [Ca sửa chứng từ](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts)
- ✅ **Xác nhận rồi thanh toán hoàn chi.** Phiếu 1.350 đồng do Nhân viên gửi và Trưởng nhóm duyệt. Khi Kế toán xác nhận, chi phí tăng một lần và ví giữ nguyên. Khi trả, ví Nhân viên tăng 1.350 đồng, chi phí giữ nguyên. Hai bút toán cân và cùng trỏ tới phiếu đã thanh toán. [Ca hoàn chi](../frontend/tests/ledger-live/zz-acceptance-expense.spec.ts)
- ✅ **Xác nhận mở sổ và đồng bộ chi phí.** Từ màn Kế toán, mở sổ với số nguồn 1.350 đồng, chênh lệch về 0. Ở dự án khác, sửa bộ đếm từ 1.350 về 1.100 đồng theo sổ. Manager đọc đúng chi phí và ví giữ nguyên. [Ca ghi sổ và đối soát](../frontend/tests/ledger-live/zz-acceptance-ledger.spec.ts)
- ✅ **Khai báo phạm vi đối soát và lưu số chốt.** CFO đọc được số chốt do Kế toán lưu. Ví quỹ giữ nguyên. Dashboard Kế toán hiển thị đúng ba kỳ dòng tiền đã đối chiếu. [Ca ghi sổ và đối soát](../frontend/tests/ledger-live/zz-acceptance-ledger.spec.ts), [Ca biểu đồ](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts)

### Nhân viên

- ✅ **Hồ sơ và thông tin nhận lương.** Đổi thông tin, PIN và thông tin tài khoản nhận lương, tải lại để kiểm. Kế toán thấy đúng bốn số cuối ở phiếu lương. Admin đọc được thông tin tương ứng qua API theo quyền. [Ca hồ sơ](../frontend/tests/ledger-live/shared-roles.spec.ts), [ca thông tin lương](../frontend/tests/ledger-live/payroll-entry.spec.ts)
- ✅ **Dự án được giao.** Tìm theo mã, xem giai đoạn và danh mục sau khi Trưởng nhóm thay đổi. [Ca tìm dự án](../frontend/tests/ledger-live/shared-roles.spec.ts), [ca đồng bộ](../frontend/tests/ledger-live/project-roles.spec.ts)
- ✅ **Đề nghị tạm ứng.** Lập, sửa và hủy phiếu, xem quyết định và lý do. Trưởng nhóm thấy đúng số tiền sửa. Phiếu đã hủy rời hàng chờ. [Ca sửa/hủy](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- ✅ **Theo dõi dư ứng, quyết toán và hoàn ứng nội bộ.** Xem dư theo khoản gốc, gửi chứng từ, quyết toán toàn bộ dư nhỏ hoặc hoàn tiền còn thừa. Ví, số dư ứng và sổ được đối chiếu theo loại nghiệp vụ. [Ca quyết toán](../frontend/tests/ledger-live/settlement-remainder.spec.ts), [ca hoàn ứng](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- ✅ **Chứng từ đã quét.** Hai phiếu dùng cùng kết quả OCR vẫn giữ đúng tệp sau tải lại. Sửa tiền cập nhật cảnh báo. Ca này dùng kết quả quét thử đã lưu. [Ca chứng từ](../frontend/tests/ledger-live/role-navigation.spec.ts)
- ✅ **Dashboard, ví, lịch sử, lương và thông báo.** Đối chiếu chi tiêu và tạm ứng cá nhân trên dashboard, số khả dụng, số khóa và chiều giao dịch trong ví. Mở đúng phiếu gốc/đảo/thay từ lịch sử, mở từ thông báo và in phiếu lương. [Ca dashboard](../frontend/tests/ledger-live/zz-acceptance-reports.spec.ts), [ca ví](../frontend/tests/ledger-live/shared-roles.spec.ts), [ca phiếu lương](../frontend/tests/ledger-live/payroll-entry.spec.ts)
- ✅ **Gửi hoàn chi từ biểu mẫu.** Phiếu 1.350 đồng qua Trưởng nhóm và Kế toán, trở về giao diện Nhân viên ở trạng thái đã thanh toán với đúng số tiền trong ví. Ca dùng metadata chứng từ thử. [Ca hoàn chi](../frontend/tests/ledger-live/zz-acceptance-expense.spec.ts)
- ✅ **Nhập yêu cầu bằng Excel.** Nhân viên tải mẫu, xem trước, ghi phiếu 1.500 đồng. Trưởng nhóm thấy đúng mã ở hàng chờ. Dòng 999 đồng bị từ chối khi xem trước. [Ca nhập Excel](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts)

## Quy tắc nghiệp vụ đã đủ căn cứ để viết

- [x] Cấp vốn đi theo công ty → phòng → dự án. Ghi theo số thực duyệt. Cấp vốn, phần giữ ngân sách, ứng đang mở và chi phí đã ghi nhận có số liệu riêng. [Bằng chứng A2 và A7](./ket-qua-sua-va-nghiem-thu-ifms.md)
- [x] Phiếu mới hoặc phiếu đổi số tiền có mức tối thiểu 1.000 đồng. Nếu ứng gốc còn dư dương dưới ngưỡng, chính người nhận có thể quyết toán toàn bộ số dư đó bằng chứng từ đúng dự án, giai đoạn và danh mục. Số dư được kiểm lại lúc duyệt và ghi sổ. Phiếu cũ chỉ sửa mô tả giữ nguyên số tiền. [Quy tắc và mã bút toán](./nghiem-thu-on-dinh-va-vai-tro.md)
- [x] Quyết toán chứng từ, hoàn tiền ứng thực tế, đảo giải ngân và khấu trừ qua lương là bốn nghiệp vụ khác nhau. Sổ và báo cáo dư ứng phân biệt được nguồn. Lương tháng trong ca đã kiểm do Kế toán lập kỳ và thực hiện chi. [Bằng chứng A3 và A6](./ket-qua-sua-va-nghiem-thu-ifms.md)
- [x] Sổ cái truy ngược được về nguồn. Ghi bù theo chứng từ, mở sổ, sửa bộ đếm chi phí và khóa kỳ đã có ca PostgreSQL. Các ca trình duyệt kiểm đọc sổ, lọc mốc ngày, truy ngoại lệ và tải báo cáo. [Đối chiếu R1–R4 và R7–R8](./ket-qua-nghiem-thu-ifms-vong-1.md)
- [x] Xuất Excel ở **Dữ liệu & báo cáo** theo vai trò và bộ lọc. Nhập ở màn nghiệp vụ tương ứng. Đã tải mẫu, xem trước, xác nhận và đọc lại cho bảy loại nhập của Admin, Manager, Trưởng nhóm và Nhân viên. Kế toán có ca riêng cho lương và sao kê. [Ca nhập Excel](../frontend/tests/ledger-live/zz-acceptance-excel.spec.ts), [lương và sao kê](../frontend/tests/ledger-live/payroll-entry.spec.ts)

## Kết quả các điểm giao Sol sau khi đối chiếu

- [x] **Dashboard.** Admin thấy “Tổng số dư ví cá nhân” 62.019.710,50 đồng. Quỹ công ty trong cùng bộ thử là 112.111.996 đồng. Khi API chính lỗi, thẻ báo chưa tải được và nút thử lại khôi phục đúng số. CFO và Kế toán thấy quỹ giảm 700 đồng theo khoản thực cấp. Sau khi Manager cấp tiếp 300 đồng cho dự án, mức tăng ròng ở phòng là 400 đồng. Thẻ ví của Trưởng nhóm và Nhân viên khớp với ví của từng người. [Ca dashboard](../frontend/tests/ledger-live/zz-role-review.spec.ts), [ca cấp vốn](../frontend/tests/ledger-live/approval-outcomes.spec.ts)
- [x] **Thiết lập Admin có hiệu lực ở nơi sử dụng.** Khi giới hạn còn một tệp, tối đa 1 MiB, Nhân viên bị chặn ở biểu mẫu và API nếu gửi quá mức. Gửi đúng 1.048.576 byte được chấp nhận. Hồ sơ cũ có hai tệp vẫn sửa mô tả được. Dọn thông báo giữ bản chưa đọc và bản vừa đọc, chỉ xóa bản đã đọc đủ số ngày quy định. Các tham số PIN, thời hạn refresh token và đơn vị VND hiển thị giá trị có hiệu lực ở chế độ chỉ đọc. [Ca PostgreSQL](../backend/src/test/java/com/mkwang/backend/accounting/FinancialWorkflowIntegrationTest.java), [đối chiếu từ Admin tới Nhân viên](../frontend/tests/ledger-live/zz-role-review.spec.ts)
- [x] **Khóa tài khoản và phân công.** Tài khoản thử 83 bị từ chối đăng nhập sau khi Admin khóa. Sau khi mở khóa, cùng người đó đăng nhập được và Manager đọc lại đúng phân công dự án 24. Kiểm tra đổi vai trò trong hồ sơ Admin có ca riêng. [Ca trạng thái tài khoản](../frontend/tests/ledger-live/zz-role-review.spec.ts), [ca gán vai trò](../frontend/tests/ledger-live/admin-roles.spec.ts)
- [x] **Danh mục dự án.** Trưởng nhóm gỡ được danh mục 6 chưa dùng. Danh mục 7 đã có chi phí được giữ. Sau tải lại, Nhân viên thấy danh sách mới và vẫn đọc được danh mục trên phiếu cũ. Manager thấy 1.000 đồng chi phí đã xác nhận, tổng chi phí phòng ở Admin tăng cùng số tiền. [Ca danh mục liên vai trò](../frontend/tests/ledger-live/project-roles.spec.ts)
- [x] **Thông tin nhận lương.** Nhân viên lưu thông tin giả và mở lại hồ sơ. API chi tiết của Admin trả thông tin theo quyền. Màn chi tiết tài khoản Admin hiện chưa hiển thị trường ngân hàng. Kế toán xem bốn số cuối trên phiếu lương thử. [Ca hồ sơ và lương](../frontend/tests/ledger-live/payroll-entry.spec.ts)
- [x] **Đối soát sao kê nội bộ qua Excel.** Kế toán bị chặn khi nhập sai chiều. Sau khi nhập đúng, CFO và Kế toán cùng thấy dòng `UAT-BOOKED-0BE4C72C` ở trạng thái `MATCHED`, liên kết cùng giao dịch `TXN-DB86483B`. [Ca sao kê liên vai trò](../frontend/tests/ledger-live/payroll-entry.spec.ts)

## Các mục cần chốt khi bàn giao tài liệu

### Bốn luồng sổ cái đã hoàn tất trên giao diện và API thật

Các mã dưới đây thuộc lượt kiểm bốn luồng sổ cái trước đó. Cả bốn ca đã chạy lại trong bộ 71 ca. Mỗi lượt dùng một bản sao dữ liệu thử riêng.

| Thao tác của Kế toán | Điều đã xác minh sau thao tác |
|---|---|
| Ghi bổ sung từ ngoại lệ rồi đóng kỳ | Kỳ thử `2003-10` hiển thị **Đã đóng** sau tải lại. Bút toán `JRN-20031031-FE5A4698` có tổng Nợ bằng tổng Có bằng 1.100 đồng. Gửi lại trả về bút toán đã ghi. Tiền ví và chi phí giữ nguyên. |
| Ghép thủ công dòng sao kê | Kế toán và CFO đọc lại cùng dòng `UAT-MANUAL-914836AA`, giao dịch `TXN-076148C2`, lý do ghép và trạng thái `MATCHED`. Ghép sai chiều và ghép trùng bị chặn. Số dư và số bút toán đều giữ nguyên. |
| Đảo toàn bộ hoàn chi | Phiếu `REQ-TBCB5C2E1-1226-203` giữ hai bút toán gốc và có hai bút toán đảo tương ứng. Cả bốn cân bằng ở mức 1.230 đồng mỗi bút toán. Chi phí và hai ví trở lại mức trước thanh toán. Nhân viên thấy phiếu đã đảo. |
| Điều chỉnh phiếu lương đã chi | Phiếu gốc 2.890 đồng được giữ để truy vết. Phiếu thay thế 3.220 đồng là số được tính cho kỳ. Ví nhân viên tăng thêm 330 đồng. Workbook cá nhân thể hiện số hiệu lực lần lượt là 0 và 3.220 đồng. |

Sol đã sửa đường quay lại kỳ, nguồn và danh sách đang lọc. Chi tiết sao kê của CFO và Kế toán đã hiển thị mã giao dịch và căn cứ ghép đã lưu. Bốn luồng trên đều đã đạt trong lượt chạy đủ sáu vai trò. Sau lượt đó, Sol sửa thêm hai lỗi ESLint ở trang chi tiết bút toán. Đã kiểm riêng việc thử lại sau lỗi, đổi nhanh giữa hai bút toán và quay về đúng nguồn bằng 3/3 ca mô phỏng và 4/4 ca API thật. Trang đích đạt ESLint với 0 lỗi, 0 cảnh báo. TypeScript và build production đạt. [Ca Chromium](../frontend/tests/ledger-live/zy-ledger-completion.spec.ts), [kết quả theo bút toán và workbook](./nghiem-thu-on-dinh-va-vai-tro.md#nghiệm-thu-thao-tác-sổ-cái-ngày-11122026)

### Đối chiếu dữ liệu liên vai trò trong lượt 71 ca

| Chứng từ thử | Bên đối chiếu | Kết quả |
|---|---|---|
| Hai đề nghị vốn có mã kết thúc `-171` và `-172` | Manager, CFO, Trưởng nhóm, Kế toán | Quỹ công ty từ 117.118.596 xuống 117.117.896 đồng. Phòng nhận 700, cấp dự án 300 và còn 400 đồng. Sổ có hai bút toán cân riêng cho 700 và 300 đồng. |
| Phiếu hoàn chi `REQ-TBCB5C2E1-1226-205` | Nhân viên, Trưởng nhóm, Kế toán | Chi phí từ 4.300,50 lên 5.650,50 đồng ở bước xác nhận. Ví từ 11.004.200,50 lên 11.005.550,50 đồng ở bước trả. Hai bút toán truy về cùng phiếu. |
| Thông báo 934 trên phiếu có mã kết thúc `-207` | Trưởng nhóm, hai tab Nhân viên, PostgreSQL | Mỗi tab nhận một sự kiện sau khi nối lại, cơ sở dữ liệu lưu một bản ghi. Số chưa đọc ở cả hai tab là 18 → 19 → 18. |

[Mã đầy đủ và số trước/sau của lượt 71 ca](./nghiem-thu-on-dinh-va-vai-tro.md#kết-quả-lượt-chốt)

Ở lượt kiểm bổ sung trên bản sao khác, Trưởng nhóm từ chối phiếu khi cả hai tab Nhân viên đang ngắt. Mỗi tab đọc lại đúng một dòng sau khi kết nối, cùng số chưa đọc 0 → 1 → 0. Các ca bổ sung cũng đối chiếu bộ lọc sổ với PostgreSQL và file xuất nhật ký của Admin với cả hai trang kết quả. [Bằng chứng bộ lọc và thông báo bỏ lỡ](./nghiem-thu-on-dinh-va-vai-tro.md#kiểm-đích-bộ-lọc-và-thông-báo-bỏ-lỡ-ngày-11122026)

### Kiểm bổ sung tài khoản ngày 12/12/2026

Chromium với API thật trên bản sao PostgreSQL `ifms_ledger_review_run0bb15d0e` đạt **9 ca, 0 lỗi, 0 bỏ qua**. Lượt này gồm sáu ca đổi ảnh, một ca đi hết ba loại thư và hai ca hồi quy quản trị tài khoản, đăng nhập lần đầu. Lượt thiết lập đạt 6/7. Ca thư ban đầu tạo tài khoản thiếu phòng ban nên API trả 400. Ca chốt dùng phòng ban của nhân viên thử. Maven compile, TypeScript và ESLint tệp ca kiểm đều đạt.

| Vai trò | ID người dùng | ID tệp ảnh trong PostgreSQL |
|---|---:|---:|
| Admin | 78 | 21 |
| CFO | 79 | 22 |
| Kế toán | 80 | 23 |
| Manager | 81 | 24 |
| Trưởng nhóm | 82 | 25 |
| Nhân viên | 83 | 26 |

Mỗi tệp là PNG 68 byte. Tài khoản mới ID `333` nhận đúng ba thư trong hộp thư cục bộ. Đã sửa hai điểm phát hiện khi đọc đường dựng thư. Thư cấp mật khẩu tạm dùng nguyên HTML đã dựng và thư OTP đưa đúng mã sáu chữ số vào mẫu. Ca Chromium đi qua backend, RabbitMQ và Redis thật cục bộ. Bộ chặn ở biên HTTP của Brevo chỉ nhận địa chỉ `@integration.invalid`. Cloudinary được thay bằng phản hồi thử ở trình duyệt.

Bằng chứng nằm trong `C:/Users/admin/.codex/visualizations/2026/12/10/01a26072-ffdc-7bd1-a399-000336ad4d6f/role-account-followup/`. Tệp `role-browser-results.json` có bảy tệp đính kèm JSON chứa ID và thông số ảnh. Tệp `round1-playwright-live.log` có kết quả lượt chốt, còn `initial-playwright-live.log` giữ lượt đầu. Chạy lại runner cùng thư mục với `-Database ifms_ledger_review_close01 -Filter 'Account follow-up|Admin onboards|First-login Employee'`.

### Phần chờ môi trường hoặc dữ liệu thật

Các mục dưới đây cần hộp thư, kho tệp, dịch vụ AI hoặc chứng từ vận hành tương ứng để nghiệm thu tích hợp.

| Trạng thái | Luồng cần đối chiếu | Điều kiện đóng |
|---|---|---|
| 🌐 Hộp thư thật | Thư mời, thư cấp mật khẩu tạm và OTP quên mật khẩu. | Đối chiếu khả năng gửi qua Brevo và nhận thư ở hộp thư thử được phép. |
| 🌐 Kho tệp và nhận dạng | Lưu ảnh đại diện và chứng từ ảnh/PDF trên Cloudinary. OCR và gợi ý danh mục thuộc lượt nghiệm thu AI. | Xác nhận tệp được lưu và mở lại từ Cloudinary, kiểm ảnh đại diện sau tải lại và kiểm URL ký của chứng từ. |
| 🌐 Dịch vụ AI | Nhân viên dùng trợ lý trên biểu mẫu khi nhà cung cấp bật. | Nhận được phản hồi từ nhà cung cấp thử trên giao diện IFMS. |
| 🌐 Chứng từ và dữ liệu vận hành | Kế toán và chủ dữ liệu đối chiếu số dư mở sổ, chứng từ lịch sử thiếu liên kết, phòng chủ quản tại mốc mở sổ và chi phí lịch sử. | Đối chiếu trên bản sao được phép sử dụng, có chứng từ nguồn và xác nhận chênh lệch. |

## Tài liệu cần cập nhật theo checklist

Các ô ở phần này theo dõi công việc biên soạn tài liệu.

- [ ] **Đặc tả vai trò và sơ đồ màn hình.** Ghi người lập, người duyệt, người ghi sổ và quyền xem ở từng bước. Admin quản trị hệ thống, CFO duyệt ngân sách phòng, Manager duyệt cấp vốn dự án. [Mô hình phân quyền](../backend/docs/project_1/rbac-model.md), [bản đồ màn hình](../backend/docs/ifms-screen-map.html)
- [ ] **Đặc tả API và dashboard.** Ghi tên chỉ tiêu, nguồn số liệu, phạm vi, thời điểm tính và cách xử lý khi tải lỗi. Ghi rõ số thực duyệt, chuyển trạng thái và ngoại lệ dưới 1.000 đồng. [API frontend](../frontend/docs/API_CONTRACT.md), [API dashboard](../backend/docs/project_1/DASHBOARD_API.md)
- [x] **Kiến trúc tài chính và hướng dẫn sổ cái.** Đã cập nhật các bước xác nhận chi phí, chuyển ví, quyết toán và ghi bút toán khi cấp vốn nội bộ. Hướng dẫn frontend dẫn tới hợp đồng API trong repo và lượt nghiệm thu mới. Có thể dùng bốn ca ở trên để viết phần kết quả và minh họa sơ đồ nghiệp vụ. [Kiến trúc tài chính](../backend/docs/project_1/financial-architecture.md), [hướng dẫn sổ cái](../frontend/docs/ledger-accounting.md), [ma trận sự kiện sổ cái](../frontend/docs/ledger-event-source-matrix.md)
- [ ] **Kịch bản demo và biên bản nghiệm thu.** Ghi điều kiện đầu, vai trò thao tác, tài khoản vai trò đối ứng, số trước/sau và bước tải lại. Gắn nhãn dữ liệu thử cho ảnh chụp, phân biệt kết quả OCR/thư thật với phản hồi mô phỏng. [Kịch bản demo hiện có](../backend/docs/project_2/kich-ban-demo-gvhd.md)

Kịch bản demo ghi **83%** là báo cáo tuần 16–22/10/2026. Khi trình bày bản hiện tại, dùng số ca theo từng bộ và ngày chạy. Mã phiếu ở báo cáo nghiệm thu thuộc cơ sở dữ liệu thử của lượt đó. Nếu dùng dữ liệu demo khác, chọn lại phiếu theo loại nghiệp vụ, trạng thái và kỳ để thực hiện đúng kịch bản.
