# Kịch bản demo chi tiết — Sổ cái IFMS (tuần 16–22/10/2026)

> Chỉ demo nội dung trong [báo cáo tuần](../../../IFMS_FE/INTERNAL_FINANCIAL_CASHFLOW_MANAGEMENT_SYSTEM_USING_INTERNAL_WALLET_MODEL_FRONTEND/docs/bao-cao-chi-tiet-tuan-vua-roi.md). Lời thoại viết tự nhiên, xưng **"em"**, gọi giáo viên hướng dẫn là **"cô"**.
> **≈ 8–10 phút.** Đã diễn tập lại toàn bộ (25/10) — mọi trang chạy không lỗi.

---

## Chuẩn bị

1. Mở trình duyệt, vào `http://localhost:3000/login`.
2. Đăng nhập **`accountant@ifms.vn`** / mật khẩu `Ifms@2026`.
3. (Chỉ cần ở bước 20) Mở thêm một tab/cửa sổ khác, đăng nhập **`admin@ifms.vn`** / `Ifms@2026`.
4. Ghi nhớ **PIN giao dịch: `58213`** — dùng ở bước 5, 6, 7.

Số liệu chứng từ cần nhập (đọc trước khi làm bước 5 và 7):

| Yêu cầu | MST | Số chứng từ | Ngày chứng từ | Tổng tiền |
|---|---|---|---|---|
| `REQ-IT-1026-036` | `0106778899` | `00001458` | 02/10/2026 | 792.000 |
| `REQ-IT-1026-037` | `0312650437` | `A-7KQ2M4XB` | 06/10/2026 | 138.000 |

**Không tập thử trên 2 yêu cầu này** — xử lý xong là hết, không làm lại được. Cần tập thì tạo thêm yêu cầu dự phòng trước.

Dữ liệu khác đã có sẵn:
- Sổ cái đang có **3 bút toán**.
- `receipt_img\excel\bang-luong-T07-2026-co-loi.xlsx` (2 dòng lỗi) và `…-hop-le.xlsx` (6 dòng hợp lệ).
- Kỳ lương **PR-2026-07** (nháp).

---

## Mở đầu

→ Nói: *"Dạ em chào cô ạ. Hôm nay em xin phép demo phần việc em làm tuần vừa rồi, chủ yếu là hoàn thiện sổ cái kế toán và phần nhập xuất Excel theo từng vai trò. Em sẽ demo bằng tài khoản Kế toán, vì đây là chỗ các thay đổi tập trung nhiều nhất ạ."*

---

## Các bước thực hiện

**Bước 1.** Ở menu trái, bấm **Sổ cái**. Trang mở ở tab **Giao dịch ví**.
→ Nói: *"Dạ cô xem, đây là tab Giao dịch ví — mỗi dòng là một giao dịch tiền thực tế đi qua các ví trong hệ thống."*

**Bước 2.** Bấm chuyển sang tab **Sổ cái kế toán** (cạnh "Giao dịch ví"). Thấy **3 bút toán**, góc trên bên phải ghi "Bút toán cân bằng 3/3".
→ Nói: *"Còn đây là phần em làm thêm — Sổ cái kế toán. Trước đây mình chỉ nhìn biến động ví, giờ có thêm bút toán riêng, mỗi bút toán đều có Nợ, Có, nguồn gốc và người thực hiện rõ ràng, giống sổ kế toán thật ạ."*

**Bước 3.** Bấm vào dòng bút toán **"Giải ngân tạm ứng" 3.000.000** để mở chi tiết.
→ Nói: *"Em mở một bút toán cụ thể cho cô xem. Đây là lúc giải ngân một khoản tạm ứng — lúc này nó chưa được tính là chi phí đâu ạ, chỉ là tạo ra một khoản nhân viên còn nợ, sau này phải quyết toán lại."*

**Bước 4.** Ở menu trái, bấm **Giải ngân**. Trong danh sách, bấm vào dòng **`REQ-IT-1026-036`** (Hoàn chi nhân viên, 792.000 ₫).
→ Nói: *"Giờ em sẽ xử lý trực tiếp một yêu cầu cho cô xem luôn. Yêu cầu này là hoàn chi nhân viên, đã được Trưởng nhóm duyệt rồi, bây giờ tới lượt Kế toán xử lý ạ."*

**Bước 5.** Trong khung "Xác nhận số tiền trên chứng từ", điền:
   - Mã nhà cung cấp/MST: `0106778899`
   - Số chứng từ: `00001458`
   - Ngày chứng từ: `02/10/2026`
   - Tổng tiền chứng từ: `792000`
   - Số tiền dùng cho yêu cầu này: `792000`

   Tick đủ 5 ô trong "Checklist kiểm tra". Nhập PIN **`58213`**. Bấm **Xác nhận chứng từ**.
