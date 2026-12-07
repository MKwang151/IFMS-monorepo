# Báo cáo kiểm thử API & sổ cái IFMS — 12/2026

Phạm vi: mục 2, 3, 5 "Phần 1" của `backend/docs/goal-ai-audit.md`. Không gồm E2E Playwright, module `ai`, `chatbot`, frontend.

- Nhánh: `worktree-agent-ac6d5b12e17672453`
- Worktree: `/home/user/IFMS-monorepo/.claude/worktrees/agent-ac6d5b12e17672453`
- Môi trường kiểm thử, tách khỏi môi trường chính:

  | Thành phần | Cấu hình |
  |---|---|
  | Backend | cổng 8090, profile `demo` |
  | Cơ sở dữ liệu | DB `IFMSdb_audit` |
  | Redis | DB 1 |
  | RabbitMQ | vhost `audit` |
  | MockBank | :8091 (SUCCESS), :8092 (FAILED) |
  | AI / Chatbot | `AI_PROVIDER=mock`, `CHATBOT_PROVIDER=mock` |

## 1. Công cụ

| Tệp | Vai trò |
|---|---|
| `backend/scripts/audit/api_audit.py` | Harness API, chỉ dùng thư viện chuẩn Python 3. In PASS/FAIL từng bước và lưu ra `out/api_audit_<timestamp>.txt`. Chế độ `--mode main` hoặc `--mode bank-failed`, chọn phần chạy bằng `--only`. |
| `backend/scripts/audit/ifms_client.py` | Client HTTP, multipart, đọc psql và redis-cli (Redis DB 1) |
| `backend/scripts/audit/check-invariants.sh` + `invariants.sql` | 15 bất biến sổ cái (I1–I15). Chọn DB bằng `PGDATABASE`, mặc định `IFMSdb`. Script chạy sau **mọi** luồng tiền và yêu cầu `TONG_VI_PHAM=0`. |

**Bất biến mới thêm (I9–I15):**

| Mã | Điều kiện |
|---|---|
| I9 | `locked_balance` ví PROJECT = Σ `reserved_amount` của các request đang chờ chi |
| I10 | ADVANCE/EXPENSE đã duyệt phải có đủ `reserved_amount` |
| I11 | `locked_balance` ví USER = Σ withdraw PENDING |
| I12 | Ví có số dư thì phải có bút toán |
| I13 | ADVANCE PAID ⇔ có AdvanceBalance |
| I14 | Deposit COMPLETED có đúng 1 giao dịch DEPOSIT |
| I15 | Withdraw COMPLETED có đúng 1 giao dịch WITHDRAW |

**Cách chạy** (secret chỉ đọc từ env, không bao giờ in ra):

```bash
export VNPAY_HASH_SECRET=...            # cùng giá trị backend dùng
PGPASSWORD=... PGDATABASE=IFMSdb_audit IFMS_BASE_URL=http://localhost:8090/api/v1 \
  python3 backend/scripts/audit/api_audit.py              # backend trỏ MockBank SUCCESS
python3 backend/scripts/audit/api_audit.py --mode bank-failed   # backend trỏ MockBank FAILED (:8092)
```

Lưu ý môi trường:
- **Reset MockBank cùng lúc với reset DB.** MockBank lưu giao dịch trong H2 in-memory. DB IFMS mới sẽ sinh lại mã `WD-2026-000001…`, MockBank cũ trả `09 duplicate`, và rút tiền được ghi COMPLETED mà tiền không đi.
- `DataSeeder` chỉ chạy trên DB rỗng. Các sửa seed (AUD-17, AUD-18) chỉ có hiệu lực sau khi tạo lại DB.

## 2. Kết quả

| Lần chạy | Tệp (`backend/scripts/audit/out/`) | Kết quả |
|---|---|---|
| Baseline, trước khi sửa (DB mới) | `api_audit_final_0_baseline_before_fixes.txt` | 187 PASS / 43 FAIL |
| Sau khi sửa, DB mới (reset cả MockBank) | `api_audit_final_1_fresh_db.txt` | **359 PASS / 0 FAIL** |
| Sau khi sửa, chạy lần 2 trên cùng DB | `api_audit_final_2_same_db.txt` | **359 PASS / 0 FAIL** |
| MockBank FAILED (`--mode bank-failed`) | `api_audit_final_3_bank_failed.txt` | **21 PASS / 0 FAIL** |

`mvn -q -DskipTests compile` và `mvn -q -DskipTests test-compile` đều sạch. Mọi lần gọi `check-invariants.sh` trong các lần chạy cuối đều cho `TONG_VI_PHAM=0`. Không còn `CannotCreateTransactionException` trong log backend.

**"0 FAIL" có 3 check PASS dựa trên lỗi đã biết, ghi rõ trong output bằng dòng `·`:**
- đường dẫn lạ → 500 (BUG-05);
- `/notifications/test` đã xoá → 500 (cũng là BUG-05). Check này chỉ khẳng định không có 2xx và không lưu thông báo giả;
- ADVANCE seed không giải ngân được vì giai đoạn seed CLOSED (O-2) — *đã sửa, xem §4*.

Các check "2 lần đồng thời → đúng 1 thành công" yêu cầu thêm **không có 5xx**, nên lỗi AUD-16 không còn bị bỏ sót.

### 2.1 Luồng × vai trò (lần chạy cuối)

E = EMPLOYEE, TL = TEAM_LEADER, M = MANAGER, ACC = ACCOUNTANT. Ô "403" nghĩa là đã kiểm tra vai trò đó bị từ chối đúng.

