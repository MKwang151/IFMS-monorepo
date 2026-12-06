// =============================================================
// Trợ lý IFMS — khớp với ChatbotController (/api/v1/chatbot)
// Không có trường nào về engine/nhà cung cấp — backend không bao giờ gửi.
// =============================================================

export type ChatRole = "USER" | "ASSISTANT";

/** AI = trợ lý trả lời; RULE = trả lời dữ liệu đơn giản khi trợ lý bận; FIXED = câu trả lời cố định */
export type ChatAnswerMode = "AI" | "RULE" | "FIXED";

export type ChatActionType = "DRAFT_REQUEST" | "APPROVE" | "REJECT" | "DISBURSE" | "NAVIGATE";

export interface ChatSource {
  index: number;
  document: string;
  heading: string | null;
}

/** Thẻ hành động: trợ lý chỉ đề xuất, người dùng tự xác nhận — FE gọi thẳng endpoint nghiệp vụ */
export interface ChatAction {
  type: ChatActionType;
  label: string;
  summary: string | null;
  requestId: number | null;
  requestCode: string | null;
  amount: number | null;
  route: string | null;
  endpoint: string | null;
  requiresPin: boolean;
  requiresReason: boolean;
  draft: Record<string, unknown> | null;
}

export interface ChatMessage {
  id: number;
  role: ChatRole;
  content: string;
  sources: ChatSource[];
  actions: ChatAction[];
  answerMode: ChatAnswerMode | null;
  createdAt: string;
}

export interface ChatReplyResponse {
  conversationId: number;
  conversationTitle: string;
  reply: ChatMessage;
}

export interface ChatConversation {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatConversationDetail {
  id: number;
  title: string;
  messages: ChatMessage[];
}

export interface ChatSuggestions {
  suggestions: string[];
  maxCallsPerDay: number;
  remainingToday: number;
}