→ Nói: *"Em nhập thông tin chứng từ thật vào đây, tick đủ checklist kiểm tra rồi mới nhập mã PIN để xác nhận. Bước này là ghi nhận chi phí ạ — tiền chưa chuyển đi đâu cả, chỉ là xác nhận chứng từ hợp lệ thôi."*

**Bước 6.** Sau khi xác nhận xong, trang hiện nút **Thanh toán**. Nhập lại PIN **`58213`** → bấm **Thanh toán**.
→ Nói: *"Đến giờ mới thực sự chuyển tiền cho nhân viên ạ. Em tách riêng hai bước này ra để tránh trường hợp chi phí bị ghi nhận hai lần, đây là một trong những lỗi mô hình cũ hay gặp ạ."*

**Bước 7.** Quay lại **Giải ngân**, mở **`REQ-IT-1026-037`** (Quyết toán tạm ứng, 138.000 ₫). Điền chứng từ:
   - MST: `0312650437`
   - Số chứng từ: `A-7KQ2M4XB`
   - Ngày: `06/10/2026`
   - Tổng tiền / Số tiền dùng: `138000`

   Tick checklist, nhập PIN, bấm **Xác nhận**.
→ Nói: *"Em làm thêm một yêu cầu nữa, lần này là quyết toán tạm ứng. Trường hợp này khác ở chỗ không có tiền chuyển đi mới đâu ạ — hệ thống chỉ ghi nhận chi phí và trừ bớt vào khoản tạm ứng đang nợ thôi."*

**Bước 8.** Vào lại **Sổ cái → Sổ cái kế toán**. Giờ số bút toán tăng từ 3 lên **6**, vẫn cân bằng.
→ Nói: *"Cô thấy không ạ, hai thao tác em vừa làm tự động sinh ra bút toán mới ngay lập tức, từ 3 lên 6, và vẫn cân đối Nợ Có bình thường."*

**Bước 9.** Chuyển sang tab **Sổ theo tài khoản**. Trong danh sách tài khoản bên trái, chọn **"Tạm ứng nhân viên chưa quyết toán"**.
→ Nói: *"Đây là một tính năng em làm mới hoàn toàn — Sổ theo tài khoản. Mỗi tài khoản đều có số dư đầu kỳ, phát sinh trong kỳ và số dư cuối kỳ, đúng kiểu sổ kế toán truyền thống ạ."*

**Bước 10.** Trong bộ lọc, chọn **Dự án = PRJ-ERP-2026**. Bấm nút **Xuất Excel cùng bộ lọc** ở góc trên.
→ Nói: *"Em lọc theo đúng dự án đang quan tâm, rồi xuất Excel luôn với đúng bộ lọc này, chứ không phải xuất hết toàn bộ dữ liệu ạ."*

**Bước 11.** Nhấn phím **F5** để tải lại trang.
→ Nói: *"Em thử tải lại trang cho cô xem — bộ lọc không bị mất, vì toàn bộ trạng thái được lưu ngay trên URL ạ."*

**Bước 12.** Quay lại **Sổ cái**, bấm nút **Tạm ứng còn mở** (góc trên bên phải). Trong danh sách, bấm vào tên **Đỗ Quốc Bảo**.
→ Nói: *"Em mở khoản tạm ứng của một bạn nhân viên. Cô thấy khoản tạm ứng 3 triệu của bạn ấy vừa giảm đúng 138.000, khớp với số tiền em vừa quyết toán ở bước trước ạ."*

**Bước 13.** Đóng khung chi tiết, chuyển sang tab **Ngân sách & tạm ứng**. Bấm vào dự án **PRJ-ERP-2026**.
→ Nói: *"Ở đây em tách riêng ba con số: chi phí đã xác nhận, tiền đang bị khoá cho các yêu cầu chờ xử lý, và tạm ứng còn mở — không để chúng cộng dồn lẫn vào nhau, tránh gây hiểu nhầm về ngân sách còn lại ạ."*

**Bước 14.** Ở menu trái, bấm **Nhập/xuất Excel**. Trong danh sách bộ dữ liệu, chọn **"Bảng lương"**. Ở ô chọn kỳ lương, chọn **PR-2026-07**. Bấm **1. Tải mẫu .xlsx**.
→ Nói: *"Giờ em demo phần nhập Excel ạ. Em tải file mẫu xuống — trong này đã có sẵn danh sách nhân sự thật lấy từ hệ thống, để lúc nhập liệu dễ đối chiếu hơn."*

