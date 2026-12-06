"use client";

import { formatCurrency } from "@/lib/format";
import { receiptWarningLabel, SEVERE_RECEIPT_WARNINGS } from "@/lib/receipt-warnings";
import type { ReceiptCheckResponse } from "@/types";

/**
 * Kết quả IFMS AI kiểm tra chứng từ của một request: thông tin đọc được và các cảnh báo đã lưu
 * (lệch số tiền, hoá đơn cũ, trùng hoá đơn, ảnh mờ, không phải hoá đơn...). Chỉ mang tính tham khảo —
 * người duyệt / kế toán vẫn tự quyết định.
 */
export function ReceiptChecksPanel({ checks }: { checks?: ReceiptCheckResponse[] | null }) {
  if (!checks || checks.length === 0) return null;
  const total = checks.reduce((n, c) => n + c.warnings.length, 0);
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="receipt-checks">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-slate-800">✨ IFMS AI kiểm tra chứng từ</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            total > 0 ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
          }`}
        >
          {total > 0 ? `${total} cảnh báo` : "Không có cảnh báo"}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">Thông tin tham khảo do IFMS AI đọc từ chứng từ — vui lòng đối chiếu trước khi quyết định.</p>
      <ul className="mt-3 space-y-3">
        {checks.map((c) => (
          <li key={c.extractionId} className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-700">{c.fileName ?? "Chứng từ"}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-slate-600">
              {c.totalAmount != null && (<><dt>Tổng tiền</dt><dd className="font-semibold">{formatCurrency(c.totalAmount)}</dd></>)}
              {c.vatAmount != null && (<><dt>VAT</dt><dd>{formatCurrency(c.vatAmount)}</dd></>)}
              {c.invoiceDate && (<><dt>Ngày hoá đơn</dt><dd>{c.invoiceDate.split("-").reverse().join("/")}</dd></>)}
              {c.vendorName && (<><dt>Người bán</dt><dd>{c.vendorName}</dd></>)}
              {c.vendorTaxCode && (<><dt>MST</dt><dd>{c.vendorTaxCode}</dd></>)}
              {c.invoiceNumber && (<><dt>Số hoá đơn</dt><dd>{c.invoiceNumber}</dd></>)}
            </dl>
            {c.warnings.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {c.warnings.map((w) => (
                  <li
                    key={w}
                    data-testid="receipt-warning"
                    data-code={w}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                      SEVERE_RECEIPT_WARNINGS.has(w) ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-700 ring-amber-200"
                    }`}
                  >
                    ⚠ {receiptWarningLabel(w)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
