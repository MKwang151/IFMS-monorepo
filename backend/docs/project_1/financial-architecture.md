# Financial Architecture — IFMS

## 4-Tier Wallet Model

```
External Bank
    ↓ SYSTEM_TOPUP                          ← boundary: FLOAT_MAIN +amount
CompanyFund Wallet (WalletOwnerType.COMPANY_FUND)
    ↓ DEPT_QUOTA_ALLOCATION  (CFO approves DEPARTMENT_TOPUP)
Department Wallet (WalletOwnerType.DEPARTMENT)
    ↓ PROJECT_QUOTA_ALLOCATION  (Manager approves PROJECT_TOPUP)
Project Wallet (WalletOwnerType.PROJECT)
    ↓ REQUEST_PAYMENT  (Accountant pays out ADVANCE/EXPENSE)
User Wallet (WalletOwnerType.USER)
    ↓ ADVANCE_RETURN  (nhân viên hoàn trả tạm ứng dư)
Project Wallet
```

### Wallet Model

```java
Wallet { ownerType, ownerId, balance, lockedBalance, version }
// availableBalance = balance - lockedBalance
// lock()   → reservations (request approved, awaiting payout)
// settle() → finalize locked → debit
// debit()  → direct debit (no prior reservation)
// credit() → money in
```

### Double-Entry Ledger

Mỗi `Transaction` tạo đúng 2 `LedgerEntry` (DEBIT + CREDIT).
`LedgerEntry` là source of truth cho wallet history và balance reconstruction.
Entries **không bao giờ UPDATE/DELETE** — corrections dùng REVERSAL transaction.

**Ngoại lệ — Boundary transactions** (tiền vượt ranh giới hệ thống):
`SYSTEM_TOPUP` tạo đúng **1 LedgerEntry** (CREDIT, CompanyFund wallet).
Phía external bank không có wallet trong IFMS nên không có DEBIT entry.
Reversal của boundary transaction cũng chỉ tạo 1 entry (DEBIT).

---

## CompanyFund vs SystemFund (thay đổi v12)

### Trước (cũ)
`SystemFund` entity có `totalBalance`, `debit()`, `credit()` — tự track balance ngoài
`WalletService`. Không có LedgerEntry → không có audit trail cho quỹ hệ thống.
`Wallet(SYSTEM_FUND)` tồn tại trong enum nhưng **không được seed** → DEPT_QUOTA_ALLOCATION
sẽ fail với `ResourceNotFoundException`.

### Sau (hiện tại)

**`CompanyFund` entity** — metadata-only (singleton, id=1):
```java
CompanyFund {
    bankName, bankAccount       // tài khoản ngân hàng công ty
    externalBankBalance         // số dư theo sao kê NH (nhập tay bởi Accountant)
    lastStatementDate           // ngày sao kê
    lastStatementUpdatedBy      // userId người cập nhật
}
```
Không có `totalBalance`, `debit()`, `credit()`. Balance được track hoàn toàn
bởi `Wallet(COMPANY_FUND, ownerId=1)` thông qua `WalletService`.

**`Wallet(COMPANY_FUND, ownerId=1)`** — authoritative balance:
- Tăng khi: `SYSTEM_TOPUP` (nạp từ ngân hàng), `ADVANCE_RETURN` (user hoàn tạm ứng về project... thực ra về project, không về company fund)
- Giảm khi: `DEPT_QUOTA_ALLOCATION`, `PAYSLIP_PAYMENT`

---

## FLOAT_MAIN — System-Wide Control Wallet

`Wallet(FLOAT_MAIN, ownerId=0)` — wallet đặc biệt, không có owner entity thực.

### Invariant bất biến
```
FLOAT_MAIN.balance = SUM(balance của tất cả wallet WHERE ownerType != FLOAT_MAIN)
```

### Quy tắc cập nhật
FLOAT_MAIN **chỉ thay đổi** khi tiền vượt ranh giới hệ thống (external ↔ IFMS):

