"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { runChatAction } from "@/lib/api/chatbot";
import { ApiError } from "@/lib/api-client";
import type { ChatAction } from "@/types";

const money = (v: number | null) => (v == null ? "" : new Intl.NumberFormat("vi-VN").format(v) + " ₫");

/**
 * Thẻ hành động do trợ lý đề xuất. Trợ lý không thực thi gì: chỉ khi người dùng bấm xác nhận, thẻ
 * mới gọi endpoint nghiệp vụ có sẵn (endpoint vẫn kiểm tra quyền, tách biệt nhiệm vụ và PIN).
 * PIN chỉ nằm trong state của thẻ, gửi thẳng tới endpoint rồi xóa ngay — không vào khung chat.
 */
export function ChatActionCard({ action }: { action: ChatAction }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  if (action.type === "NAVIGATE" || action.type === "DRAFT_REQUEST") {
    return (
      <button
        type="button"
        onClick={() => action.route && router.push(action.route)}
        className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-xs font-medium text-indigo-700 hover:bg-indigo-100"
        data-testid="chat-action"
      >
        {action.type === "DRAFT_REQUEST" ? "📝 " : "➜ "}
        {action.label}
        {action.summary && <span className="mt-0.5 block font-normal text-indigo-500">{action.summary}</span>}
      </button>
    );
  }

  const tone =
    action.type === "REJECT"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : action.type === "DISBURSE"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-sky-200 bg-sky-50 text-sky-700";

  const confirm = async () => {
    if (!action.endpoint) return;
    if (action.requiresReason && reason.trim().length < 10) {
      setResult({ ok: false, text: "Lý do từ chối cần ít nhất 10 ký tự." });
      return;
    }
    if (action.requiresPin && !/^\d{4,6}$/.test(pin)) {
      setResult({ ok: false, text: "Vui lòng nhập mã PIN giao dịch." });
      return;
    }
    const body: Record<string, unknown> =
      action.type === "REJECT"
        ? { reason: reason.trim() }
        : action.type === "DISBURSE"
          ? { pin, note: "Xác nhận qua Trợ lý IFMS" }
          : { comment: "Duyệt qua Trợ lý IFMS" };
    setBusy(true);
    setPin("");
    try {
      await runChatAction(action.endpoint, body);
      setResult({ ok: true, text: "Đã thực hiện thành công." });
      setOpen(false);
    } catch (err) {
      setResult({ ok: false, text: err instanceof ApiError ? err.apiMessage : "Không thực hiện được, vui lòng thử lại." });
    } finally {
      setBusy(false);
    }
  };

  const done = result?.ok === true;
  return (
    <div className={`rounded-xl border px-3 py-2 text-xs ${tone}`} data-testid="chat-action">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{action.label}</p>
          {(action.summary || action.amount != null) && (
            <p className="opacity-80">{action.summary ?? money(action.amount)}</p>
          )}
        </div>
        {!done && !open && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setResult(null);
            }}
            className="shrink-0 rounded-lg bg-white px-2 py-1 font-semibold shadow-sm hover:bg-white/70"
          >
            {action.type === "REJECT" ? "Từ chối…" : action.type === "DISBURSE" ? "Giải ngân…" : "Duyệt…"}
          </button>
        )}
      </div>
      {open && !done && (
        <div className="mt-2 space-y-2">
          {action.requiresReason && (
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Lý do từ chối (ít nhất 10 ký tự)"
              rows={2}
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 focus:outline-none"
            />
          )}
          {action.requiresPin && (
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              placeholder="Mã PIN giao dịch"
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 tracking-widest text-slate-700 focus:outline-none"
              data-testid="chat-action-pin"
            />
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setOpen(false); setPin(""); }} className="rounded-lg px-2 py-1 hover:bg-white/60">
              Hủy
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void confirm()}
              className="rounded-lg bg-white px-2 py-1 font-semibold shadow-sm hover:bg-white/70 disabled:opacity-50"
            >
              {busy ? "Đang xử lý…" : "Xác nhận"}
            </button>
          </div>
        </div>
      )}
      {result && <p className={`mt-1 ${result.ok ? "text-emerald-700" : "text-rose-700"}`}>{result.text}</p>}
    </div>
  );
}
