# Giới thiệu hệ thống IFMS

## IFMS là gì?

IFMS (Internal Financial Management System) là hệ thống quản lý dòng tiền nội bộ của công ty,
giúp theo dõi ngân sách phòng ban, ngân sách dự án, chi tiêu của nhân viên và bảng lương trên
cùng một nền tảng. Thay vì duyệt chi bằng giấy tờ hoặc email, mọi yêu cầu tạm ứng, chi phí, hoàn
ứng, cấp vốn dự án hay cấp quota phòng ban đều đi qua một quy trình duyệt rõ ràng trong hệ thống,
có lịch sử, có người chịu trách nhiệm từng bước.

## Mô hình tổng quan

Tiền trong công ty được tổ chức theo 4 cấp ví, từ trên xuống dưới:

1. **Quỹ công ty (Company Fund)** — nơi giữ tiền thật của công ty, do Kế toán/CFO quản lý.
2. **Ví phòng ban (Department)** — mỗi phòng ban có một ví riêng, nhận quota từ quỹ công ty.
3. **Ví dự án (Project)** — mỗi dự án có ví riêng, nhận vốn từ ví phòng ban chủ quản.
4. **Ví cá nhân (User)** — mỗi nhân viên có ví riêng, nhận tiền tạm ứng, tiền hoàn chi và lương.

Tiền chảy từ trên xuống dưới theo đúng thứ tự này: quỹ công ty cấp cho phòng ban, phòng ban cấp
cho dự án, dự án (qua quy trình duyệt chi) trả vào ví nhân viên. Mỗi lần chuyển tiền đều được ghi
sổ đầy đủ nên luôn có thể truy ngược lại dòng tiền đi từ đâu đến đâu.

## Các vai trò trong hệ thống

- **Nhân viên (Employee)**: tạo yêu cầu tạm ứng/chi phí/hoàn ứng, xem ví và lịch sử giao dịch của
  mình, xem phiếu lương.
- **Trưởng nhóm (Team Leader)**: ngoài quyền của nhân viên, còn duyệt yêu cầu chi tiêu của thành
  viên trong dự án mình phụ trách, quản lý ngân sách giai đoạn (phase) và danh mục chi tiêu của
  dự án, xin cấp thêm vốn cho dự án.
- **Quản lý phòng ban (Manager)**: duyệt yêu cầu cấp vốn dự án (Team Leader gửi lên), tạo và quản
  lý dự án, xem báo cáo ngân sách của cả phòng ban.
- **Kế toán (Accountant)**: thực hiện giải ngân cho các yêu cầu đã được Trưởng nhóm duyệt, quản lý
  kỳ lương, theo dõi sổ cái và quỹ công ty hàng ngày.
- **Giám đốc tài chính (CFO)**: duyệt yêu cầu cấp quota cho phòng ban, giám sát dòng tiền và sức
  khỏe quỹ công ty ở tầm toàn công ty.
- **Quản trị viên (Admin)**: quản lý tài khoản, phân quyền, cấu hình hệ thống — không tham gia vào
  việc duyệt chi tiêu tài chính.

## Vì sao phải qua nhiều bước duyệt?

Mỗi loại tiền (chi phí cá nhân, vốn dự án, quota phòng ban) có người duyệt khác nhau để đảm bảo
nguyên tắc "người duyệt không phải người thụ hưởng" — ví dụ Trưởng nhóm không được tự duyệt yêu
cầu chi tiêu của chính mình, Quản lý không được tự cấp vốn cho dự án do mình trực tiếp phụ trách.
Điều này giúp tránh gian lận và giữ cho dòng tiền minh bạch.