| Transaction | FLOAT_MAIN | Lý do |
|-------------|-----------|-------|
| `SYSTEM_TOPUP` | **+amount** | Tiền mới vào hệ thống từ ngân hàng |
| `DEPOSIT` *(future)* | **+amount** | Tiền mới vào từ ví cá nhân user |
| `WITHDRAW` *(future)* | **−amount** | Tiền rời hệ thống về tài khoản user |
| `DEPT_QUOTA_ALLOCATION` | **0** | Chỉ chuyển nội bộ |
| `PROJECT_QUOTA_ALLOCATION` | **0** | Chỉ chuyển nội bộ |
| `REQUEST_PAYMENT` | **0** | Chỉ chuyển nội bộ |
| `PAYSLIP_PAYMENT` | **0** | Chỉ chuyển nội bộ |
| `ADVANCE_RETURN` | **0** | Chỉ chuyển nội bộ |
| `REVERSAL` | **đảo chiều của giao dịch gốc** | Chỉ nếu gốc là boundary |

FLOAT_MAIN **không có LedgerEntry** — nó là balance-only control wallet, không tham
gia double-entry ledger.

### Discrepancy Detection
```
discrepancy = FLOAT_MAIN.balance − SELECT SUM(balance) FROM wallets WHERE owner_type != 'FLOAT_MAIN'

= 0  →  Hệ thống toàn vẹn
≠ 0  →  Có mutation xảy ra ngoài WalletService (direct DB, bug...)
```
Endpoint: `GET /api/v1/company-fund/reconciliation`

---

## Reconciliation Report

Endpoint `GET /api/v1/company-fund/reconciliation` trả về `ReconciliationReportDto`:

```
┌─────────────────────────────────────────────────────────┐
│ SYSTEM INTEGRITY CHECK (FLOAT_MAIN invariant)           │
│   floatMainBalance     = Wallet(FLOAT_MAIN).balance     │
│   computedWalletSum    = SUM(tất cả ví trừ FLOAT_MAIN)  │
│   systemDiscrepancy    = floatMain − computedSum        │ ← kỳ vọng = 0
│   systemIntegrityValid = (discrepancy == 0)             │
├─────────────────────────────────────────────────────────┤
│ WALLET BREAKDOWN (tiền đang ở đâu trong IFMS)           │
│   companyFundBalance   = Wallet(COMPANY_FUND).balance   │
│   totalDeptWallets     = Σ Wallet(DEPARTMENT)           │
│   totalProjectWallets  = Σ Wallet(PROJECT)              │
│   totalUserWallets     = Σ Wallet(USER)                 │
├─────────────────────────────────────────────────────────┤
│ BANK STATEMENT CHECK (external reconciliation)          │
│   externalBankBalance  = từ sao kê NH (nhập tay)        │
│   bankDiscrepancy      = companyFund − externalBank     │ ← kỳ vọng = 0
└─────────────────────────────────────────────────────────┘
```

---

## AdvanceBalance Lifecycle

Kế toán chi một yêu cầu ADVANCE tạo một `AdvanceBalance` và bút toán `ADVANCE_DISBURSED`. Khoản ứng còn lại giảm theo các nguồn sau.

1. **Quyết toán chứng từ.** Kế toán xác nhận REIMBURSE đã được Trưởng nhóm duyệt, ghi chi phí có căn cứ và giảm khoản ứng đã liên kết qua `REIMBURSE_SETTLED`. Số dư ví giữ nguyên.
2. **Hoàn tiền tạm ứng.** Tiền chuyển từ ví nhân viên về ví dự án đã cấp khoản ứng, có giao dịch `ADVANCE_RETURN` và bút toán `ADVANCE_RETURNED`.
3. **Khấu trừ lương.** `PAYROLL_SETTLEMENT` giảm dư ứng theo FIFO, lưu căn cứ từng khoản. Bút toán đảo khôi phục ảnh hưởng theo đúng loại nghiệp vụ và giữ liên kết với bản gốc.