| Luồng | E | TL | M | ACC | CFO | ADMIN | KQ |
|---|---|---|---|---|---|---|---|
| Đăng nhập, first-login, refresh, logout, đổi mật khẩu | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | PASS (15+49) |
| Quên mật khẩu (OTP từ Redis), khoá/mở khoá tài khoản | ✔ | – | – | – | – | ✔ | PASS |
| PIN: đặt, xác thực, khoá theo `PIN_MAX_RETRY`/`PIN_LOCK_MINUTES` | ✔ | – | – | – | – | ✔ (cấu hình) | PASS |
| Flow 3 DEPARTMENT_TOPUP: duyệt đồng thời, vượt quỹ, SoD | 403 | 403 | tạo | 403 | duyệt / chi | – | PASS (20) |
| Cấp vốn dự án, giai đoạn, danh mục; Flow 2 PROJECT_TOPUP | 403 | tạo | duyệt / chi | – | – | – | PASS (35) |
| Flow 1 ADVANCE / EXPENSE / REIMBURSE, trả tiền mặt, SoD, vượt ngân sách, idempotency | tạo | duyệt | 403 | giải ngân / chi | – | – | PASS (67) |
| Bảng lương: template → preview → commit → auto-netting → chi lương → phiếu lương | xem | – | – | ✔ | – | – | PASS (27) |
| Nạp VNPay IPN: thành công, thất bại, trùng ×2, sai chữ ký, sai số tiền | ✔ | – | – | – | – | ✔ | PASS (15) |
| Rút tiền MockBank: tự động, PENDING, duyệt, từ chối, huỷ, duyệt đồng thời | ✔ | – | – | ✔ | – | – | PASS (23) |
| Rút tiền khi MockBank FAILED, duplicate-of-FAILED | ✔ | – | – | ✔ | – | – | PASS (6) |
| Thông báo REST + SSE (notification, wallet.updated), phạm vi stream | ✔ | ✔ | ✔ | – | ✔ | – | PASS (16) |
| Audit log, system config, chế độ bảo trì, dashboard, đối soát, xuất Excel | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | PASS (85) |
| Dữ liệu seed vận hành qua API: Manager duyệt top-up dự án 1, CFO duyệt top-up phòng ban, không còn request kẹt | – | – | ✔ | (O-2, đã sửa — §4) | ✔ | – | PASS (5) |

## 3. Lỗi đã sửa

**Các lỗi trước đợt này:**

| Mã | Lỗi | Nguyên nhân | Sửa | Commit |
|---|---|---|---|---|
| BUG-01 | FLOAT_MAIN = 0 trên DB mới | DataInitializer không khởi tạo ví kiểm soát | Khởi tạo FLOAT_MAIN = vốn ban đầu | 120e727 |
| BUG-02 | Ví PROJECT seed 500tr nằm ngoài sổ cái | Gán `balance` trực tiếp | Chuyển qua `walletService.transfer` từ COMPANY_FUND | 120e727 |
| BUG-03 | `VNPAY_RETURN_URL` mặc định localhost:5173, trong khi FE Next.js chạy :3000 và thiếu trang kết quả | Cấu hình cũ từ Vite | Sửa mặc định, thêm `/payment/vnpay/result` | 2a0aaf4 |
| BUG-04 | FE lỗi lint | — | Sửa lint | 2a0aaf4 |
| BUG-05 | Đường dẫn không tồn tại → 500 (`NoResourceFoundException`) | Thiếu handler | **Sửa trên nhánh `feat/ai-complete-audit`.** Worktree này cố ý không sửa `GlobalExceptionHandler` để tránh xung đột; harness ghi nhận 500 kèm nhãn BUG-05. | (nhánh khác) |

**Các lỗi đợt này (AUD-xx).** Cột "Bằng chứng" trỏ tới bước trong harness: FAIL ở baseline, PASS ở `final_1`/`final_2`.

