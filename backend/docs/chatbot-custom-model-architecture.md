# Kiến trúc Trợ lý ảo IFMS — Phiên bản dùng model tự huấn luyện

## 1. Tổng quan

Trợ lý ảo trả lời câu hỏi của người dùng về cách sử dụng hệ thống IFMS, dựa trên một bộ tài liệu
nội bộ tự soạn, bằng kỹ thuật **RAG (Retrieval-Augmented Generation)**: tìm đoạn tài liệu liên quan
nhất tới câu hỏi, rồi dùng đoạn đó để tạo ra câu trả lời. Toàn bộ các mô hình AI trong hệ thống
(embedding và sinh câu trả lời) đều là **model tự huấn luyện, chạy nội bộ** — không gọi ra bất kỳ
dịch vụ AI nào bên ngoài qua Internet.

## 2. Sơ đồ kiến trúc tổng quan

```
┌───────────────────────────────────────────────────────────────────────────┐
│                     GIAI ĐOẠN HUẤN LUYỆN (Training)                        │
│                                                                             │
│   Tài liệu nội bộ          Sinh dữ liệu            Huấn luyện               │
│   (chatbot-knowledge/*.md)  huấn luyện        ┌──► Model Embedding          │
│          │                 (câu hỏi mẫu,      │    (PhoBERT + SBERT)       │
│          ▼                  nhãn ý định,       │                           │
│   Chia nhỏ (Chunking)        câu trả lời  ─────┤                           │
│          │                   mẫu)              │                           │
│          ▼                                     └──► Model Phân loại        │
│   Tập chunk tài liệu                                ý định (Intent         │
│                                                       Classifier)           │
└───────────────────────────────────────────────────────────────────────────┘
                              │
                              ▼  (checkpoint model đã huấn luyện)
┌───────────────────────────────────────────────────────────────────────────┐
│                  DỊCH VỤ PHỤC VỤ MODEL (Model Serving Service)            │
│                       Python · FastAPI · ONNX Runtime                      │
│                                                                             │
│   POST /embed            POST /classify-intent                           │
│   (văn bản → vector)     (câu hỏi → nhãn ý định + độ tin cậy)              │
└───────────────────────────────────────────────────────────────────────────┘
                              ▲
                              │  HTTP nội bộ (localhost / mạng Docker Compose)
┌───────────────────────────────────────────────────────────────────────────┐
│                      BACKEND (Spring Boot)                                │
│                                                                             │
│  GIAI ĐOẠN NẠP DỮ LIỆU (Ingest)                                           │
│   Tài liệu (.md) → Chunking → gọi /embed → lưu vào Postgres (JSONB)       │
│                                                                             │
│  GIAI ĐOẠN TRUY VẤN (Query)                                               │
│   Câu hỏi người dùng                                                       │
│       │                                                                    │
│       ├─► Kiểm tra quota (Redis, theo user + theo ngày)                   │
│       │                                                                    │
│       ├─► Gọi /classify-intent → xác định nhóm ý định                     │
│       │                                                                    │
│       ├─► Gọi /embed(câu hỏi) → so khớp cosine similarity với chunk        │
│       │    đã cache trong RAM → lấy top-K chunk liên quan nhất             │
│       │                                                                    │
│       ├─► Ghép (nhóm ý định + chunk liên quan) → chọn và điền câu trả lời  │
│       │    mẫu tương ứng từ Ngân hàng câu trả lời (Answer Template Bank)   │
│       │                                                                    │
│       └─► Trả về { "reply": "..." }                                       │
└───────────────────────────────────────────────────────────────────────────┘
                              ▲
                              │  REST API
┌───────────────────────────────────────────────────────────────────────────┐
│                   FRONTEND (khung chat nổi)                               │
└───────────────────────────────────────────────────────────────────────────┘
```

## 3. Các thành phần hệ thống

### 3.1. Kho tri thức (Knowledge Base)

