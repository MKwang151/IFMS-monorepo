// =============================================================
// Trợ lý IFMS API — khớp với ChatbotController (/api/v1/chatbot)
// =============================================================

import { api } from "@/lib/api-client";
import type {
  ChatConversation,
  ChatConversationDetail,
  ChatReplyResponse,
  ChatSuggestions,
  PaginatedResponse,
} from "@/types";

/** POST /api/v1/chatbot/messages — conversationId = null để bắt đầu hội thoại mới */
export async function sendChatMessage(message: string, conversationId: number | null) {
  return api.post<ChatReplyResponse>("/api/v1/chatbot/messages", { message, conversationId });
}

/** GET /api/v1/chatbot/conversations — mới nhất trước (trang bắt đầu từ 1) */
export async function getChatConversations(page = 1, size = 20) {
  return api.get<PaginatedResponse<ChatConversation>>(`/api/v1/chatbot/conversations?page=${page}&size=${size}`);
}

export async function getChatConversation(id: number) {
  return api.get<ChatConversationDetail>(`/api/v1/chatbot/conversations/${id}`);
}

export async function deleteChatConversation(id: number) {
  return api.delete<null>(`/api/v1/chatbot/conversations/${id}`);
}

export async function getChatSuggestions() {
  return api.get<ChatSuggestions>("/api/v1/chatbot/suggestions");
}

/**
 * Thẻ hành động gọi thẳng endpoint nghiệp vụ có sẵn (duyệt / từ chối / giải ngân). PIN đi thẳng
 * từ ô nhập trong thẻ tới endpoint này — không bao giờ qua khung chat hay trợ lý.
 */
export async function runChatAction(endpoint: string, body: Record<string, unknown>) {
  if (!/^\/api\/v1\/(team-leader|manager|cfo)\/approvals\/\d+\/(approve|reject)$|^\/api\/v1\/accountant\/disbursements\/\d+\/(disburse|pay|reject)$/.test(endpoint)) {
    throw new Error("Thao tác không hợp lệ");
  }
  return api.post<unknown>(endpoint, body);
}