| Mã | Mức | Lỗi | Nguyên nhân gốc | Sửa | Commit | Bằng chứng (bước harness) |
|---|---|---|---|---|---|---|
| AUD-01 | **Nghiêm trọng** | Hai lần execute đồng thời cùng một withdraw PENDING đều 200, ví bị trừ 2 lần (vi phạm I15) | Không khoá dòng: cả hai request cùng qua kiểm tra PENDING | `findByIdForUpdate` (PESSIMISTIC_WRITE) cho execute/cancel/reject | 424e60d | §7 "Kế toán duyệt chi 2 lần đồng thời → đúng 1 thành công", I15 |
| AUD-02 | **Nghiêm trọng** | MockBank trả `09 duplicate` của một giao dịch FAILED, nhưng IFMS ghi COMPLETED và trừ ví | `isDuplicate()` được coi là thành công, không đọc `data.status` | Thêm `status` vào `BankTransferData`. Chỉ duplicate-of-SUCCESS mới COMPLETED, duplicate-of-FAILED thành FAILED, không rõ trạng thái thì rollback (giữ PENDING). | 424e60d | §7b "Ngân hàng trả '09 duplicate' với status FAILED…" |
| AUD-03 | Cao | IPN chữ ký đúng nhưng `vnp_Amount` khác số tiền đơn vẫn cộng tiền; IPN đồng thời có thể xử lý đôi | Không so sánh số tiền, không khoá dòng deposit | Trả RspCode 04 khi lệch số tiền (`vnp_Amount` hỏng cũng tính là lệch), thêm `findByDepositCodeForUpdate` | ba55388 | §6 "sai số tiền → 04", "gửi 2 lần đồng thời → 00/02" |
| AUD-04 | Trung bình | Sai kiểu tham số (`/requests/abc`, filter enum sai) hoặc multipart hỏng → 500 | Thiếu handler cho `MethodArgumentTypeMismatchException`, `MissingServletRequestPart`, `MultipartException`, `HandlerMethodValidation` | Thêm advice riêng `RequestBindingExceptionHandler` (ưu tiên cao). Lần sửa đầu b006d45 nằm trong GlobalExceptionHandler, đã revert để tránh xung đột với BUG-05. | b006d45 → 4618e70 | §4 "GET /requests/abc → 400", §5 "Multipart hỏng → 4xx" |
| AUD-05 | Cao | Cấu hình `PIN_MAX_RETRY`/`PIN_LOCK_MINUTES` mà admin thấy trong SystemConfig bị bỏ qua: hệ thống chạy theo yml (5 lần, 5 phút) trong khi giao diện ghi 30 phút. Ngoài ra config nhận giá trị rác (`PIN_MAX_RETRY=abc`). | `PinValidator` chỉ đọc yml, `SystemConfigServiceImpl.update` không validate | `ProfileServiceImpl` đọc SystemConfig, fallback về yml. Validate kiểu và miền giá trị cho các khoá số, boolean và tiền. | 9445dba | §1 "Sai PIN lần thứ 3 (=PIN_MAX_RETRY) → khóa PIN (423)", "Thời gian khóa PIN theo cấu hình PIN_LOCK_MINUTES"; §9 "Giá trị không phải số cho key số (PIN_MAX_RETRY=abc) → 400" |
| AUD-06 | Cao | `PUT /profile/pin` cho đoán PIN hiện tại không giới hạn (brute-force) | Không tăng `retryCount` khi sai PIN hiện tại | Dùng chung `registerFailedAttempt` với verify: đếm lần sai và khoá khi đủ ngưỡng | 9445dba | §1 "Đổi PIN với PIN hiện tại sai cũng tăng bộ đếm sai PIN" |
| AUD-07 | Trung bình | Sai PIN và lỗi quyền sở hữu trả **401**. FE coi 401 là hết phiên nên refresh rồi gửi lại request, làm tốn thêm một lần thử PIN và che lỗi quyền. | Dùng `UnauthorizedException` cho authz và PIN | Thêm `ForbiddenException` (403) và `InvalidPinException` (400), cập nhật `noRollbackFor` | 058caef | §4 "Sai PIN khi giải ngân trả 4xx nghiệp vụ, không phải 401"; §7 "Rút tiền sai PIN → 4xx"; §8 "Đánh dấu thông báo của người khác → 403/404" |
| AUD-08 | Cao (bảo mật) | `POST /notifications/test` cho mọi user gửi thông báo giả tới user bất kỳ, trả String thô | Endpoint debug còn sót | Xoá endpoint (FE không dùng) | 35a53d3 | §8 "EMPLOYEE không thể gửi thông báo giả…" |
| AUD-09 | Cao (IDOR) | Manager mở được SSE ví của mọi phòng ban, TL mở được SSE ví của mọi dự án | Chỉ kiểm tra permission, không kiểm tra phạm vi | Chuyển vào `UserService` có `@PreAuthorize` + kiểm tra phạm vi: TL phải phụ trách dự án, Manager phải thuộc phòng ban | bbfcbb3 | §8 "Manager IT mở SSE ví phòng ban KHÁC → 403", "TL … → 403/404" |
| AUD-10 | Trung bình | Lỗi 403 trên endpoint SSE thành 500 | Endpoint chỉ produce `text/event-stream` nên không chọn được converter cho ApiResponse (`HttpMediaTypeNotAcceptableException`) | Handler `ForbiddenException` đặt sẵn Content-Type JSON | b934fc3 | §8 các bước SSE "→ 403" (lần chạy trung gian 15:21: status=500) |
| AUD-11 | Cao | Chế độ bảo trì không bao giờ có hiệu lực | Pattern interceptor `/api/v1/**` trong khi context-path đã là `/api/v1` | Pattern `/**`, miễn trừ `/auth/**`, callback cổng thanh toán (IPN/return), swagger và người có `SYSTEM_CONFIG_MANAGE` (để admin còn tắt được) | 54934fb | §9 "Bảo trì: chặn API nghiệp vụ (503 ApiResponse)", "Bảo trì: admin vẫn tắt được chế độ bảo trì qua API" |
| AUD-12 | Cao (bảo mật) | Quên mật khẩu có nhiều lỗi (xem danh sách dưới bảng) | Thiết kế ban đầu | Lưu BCrypt hash; `@Size(min=8)`; `app.otp.max-attempts` (mặc định 5) rồi huỷ OTP; phản hồi giống nhau dù email có tồn tại hay không; `@Valid` + `@NotBlank` | 43cca65 | §1 các bước "Quên mật khẩu…", "Đoán sai OTP 5 lần…" |
| AUD-13 | Thấp | Giai đoạn có `endDate` trước `startDate` vẫn được chấp nhận | Không validate | `assertDateRange` khi tạo và cập nhật | e992d21 | §3 "Giai đoạn ngày kết thúc trước ngày bắt đầu → 400" |
| AUD-14 | Trung bình | User đầu tiên admin tạo trên DB mới → 409 (`uc_user_profiles_employee_code`, MK008) | User seed có mã cố định MK000..MK010 được tạo **sau** Flyway, nên `seq_employee_code` vẫn ở 7 | Sau `initUsers()`, `setval` sequence vượt mã lớn nhất | 08d25c5 | §1 "Admin tạo user mới (EMPLOYEE)" |
| AUD-15 | **Nghiêm trọng** (bảo mật) | Refresh token (7 ngày) dùng được như access token và ngược lại; `/auth/refresh-token` trả 500 | JWT không có claim loại token; `refreshToken()` không mở session nên lỗi `LazyInitializationException` với department | Claim `typ` (`access`/`refresh`), filter từ chối `typ=refresh`, refresh yêu cầu `typ=refresh`; thêm `@Transactional(readOnly)` | 0d00b67 | §1 "Refresh token → access token mới", "Dùng access token làm refresh token → 401", "Dùng refresh token làm access token (Bearer) → 401" |
| AUD-16 | Cao | Hai request có PIN chạy đồng thời → 500 sau 10 giây (`CannotCreateTransactionException`) | Hikari `maximum-pool-size: 2` cố định, trong khi `verifyMyPin` chạy REQUIRES_NEW và cần kết nối thứ hai | `DB_POOL_MAX_SIZE` (mặc định 10), `DB_POOL_MIN_IDLE` (2) | 6ac85f4 | `be.log` lần chạy 15:21: `CannotCreateTransactionException` tại `RequestServiceImpl.disburse` → `verifyMyPin` (15:22:14) và lúc 15:22:26. Lần chạy cuối không còn lỗi này; các check đồng thời "… không 5xx" đều PASS. |
| AUD-17 | Cao | Dữ liệu seed không khớp với hành vi của service (xem danh sách dưới bảng) | Seed viết tay | Seed mô phỏng đúng tác dụng phụ của service (đối chiếu với dự án harness tạo bằng API) | 4c963b9 | I10 = 0; §11 "Manager duyệt PROJECT_TOPUP seed của dự án 1 → PAID", "CFO duyệt DEPARTMENT_TOPUP seed → PAID", "Không có request kẹt…"; §9 xuất Excel `project-financial-summary` |

