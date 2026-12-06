# Kịch bản trình bày — Kiến trúc Trợ lý ảo IFMS (phiên bản model tự huấn luyện)

> Trình bày file `docs/chatbot-custom-model-diagram.html`. Lời thoại viết tự nhiên, xưng **"em"**, gọi giáo viên hướng dẫn là **"cô"**. ≈ 6–8 phút.

---

## Chuẩn bị

1. Mở file `docs/chatbot-custom-model-diagram.html` trong trình duyệt (hoặc mở link bản đã publish).
2. Nếu cô muốn xem bản mô tả đầy đủ bằng chữ, có thêm file `docs/chatbot-custom-model-architecture.md` — không bắt buộc phải mở, chỉ cần biết nó tồn tại nếu cô hỏi sâu hơn.
3. Trợ lý ảo thật (dùng Gemini) đã demo sống trong app — phần này chỉ là **bản thiết kế tham khảo**, không phải thứ đang chạy trong hệ thống.

---

## Mở đầu

→ Nói: *"Dạ em chào cô ạ. Phần chatbot tụi em đang chạy trong đồ án hiện dùng Gemini — một mô hình ngôn ngữ lớn có sẵn — để trả lời câu hỏi cho người dùng. Hôm nay em muốn trình bày thêm với cô một phương án khác: nếu không dùng mô hình ngôn ngữ có sẵn mà tự huấn luyện model riêng cho đúng phạm vi dữ liệu của hệ thống mình, thì kiến trúc sẽ cần những gì. Em vẽ lại thành sơ đồ cho dễ hình dung ạ."*

---

## Phần 1 — Vì sao có bản thiết kế này

→ Nói: *"Em muốn hiểu rõ sự khác biệt giữa việc dùng một mô hình ngôn ngữ đã huấn luyện sẵn trên dữ liệu khổng lồ, với việc tự huấn luyện một model nhỏ hơn chỉ phục vụ đúng phạm vi tài liệu của hệ thống IFMS. Nên em thiết kế lại toàn bộ kiến trúc theo hướng đó, để nếu sau này cần làm thật thì tụi em đã có sẵn lộ trình ạ."*

---

## Phần 2 — Kiến trúc tổng quan (chỉ vào sơ đồ chính)

→ Nói: *"Sơ đồ này chia làm hai phần. Cô thấy khối viền cam ở trên là phần huấn luyện — diễn ra offline, chạy trước, không liên quan gì tới lúc người dùng đang hỏi. Khối viền xanh ở dưới là phần phục vụ thời gian thực — chạy mỗi khi có người hỏi."*

**Chỉ vào nhánh trên (cam):**
→ Nói: *"Bắt đầu từ 9 file tài liệu em tự soạn, hệ thống sinh ra dữ liệu huấn luyện — tức là tự đặt ra nhiều câu hỏi mẫu cho từng đoạn tài liệu, rồi dùng bộ dữ liệu đó để huấn luyện hai model nhỏ."*

**Chỉ vào nhánh dưới (xanh), đi theo đường mũi tên:**
→ Nói: *"Người dùng hỏi qua khung chat, chuyển tới Backend API viết bằng Spring Boot — giống hệt backend hiện tại của tụi em. Backend này kiểm tra số lượt hỏi còn lại trong Redis, rồi gọi sang một dịch vụ riêng để xử lý model, đồng thời tìm đoạn tài liệu liên quan trong PostgreSQL."*

---

## Phần 3 — Giải thích từng khối trong sơ đồ

→ Nói dẫn: *"Em đi chậm lại, giải thích rõ từng khối một để cô dễ hình dung chức năng của nó ạ."*

**Nhánh huấn luyện (cam) — đi từ trái sang phải:**

- **Tài liệu nội bộ** → Nói: *"Đây là 9 file tài liệu em tự soạn bằng tiếng Việt, mô tả toàn bộ nghiệp vụ hệ thống — quy trình duyệt chi, mô hình ví, vai trò, tạo yêu cầu, tạm ứng, lương, câu hỏi thường gặp. Đây là nguồn kiến thức duy nhất, cả hai nhánh trong sơ đồ đều dùng chung tài liệu này."*
- **Sinh dữ liệu huấn luyện** → Nói: *"Từ mỗi đoạn tài liệu, bước này tự đặt ra nhiều câu hỏi mẫu diễn đạt khác nhau cho cùng một ý, gán sẵn nhãn ý định cho từng câu, và viết câu trả lời mẫu. Đây chính là nguyên liệu nuôi hai model phía sau."*
- **Huấn luyện / Fine-tune** → Nói: *"Bước này chạy offline bằng Python, dùng thư viện sentence-transformers để fine-tune model nền PhoBERT. Xong bước này, em xuất ra hai model đã huấn luyện, đóng gói sang định dạng ONNX cho chạy nhanh."*

**Nhánh phục vụ thời gian thực (xanh) — đi theo đường người dùng hỏi:**

