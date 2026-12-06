# Nợ quy ước có sẵn trên `main` — ĐÃ XỬ LÝ

Trạng thái: **đã sửa** ở commit `2ad3cb2` (nhánh `feat/ai-complete-audit`), theo yêu cầu người dùng ngày 2026-12-06.

## 1. Inject repository của domain khác — 21 file / 54 import → 0

Cách sửa (đúng mục "Cross-Domain Service Dependencies" của `backend/.claude/CLAUDE.md`): khai báo method trong Service interface của domain đích → implement ở ServiceImpl → gọi từ domain hiện tại.

| Service mới (domain đích) | Thay cho | Dùng bởi |
|---|---|---|
| `request.service.RequestQueryService` | `RequestRepository`, `AdvanceBalanceRepository` | TeamLeaderProjectServiceImpl, ManagerProjectServiceImpl, AccountingJournalServiceImpl, AccountingExcelConfiguration, DashboardServiceImpl |
| `project.service.ProjectLookupService` | `ProjectMember/ProjectPhase/PhaseCategoryBudget/Project/ExpenseCategoryRepository` | RequestServiceImpl, EmployeeRequestExcelDataset, AccountingJournalServiceImpl, AccountingExcelConfiguration |
| `user.service.UserQueryService` | `UserRepository` | AuthServiceImpl, JwtService, AuditLogConsumer, TeamLeaderProjectServiceImpl, DepartmentExcelDataset, ApplicationConfig, JpaAuditingConfig |
| `accounting.service.AccountingJournalQueryService` | `AccountingJournalRepository` | AccountantLedgerServiceImpl |
| `wallet.service.WalletLookupService` | `WalletRepository`, `LedgerEntryRepository` | AccountingJournalServiceImpl, DashboardServiceImpl |
| `DepartmentService.findAllDepartmentEntities` | `DepartmentRepository` | DashboardServiceImpl |

`PayrollManagementServiceImpl` có field `UserProfileRepository` không dùng → đã bỏ.

Mỗi service mới chỉ phụ thuộc repository của chính domain, nên không tạo vòng phụ thuộc bean.

Seed khởi tạo `config/DataInitializer`, `config/DataSeeder` (feacc3d): gọi qua `XxxSeedService` của từng domain (accounting, audit, config, notification, organization, profile, project, request, user, wallet) — không còn inject repository.

Ngoài phạm vi quy tắc (giữ nguyên, có lý do):
- `spreadsheet.repository.ExcelExportSpecification` / `ScopedLookupSpecification`: interface hợp đồng dùng chung (builder Specification), không phải repository.

Kiểm tra lại:
```bash
cd backend/src/main/java/com/mkwang/backend && grep -rn "com\.mkwang\.backend\.modules\.[a-z]*\.repository\.[A-Z][A-Za-z]*Repository" --include=*.java modules
```
(mọi dòng phải cùng domain với file chứa nó; ngoài `modules/` không còn dòng nào: `grep -rn "modules\.[a-z]*\.repository\." --include=*.java . | grep -v "^./modules/"` rỗng)

## 2. Phân trang đếm từ 0 (8 endpoint, O-6d) — không vi phạm quy tắc bắt buộc

Phần bắt buộc của CLAUDE.md (mục Pagination) là trả `PageResponse<XxxResponse>`; cả 8 endpoint đều đúng. `defaultValue = "1"` chỉ có trong ví dụ. Giữ `page=0` vì FE phụ thuộc:
`ManagerApprovalController`, `CfoApprovalController`, `AccountantDisbursementController`, `TeamLeaderApprovalController`, `DepositController` (lịch sử nạp), `WithdrawController` (2 endpoint), `WalletController` (giao dịch).

## 3. Bằng chứng sau khi sửa (DB mới)

- `mvn test` 32/32 (`scripts/audit/out/mvn_test_head.md`)
- harness 390/0, 13 × TONG_VI_PHAM=0 (`api_audit_final_11_head.txt`); bank-failed 21/0 (`api_audit_final_12_bank_failed_head.txt`, đo tại HEAD)
- E2E 45/45 (`scripts/ai/out/e2e-report.md`)
- Engine thật: Q/A 26/26, thẻ 5/5, đọc chứng từ ĐẠT, quét lộ 0 (`scripts/ai/out/*-gemini.md`)
