# Kiến trúc Trợ lý ảo IFMS (RAG Chatbot — Giai đoạn A)

## 1. Mục tiêu

Trợ lý ảo trả lời câu hỏi của người dùng về **cách sử dụng hệ thống IFMS** (quy trình duyệt chi,
mô hình ví, vai trò/quyền hạn, tạo yêu cầu, tạm ứng/hoàn ứng, bảng lương...) dựa trên một bộ tài
liệu nội bộ tự soạn, sử dụng kỹ thuật **RAG (Retrieval-Augmented Generation)**: thay vì để mô hình
ngôn ngữ (LLM) tự bịa câu trả lời từ kiến thức huấn luyện chung chung, hệ thống tìm ra đoạn tài
liệu liên quan nhất rồi đưa kèm vào prompt, buộc mô hình chỉ trả lời dựa trên đoạn tài liệu đó.

Yêu cầu thiết kế quan trọng:
- **Không truy cập dữ liệu tài chính thực** của người dùng (số dư ví, trạng thái yêu cầu cụ thể...)
  — chỉ trả lời về cách dùng hệ thống nói chung.
- **Không để lộ công nghệ/mô hình nền tảng** ra phía người dùng — cả trong response API lẫn trong
  nội dung câu trả lời.
- Trả lời **tự nhiên**, đúng ngôn ngữ người dùng hỏi (tiếng Việt hoặc tiếng Anh).
- Hoạt động ổn định với **gói miễn phí (free tier)** của nhà cung cấp LLM.