- **Người dùng** → Nói: *"Đại diện cho bất kỳ ai dùng hệ thống, không phân biệt vai trò."*
- **Khung chat** → Nói: *"Là giao diện người dùng thấy trên web — nơi gõ câu hỏi và nhận câu trả lời, y hệt khung chat thật đang chạy trong app."*
- **Backend API** → Nói: *"Đây là phần lõi điều phối, viết bằng Spring Boot. Nó không tự xử lý ngôn ngữ gì cả, chỉ gọi sang các thành phần khác rồi ghép kết quả lại thôi."*
- **Dịch vụ phục vụ model** → Nói: *"Là một service Python riêng, dùng FastAPI, nạp sẵn hai model đã huấn luyện và cho Backend gọi qua hai API nội bộ: một để lấy vector embedding của câu hỏi, một để phân loại ý định. Khác với Gemini là một model vừa hiểu câu hỏi vừa tự viết câu trả lời, ở đây em tách hẳn thành hai việc nhỏ hơn cho dễ kiểm soát."*
- **Ngân hàng câu trả lời mẫu** → Nói: *"Là nơi lưu sẵn các câu trả lời đã viết tay theo từng nhóm ý định, để Backend chọn ra câu phù hợp nhất — chứ không để model tự sinh văn bản mới như Gemini."*
- **PostgreSQL** → Nói: *"Lưu toàn bộ đoạn tài liệu đã chia nhỏ cùng vector embedding của nó, dạng cột JSONB bình thường, không cần cài thêm phần mở rộng gì đặc biệt."*
- **Redis** → Nói: *"Đếm số lượt mỗi người dùng được hỏi trợ lý ảo trong một ngày, để không ai chiếm hết tài nguyên xử lý."*

→ Nói chốt lại nếu cô hỏi tại sao không để model tự viết câu trả lời tự do: *"Vì tự huấn luyện một model viết văn tự nhiên tốt cần rất nhiều dữ liệu, nên em chọn hướng an toàn hơn là chọn câu trả lời mẫu có sẵn — không bao giờ bịa thông tin, dù có thể kém linh hoạt hơn một chút ạ."*

---

## Phần 4 — Luồng xử lý một câu hỏi (chỉ vào mục "Luồng xử lý một câu hỏi" trên trang)

→ Nói: *"Em đi nhanh qua 6 bước xử lý một câu hỏi. Người dùng gửi câu hỏi — hệ thống kiểm tra quota trước — rồi vừa phân loại ý định, vừa tìm đoạn tài liệu liên quan bằng cách so sánh độ tương đồng cosine — sau đó ghép câu trả lời mẫu với đoạn tài liệu tìm được — và trả kết quả về cho người dùng."*

---

## Phần 5 — Đánh đổi so với dùng LLM (phần cô hay hỏi nhất)

→ Nói: *"Cái khó nhất ở hướng này không nằm ở code, mà nằm ở việc phải tự tạo dữ liệu huấn luyện — tức là phải tự viết hàng trăm câu hỏi mẫu, gán nhãn ý định, viết câu trả lời mẫu cho từng chủ đề. Và mỗi lần tài liệu thay đổi, tụi em phải huấn luyện lại model, chứ không như bên dùng Gemini — chỉ cần chạy lại một lệnh nạp dữ liệu là xong trong vài giây."*

→ Nói thêm: *"Đổi lại, hướng tự train này không phụ thuộc mạng, không bị giới hạn số lượt gọi miễn phí, và chạy hoàn toàn nội bộ."*

---

## Kết

→ Nói: *"Dạ đây là bản thiết kế để tham khảo. Hệ thống demo hiện tại của tụi em vẫn đang dùng phương án Gemini vì triển khai nhanh và chất lượng câu trả lời tốt hơn ngay từ đầu, nhưng em muốn trình bày hướng tự huấn luyện này để cô xem mức độ tụi em đã tìm hiểu, và nếu cô thấy cần thiết thì tụi em có thể triển khai theo đúng lộ trình này ạ. Em cảm ơn cô đã lắng nghe."*

---

## Câu hỏi cô có thể hỏi thêm

- **"Model tự train có chính xác bằng Gemini không?"** → *"Dạ sẽ kém linh hoạt hơn với câu hỏi diễn đạt lạ, vì chỉ hiểu tốt trong phạm vi dữ liệu đã huấn luyện, nhưng bù lại không có rủi ro bịa thông tin như model sinh văn bản tự do ạ."*
- **"Dữ liệu huấn luyện lấy từ đâu?"** → *"Dạ chủ yếu tự viết tay dựa trên 9 file tài liệu đã có, có thể nhờ một LLM hỗ trợ sinh thêm câu hỏi mẫu ở bước chuẩn bị dữ liệu, nhưng lúc chạy thật thì không gọi LLM nữa ạ."*
- **"Làm cái này mất bao lâu?"** → *"Dạ theo lộ trình em đề xuất trong tài liệu thì khoảng 4 tuần, chủ yếu thời gian nằm ở việc chuẩn bị dữ liệu huấn luyện ạ."*
- **"Có cần đổi hạ tầng không?"** → *"Dạ cần thêm một dịch vụ Python riêng để chạy model, backend Spring Boot vẫn giữ nguyên, chỉ gọi sang dịch vụ đó thay vì gọi Gemini ạ."*