Chi tiết AUD-12, các lỗi của luồng quên mật khẩu:
- mật khẩu mới chờ xác nhận nằm **dạng rõ trong Redis**;
- không giới hạn độ dài mật khẩu;
- OTP 6 số đoán được không giới hạn số lần;
- email không tồn tại trả 404, làm lộ email nào có tài khoản;
- `verify` thiếu `otp` → 500.

Chi tiết AUD-17, các điểm seed lệch:
1. REQ-IT-xxxx-015 ADVANCE ở `APPROVED_BY_TEAM_LEADER` nhưng `reserved=0` nên không giải ngân được (I10).
2. Top-up ở `APPROVED_BY_CFO`/`APPROVED_BY_MANAGER` kẹt mãi, vì việc chi diễn ra inline khi duyệt và không có scheduler.
3. Dự án 1 có total 500tr, available 500tr, spent 0, trong khi đã được cấp 580tr. Kết quả là mọi PROJECT_TOPUP bị chặn "vượt ngân sách kế hoạch".
4. Spent của giai đoạn và danh mục tính cả tạm ứng (18,5tr), trong khi service chỉ tính EXPENSE/REIMBURSE đã chi (10,5tr).
5. Dự án 2 không có ví nên xuất Excel `project-financial-summary` trả 404.

## 4. Các mục "Còn mở" — trạng thái sau đợt sửa 2026-12-06

Nhánh `worktree-agent-af039c67a3f3c1c20` (từ `feat/ai-complete-audit` @230b045). Harness trên DB mới `IFMSdb_audit`:
**389 PASS / 0 FAIL**, `check-invariants.sh` → `TONG_VI_PHAM=0`; `mvn test` 32/32 (gồm `FinancialWorkflowIntegrationTest` 20/20).

| # | Mô tả ban đầu | Trạng thái / cách sửa | Commit |
|---|---|---|---|
| O-1 | Handler `BaseException` không đặt Content-Type JSON (lỗi trên endpoint SSE) | **Đã sửa**: `GlobalExceptionHandler` đặt `application/json` cho BaseException, Authentication, BadCredentials, AccessDenied và lỗi chung; 4xx log WARN, 5xx log ERROR. | dd1787f |
| O-2 | PRJ-ERP-2026 chỉ có giai đoạn CLOSED trên DB mới | **Đã sửa**: `app.demo.keep-active-phase` mặc định `true` (chỉ có tác dụng ở profile demo), dự án seed luôn có giai đoạn ACTIVE PH-IMPL-02 có hạn mức cho 5 hạng mục. | 34778d2 |
| O-3 | Đổi mật khẩu không thu hồi phiên khác | **Đã sửa**: tăng `tokenVersion`, trả cặp token mới cho phiên hiện tại (FE lưu token mới); mật khẩu mới tối thiểu 8 ký tự (khớp quên mật khẩu). | 7547af1 |
| O-4 | Commit lô Excel còn dòng lỗi trả 200 `PREVIEW` | **Đã sửa**: trả 400 kèm tối đa 3 lỗi đầu; FE hiển thị message lỗi chuẩn. | 7a10e4c |
| O-5 | `/notifications` không dùng `PageResponse` | **Đã sửa**: `PageResponse` + `NotificationSpecification`; `unreadCount` lấy từ `GET /notifications/unread-count`; FE và `notification.md` cập nhật. | 18e0383 |
| O-6 | Lệch quy ước code | **(a)(b)(c) đã sửa**: `DepositLogSpecification` + `DepositMapper`; `WithdrawServiceImpl` dùng `UserService`; `@PreAuthorize` của system-configs chuyển xuống `SystemConfigServiceImpl`. **(d) giữ nguyên**: mọi endpoint duyệt/giải ngân, nạp/rút tiền, giao dịch ví đều đánh trang từ 0 và nhất quán với nhau; FE và tool của chatbot phụ thuộc; đổi sang 1-based là thay đổi phá vỡ xuyên suốt. | 5d6fdfa |
| O-7 | Tài liệu lệch code | **Đã sửa**: SSE `/users/stream` (README, AGENTS.md, notification.md); `rbac-model.md` bỏ `manager.sales`/MK999, ghi rõ tài khoản chỉ seed ở profile demo và quy tắc loại request theo vai trò. Fixture test FE (`frontend/tests/ledger/workflows.spec.ts`) đổi sang `/stream`. `backend/.claude/CLAUDE.md` dòng 366 và 470 **đã sửa** thành `/users/stream` (+ 3 luồng theo phạm vi) sau khi người dùng cho phép (a768bce). | 34778d2 |
| O-8 | 9445dba dùng lớp chỉ có ở 058caef | Ghi chú cherry-pick, không phải bug trên nhánh. | – |
| O-9 | Seed có Flow 1 cá nhân của TL/Manager | **Đã sửa**: code chỉ cho EMPLOYEE tạo Flow 1 (`validateRoleAllowedType`), nên seed chuyển các request đó sang nhân viên (cùng số tiền, hạng mục; TL duyệt) — tổng chi dự án không đổi. Harness kiểm TL/Manager tạo ADVANCE → 400 và DB không còn Flow 1 của TL/Manager. | 34778d2 |
| O-10 | Request seed đang chờ nằm ở giai đoạn CLOSED | **Đã sửa**: request PENDING/APPROVED_BY_TL nằm ở giai đoạn ACTIVE; lịch sử PAID/REJECTED/CANCELLED và REIMBURSE giữ ở giai đoạn 1. Harness: kế toán giải ngân ADVANCE seed → PAID, TL duyệt request seed PENDING. | 34778d2 |
| O-11 | Secret có giá trị mặc định trong `application.yml` | **Đã sửa**: `JWT_SECRET_KEY` và `VNPAY_HASH_SECRET` không còn default. Thiếu JWT secret → báo lỗi rõ khi khởi động; thiếu VNPay secret → app vẫn chạy, `POST /wallet/deposit` trả 503 (body ApiResponse chỉ có message trung tính; mã `PAYMENT_GATEWAY_UNAVAILABLE` là errorCode nội bộ), IPN trả 200 `RspCode=97`. Test dùng khoá giả ngẫu nhiên trong `src/test/resources/config/application.properties`. **Giá trị mặc định JWT cũ trùng secret thật và vẫn nằm trong lịch sử git trên main — phải rotate `JWT_SECRET_KEY` (và `VNPAY_HASH_SECRET`) ở môi trường thật.** `DB_PASSWORD` giữ mặc định mật khẩu dev (trùng docker-compose) để chạy local. | dd1787f, 96a7a30 |