## 2. Tổng quan kiến trúc

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      GIAI ĐOẠN NẠP DỮ LIỆU (Ingest)                     │
│                                                                           │
│  9 file Markdown tự soạn          ChunkingService            Embedding   │
│  (classpath:chatbot-knowledge/*.md) ──► chia nhỏ theo heading  ──► provider│
│                                        + overlap đoạn trước        │     │
│                                                                     ▼     │
│                                                          knowledge_chunks │
│                                                          (Postgres, JSONB)│
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                       GIAI ĐOẠN TRUY VẤN (Query)                        │
│                                                                           │
│  Người dùng hỏi                                                          │
│       │                                                                  │
│       ▼                                                                  │
│  Kiểm tra quota (Redis, theo user + theo ngày)                          │
│       │                                                                  │
│       ▼                                                                  │
│  Embed câu hỏi (EmbeddingProvider)                                       │
│       │                                                                  │
│       ▼                                                                  │
│  So khớp cosine similarity với toàn bộ chunk đã cache trong RAM          │
│       │ (brute-force, không dùng pgvector)                              │
│       ▼                                                                  │
│  Lấy top-K đoạn liên quan nhất → ghép thành "Thông tin tham khảo"        │
│       │                                                                  │
│       ▼                                                                  │
│  Gửi (system prompt + lịch sử hội thoại + thông tin tham khảo +         │
│       câu hỏi) cho ChatProvider                                          │
│       │                                                                  │
│       ▼                                                                  │
│  Trả về { "reply": "..." } — KHÔNG có field provider/model               │
└─────────────────────────────────────────────────────────────────────────┘
```

## 3. Vì sao không dùng pgvector?

Database đang dùng image Docker `postgres:16-alpine`, không có sẵn extension `pgvector`. Với quy
mô tài liệu của giai đoạn A (9 file, 45 chunk sau khi chia nhỏ), việc tính cosine similarity bằng
tay trong Java cho toàn bộ chunk (brute-force, không cần index ANN) chỉ mất vài mili-giây — rẻ hơn
nhiều so với chi phí đổi image Postgres hoặc cài thêm extension. Toàn bộ chunk + embedding được
load một lần vào bộ nhớ (in-memory cache) khi có truy vấn đầu tiên, và được làm mới (invalidate)
sau khi admin chạy lại việc nạp dữ liệu.

## 4. Nguồn tri thức (Knowledge base)

9 file Markdown tự soạn, đặt tại `src/main/resources/chatbot-knowledge/`, nội dung viết lại bằng
giọng văn tự nhiên dựa trên kiến trúc nghiệp vụ thật của hệ thống (không copy nguyên tài liệu kỹ
thuật dành cho lập trình viên):

| File | Nội dung |
|---|---|
| `gioi-thieu-he-thong.md` | Tổng quan IFMS, mô hình 4 cấp ví, các vai trò |
| `quy-trinh-duyet-chi.md` | Flow 1 (chi tiêu cá nhân), Flow 2 (cấp vốn dự án), Flow 3 (cấp quota phòng ban) |
| `mo-hinh-vi-dien-tu.md` | Ví cá nhân/dự án/phòng ban/quỹ công ty, nạp/rút, mã PIN, đối soát |
| `vai-tro-va-quyen.md` | Quyền hạn chi tiết của 6 vai trò |
| `du-an-va-ngan-sach.md` | Ngân sách kế hoạch/khả dụng/đã chi, trạng thái dự án, giai đoạn, danh mục |
| `tao-yeu-cau-chi-tieu.md` | Các bước tạo yêu cầu, quét hóa đơn tự động, trạng thái, hủy yêu cầu |
| `tam-ung-va-hoan-ung.md` | Vòng đời tạm ứng, cách hoàn ứng, ảnh hưởng của nợ tạm ứng |
| `bang-luong.md` | Kỳ lương, phiếu lương, cấn trừ nợ tạm ứng, nhập Excel |
| `cau-hoi-thuong-gap.md` | FAQ tổng hợp (quên mật khẩu/PIN, lý do bị từ chối, giới hạn trợ lý ảo...) |

### Chunking (`ChunkingService`)

- Chia văn bản theo đoạn (ngăn cách bởi dòng trống), gom các đoạn liên tiếp đến khi đạt khoảng
  **1400 ký tự** (~350 "token" ước lượng theo `ký tự / 4`).
- Heading gần nhất (`#`, `##`, `###`) được lưu làm metadata (`heading`) của chunk, không bị tách
  vào nội dung — giúp mô hình và người đọc biết chunk thuộc phần nào.
- Khi cắt sang chunk mới, **đoạn cuối của chunk trước được lặp lại** ở đầu chunk sau (overlap một
  đoạn) để không mất ngữ cảnh ở ranh giới cắt.
- Kết quả: 9 file → 45 chunk.

## 5. Embedding

- **Nhà cung cấp**: Gemini API, model `gemini-embedding-001` (**không dùng** `text-embedding-004`
  vì model này đã bị Google ngừng hỗ trợ từ 14/1/2026).
- **Lúc nạp dữ liệu**: gọi theo lô (`batchEmbedContents`, 20 chunk/lô) để tiết kiệm số lượt gọi API
  — quan trọng vì gói miễn phí giới hạn số request/phút khá thấp.
- **Lúc truy vấn**: chỉ cần embed 1 câu hỏi của người dùng mỗi lượt hỏi (gọi `embedContent` đơn).
- **Lưu trữ**: mỗi embedding là một mảng số thực (float), serialize thành JSON, lưu vào cột
  `embedding JSONB` của bảng `knowledge_chunks` — không cần kiểu dữ liệu vector chuyên biệt.
- **Mock provider**: khi `app.chatbot.provider=mock` (chạy offline/demo không cần mạng), dùng một
  embedding giả lập kiểu "bag-of-words" (hash từng từ vào một vị trí trong vector 256 chiều) —
  không chính xác về ngữ nghĩa nhưng đủ để pipeline retrieval chạy được không lỗi, phục vụ phát
  triển/test không tốn quota.

## 6. Sinh câu trả lời (Generation)

- **Nhà cung cấp**: Gemini API, model chính `gemini-3.5-flash`, có chuỗi fallback
  (`gemini-flash-latest`, `gemini-flash-lite-latest`) — thử lần lượt khi model chính quá tải
  (503/5xx), bị giới hạn (429) hoặc không còn khả dụng cho API key (404). Dùng chung cấu hình với
  tính năng quét hóa đơn AI đã có sẵn (`app.ai.gemini.*`).
- **System prompt** (quy tắc bắt buộc, không lộ qua API, chỉ tồn tại ở backend):
  1. Chỉ trả lời dựa trên phần "Thông tin tham khảo" được truyền kèm — nếu không đủ thông tin,
     thừa nhận một cách tự nhiên và gợi ý liên hệ Kế toán/Admin, **không bịa đặt**.
  2. **Không bao giờ tiết lộ nền tảng/mô hình/nhà cung cấp AI** — nếu bị hỏi "bạn dùng model gì",
     trả lời né khéo rằng đây là trợ lý ảo riêng của hệ thống, không tiện chia sẻ chi tiết kỹ
     thuật, rồi chủ động chuyển hướng hỏi tiếp cần hỗ trợ gì.
  3. Không có quyền truy cập số liệu tài khoản/ví/lương thật — hướng dẫn người dùng xem đúng mục
     trên hệ thống thay vì đoán số liệu.
  4. Trả lời ngắn gọn, tự nhiên, không dùng tên biến/trường dữ liệu kiểu lập trình (vd.
     `totalBudget`) hay định dạng code.
  5. Trả lời bằng đúng ngôn ngữ người dùng đang hỏi (Việt hoặc Anh), diễn đạt tự nhiên như người
     bản ngữ, không dịch máy móc từng câu dù tài liệu nguồn là tiếng Việt.
- **Không giới hạn `maxOutputTokens`**: model `gemini-3.5-flash` có khả năng "suy luận ẩn"
  (thinking) trước khi sinh văn bản hiển thị, và phần suy luận này cũng tính vào ngân sách token
  đầu ra — đặt giới hạn thấp (vd. 700) từng khiến câu trả lời bị cắt cụt hoặc lỗi giữa chừng khi
  kiểm thử thực tế. Bỏ giới hạn này để model tự quyết định độ dài cần thiết.
- **Mock provider**: trả lời theo từ khóa dò trong câu hỏi (chào hỏi, hỏi về danh tính, hoặc lấy
  đoạn đầu của context tìm được), có bản tiếng Việt và tiếng Anh riêng — dùng khi
  `app.chatbot.provider=mock`, kể cả làm phương án dự phòng thủ công nếu API thật gặp sự cố đúng
  lúc demo.

## 7. Bộ nhớ hội thoại (multi-turn)

Giai đoạn A **không lưu lịch sử hội thoại ở backend**. Frontend tự giữ tối đa 8 lượt hội thoại gần
nhất trong state của component, và gửi kèm lên mỗi lần hỏi (field `history` trong request body).
Backend map lại thành các turn `role: user/model` theo đúng định dạng Gemini API yêu cầu, đặt
trước câu hỏi hiện tại trong mảng `contents`. Nhờ vậy trợ lý vẫn "nhớ" được câu hỏi trước đó trong
cùng phiên trò chuyện (ví dụ hỏi tiếp "Vậy ai xử lý thay tôi?" sau một câu hỏi về quyền duyệt), dù
không cần bảng lưu hội thoại trong database.

## 8. Giới hạn số lượt hỏi (Quota)

Dùng Redis, pattern giống hệt tính năng quét hóa đơn AI đã có: key
`chatbot:quota:{userId}:{yyyyMMdd}`, tăng dần mỗi lượt hỏi, hết hạn sau 2 ngày, mặc định tối đa
**50 lượt/người/ngày** (`app.chatbot.max-calls-per-user-per-day`). Vượt quota → trả lỗi thân thiện
"Bạn đã hỏi trợ lý ảo N lần hôm nay, vui lòng thử lại vào ngày mai" (HTTP 429).

## 9. Phân quyền

- Permission mới: `CHATBOT_USE`, cấp cho **cả 6 vai trò** (Employee, Team Leader, Manager,
  Accountant, CFO, Admin) — ai cũng dùng được trợ lý ảo.
- Vì permission này được thêm sau khi các role đã được seed sẵn trong database, và cơ chế seed
  (`createRoleIfNotExists`) chỉ tạo quyền một lần duy nhất (không đồng bộ lại cho role đã tồn
  tại), cần một migration (`V40`) để cấp bù quyền này cho các môi trường đã seed từ trước.
- Endpoint tái tạo kho tri thức (`POST /admin/chatbot/reindex`) yêu cầu quyền
  `SYSTEM_CONFIG_MANAGE` (chỉ Admin).

## 10. API

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/api/v1/chatbot/ask` | Hỏi trợ lý ảo. Body: `{ message, history[] }`. Trả về: `{ reply }` — **không có field nào khác**, cố tình tối giản để không có gì phía sau có thể vô tình bị lộ ra. |
| POST | `/api/v1/admin/chatbot/reindex` | (Admin) Đọc lại toàn bộ tài liệu, chia nhỏ và tạo embedding mới, dùng khi nội dung tài liệu nguồn thay đổi. |

## 11. Nạp dữ liệu lần đầu (Startup ingestion)

`DataInitializer` kiểm tra bảng `knowledge_chunks` — nếu rỗng, tự động gọi quy trình nạp dữ liệu
một lần duy nhất khi khởi động backend lần đầu. Có hai điểm kỹ thuật quan trọng:

1. **Không gắn `@PreAuthorize`** cho đường gọi từ `DataInitializer`: lúc khởi động hệ thống chưa có
   người dùng nào đăng nhập (không có `Authentication` trong `SecurityContext`), nên nếu dùng
   chung method có kiểm tra quyền thì lệnh gọi sẽ bị từ chối ngay lập tức. Vì vậy có hai method
   riêng: `reindex()` (có `@PreAuthorize`, dùng cho endpoint admin) và `reindexForStartup()` (không
   kiểm tra quyền, chỉ gọi nội bộ từ `DataInitializer`).
2. **`@Transactional(propagation = REQUIRES_NEW)`**: toàn bộ `DataInitializer.run()` nằm trong một
   transaction lớn. Nếu việc nạp dữ liệu (gọi API embedding qua mạng, có thể chậm hoặc lỗi) dùng
   chung transaction đó, một lỗi ở bước này sẽ đánh dấu cả transaction lớn là "phải rollback"
   trước khi khối `try/catch` ở `DataInitializer` kịp xử lý — kéo theo việc seed toàn bộ
   role/department/user/project bị hủy theo. Dùng `REQUIRES_NEW` để việc nạp dữ liệu chạy trong
   transaction riêng, lỗi ở đây chỉ ảnh hưởng chính nó.

Nếu việc nạp dữ liệu thất bại lúc khởi động (vd. chưa cấu hình API key), lỗi được bắt lại và chỉ
ghi log cảnh báo — toàn bộ hệ thống vẫn khởi động bình thường, giống quy ước "tính năng AI tự tắt
khi thiếu cấu hình" đã áp dụng cho tính năng quét hóa đơn.

## 12. Frontend

- Component `ChatWidget` (`components/chatbot/chat-widget.tsx`): nút tròn nổi góc dưới bên phải,
  bấm vào mở ra khung chat. Gắn vào layout dashboard chung (`app/(dashboard)/layout.tsx`) nên hiện
  diện ở mọi trang, mọi vai trò.
  - Tin nhắn chào mở đầu hiển thị sẵn (không gọi API), tạo cảm giác tự nhiên khi mở khung chat.
  - Giữ tối đa 8 lượt hội thoại gần nhất trong state React, gửi kèm mỗi lần hỏi.
  - Khi lỗi (hết quota, API lỗi...), hiển thị thẳng thông điệp lỗi đã được backend "làm sạch"
    (không chứa chi tiết kỹ thuật) như một tin nhắn bình thường của trợ lý.
- Kiểu dữ liệu `ChatbotAskResponse` ở frontend **chỉ có field `reply`** — khớp đúng với response
  tối giản phía backend, không có chỗ để lỡ hiển thị thông tin kỹ thuật ra giao diện.

## 13. Hạn chế của Giai đoạn A (có thể mở rộng sau)

- Chưa trả lời được câu hỏi về **dữ liệu cá nhân thật** (số dư ví, trạng thái một yêu cầu cụ thể...)
  — đây là lựa chọn thiết kế có chủ đích để tránh rủi ro bảo mật/lộ dữ liệu của người khác; muốn mở
  rộng cần thêm cơ chế "function calling" có kiểm soát chặt theo quyền của người đang hỏi.
- Lịch sử hội thoại không được lưu ở backend — mất khi tải lại trang.
- Ngưỡng tìm kiếm top-K cố định (mặc định 8), chưa có cơ chế loại bỏ chunk điểm thấp (nếu không có
  chunk nào thực sự liên quan, vẫn luôn lấy đủ 8 chunk điểm cao nhất hiện có, dựa vào system prompt
  để model tự nhận biết "không đủ thông tin" thay vì một ngưỡng cosine similarity cứng).
- Gói miễn phí của Gemini giới hạn theo **API key/project dùng chung**, không tách riêng theo từng
  người dùng — nếu nhiều người demo/dùng cùng lúc, có thể gặp lỗi quá tải (429) ở tầng nhà cung cấp
  dù quota riêng của từng người trong hệ thống (50 lượt/ngày) chưa chạm giới hạn.
