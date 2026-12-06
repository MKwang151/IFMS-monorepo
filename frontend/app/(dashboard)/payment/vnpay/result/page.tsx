"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";

interface VnpayReturnResult {
  success: boolean;
  message?: string;
  orderCode?: string;
  transactionRef?: string;
  responseCode?: string;
  amount?: number;
}

type ViewState =
  | { kind: "loading" }
  | { kind: "done"; result: VnpayReturnResult }
  | { kind: "error"; message: string };

/**
 * VNPay redirects the browser here after payment (app.vnpay.return-url).
 * The page only verifies the signed return parameters and shows the outcome — the wallet is
 * credited by the server-to-server IPN, never by this redirect.
 */
function VnpayResultContent() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const [state, setState] = useState<ViewState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    if (!query.includes("vnp_")) {
      queueMicrotask(() => { if (active) setState({ kind: "error", message: "Không có thông tin giao dịch VNPay trên đường dẫn." }); });
      return () => { active = false; };
    }
    api.get<VnpayReturnResult>(`/api/v1/payments/vnpay/return?${query}`)
      .then((res) => { if (active) setState({ kind: "done", result: res.data }); })
      .catch((err) => {
        if (active) setState({ kind: "error", message: err instanceof ApiError ? err.apiMessage : "Không xác minh được kết quả thanh toán." });
      });
    return () => { active = false; };
  }, [query]);

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 pb-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        {state.kind === "loading" && <p className="text-sm text-slate-500">Đang xác minh kết quả thanh toán…</p>}
        {state.kind === "error" && (
          <>
            <h1 className="text-xl font-bold text-rose-700">Không xác minh được giao dịch</h1>
            <p className="mt-2 text-sm text-slate-600">{state.message}</p>
          </>
        )}
        {state.kind === "done" && (
          <>
            <h1 className={`text-xl font-bold ${state.result.success ? "text-emerald-700" : "text-rose-700"}`}>
              {state.result.success ? "Thanh toán thành công" : "Thanh toán không thành công"}
            </h1>
            {state.result.amount != null && (
              <p className="mt-3 text-2xl font-semibold text-slate-800">{formatCurrency(state.result.amount)}</p>
            )}
            <p className="mt-2 text-sm text-slate-500">
              Mã nạp tiền: <span className="font-mono">{state.result.orderCode || state.result.transactionRef || "—"}</span>
            </p>
            <p className="mt-4 text-sm text-slate-600">
              {state.result.success
                ? "Số dư ví được cập nhật ngay khi hệ thống nhận xác nhận từ VNPay. Bạn có thể theo dõi trạng thái trong lịch sử nạp tiền."
                : "Giao dịch đã bị hủy hoặc thất bại, ví của bạn không bị trừ tiền."}
            </p>
          </>
        )}
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/wallet/deposit/my" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Lịch sử nạp tiền</Link>
          <Link href="/wallet" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Về ví của tôi</Link>
        </div>
      </div>
    </div>
  );
}

export default function VnpayResultPage() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-sm text-slate-500">Đang tải…</p>}>
      <VnpayResultContent />
    </Suspense>
  );
}