Sửa thêm trong đợt này:

| Mục | Cách sửa | Commit |
|---|---|---|
| Tham số SystemConfig không có tác dụng | `MAX_ATTACHMENT_SIZE_MB`/`MAX_ATTACHMENT_COUNT` áp khi tạo/sửa request; `JWT_REFRESH_EXPIRY_DAYS` quyết định hạn refresh token; `NOTIFICATION_RETAIN_DAYS` cho job dọn thông báo đã đọc; `PAYROLL_ADVANCE_NETTING=false` tắt cấn trừ (`nettingEnabled`); `DEFAULT_CURRENCY` chỉ đọc (VND). Upsert cũng validate. | 871fa60 |
| Mẫu nhập Excel chứa dòng `TỔNG` | Dòng tổng chỉ có trong file xuất; trước đó mẫu có cột tiền + dòng minh họa bị báo lỗi ở dòng `TỔNG`. `FinancialWorkflowIntegrationTest` cập nhật (tiêu đề xuất là nhãn, key trong comment; commit lô lỗi → 400; fixture dự án có ví) → 20/20. | f24d111 |
| Harness | Thêm kiểm tra cho O-2..O-11 và các tham số SystemConfig. | 930fb11 |
| Ghi chú §8 | Mặc định `PIN_LOCK_MINUTES` trong yml = 30 (khớp seed); `financial-architecture.md` sửa Flow 2/3 chi ngay khi duyệt; độ dài mật khẩu thống nhất 8 (O-3). | 3ccd4fc |

Còn lại (không phải bug chức năng, ghi nhận): `WalletMapper`/`WithdrawMapper` và `UserServiceImpl` còn inject repository của domain khác (đổi sẽ tạo vòng phụ thuộc bean); `NotificationDto` vẫn tên `*Dto`; FE chưa kiểm giới hạn đính kèm trước khi upload Cloudinary (backend đã chặn 400); mặc định `BANK_API_KEY` là khoá mock của MockBank; mặc định `DB_PASSWORD` là mật khẩu dev của docker-compose (giữ để chạy local, môi trường thật phải đặt env).

## 5. Giới hạn & lệch thiết kế (không ép bằng nhau)

1. **FLOAT_MAIN ≠ số dư tài khoản doanh nghiệp ở MockBank** (`docs/project_1/deposit-withdraw.md`). Thiết kế không đảm bảo hai số này bằng nhau vì:
   - seed khởi tạo FLOAT_MAIN 50 tỷ, còn MockBank tự khởi tạo số dư riêng;
   - nạp VNPay làm FLOAT_MAIN tăng nhưng tiền về tài khoản merchant VNPay, không đi qua MockBank;
   - H2 của MockBank reset khi khởi động lại.

   Vì vậy harness chỉ kiểm tra **delta mỗi lần rút** (MockBank giảm đúng bằng FLOAT_MAIN giảm) và ghi chênh lệch tuyệt đối ở mục 10 của file kết quả. Không mở rộng MockBank.
2. **Flow 2/3 chi inline khi duyệt**, không qua scheduler 1 phút như tài liệu cũ mô tả. Trạng thái `APPROVED_BY_CFO`/`APPROVED_BY_MANAGER` chỉ tồn tại tạm thời bên trong transaction.
3. **Trừ tạm ứng qua lương** giảm nợ AdvanceBalance, nhưng tiền giữ lại nằm ở quỹ công ty và không trả về ví dự án. Vì vậy ví dự án = availableBudget − tạm ứng còn mở − phần đã thu qua lương. Harness ghi lại phép tính này ở mục 10; không thiết kế lại.
4. **Tạm ứng không tính vào spent** cho tới khi hoàn ứng hoặc chi (đúng theo service). `availableBudget` của dự án không giảm khi giải ngân tạm ứng.
5. **Hạ tầng và sự cố Redis:** Spring Boot 3.4 bỏ qua chỉ số DB trong `REDIS_URL` (`redis://…/1`). Phải đặt `SPRING_DATA_REDIS_DATABASE=1` để tách Redis khi chạy song song nhiều backend.

   **Sự cố trong đợt kiểm thử:** lần khởi động đầu, backend audit (:8090) đã ghi vào Redis **db0**, tức Redis của backend chính :8080 (khoá `token_ver:*`, OTP, cache `system_configs`). Đã khắc phục:
   - đặt `SPRING_DATA_REDIS_DATABASE=1`;
   - xoá các khoá `token_ver:*` trong db0. Backend chính tự nạp lại tokenVersion từ DB, không dùng `flushall`.

   Hệ quả có thể xảy ra trên :8080: phiên đang mở bị kiểm tra lại theo DB, và cache `system_configs` có thể bị ghi bởi instance audit cho tới khi hết TTL.