---

## Request Approval Flows (Segregation of Duties)

### Flow 1 — Personal Expense (ADVANCE / EXPENSE / REIMBURSE)
```
Nhân viên lập phiếu (PENDING)
    ↓
TEAM_LEADER duyệt
    ↓
APPROVED_BY_TEAM_LEADER, chờ Kế toán xử lý
    ├─ ADVANCE → chi tiền và mở khoản ứng → PAID
    ├─ EXPENSE → ACCOUNTANT_VERIFIED → thanh toán → PAID
    └─ REIMBURSE → quyết toán chứng từ vào khoản ứng đã chọn → PAID
```

- **ADVANCE** chuyển ví dự án sang ví nhân viên và ghi `ADVANCE_DISBURSED`. Chi phí dự án chưa phát sinh ở bước ứng.
- **EXPENSE** ghi chi phí và khoản phải hoàn khi xác nhận chứng từ (`EXPENSE_VERIFIED`). Kế toán thanh toán ở bước riêng, chuyển ví dự án sang ví nhân viên, xóa khoản phải hoàn và ghi `EXPENSE_PAID`. Chi phí chỉ được ghi ở bước xác nhận.
- **REIMBURSE** ghi chi phí và giảm dư ứng bằng `REIMBURSE_SETTLED`. Bước này hoàn tất phiếu với trạng thái `PAID` và giữ nguyên số dư ví.

---

### Flow 2 — Project Fund Top-up (PROJECT_TOPUP)
Khi Manager duyệt, hệ thống kiểm hạn mức, chuyển số thực duyệt và ghi sổ trong cùng giao dịch cơ sở dữ liệu.

```
TEAM_LEADER request vốn (PENDING)
    ↓
MANAGER duyệt (DECISION)
    ↓
APPROVED_BY_MANAGER → chuyển ví phòng ban sang ví dự án → PAID
    └─ PROJECT_ALLOCATION
```

Giao dịch ví dùng `PROJECT_QUOTA_ALLOCATION`. Bút toán `PROJECT_ALLOCATION` liên kết phiếu và giao dịch ví để Kế toán tra lại.

---

### Flow 3 — Department Quota Top-up (DEPARTMENT_TOPUP)
Khi CFO duyệt, hệ thống chuyển số thực duyệt và ghi sổ trong cùng giao dịch cơ sở dữ liệu.

```
MANAGER request quota (PENDING)
    ↓
CFO duyệt (DECISION)
    ↓
APPROVED_BY_CFO → chuyển quỹ công ty sang ví phòng ban → PAID
    └─ DEPARTMENT_ALLOCATION
```

Giao dịch ví dùng `DEPT_QUOTA_ALLOCATION`. Bút toán `DEPARTMENT_ALLOCATION` liên kết phiếu và giao dịch ví để Kế toán tra lại.

---

### Flow 4 — System Fund Top-up (SYSTEM_TOPUP)
Nạp tiền từ ngân hàng thực tế vào quỹ công ty.

```
Accountant/CFO xác nhận tiền đã về từ ngân hàng
    ↓
POST /api/v1/company-fund/topup
    ↓
WalletService.systemTopup(amount, paymentRef, description)
    ↓
credit(CompanyFund wallet) + LedgerEntry(CREDIT) + FLOAT_MAIN +amount
    ↓
PUT /api/v1/company-fund/bank-statement  (optional: cập nhật sao kê NH)
```

**Wallet operation:** `walletService.systemTopup(amount, paymentRef, description)`
*(boundary operation — 1 LedgerEntry, không có source wallet trong IFMS)*

---

## Request Status Enum

