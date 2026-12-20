"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteChatConversation,
  getChatConversation,
  getChatConversations,
  getChatSuggestions,
  sendChatMessage,
} from "@/lib/api/chatbot";
import { ApiError } from "@/lib/api-client";
import type { ChatConversation, ChatMessage, ChatSuggestions } from "@/types";
import { ChatMarkdown } from "./chat-markdown";
import { ChatActionCard } from "./chat-action-card";

const BUSY = "Trợ lý đang bận, vui lòng thử lại sau";
const GREETING =
  "Xin chào! Mình là **Trợ lý IFMS**. Mình có thể giải thích quy trình của hệ thống hoặc tra cứu dữ liệu của chính bạn (ví, request, tạm ứng, phiếu lương, hàng chờ duyệt…).";

let tempId = -1;
const localMessage = (role: ChatMessage["role"], content: string): ChatMessage => ({
  id: tempId--,
  role,
  content,
  sources: [],
  actions: [],
  answerMode: null,
  createdAt: new Date().toISOString(),
});

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [suggestions, setSuggestions] = useState<ChatSuggestions | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await getChatConversations(1, 30);
      setConversations(res.data.items);
    } catch {
      setConversations([]);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    try {
      const res = await getChatSuggestions();
      setSuggestions(res.data);
    } catch {
      setSuggestions(null);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      void loadSuggestions();
      void loadConversations();
    });
  }, [open, loadSuggestions, loadConversations]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, sending]);

  // Ô nhập tự cao theo nội dung; chỉ hiện thanh cuộn khi vượt chiều cao tối đa
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = 96;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [input, open]);

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    setMessages((prev) => [...prev, localMessage("USER", message)]);
    setInput("");
    setSending(true);
    try {
      const res = await sendChatMessage(message, conversationId);
      setConversationId(res.data.conversationId);
      setMessages((prev) => [...prev, res.data.reply]);
      void loadConversations();
      void loadSuggestions();
    } catch (err) {
      const msg = err instanceof ApiError && err.apiMessage ? err.apiMessage : BUSY;
      setMessages((prev) => [...prev, localMessage("ASSISTANT", msg)]);
    } finally {
      setSending(false);
    }
  };

  const openConversation = async (id: number) => {
    try {
      const res = await getChatConversation(id);
      setConversationId(res.data.id);
      setMessages(res.data.messages);
      setShowHistory(false);
    } catch (err) {
      setMessages([localMessage("ASSISTANT", err instanceof ApiError ? err.apiMessage : BUSY)]);
    }
  };

  const removeConversation = async (id: number) => {
    try {
      await deleteChatConversation(id);
      if (id === conversationId) newConversation();
      void loadConversations();
    } catch {
      /* giữ nguyên danh sách nếu xóa lỗi */
    }
  };

  const newConversation = () => {
    setConversationId(null);
    setMessages([]);
    setShowHistory(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3" data-testid="chat-widget">
      {open && (
        <div className="flex h-[36rem] w-[22rem] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl sm:w-[26rem]">
          <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-3 text-white">
            <div>
              <p className="text-sm font-bold">Trợ lý IFMS</p>
              <p className="text-xs text-indigo-100">
                Hỏi đáp quy trình &amp; dữ liệu của bạn
              </p>
            </div>
            <div className="flex items-center gap-1">
              <HeaderButton label="Lịch sử hội thoại" onClick={() => setShowHistory((v) => !v)}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </HeaderButton>
              <HeaderButton label="Hội thoại mới" onClick={newConversation}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </HeaderButton>
              <HeaderButton label="Đóng" onClick={() => setOpen(false)}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </HeaderButton>
            </div>
          </div>

          {showHistory ? (
            <div className="flex-1 overflow-y-auto bg-slate-50 p-3" data-testid="chat-history">
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Hội thoại gần đây</p>
              {conversations.length === 0 && <p className="text-sm text-slate-500">Chưa có hội thoại nào.</p>}
              <ul className="space-y-1">
                {conversations.map((c) => (
                  <li key={c.id} className="group flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-sm">
                    <button type="button" className="flex-1 truncate text-left text-slate-700" onClick={() => void openConversation(c.id)}>
                      {c.title}
                      <span className="block text-xs text-slate-400">{new Date(c.updatedAt).toLocaleString("vi-VN")}</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Xóa hội thoại"
                      onClick={() => void removeConversation(c.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M9 7V4h6v3M4 7h16" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-3 py-4" data-testid="chat-messages">
              <Bubble role="ASSISTANT">
                <ChatMarkdown text={GREETING} />
              </Bubble>
              {messages.length === 0 && suggestions && (
                <div className="flex flex-wrap gap-2" data-testid="chat-suggestions">
                  {suggestions.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send(s)}
                      className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs text-indigo-700 hover:bg-indigo-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {messages.map((m) => (
                <div key={m.id} className="space-y-2" data-testid="chat-message" data-role={m.role}>
                  <Bubble role={m.role}>
                    {m.role === "USER" ? m.content : <ChatMarkdown text={m.content} />}
                    {m.sources.length > 0 && (
                      <div className="mt-2 border-t border-slate-100 pt-1 text-[11px] text-slate-500" data-testid="chat-sources">
                        <span className="font-semibold">Nguồn:</span>
                        {m.sources.map((s) => (
                          <span key={s.index} className="block">
                            [{s.index}] {s.document}
                            {s.heading ? ` — ${s.heading}` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </Bubble>
                  {m.actions.length > 0 && (
                    <div className="ml-1 max-w-[90%] space-y-1.5">
                      {m.actions.map((a, k) => (
                        <ChatActionCard key={`${m.id}-${k}`} action={a} />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {sending && (
                <div className="flex justify-start" data-testid="chat-typing">
                  <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3 py-2">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                    <span className="ml-1 text-xs text-slate-400">Trợ lý đang trả lời…</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Hỏi Trợ lý IFMS… (không nhập PIN/mật khẩu ở đây)"
              rows={1}
              maxLength={2000}
              disabled={sending}
              className="max-h-24 flex-1 resize-none overflow-y-hidden rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-slate-50"
              data-testid="chat-input"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !input.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300"
              aria-label="Gửi"
              data-testid="chat-send"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14m0 0l-6-6m6 6l-6 6" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xl transition-transform hover:scale-105"
        aria-label="Mở Trợ lý IFMS"
        data-testid="chat-toggle"
      >
        {open ? (
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
        )}
      </button>
    </div>
  );
}

function Bubble({ role, children }: { role: ChatMessage["role"]; children: React.ReactNode }) {
  return (
    <div className={`flex ${role === "USER" ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
          role === "USER" ? "whitespace-pre-wrap bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-700"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="rounded-full p-1 text-white/80 hover:bg-white/10 hover:text-white">
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        {children}
      </svg>
    </button>
  );
}