6. Endpoint import cũ `/accountant/payroll/{id}/import` trả 400 theo thiết kế, hướng dẫn chuyển sang `/spreadsheets/payroll/preview` rồi `/spreadsheets/batches/{id}/commit`.

## 6. Ảnh hưởng khi triển khai / ghi chú merge

- **AUD-15:** refresh token phát hành trước khi có claim `typ` bị từ chối. Mọi người dùng phải đăng nhập lại một lần sau khi triển khai.
- **AUD-12:**
  - quên mật khẩu yêu cầu mật khẩu mới từ 8 ký tự;
  - email không tồn tại nay trả 200 như email thật. FE cần hiển thị câu trung tính "nếu email tồn tại…".
- **AUD-16:** kích thước pool cấu hình qua `DB_POOL_MAX_SIZE` / `DB_POOL_MIN_IDLE`. Môi trường có giới hạn kết nối (DB hosted) phải đặt giá trị phù hợp, tối thiểu khoảng 2 × số request PIN đồng thời.
- **AUD-07:** PIN sai nay trả 400 (`INVALID_PIN`), lỗi quyền trả 403. FE đã xử lý 400 ở trang giải ngân.
- **Merge:** `git diff 5b44ebf HEAD -- backend/src/main/java/com/mkwang/backend/common/exception/GlobalExceptionHandler.java` **rỗng**. Nên merge cả nhánh, đừng cherry-pick riêng b006d45, vì phần sửa GlobalExceptionHandler của commit đó đã được revert ở 4618e70.

## 7. Danh sách commit (nhánh `worktree-agent-ac6d5b12e17672453`)

```
(+ commit harness/báo cáo cuối, xem git log)
18af2e5 docs(audit): add December 2026 API/ledger audit report and final harness outputs
4c963b9 fix(seed): make demo seed consistent with what the services produce
b934fc3 fix(sse): return a JSON 403 for ForbiddenException on text/event-stream endpoints instead of 500
6ac85f4 fix(config): make the Hikari pool size configurable (default 10) — a pool of 2 deadlocked concurrent PIN-protected requests
0d00b67 fix(auth): distinguish access and refresh tokens and make refresh transactional
08d25c5 fix(seed): advance seq_employee_code past the seeded MK codes so the first admin-created user no longer collides
e992d21 fix(project): reject a phase whose end date is before its start date
43cca65 fix(auth): harden forgot-password (hash pending password, min length, OTP attempt limit, no email enumeration, validate verify body)
4618e70 refactor(api): move binding/multipart 400 handlers to a separate advice, leave GlobalExceptionHandler untouched
54934fb fix(maintenance): make maintenance mode actually block requests (patterns are context-path relative), keep admins and gateway callbacks exempt
bbfcbb3 fix(sse): restrict project/department wallet streams to the project's team leader and the department's manager
35a53d3 fix(notification): remove unauthenticated-scope /notifications/test endpoint that let any user push notifications to any user
058caef fix(security): use 403 for ownership checks and 400 for a wrong PIN instead of 401
9445dba fix(pin): enforce PIN_MAX_RETRY/PIN_LOCK_MINUTES from SystemConfig, count wrong current PIN on update, validate config values
b006d45 fix(api): return 400/404 ApiResponse for type mismatch, bad multipart and unknown resources instead of 500   (GlobalExceptionHandler part reverted in 4618e70)
ba55388 fix(deposit): reject VNPay IPN with a mismatched amount (RspCode 04) and lock the deposit row
424e60d fix(withdraw): row-lock withdraw requests and only treat a bank duplicate as success when the original transfer succeeded
5b44ebf test(audit): add API audit harness and extended ledger invariants (I9-I15)
2a0aaf4 fix(fe): clear lint errors and add VNPay return page on the Next.js port
120e727 fix(seed): keep FLOAT_MAIN and project wallet consistent on a fresh database
```

## 8. Sau khi gộp vào `feat/ai-complete-audit` (bổ sung)

- Harness chạy lại trên nhánh đã gộp, DB mới, backend :8080 + MockBank :8081:
  **359 PASS / 0 FAIL** (`backend/scripts/audit/out/api_audit_final_4_merged_branch.txt`), `check-invariants.sh` → `TONG_VI_PHAM=0`.
- **O-1 / BUG-05 đã đóng**: đường dẫn lạ → 404, `/notifications/test` → 404, `/requests/abc` → 400 (đã kiểm bằng token thật).
  Handler `MethodArgumentTypeMismatchException` trùng trong `GlobalExceptionHandler` đã bỏ, chỉ giữ ở `RequestBindingExceptionHandler`.
- Lỗi tìm thấy ở phần IFMS AI / Trợ lý (chi tiết trong `goal-progress.md`):