Tập hợp tài liệu tự soạn bằng tiếng Việt, mô tả nghiệp vụ hệ thống IFMS theo từng chủ đề: giới
thiệu hệ thống, quy trình duyệt chi, mô hình ví điện tử, vai trò/quyền hạn, ngân sách dự án, tạo
yêu cầu chi tiêu, tạm ứng/hoàn ứng, bảng lương, câu hỏi thường gặp.

### 3.2. Bộ chia nhỏ văn bản (Chunking)

Chia mỗi tài liệu thành các đoạn (chunk) có độ dài vừa phải, dựa theo cấu trúc tiêu đề (heading)
của văn bản, kèm phần lặp lại một đoạn ở ranh giới giữa hai chunk liên tiếp để giữ ngữ cảnh không
bị đứt gãy. Mỗi chunk lưu kèm tiêu đề mục chứa nó để phục vụ tra cứu và hiển thị nguồn.

### 3.3. Mô hình Embedding

- **Nền tảng**: PhoBERT (model ngôn ngữ tiếng Việt đã pretrain), fine-tune theo kiến trúc
  **Sentence-BERT (SBERT)**: thêm một lớp gộp trung bình (mean pooling) trên các vector token đầu
  ra để sinh một vector đại diện cho toàn câu/đoạn văn.
- **Mục tiêu huấn luyện**: tối ưu bằng hàm mất mát đối lập (contrastive loss, ví dụ
  MultipleNegativesRankingLoss) trên các cặp (câu hỏi, đoạn tài liệu liên quan) — đưa câu hỏi và
  đoạn tài liệu đúng về gần nhau trong không gian vector, đẩy các đoạn không liên quan ra xa.
- **Đầu ra**: vector số thực cố định chiều (ví dụ 768 chiều), dùng cho cả việc embed từng chunk lúc
  nạp dữ liệu lẫn embed câu hỏi lúc truy vấn.

### 3.4. Kho lưu trữ vector và tìm kiếm tương đồng

Mỗi chunk cùng vector embedding của nó được lưu trong bảng cơ sở dữ liệu quan hệ (cột JSONB chứa
mảng số thực). Toàn bộ chunk được nạp một lần vào bộ nhớ trong (in-memory cache); việc tìm chunk
liên quan nhất với một câu hỏi được thực hiện bằng cách tính **độ tương đồng cosine** giữa vector
câu hỏi và vector của từng chunk trong cache, rồi lấy ra K chunk có điểm cao nhất.

### 3.5. Bộ phân loại ý định (Intent Classifier)

- **Nền tảng**: PhoBERT fine-tune thêm một lớp phân loại (classification head) ở trên, hoặc một mô
  hình học máy cổ điển nhẹ hơn (TF-IDF kết hợp SVM/Logistic Regression) khi số lượng nhóm ý định
  nhỏ.
- **Nhiệm vụ**: phân loại câu hỏi đầu vào vào một trong các nhóm ý định đã định nghĩa trước (ví dụ:
  hỏi về quy trình duyệt chi, hỏi về ví điện tử, hỏi cách tạo yêu cầu, hỏi về tạm ứng/hoàn ứng, hỏi
  về lương, chào hỏi, hỏi danh tính trợ lý, câu hỏi ngoài phạm vi...).
- **Đầu ra**: nhãn ý định kèm độ tin cậy (confidence score).

### 3.6. Ngân hàng câu trả lời mẫu (Answer Template Bank)

Mỗi nhóm ý định có sẵn một hoặc nhiều câu trả lời mẫu được viết sẵn bằng văn phong tự nhiên, có thể
có các biến thể để tránh lặp y hệt giữa các lượt hỏi giống nhau, và có thể chèn thêm phần trích từ
chunk tài liệu vừa tìm được (mục 3.4) để câu trả lời bám sát đúng nội dung tài liệu thay vì chỉ trả
lời chung chung theo nhóm ý định.

### 3.7. Dịch vụ phục vụ model (Model Serving Service)

Một dịch vụ độc lập viết bằng Python (FastAPI), chịu trách nhiệm nạp các model đã huấn luyện (xuất
sang định dạng ONNX để tối ưu tốc độ suy luận) và cung cấp hai endpoint nội bộ:

