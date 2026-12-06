// =============================================================
// Chatbot API — khớp với ChatbotController (/api/v1/chatbot)
// =============================================================

import { api } from "@/lib/api-client";
import type { ChatbotAskResponse, ChatTurn } from "@/types";

/** POST /api/v1/chatbot/ask — hỏi trợ lý ảo, kèm vài lượt hội thoại gần nhất để giữ ngữ cảnh */
export async function askChatbot(message: string, history: ChatTurn[]) {
  return api.post<ChatbotAskResponse>("/api/v1/chatbot/ask", { message, history });
}
