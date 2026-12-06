-- Trợ lý IFMS: lưu lịch sử hội thoại theo người dùng (xem lại, tạo mới, xóa).
-- PIN không bao giờ được lưu ở đây: PIN chỉ nhập trên thẻ xác nhận và gửi thẳng tới endpoint nghiệp vụ.
CREATE TABLE IF NOT EXISTS chat_conversations (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users(id),
    title       VARCHAR(200) NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP    NOT NULL DEFAULT NOW(),
    created_by  BIGINT,
    updated_by  BIGINT
);
CREATE INDEX IF NOT EXISTS idx_chat_conversation_user_updated ON chat_conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
    id               BIGSERIAL PRIMARY KEY,
    conversation_id  BIGINT      NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    role             VARCHAR(20) NOT NULL,
    content          TEXT        NOT NULL,
    sources          JSONB,
    actions          JSONB,
    answer_mode      VARCHAR(20),
    created_at       TIMESTAMP   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMP   NOT NULL DEFAULT NOW(),
    created_by       BIGINT,
    updated_by       BIGINT,
    CONSTRAINT chk_chat_message_role CHECK (role IN ('USER', 'ASSISTANT'))
);
CREATE INDEX IF NOT EXISTS idx_chat_message_conversation ON chat_messages(conversation_id, id);

-- Ghi nhận kho tri thức được tạo embedding bằng bộ nào, để tự tái tạo khi đổi cấu hình.
ALTER TABLE knowledge_chunks ADD COLUMN IF NOT EXISTS embedding_provider VARCHAR(30);
