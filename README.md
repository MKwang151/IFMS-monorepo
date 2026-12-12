<h1 align="center">IFMS</h1>

<p align="center">
  <strong>Internal Financial Management System</strong><br>
  Quản lý dòng tiền nội bộ từ cấp vốn, duyệt chi và trả lương đến ghi sổ, đối soát.
</p>

<p align="center">
  <a href="#nghiệp-vụ">Nghiệp vụ</a> ·
  <a href="#kiến-trúc">Kiến trúc</a> ·
  <a href="#chạy-cục-bộ">Chạy cục bộ</a> ·
  <a href="#kiểm-thử">Kiểm thử</a> ·
  <a href="#tài-liệu">Tài liệu</a>
</p>

[![Màn đăng nhập IFMS](docs/assets/readme/ifms-login.png)](docs/assets/readme/ifms-login.png)

*Màn đăng nhập của IFMS.*

## Bài toán

Một khoản chi có thể đi qua nhiều người, từ lúc nhân viên nộp chứng từ đến khi kế toán xác nhận, thanh toán và ghi sổ. Nếu hồ sơ duyệt, ngân sách và giao dịch ví nằm rời nhau, người quản lý khó biết dự án còn bao nhiêu tiền để cam kết, còn kế toán phải lần lại căn cứ của từng số liệu.

IFMS liên kết yêu cầu, chứng từ, giao dịch ví và bút toán theo cùng nguồn nghiệp vụ. Nhân viên theo dõi phiếu của mình, người duyệt thấy số khả dụng trong phạm vi phụ trách, còn kế toán có thể truy ngược từ sổ cái về hồ sơ gốc.

## Nghiệp vụ

Bộ demo doanh nghiệp có hồ sơ liên vai trò, chứng từ, sổ lương và dự toán từ tháng 10/2026 đến tháng 01/2027. [Dữ liệu trên app](demo/enterprise/README.md) · [Tài liệu theo tháng](demo/enterprise/monthly/README.md)

| Nhóm chức năng | Người dùng làm được gì |
| --- | --- |
| **Cấp vốn và ngân sách** | Cấp vốn từ quỹ công ty xuống phòng ban, sau đó cấp cho dự án. Theo dõi ngân sách kế hoạch, khoản đã cam kết và số còn khả dụng đến giai đoạn, danh mục. |
| **Tạm ứng, hoàn chi và quyết toán** | Lập phiếu kèm chứng từ, theo dõi duyệt và giải ngân. Quyết toán hoặc hoàn lại phần ứng chưa dùng từ đúng khoản ứng gốc. |
| **Lương** | Lập kỳ lương, nhập Excel, tính khấu trừ tạm ứng và chi lương. Nhân viên tra cứu phiếu lương của mình. |
| **Sổ cái và đối soát** | Xem bút toán Nợ/Có, mở sổ, ghi bổ sung nguồn đủ căn cứ, đảo chứng từ và kiểm ngoại lệ trước khi khóa kỳ. Kế toán đối chiếu dòng sao kê với giao dịch IFMS. |
| **Báo cáo và Excel** | Tải mẫu, xem trước và xử lý lỗi từng dòng trước khi nhập. Lọc và xuất báo cáo theo phạm vi và quyền của từng vai trò. |
| **Quản trị và thông báo** | Quản lý tài khoản, phân công phòng ban, cấu hình và nhật ký thao tác. Nhận thông báo nghiệp vụ và đồng bộ trạng thái đã đọc qua các phiên. |

### Một khoản hoàn chi đi qua IFMS như thế nào?

1. **Nhân viên** chọn dự án, giai đoạn, danh mục và gửi phiếu cùng chứng từ.
2. **Trưởng nhóm** duyệt trong phạm vi dự án. **Kế toán** kiểm chứng từ và xác nhận chi phí để ghi nhận khoản phải trả.
3. Khi **Kế toán** thực hiện bước trả tiền, ví Nhân viên tăng theo số thanh toán. Bút toán thanh toán được ghi riêng với bút toán xác nhận chi phí.
4. Từ sổ cái, **Kế toán** mở lại bút toán và hồ sơ nguồn để đối chiếu. [Luồng tài chính và vòng đời chứng từ](backend/docs/project_1/financial-architecture.md)

### Sáu vai trò