- `POST /embed` — nhận văn bản, trả về vector embedding.
- `POST /classify-intent` — nhận câu hỏi, trả về nhãn ý định và độ tin cậy.

Backend chính (Spring Boot) gọi sang dịch vụ này qua HTTP nội bộ (cùng mạng Docker Compose hoặc
localhost), tương tự cách một service nội bộ khác được gọi trong hệ thống.

### 3.8. Tầng API và phân quyền

- `POST /chatbot/ask` — nhận câu hỏi và lịch sử hội thoại gần nhất, trả về câu trả lời.
- `POST /admin/chatbot/reindex` — nạp lại toàn bộ tài liệu, chia nhỏ và tính lại embedding, dùng khi
  nội dung tài liệu nguồn thay đổi.
- Quyền sử dụng trợ lý ảo được cấp cho tất cả vai trò người dùng trong hệ thống.
- Số lượt hỏi mỗi người dùng được giới hạn theo ngày, theo dõi bằng bộ đếm trong Redis.

### 3.9. Giao diện người dùng

Khung chat nổi ở góc màn hình, hiển thị ở mọi trang sau khi đăng nhập, cho phép gửi câu hỏi và
nhận câu trả lời theo thời gian thực, giữ lại một số lượt hội thoại gần nhất ở phía giao diện để
duy trì ngữ cảnh trong cùng phiên trò chuyện.

## 4. Luồng dữ liệu huấn luyện

```
Tài liệu nội bộ (.md)
        │
        ▼
Sinh dữ liệu huấn luyện
  ├─► Cặp (câu hỏi mẫu, chunk đúng) ──────► huấn luyện Model Embedding
  ├─► Cặp (câu hỏi mẫu, nhãn ý định) ─────► huấn luyện Intent Classifier
  └─► Câu trả lời mẫu theo từng ý định ───► Ngân hàng câu trả lời mẫu
        │
        ▼
Huấn luyện / fine-tune model (Python, sentence-transformers)
        │
        ▼
Đánh giá trên tập kiểm định (validation set)
        │
        ▼
Xuất model sang định dạng ONNX
        │
        ▼
Nạp vào Dịch vụ phục vụ model
```

## 5. Luồng xử lý một câu hỏi (end-to-end)

1. Người dùng gửi câu hỏi qua khung chat.
2. Backend kiểm tra số lượt hỏi còn lại trong ngày của người dùng.
3. Backend gọi `POST /classify-intent` tới Dịch vụ phục vụ model để xác định nhóm ý định của câu
   hỏi.
4. Song song, backend gọi `POST /embed` để lấy vector của câu hỏi, rồi so khớp cosine similarity
   với toàn bộ chunk đã cache trong bộ nhớ, lấy ra các chunk liên quan nhất.
5. Backend chọn câu trả lời mẫu tương ứng với nhóm ý định đã xác định, kết hợp với nội dung chunk
   liên quan nhất tìm được để hoàn thiện câu trả lời.
6. Backend trả kết quả về cho giao diện, hiển thị trong khung chat.

## 6. Hạ tầng triển khai

- **Backend chính**: Spring Boot, đóng vai trò điều phối (kiểm tra quyền, quota, retrieval, ghép
  câu trả lời) và lưu trữ (tài liệu đã chia nhỏ, embedding).
- **Dịch vụ phục vụ model**: Python (FastAPI + ONNX Runtime), triển khai dưới dạng container riêng
  trong Docker Compose, giao tiếp với backend chính qua mạng nội bộ.
- **Cơ sở dữ liệu**: PostgreSQL, lưu chunk tài liệu và embedding dưới dạng cột JSONB.
- **Bộ nhớ đệm/giới hạn tốc độ**: Redis, theo dõi số lượt hỏi mỗi người dùng theo ngày.
- **Huấn luyện model**: thực hiện offline (không phải lúc chạy thực tế), dùng Python với thư viện
  `transformers`/`sentence-transformers`, có thể chạy trên GPU hoặc CPU tùy quy mô dữ liệu.
