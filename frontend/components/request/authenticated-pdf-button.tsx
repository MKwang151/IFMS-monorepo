"use client";

import { useEffect, useId, useRef, useState } from "react";
import { fetchWithAuth } from "@/lib/api-client";

type Props = {
  fileId: number;
  fileName?: string;
  label?: string;
  className?: string;
};

export function AuthenticatedPdfButton({
  fileId,
  fileName = `Chung-tu-${fileId}.pdf`,
  label = "Xem PDF",
  className = "text-sm font-medium text-blue-700 hover:underline",
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const titleId = useId();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function load() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setUrl(null);
    try {
      const response = await fetchWithAuth(`/api/v1/uploads/documents/${fileId}/content`, {
        signal: controller.signal,
      });
      if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "application/pdf") {
        throw new Error("PDF unavailable");
      }
      const pdf = await response.blob();
      if (!controller.signal.aborted) setUrl(URL.createObjectURL(pdf));
    } catch {
      if (!controller.signal.aborted) setError("Không thể mở PDF. Vui lòng thử lại.");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => {
        dialog.current?.showModal();
        void load();
      }}>{label}</button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => { request.current?.abort(); setUrl(null); setError(""); }}
        className="fixed m-auto w-[calc(100%-2rem)] max-w-5xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl backdrop:bg-slate-950/70"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p id={titleId} className="min-w-0 break-all text-sm font-semibold">{fileName}</p>
          <div className="flex items-center gap-3">
            {url && <a href={url} download={fileName} className="text-sm font-medium text-blue-700 hover:underline">Tải xuống</a>}
            <button type="button" className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm hover:bg-slate-200" onClick={() => dialog.current?.close()}>Đóng</button>
          </div>
        </div>
        {url ? (
          <iframe src={url} title={fileName} className="h-[72vh] w-full rounded-lg border border-slate-200" />
        ) : error ? (
          <div className="space-y-3 py-4">
            <p role="alert" className="text-sm text-rose-700">{error}</p>
            <button type="button" className="text-sm font-semibold text-blue-700 hover:underline" onClick={() => void load()}>Thử lại</button>
          </div>
        ) : <p role="status" className="py-4 text-sm text-slate-600">Đang tải PDF…</p>}
      </dialog>
    </>
  );
}
