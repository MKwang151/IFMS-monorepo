// =============================================================
// Chatbot types - khớp với backend ChatbotController (/api/v1/chatbot)
// =============================================================

export interface ChatTurn {
  role: "USER" | "ASSISTANT";
  text: string;
}

/** Deliberately minimal — no provider/model field is ever sent by the backend. */
export interface ChatbotAskResponse {
  reply: string;
}