| Vai trò | Thao tác trên giao diện |
| --- | --- |
| **Nhân viên** | Lập yêu cầu, đính kèm chứng từ, theo dõi tạm ứng và xem phiếu lương. Trong **Yêu cầu của tôi**, mỗi phiếu đang xử lý cho biết ai phụ trách bước tiếp theo, chẳng hạn Trưởng nhóm duyệt hoặc Kế toán thanh toán hoàn chi. |
| **Trưởng nhóm** | Duyệt đề nghị và quản lý thành viên, giai đoạn, danh mục của dự án. Chọn **Chờ lâu nhất** để ưu tiên phiếu cũ trên toàn bộ hàng chờ. Khi quay lại từ chi tiết, danh sách giữ trang và thứ tự đã chọn. |
| **Quản lý phòng ban** | Theo dõi ngân sách phòng, xin cấp vốn và duyệt vốn dự án. Tại **Dự án phòng ban**, chọn **Cần chú ý** để lọc các dự án đã chi từ 85% tổng ngân sách. |
| **Kế toán** | Kiểm chứng từ, giải ngân, chi lương, ghi sổ và đối soát. Trong **Sổ cái kế toán** trên desktop, chọn **Xem nhanh** để đối chiếu các dòng Nợ/Có, tổng hai bên và chứng từ nguồn ngay cạnh danh sách. |
| **Giám đốc tài chính (CFO)** | Theo dõi quỹ công ty và duyệt cấp vốn phòng ban. Chọn **Theo phòng ban** để xem số hồ sơ chờ và tổng tiền đề nghị của từng phòng trên tất cả các trang, rồi mở danh sách của phòng cần duyệt. |
| **Quản trị viên (Admin)** | Quản lý nhân sự, phân quyền, cấu hình và nhật ký. Trong **Quản lý nhân sự**, tổng người dùng tính theo bộ lọc, còn hai thẻ **Đang hoạt động** và **Đã khóa** đếm trên trang đang xem. |

Quyền thao tác và phạm vi dữ liệu được kiểm tra tại backend. [Mô hình phân quyền](backend/docs/project_1/rbac-model.md)

### Trợ lý và đọc chứng từ

Khi bật dịch vụ đọc chứng từ, biểu mẫu dùng ảnh hoặc PDF để gợi ý thông tin hóa đơn. Người lập phiếu kiểm tra các trường, chỉnh sửa rồi gửi yêu cầu. Trợ lý hỗ trợ tra cứu quy trình từ tài liệu nội bộ. Có thể chạy các luồng nghiệp vụ với `AI_ENABLED=false` và `CHATBOT_ENABLED=false` như cấu hình bên dưới. Thiết kế dùng PaddleOCR, PhoBERT và Qwen được mô tả trong [báo cáo kỹ thuật AI](frontend/docs/ifms-ai-upgrade-technical-report.md).

## Kiến trúc

```mermaid
flowchart LR
    User["Người dùng theo vai trò"] --> Web["Next.js · React"]
    Web <-->|"REST /api/v1 · SSE"| API["Spring Boot"]
    API --> DB["PostgreSQL · Flyway"]
    API --> Cache["Redis · bộ nhớ đệm và phiên"]
    API --> Queue["RabbitMQ · thông báo, email và audit"]
    API -.-> Optional["Tích hợp tùy cấu hình<br/>Dịch vụ AI · Cloudinary · Brevo · VNPay · MockBank"]
```

| Thành phần | Công nghệ | Cổng trên máy |
| --- | --- | --- |
| [Frontend](frontend/) | Next.js 16, React 19, TypeScript, Tailwind CSS, Recharts | `3000` |
| [Backend](backend/) | Java 21, Spring Boot 3.4.1, Spring Security, REST và SSE | `8080`, tiền tố `/api/v1` |
| [Hạ tầng dữ liệu](backend/docker-compose.yml) | PostgreSQL 16, Flyway, Redis 7, RabbitMQ | `5433`, `6379`, `5672` |
| [MockBank](mockbank/) | Spring Boot, H2 và API ngân hàng mô phỏng cho luồng thử rút tiền | `8081`, chạy riêng khi cần |

Monorepo tập hợp giao diện, API và MockBank. [Tài liệu nghiệp vụ và nghiệm thu](docs/) nằm cạnh mã nguồn. Các bộ kiểm thử nằm trong `backend/src/test/` và `frontend/tests/`.

## Chạy cục bộ

Cần **JDK 21**, **Node.js 22 + npm** và **Docker Compose**. Các lệnh PowerShell dưới đây chạy ứng dụng từ nhánh `main`.

### 1. Lấy mã nguồn và khởi động hạ tầng

```powershell
git clone --branch main https://github.com/MKwang151/IFMS-monorepo.git
cd IFMS-monorepo
docker compose -f backend/docker-compose.yml up -d
```

### 2. Cấu hình và chạy backend

Tạo `backend/.env` từ mẫu sau. Thay hai giá trị trong dấu `<>` trước khi chạy.

```dotenv
DATABASE_URL=jdbc:postgresql://127.0.0.1:5433/IFMSdb
DB_USERNAME=IFMSadmin
DB_PASSWORD=IFMS
REDIS_URL=redis://127.0.0.1:6379
RABBITMQ_PRIVATE_URL=amqp://guest:guest@127.0.0.1:5672
JWT_SECRET_KEY=<khoa-base64>
BOOTSTRAP_ADMIN_EMAIL=admin@example.test
BOOTSTRAP_ADMIN_PASSWORD=<mat-khau-cuc-bo-it-nhat-12-ky-tu>
AI_ENABLED=false
CHATBOT_ENABLED=false
```

