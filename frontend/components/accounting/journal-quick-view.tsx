"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { formatExactCurrency } from "@/lib/format";
import { getLedgerJournalSource, withLedgerReturnTo } from "@/lib/ledger-navigation";
import { rememberListAnchor } from "@/lib/use-list-return-focus";
import type { AccountingJournalDetail, AccountingJournalItem } from "@/types";

export const journalQuickViewId = "journal-quick-view";
const linkClass = "inline-flex min-h-9 items-center rounded-md px-1 font-semibold text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";

export function JournalQuickView({ journal, listPath, onClose }: {
  journal: AccountingJournalItem;
  listPath: string;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const returnAnchor = `journal-${journal.id}`;
  const returnTo = `${listPath}#${returnAnchor}`;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [journal.id]);

  return <section
    id={journalQuickViewId}
    aria-labelledby="journal-quick-view-heading"
    className="sticky top-24 hidden self-start overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm xl:block"
    onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    }}
  >
    <div className="flex items-start justify-between gap-2 border-b border-blue-100 bg-blue-50 px-4 py-3">
      <div className="min-w-0">
        <h2 ref={heading} id="journal-quick-view-heading" tabIndex={-1} className="rounded-sm text-sm font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
          Xem nhanh bút toán <span className="mt-1 block break-words font-mono text-xs text-blue-800">{journal.journalCode}</span>
        </h2>
        <p className="mt-1 text-xs text-slate-600">{journal.postingDate} · Kỳ {journal.postingPeriod}</p>
      </div>
      <button type="button" aria-label="Đóng xem nhanh" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-md text-slate-700 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <div className="max-h-[calc(100vh-16rem)] overflow-y-auto">
      <QuickDetail key={`${journal.id}:${attempt}`} journalId={journal.id} returnTo={returnTo} onRetry={() => {
        heading.current?.focus({ preventScroll: true });
        setAttempt(value => value + 1);
      }} />
    </div>
    <div className="border-t border-slate-200 px-4 py-2">
      <Link href={withLedgerReturnTo(`/accountant/ledger/journals/${journal.id}`, returnTo)} onNavigate={() => rememberListAnchor(returnAnchor)} className={linkClass}>Mở chi tiết bút toán <span aria-hidden="true" className="ml-1">→</span></Link>
    </div>
  </section>;
}

function QuickDetail({ journalId, returnTo, onRetry }: { journalId: number; returnTo: string; onRetry: () => void }) {
  const [result, setResult] = useState<{ journal: AccountingJournalDetail } | { error: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get<AccountingJournalDetail>(`/api/v1/accountant/ledger/journals/${journalId}`, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setResult(data ? { journal: data } : { error: "Không tìm thấy bút toán." });
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        const error = reason instanceof ApiError
          ? reason.status === 404 ? "Không tìm thấy bút toán." : reason.apiMessage
          : "Không tải được dữ liệu xem nhanh.";
        setResult({ error });
      });
    return () => controller.abort();
  }, [journalId]);

  if (!result) return <p role="status" className="p-4 text-sm text-slate-600">Đang tải dữ liệu xem nhanh…</p>;
  if ("error" in result) return <div className="p-4 text-sm text-rose-800">
    <p role="alert">{result.error}</p>
    <button type="button" onClick={onRetry} className="mt-2 min-h-9 rounded-md border border-rose-200 px-3 font-semibold hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2">Thử lại xem nhanh</button>
  </div>;

  const { journal } = result;
  const source = getLedgerJournalSource(journal);
  const sourceLinks = [
    journal.requestId && { path: `/accountant/ledger/sources/requests/${journal.requestId}`, text: `Yêu cầu nguồn #${journal.requestId}` },
    source.payslipId && { path: `/accountant/payslips/${source.payslipId}`, text: `Phiếu lương nguồn #${source.payslipId}` },
    journal.walletTransactionId && { path: `/accountant/ledger/${journal.walletTransactionId}`, text: `Giao dịch ví #${journal.walletTransactionId}` },
    journal.originalJournalId && { path: `/accountant/ledger/journals/${journal.originalJournalId}`, text: "Bút toán gốc" },
  ];

  return <div>
    <dl className="grid grid-cols-2 gap-3 border-b border-slate-200 px-4 py-3">
      <div><dt className="text-xs text-slate-600">Tổng Nợ</dt><dd className="mt-1 break-words text-sm font-bold tabular-nums text-emerald-800">{formatExactCurrency(journal.totalDebit)}</dd></div>
      <div><dt className="text-xs text-slate-600">Tổng Có</dt><dd className="mt-1 break-words text-sm font-bold tabular-nums text-blue-800">{formatExactCurrency(journal.totalCredit)}</dd></div>
    </dl>
    {journal.lines.length > 0 ? <table aria-label="Tài khoản và phát sinh" className="w-full table-fixed border-separate border-spacing-0 text-xs">
      <thead className="bg-slate-50 text-slate-700">
        <tr><th scope="col" className="w-[40%] py-2 pl-4 text-left">Tài khoản</th><th scope="col" className="px-1 py-2 text-right">Nợ</th><th scope="col" className="py-2 pr-4 text-right">Có</th></tr>
      </thead>
      <tbody>
        {journal.lines.map(line => <tr key={line.id} className="[&>*]:border-b [&>*]:border-slate-100">
          <th scope="row" className="py-2 pl-4 pr-1 text-left font-semibold text-slate-900"><span className="block font-mono text-slate-600">{line.accountCode}</span><span className="block break-words">{line.accountName}</span></th>
          <td className="break-words px-1 py-2 text-right tabular-nums text-emerald-800">{line.debitAmount === 0 ? "—" : formatExactCurrency(line.debitAmount)}</td>
          <td className="break-words py-2 pr-4 text-right tabular-nums text-blue-800">{line.creditAmount === 0 ? "—" : formatExactCurrency(line.creditAmount)}</td>
        </tr>)}
      </tbody>
    </table> : <p className="border-b border-slate-100 px-4 py-3 text-sm text-slate-600">Chưa có thông tin tài khoản.</p>}
    <div className="px-4 py-3">
      <p className="text-xs font-semibold text-slate-600">Chứng từ nguồn</p>
      <p className="mt-1 break-words text-sm text-slate-900">{source.label}</p>
      {sourceLinks.some(Boolean) && <ul className="mt-1 text-sm">
        {sourceLinks.map(link => link && <li key={link.path}><Link href={withLedgerReturnTo(link.path, returnTo)} onNavigate={() => rememberListAnchor(`journal-${journal.id}`)} className={linkClass}>{link.text} <span aria-hidden="true" className="ml-1">→</span></Link></li>)}
      </ul>}
    </div>
  </div>;
}
