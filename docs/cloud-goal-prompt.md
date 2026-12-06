/goal Thực hiện ĐẦY ĐỦ đặc tả trong backend/docs/goal-ai-audit.md của monorepo này (nhánh feat/ai-complete-audit). Đọc toàn bộ file đó trước, không hỏi lại các quyết định đã chốt. Cấu trúc: backend/ (Spring Boot), frontend/ (Next.js), mockbank/ (chỉ sửa khi nó làm hỏng luồng IFMS). Quy ước code của backend nằm ở backend/.claude/CLAUDE.md.

ĐIỀU CHỈNH VÌ CHẠY TRÊN CLOUD (ưu tiên hơn đặc tả khi mâu thuẫn):
- Bỏ qua mọi đường dẫn ổ D: và quy tắc lưu trên ổ D. File mẫu hóa đơn ở backend/receipt_img/.
- Git: chỉ làm trên nhánh feat/ai-complete-audit của monorepo; commit nhỏ, push lên origin sau mỗi phần việc xong (máy cloud có thể bị thu hồi khi idle). Không push vào main, không merge, không xóa nhánh, không cần tạo PR.
- Hạ tầng: mỗi phiên tự khởi động postgresql, redis-server, rabbitmq-server. Tạo role IFMSadmin/IFMS và DB IFMSdb nếu chưa có. Biến môi trường đã có trong environment; nếu app cần file backend/.env hoặc frontend/.env.local thì tạo từ biến môi trường, KHÔNG commit, KHÔNG in giá trị bí mật.
- DB trên cloud là DB mới: không cần pg_dump. Dữ liệu seed phải đến từ migration/seeder trong repo.
- Chạy mockbank :8081, backend :8080, frontend ở nền; chờ bằng vòng lặp kiểm tra cổng/health, không chặn lệnh quá 10 phút.
- Playwright dùng Chrome có sẵn ($CHROME_PATH), không tải browser mới.
- Cập nhật backend/docs/goal-progress.md liên tục và commit cùng.
- Dùng AI_PROVIDER=mock, CHATBOT_PROVIDER=mock khi phát triển; chỉ đặt gemini ở lượt nghiệm thu cuối. Gặp 429 liên tục thì dừng gọi và ghi vào báo cáo.

Chỉ hoàn tất khi đạt đủ 7 tiêu chí ở mục "XONG KHI" của đặc tả, mọi commit đã push lên nhánh feat/ai-complete-audit, và đã in trong chat bảng bằng chứng cho từng tiêu chí (lệnh đã chạy, kết quả, hash commit), viết bằng tiếng Việt.