`DB_USERNAME`, `DB_PASSWORD` và thông tin RabbitMQ ở trên khớp với Compose dành cho máy phát triển. Tạo khóa JWT riêng bằng lệnh sau và dán kết quả vào `JWT_SECRET_KEY`.

```powershell
node -p "require('node:crypto').randomBytes(64).toString('base64')"
```

Từ thư mục gốc của repo, chạy backend trong terminal riêng.

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

Flyway khởi tạo schema. Trên cơ sở dữ liệu trống, backend tạo Admin đầu tiên từ hai biến `BOOTSTRAP_ADMIN_*`. Dùng tài khoản đã cấu hình để đăng nhập và làm theo màn hình thiết lập lần đầu. Profile `demo` nạp dữ liệu mẫu và dành cho cơ sở dữ liệu thử riêng.

### 3. Chạy frontend

Mở terminal khác tại thư mục gốc của repo.

```powershell
cd frontend
npm ci
npm run dev
```

Mở [giao diện IFMS](http://localhost:3000) hoặc [Swagger UI](http://localhost:8080/api/v1/swagger-ui.html). Nếu backend dùng địa chỉ khác, đặt `NEXT_PUBLIC_API_URL` trong `frontend/.env.local`, ví dụ `http://127.0.0.1:8080`. Next.js tự chuyển tiếp đường dẫn `/api`.

Email, lưu tệp, AI và cổng thanh toán có cấu hình nhà cung cấp riêng. Đặt thông tin bí mật ở phía backend và giữ các tệp `.env` cục bộ. [Hợp đồng API cho frontend](frontend/docs/API_CONTRACT.md)

## Kiểm thử

Nhóm đã nghiệm thu **47 nhóm thao tác**, gồm 6 nhóm dùng chung và 41 nhóm theo vai trò. [Checklist nghiệm thu sáu vai trò](docs/checklist-nghiem-thu-theo-vai-tro.md)

Lượt kiểm sau khi cập nhật giao diện sáu vai trò tại [commit `50536ff`](https://github.com/MKwang151/IFMS-monorepo/commit/50536ffefdc72fe90d1c380dad43bb0ac60a47b7) có kết quả sau.

| Bộ kiểm thử | Kết quả | Nội dung đối chiếu |
| --- | ---: | --- |
| Backend · Maven | 66/66 đạt | Chạy với PostgreSQL, Redis và RabbitMQ dành cho kiểm thử. |
| Chromium · API mô phỏng | 61/61 đạt | Kiểm tra trạng thái giao diện, bộ lọc, phân trang và các thao tác theo vai trò. |
| Chromium · API thật | 8/8 đạt | Lượt kiểm bổ sung trên dữ liệu thử, gồm duyệt một phần và cập nhật tổng tiền chờ theo phòng ban. |

Để chạy lại bộ Chromium dùng API mô phỏng, mở PowerShell tại `frontend/` sau khi đã chạy `npm ci`. Playwright khởi động bản production ở cổng `3100`.

```powershell
npx playwright install chromium
npm run build
npx playwright test --config=playwright.ledger.config.ts
```

Các ca dùng API thật cần backend, bộ tài khoản và dữ liệu thử riêng vì có thao tác tạo, duyệt và ghi sổ. Xem [cấu hình Playwright cho API thật](frontend/playwright.ledger-live.config.ts) và [hướng dẫn chuẩn bị môi trường nghiệm thu](docs/nghiem-thu-on-dinh-va-vai-tro.md).

## Tài liệu

| Nếu cần tìm hiểu | Tài liệu |
| --- | --- |
| Ví, cấp vốn, khoản ứng và bút toán phát sinh | [Kiến trúc tài chính](backend/docs/project_1/financial-architecture.md) · [Ma trận nguồn và sự kiện ghi sổ](frontend/docs/ledger-event-source-matrix.md) |
| Sổ cái, mở sổ, khóa kỳ và đối soát | [Hướng dẫn sổ kế toán](frontend/docs/ledger-accounting.md) · [Hợp đồng API sổ cái](backend/docs/project_2/ledger-api-contract.md) |
| Quyền và thao tác theo vai trò | [Mô hình RBAC](backend/docs/project_1/rbac-model.md) · [Checklist nghiệm thu sáu vai trò](docs/checklist-nghiem-thu-theo-vai-tro.md) |
| Trình bày đồ án và kế hoạch AI | [Kịch bản demo](backend/docs/project_2/kich-ban-demo-gvhd.md) · [Báo cáo nâng cấp AI](frontend/docs/ifms-ai-upgrade-technical-report.md) |