**Bước 15.** Bấm **2. Chọn file**, chọn file `D:\IFMS\receipt_img\excel\bang-luong-T07-2026-co-loi.xlsx`. Đợi xem trước hiện ra.
→ Nói: *"Em thử nhập một file có vài dòng sai cho cô xem. Hệ thống báo 6 dòng hợp lệ, 2 dòng lỗi — và quan trọng là nếu có lỗi thì không ghi dòng nào hết, tránh tình trạng ghi nửa chừng."*

**Bước 16.** Bấm **2. Chọn file** lần nữa, chọn file `…-hop-le.xlsx` (6 dòng, không lỗi). Bấm **Xác nhận ghi**.
→ Nói: *"Em đổi sang file đã sửa hết lỗi, lần này đủ 6 dòng hợp lệ nên em xác nhận ghi — hệ thống ghi toàn bộ một lần, và nếu lỡ nhập lại đúng file này thì cũng sẽ tự chặn, không bị trùng dữ liệu đâu ạ."*

**Bước 17.** Quay lại **Sổ cái**, chuyển sang tab **Đối soát ngân hàng**.
→ Nói: *"Đây là phần đối soát với ngân hàng ạ. Cô để ý là khi chưa xác nhận đúng tài khoản thì hệ thống chưa hiện con số nào cả, để tránh việc so sánh nhầm căn cứ."*

**Bước 18.** Chỉ vào dòng chữ **"Kiểm tra tổng ví: Khớp FLOAT_MAIN"** ở cuối khung.
→ Nói: *"Riêng dòng này là một phép kiểm tra nội bộ của hệ thống thôi ạ, độc lập hoàn toàn với số liệu bên ngân hàng."*

**Bước 19.** **Không bấm nút nào khác** ở trang này (không xác nhận tài khoản, không nạp tiền) để tránh làm thay đổi số liệu đã xem ở các bước trước.
→ Nói: *"Phần xác nhận tài khoản với nạp tiền em xin phép không demo trực tiếp, vì sẽ làm thay đổi số liệu ở các phần em vừa demo cho cô ạ."*

**Bước 20.** Chuyển sang cửa sổ đã đăng nhập **Admin**, vào menu **Nhật ký hệ thống**. Gõ tên hoặc email kế toán vào ô tìm người thực hiện. Bấm **Xuất**.
→ Nói: *"Em chuyển qua tài khoản Admin để demo thêm phần xuất nhật ký hệ thống. Em lọc theo người thực hiện rồi xuất — file xuất ra là toàn bộ kết quả theo bộ lọc, chứ không chỉ mỗi trang đang xem thôi ạ."*

**Bước 21.** Kết luận.
→ Nói: *"Dạ tổng kết lại, tuần này em hoàn thiện được 19 trên 23 gói công việc, khoảng 83% so với kế hoạch. Toàn bộ 20 bài test backend và 12 bài test trình duyệt đều chạy đạt. Còn 4 việc em chưa làm xong: chạy thử migration trên dữ liệu thật, rà soát kỹ trước khi đóng kỳ kế toán, đồng nhất lại URL ở một số trang phụ, và nghiệm thu đầy đủ cho cả 6 vai trò. Em xin hết phần demo, mong cô góp ý thêm cho em ạ."*

---

## Nếu được hỏi thêm

| Cô hỏi | Em trả lời |
|---|---|
| Sao dữ liệu cũ lại không thấy bút toán? | "Dạ vì dữ liệu đó có từ trước khi em làm module sổ cái, nên hệ thống chưa tự ghi bù cho nó. Muốn đưa vào sổ thì phải qua màn hình Lịch sử và mở sổ, có đủ căn cứ mới ghi ạ." |
| Sao không giải ngân được mấy yêu cầu cũ? | "Dạ vì giai đoạn của dự án đó đã đóng rồi, hệ thống chỉ cho chi tiền khi dự án và giai đoạn đang hoạt động ạ." |
| Đã chạy thử trên dữ liệu thật chưa? | "Dạ em chưa ạ, đây là một trong bốn việc em còn để lại ở cuối." |
| Rút tiền có phải tiền thật không? | "Dạ chưa ạ, em đang dùng một ngân hàng giả lập để demo thôi." |

## Tránh khi demo

- Không xác nhận phạm vi tài khoản hay nạp tiền thật ở Đối soát ngân hàng/Quỹ hệ thống — đổi số liệu các bước khác.
- Không xác nhận ghi bù ở Lịch sử và mở sổ (nếu mở thêm) — chỉ xem trước.
- Không đóng kỳ 2026-10 — tháng chưa kết thúc, hệ thống sẽ chặn.
