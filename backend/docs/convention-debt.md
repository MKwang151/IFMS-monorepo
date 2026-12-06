# Nợ quy ước có sẵn trên `main` — danh sách chi tiết

Trạng thái: **giới hạn còn lại (tiêu chí 7), để nguyên theo quyết định đã chốt** theo quyết định người dùng ngày 2026-12-06 (xem `audit-report-2026-12.md`). Nhánh `feat/ai-complete-audit` không thêm chỗ nào. Không thuộc 7 tiêu chí "XONG KHI" của `goal-ai-audit.md`, nhưng trái quy ước `backend/.claude/CLAUDE.md`.

## 1. Inject repository của domain khác (21 file, 54 dòng import)

Quy ước: gọi qua Service interface của domain đích (khai báo method trong Service → implement ở ServiceImpl → gọi); vòng phụ thuộc thì dùng `ObjectProvider`; ưu tiên finder trả `Optional` thay cho try/catch trong `@Transactional`.

Tạo lại danh sách:
```bash
cd backend/src/main/java && grep -rn "^import com\.mkwang\.backend\.modules\.[a-z]*\.repository\." --include=*.java .
```
(lọc các dòng mà domain của file khác domain của repository)

| file:dòng | repository domain khác |
|---|---|
| `backend/src/main/java/com/mkwang/backend/modules/request/service/RequestServiceImpl.java:25` | `project.repository.ProjectMemberRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/request/service/EmployeeRequestExcelDataset.java:8` | `project.repository.ProjectPhaseRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/request/service/EmployeeRequestExcelDataset.java:10` | `project.repository.PhaseCategoryBudgetRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/request/service/RequestExcelConfiguration.java:3` | `spreadsheet.repository.ExcelExportSpecification` |
| `backend/src/main/java/com/mkwang/backend/modules/auth/service/AuthServiceImpl.java:16` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/auth/security/JwtService.java:7` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/audit/consumer/AuditLogConsumer.java:8` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/audit/service/AuditExcelConfiguration.java:3` | `spreadsheet.repository.ExcelExportSpecification` |
| `backend/src/main/java/com/mkwang/backend/modules/wallet/service/WalletExcelConfiguration.java:3` | `spreadsheet.repository.ExcelExportSpecification` |
| `backend/src/main/java/com/mkwang/backend/modules/wallet/service/AccountantLedgerServiceImpl.java:12` | `accounting.repository.AccountingJournalRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/TeamLeaderProjectServiceImpl.java:38` | `request.repository.RequestRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/TeamLeaderProjectServiceImpl.java:39` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/TeamLeaderProjectServiceImpl.java:41` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/ProjectSummaryExcelConfiguration.java:3` | `spreadsheet.repository.ExcelExportSpecification` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/ManagerProjectServiceImpl.java:29` | `request.repository.RequestRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/project/service/ManagerProjectServiceImpl.java:30` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingExcelConfiguration.java:3` | `spreadsheet.repository.ExcelExportSpecification` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingExcelConfiguration.java:8` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingExcelConfiguration.java:9` | `project.repository.ProjectMemberRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/PayrollManagementServiceImpl.java:30` | `profile.repository.UserProfileRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:15` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:16` | `request.repository.RequestRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:22` | `project.repository.ExpenseCategoryRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:23` | `project.repository.PhaseCategoryBudgetRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:24` | `project.repository.ProjectPhaseRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/accounting/service/AccountingJournalServiceImpl.java:25` | `project.repository.ProjectRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/organization/service/DepartmentExcelDataset.java:5` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/dashboard/service/DashboardServiceImpl.java:15` | `organization.repository.DepartmentRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/dashboard/service/DashboardServiceImpl.java:20` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/modules/dashboard/service/DashboardServiceImpl.java:25` | `wallet.repository.LedgerEntryRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:7` | `accounting.repository.CompanyFundRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:8` | `accounting.repository.PayrollPeriodRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:9` | `accounting.repository.PayslipRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:11` | `config.repository.SystemConfigRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:13` | `project.repository.*` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:15` | `organization.repository.DepartmentRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:18` | `profile.repository.UserSecuritySettingsRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:20` | `user.repository.RoleRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:21` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataInitializer.java:24` | `wallet.repository.WalletRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:9` | `accounting.repository.PayrollPeriodRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:10` | `accounting.repository.PayslipRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:13` | `audit.repository.AuditLogRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:16` | `notification.repository.NotificationRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:18` | `organization.repository.DepartmentRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:20` | `project.repository.*` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:22` | `request.repository.AdvanceBalanceRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:23` | `request.repository.RequestRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:26` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:28` | `wallet.repository.DepositLogRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:29` | `wallet.repository.WalletRepository` |
| `backend/src/main/java/com/mkwang/backend/config/DataSeeder.java:30` | `wallet.repository.WithdrawRequestRepository` |
| `backend/src/main/java/com/mkwang/backend/config/JpaAuditingConfig.java:5` | `user.repository.UserRepository` |
| `backend/src/main/java/com/mkwang/backend/config/ApplicationConfig.java:4` | `user.repository.UserRepository` |

## 2. Phân trang đếm từ 0 (8 endpoint, O-6d) — KHÔNG vi phạm quy tắc bắt buộc

Phần bắt buộc của CLAUDE.md (mục Pagination) là trả `PageResponse<XxxResponse>` với các field chuẩn; cả 8 endpoint dưới đây đều đúng. `defaultValue = "1"` chỉ xuất hiện trong ví dụ. Các endpoint này mặc định `page=0` (FE gọi theo 0-based) — chỉ là khác biệt nhất quán, ghi lại để tham khảo; nếu đổi phải sửa đồng thời FE và `docs/API_Spec.md`.

- `backend/src/main/java/com/mkwang/backend/modules/request/controller/ManagerApprovalController.java:47`
- `backend/src/main/java/com/mkwang/backend/modules/request/controller/CfoApprovalController.java:47`
- `backend/src/main/java/com/mkwang/backend/modules/request/controller/AccountantDisbursementController.java:48`
- `backend/src/main/java/com/mkwang/backend/modules/request/controller/TeamLeaderApprovalController.java:50`
- `backend/src/main/java/com/mkwang/backend/modules/wallet/controller/DepositController.java:60`
- `backend/src/main/java/com/mkwang/backend/modules/wallet/controller/WithdrawController.java:86`
- `backend/src/main/java/com/mkwang/backend/modules/wallet/controller/WithdrawController.java:105`
- `backend/src/main/java/com/mkwang/backend/modules/wallet/controller/WalletController.java:51`

## 3. Khi dọn — kiểm tra lại toàn bộ

- `mvn test` (DB test `ifms_ledger_review`, xem `goal-progress.md`)
- `backend/scripts/audit/api_audit.py` và `--mode bank-failed` → 0 lỗi, `TONG_VI_PHAM=0`
- `node frontend/e2e/ifms-e2e.mjs`
- `backend/scripts/ai/chatbot_qa_table.py`, `chatbot_card_checks.py`, `receipt_acceptance.py`, `leak_sweep.py`