```java
public enum RequestStatus {
    // ─ ADVANCE/EXPENSE/REIMBURSE ─
    PENDING,                        // Member vừa tạo
    APPROVED_BY_TEAM_LEADER,        // Trưởng nhóm duyệt, chờ Kế toán xử lý
    ACCOUNTANT_VERIFIED,            // Hoàn chi đã xác nhận chứng từ, chờ thanh toán
    PAID,                           // Đã thanh toán, cấp vốn hoặc quyết toán
    
    // ─ PROJECT_TOPUP ─
    APPROVED_BY_MANAGER,            // Mốc duyệt trong lịch sử cấp vốn dự án
    
    // ─ DEPARTMENT_TOPUP ─
    APPROVED_BY_CFO,                // Mốc duyệt trong lịch sử cấp vốn phòng
    
    // ─ Common ─
    REJECTED,                       // Reject tại decision stage
    CANCELLED                       // Cancel sau khi đã approve
}
```

---

## Segregation of Duties (SoD) Principle

| Loại request | Decision (duyệt) | Execution (giải ngân) |
|---|---|---|
| ADVANCE/EXPENSE/REIMBURSE | TEAM_LEADER | Kế toán chi tiền, xác nhận hoàn chi hoặc quyết toán theo loại phiếu |
| PROJECT_TOPUP | MANAGER | Hệ thống chuyển ví và ghi sổ khi duyệt |
| DEPARTMENT_TOPUP | CFO | Hệ thống chuyển ví và ghi sổ khi duyệt |
| SYSTEM_TOPUP | CFO/Accountant | Ngay lập tức (1-step) ✅ |

Luồng yêu cầu cá nhân phân quyền duyệt cho Trưởng nhóm và xử lý chứng từ hoặc chi tiền cho Kế toán. Luồng cấp nội bộ lưu mốc duyệt và mốc cấp tiền trong lịch sử phiếu để truy vết.

---

## WalletOwnerType Summary

| Type | ownerId | Ý nghĩa |
|------|---------|---------|
| `USER` | userId | Ví cá nhân nhân viên |
| `DEPARTMENT` | departmentId | Ví phòng ban |
| `PROJECT` | projectId | Ví dự án |
| `COMPANY_FUND` | 1 (singleton) | Quỹ công ty — tiền còn lại sau cấp phát |
| `FLOAT_MAIN` | 0 (sentinel) | Control wallet — invariant checker, không có owner thực |

## Ledger and Advance Settlement Rules — current implementation

- ADVANCE transfers Project → User, creates an open AdvanceBalance and does not increase project expense.
- EXPENSE means an employee paid personally and submitted evidence. Accountant verification records the project expense and employee payable; the later payment transfers Project → User and clears that payable without recording expense twice.
- REIMBURSE accepts evidence against a selected AdvanceBalance, records supported expense and reduces the balance without another wallet transfer.
- ADVANCE_RETURN transfers real money from the employee wallet to the same project wallet that issued the advance.
- Payroll advanceDeduct reduces open AdvanceBalance records FIFO. It is not a fake User → Project transaction; the payroll journal links the offset amount to each advance.
- Actual cash return, payroll offset, and old settlement rows whose source cannot be reconstructed are stored separately.
- Each approved ADVANCE/EXPENSE request tracks its own reserved amount. This prevents one request from consuming funds reserved for another.
- The accountant ledger separates wallet transactions (`Transaction` and `LedgerEntry`) from account journals (`AccountingJournal` and `AccountingJournalLine`). The verified internal events are `ADVANCE_DISBURSED`, `EXPENSE_VERIFIED`, `EXPENSE_PAID`, `REIMBURSE_SETTLED`, `ADVANCE_RETURNED`, `PAYROLL_SETTLEMENT`, `DEPARTMENT_ALLOCATION`, and `PROJECT_ALLOCATION`.
- `REVERSAL` keeps the original journal and links the correcting lines to it. For a paid EXPENSE, the correction reverses both the payment and the recognized cost. Payroll replacement keeps the reversed original payslip for traceability and counts the replacement in effective payroll totals.