| Mã | Mô tả | Trạng thái |
|---|---|---|
| BUG-06 | Đọc lại hoá đơn đã gắn request khác: cache trả về chính bản đọc cũ → request mới "cướp" bản đọc, mất cảnh báo trùng | Đã sửa (bản đọc riêng + RECEIPT_REUSED, chặn relink) |
| BUG-07 | Tham số path sai kiểu trả 500 | Đã sửa → 400 (trùng AUD-04) |
| BUG-08 | Engine đọc chứng từ timeout giữa lúc đọc body → 500 | Đã sửa → thử model kế tiếp, rồi thông báo trung tính |
| BUG-09 | Trích nguồn dạng `[1, 2]` không được nhận → mất nguồn | Đã sửa (BE + FE) |
| BUG-10 | Engine tự viết link giả `[Mở trang…](navigate)` | Đã sửa (lọc đầu ra + prompt) |
| BUG-11 | Engine bận → câu hỏi quy trình chỉ nhận "đang bận" | Đã sửa (fallback trích tài liệu kèm nguồn) |
| BUG-12 | Embedding 429 lúc khởi động → lập chỉ mục tri thức thất bại, trợ lý không có tài liệu | Đã sửa (hạ cấp chỉ mục từ khoá, lần khởi động sau thử lại) |
| BUG-13 | Thẻ duyệt/giải ngân chỉ có khi engine chọn gọi tool | Đã sửa (lệnh có mã REQ tạo thẻ tất định) |
| BUG-14 | Proxy `/api` của Next.js ngắt sau 30s, ngắn hơn thời gian đọc chứng từ khi phải đổi model | Đã sửa (`proxyTimeout` 120s) |
| BUG-15 | Prompt đọc chứng từ: ảnh tài liệu mờ bị coi là "không phải hoá đơn"; engine tự cộng các dòng thành tổng | Đã sửa (làm rõ prompt) |
| BUG-16 | Backend tự gắn `[1]` + nguồn cho mọi câu engine trả lời mà không trích → câu ngoài phạm vi / tài liệu không có vẫn hiện "nguồn" sai | Đã sửa (bỏ cơ chế tự gắn; engine thật: 2 câu phủ định → `sources=[]`, `scripts/ai/out/gemini-final-probes.md`) |
| BUG-17 | Test tích hợp đảo bút toán dùng `LocalDate.now()` theo giờ máy (UTC) trong khi sổ ghi theo giờ VN → FAIL từ 17:00 UTC | Đã sửa test (nghiệp vụ đúng) |
| BUG-18 | Nhật ký kiểm toán (Admin xem được) lưu nguyên `provider`/`model` của bản đọc chứng từ → lộ tên engine | Đã sửa: không ghi khi audit + lọc dòng cũ khi trả API; quét lộ thêm `/admin/audit` → 0 |
| BUG-19 | Ảnh mờ + tối bị engine xếp "mờ" dù không đọc được trường nào → không có cảnh báo "không đọc được" | Đã sửa (luật tất định; nghiệm thu engine thật ĐẠT) |
| BUG-20 | Engine thật đôi khi đã gọi công cụ lấy dữ liệu nhưng chỉ trả câu dẫn kèm thẻ điều hướng, không có số liệu (ADMIN "Danh sách phòng ban", 1/26 trong một lượt) | Đã sửa (e2b629b): câu trả lời < 200 ký tự, không có chữ số, sau khi đã gọi công cụ → nối dữ liệu từ công cụ; Q/A engine thật 26/26 |
| Test | 4 test tích hợp Excel FAIL sẵn trên main (dòng "TỔNG" trong mẫu nhập bị đọc lại thành dòng lỗi + test lỗi thời) | Đã sửa — `mvn test` 32/32 |

- Ghi nhận thêm (*đã sửa ở đợt 2026-12-06, xem §4*), từ rà soát tài liệu tri thức: thời gian khoá PIN mặc định lệch giữa `application.yml` (5 phút)
  và seed SystemConfig (30 phút) — sau AUD-05 giá trị SystemConfig là giá trị có hiệu lực; độ dài mật khẩu tối thiểu
  lệch giữa đổi mật khẩu (6) và quên mật khẩu (8); `financial-architecture.md` mô tả Flow 2/3 chi tiền qua scheduler
  trong khi code chi ngay khi duyệt (đã ghi ở §5).

- Lần chạy cuối trên nhánh đã gộp đủ (DB mới): harness **388 PASS / 0 FAIL** (`out/api_audit_final_5_full_merge.txt`),
  `TONG_VI_PHAM=0`. Các mục O-1..O-11 ở §4 đã đóng (xem §4); còn lại chỉ là lệch quy ước nhỏ ghi ở §4.

- Kiểm lại tại HEAD cuối (sau BUG-16/17), DB mới, engine mock: `mvn test` **32/32** (`scripts/audit/out/mvn_test_head.md`);
  FE `npm run lint`/`npm run build` exit 0; E2E trình duyệt **43/43** kèm `TONG_VI_PHAM=0`; đọc chứng từ **ĐẠT**; Q/A **26/26**;
  thẻ hành động **5/5** (gồm SoD thật) ở cả mock và key sai (`chatbot-cards-{mock,bad-key}.md`); quét lộ **0**. Sau BUG-18 (sửa module audit) chạy lại
  harness API tại d23b008 trên DB mới: **388 PASS / 0 FAIL**, `TONG_VI_PHAM=0` (`out/api_audit_final_6_head.txt`); E2E lại 43/43; `mvn test` 32/32.
- Hai quan sát về ngân sách dự án (cột ngân sách không giảm khi giải ngân tạm ứng; ví dự án ≠ ngân sách đã cấp sau khi trừ
  tạm ứng qua lương) là **theo thiết kế**, xem §5 mục 3–4; harness kiểm bằng công thức tương ứng thay vì so bằng nhau.
- Engine thật tại HEAD 7cd6687 (2026-12-07, sau mọi refactor + BUG-20): Q/A **26/26** (21 AI / 5 FIXED), E2E **45/45**, thẻ hành động **5/5**, đọc chứng từ **ĐẠT**, quét lộ **0**.

## 9. Đối chiếu Phần 1 của đặc tả với bằng chứng (tại HEAD, DB mới)

| Mục Phần 1 (`goal-ai-audit.md`) | Kiểm bằng | Kết quả |
|---|---|---|
| 1. Hạ tầng, MockBank, Flyway sạch, compile, FE build + lint | log khởi động DB mới; `mvn test`; `npm run build` / `npm run lint` | 41 migration, DataSeeder OK; 32/32; exit 0 / exit 0 |
| 2. Đăng nhập, đăng xuất, quên/đặt lại mật khẩu, PIN | harness §0–1 | 15 + 54 PASS |
| 2. Flow 1/2/3 + SoD; tạm ứng/hoàn ứng | harness §2–4 (SoD: EMPLOYEE/MANAGER/ACCOUNTANT/TL duyệt sai bước → 403) | 20 + 35 + 69 PASS |
| 2. Cấp vốn phòng ban/dự án/giai đoạn/danh mục | harness §2–3 | PASS |
| 2. Bảng lương, phiếu lương | harness §5 | 31 PASS |
| 2. Nạp VNPay (IPN chữ ký hợp lệ, thất bại, gửi lại, sai chữ ký, sai số tiền) | harness §6 | 15 PASS |
| 2. Rút qua MockBank SUCCESS / FAILED | harness §7 / `--mode bank-failed` (MockBank FAILED :8092) | 23 PASS / 21 PASS (`out/api_audit_final_8_bank_failed_head.txt`) |
| 2. Thông báo SSE | harness §8 | 19 PASS |
| 2. Audit log, system config, dashboard, xuất bảng tính, bảo trì, giới hạn đính kèm | harness §9 | 99 + 2 PASS |
| 2. Ca âm: sai quyền, vượt ngân sách, số dư không đủ, gửi lại 2 lần, dữ liệu sai | rải trong §1–9 (37 dòng 403, 14 dòng vượt/không đủ, 13 dòng idempotency/gửi lại) | PASS |
| 3. Bất biến sổ cái sau mỗi luồng tiền; FLOAT_MAIN vs MockBank theo thiết kế | `check-invariants.sh` sau từng phần (13 lần) + §10 | `TONG_VI_PHAM=0`; chênh FLOAT_MAIN ghi ở §5 mục 1 |
| 3. VNPAY_RETURN_URL | `application.yml` mặc định `http://localhost:3000/payment/vnpay/result` | đã sửa (cổng Next.js) |
| 4. E2E trình duyệt từng vai trò | `frontend/e2e/ifms-e2e.mjs` | 45/45 (mock), 43/43 (engine thật, trước khi thêm 2 bước đính kèm) |
| 5. Bug tìm thấy → sửa, chạy lại, ghi báo cáo | §3, §4, §8 | AUD-01..17, O-1..O-11, BUG-05..19: tất cả đã sửa |

Tổng harness tại HEAD: **390 PASS / 0 FAIL** (`out/api_audit_final_7_head.txt`) + bank-failed **21 / 0**.

**Nợ quy ước có sẵn trên `main` — ĐÃ XỬ LÝ (2ad3cb2):** người dùng chuyển từ "để nguyên" sang yêu cầu sửa. Toàn bộ 21 file / 54 import repository chéo domain đã chuyển sang gọi service của domain đích: thêm `RequestQueryService`, `ProjectLookupService`, `UserQueryService`, `AccountingJournalQueryService`, `WalletLookupService` (mỗi cái chỉ phụ thuộc repository của chính domain → không vòng phụ thuộc) và `DepartmentService.findAllDepartmentEntities`. Kiểm chứng: quét `modules/` không còn tham chiếu `*.repository.*Repository` của domain khác (chỉ còn `ExcelExportSpecification`/`ScopedLookupSpecification` — interface hợp đồng dùng chung của module spreadsheet, không phải repository). `config/ApplicationConfig`, `JpaAuditingConfig` cũng đã chuyển sang `UserQueryService`; `DataSeeder`/`DataInitializer` đã chuyển sang `XxxSeedService` của từng domain (feacc3d) → toàn bộ `src/main` không còn tham chiếu repository chéo domain. 8 endpoint phân trang đếm từ 0 (O-6d) đều trả `PageResponse` — đúng quy tắc bắt buộc của CLAUDE.md (số trang bắt đầu chỉ có trong ví dụ), giữ vì FE phụ thuộc. Chi tiết: `docs/convention-debt.md`.

Đo lại sau refactor (DB mới): harness **390/0** (`out/api_audit_final_11_head.txt`, 13 × TONG_VI_PHAM=0), bank-failed **21/0** (`api_audit_final_12_bank_failed_head.txt`, đo tại HEAD), `mvn test` **32/32**, E2E **45/45**; engine thật: Q/A **26/26**, thẻ **5/5**, đọc chứng từ **ĐẠT**, quét lộ **0**.

**Quyết định của người dùng (2026-12-06):** đổi `JWT_SECRET_KEY` / `VNPAY_HASH_SECRET` (từng lộ trong lịch sử `main`) do người dùng tự làm ở môi trường triển khai.

Bằng chứng chi tiết bổ sung cho §9 (trích `out/api_audit_final_7_head.txt`): "Đăng xuất" → 200, token cũ và refresh cũ → 401; "Quên mật khẩu: gửi OTP", email lạ trả như email thật, OTP sai 5 lần bị hủy, OTP đúng → đổi mật khẩu; IPN VNPay chữ ký hợp lệ thành công gửi 2 lần đồng thời → 1 lần '00' + 1 lần '02', sai chữ ký → 97, sai số tiền → 04. Hoá đơn PDF 2 trang (engine thật): tổng 4.400.000, VAT 400.000; kế toán thấy `RECEIPT_AMOUNT_MISMATCH` ở màn giải ngân (`scripts/ai/out/receipt-acceptance-gemini.md`).
