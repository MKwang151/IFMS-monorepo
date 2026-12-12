"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { JournalActions } from "@/components/accounting/journal-actions";
import { ApiError, api } from "@/lib/api-client";
import { formatExactCurrency as formatExactCurrency, formatDate, formatDateTime } from "@/lib/format";
import { ledgerReturnLabel, safeLedgerReturnTo, withLedgerReturnTo } from "@/lib/ledger-navigation";
import { AccountingJournalDetail, AccountingJournalEvent } from "@/types";

const labels: Record<AccountingJournalEvent, string> = {
  ADVANCE_DISBURSED: "Giải ngân tạm ứng",
  EXPENSE_VERIFIED: "Xác nhận chứng từ hoàn chi",
  EXPENSE_PAID: "Thanh toán hoàn chi",
  REIMBURSE_SETTLED: "Quyết toán tạm ứng",
  ADVANCE_RETURNED: "Hoàn tiền tạm ứng",
  PAYROLL_SETTLEMENT: "Trả lương và khấu trừ tạm ứng",
  SYSTEM_TOPUP: "Nạp quỹ công ty",
  DEPARTMENT_ALLOCATION: "Cấp ngân sách phòng ban",
  PROJECT_ALLOCATION: "Cấp vốn dự án",
  REVERSAL: "Đảo nghiệp vụ đã ghi",
  OPENING_BALANCE: "Mở sổ có chứng từ",
};

type PayrollEvidence = { advanceBalanceId: number; requestCode?: string; amount: number; evidenceRef?: string };

function payrollEvidence(snapshot: string | null): PayrollEvidence[] {
  if (!snapshot) return [];
  try {
    const decoded = JSON.parse(snapshot);
    if (!Array.isArray(decoded?.payrollAllocations)) return [];
    return decoded.payrollAllocations.flatMap((entry: unknown) => {
      if (!entry || typeof entry !== "object") return [];
      const { advanceBalanceId, requestCode, amount, evidenceRef } = entry as Partial<PayrollEvidence>;
      if (typeof advanceBalanceId !== "number" || typeof amount !== "number" || !Number.isFinite(amount)) return [];
      return [{ advanceBalanceId, amount, requestCode: typeof requestCode === "string" ? requestCode : undefined,
        evidenceRef: typeof evidenceRef === "string" ? evidenceRef : undefined }];
    });
  } catch {
    return [];
  }
}

export default function AccountantJournalDetailPage() {
  return <Suspense fallback={<JournalLoading />}><JournalRoute /></Suspense>;
}

function JournalRoute() {
  const { journalId } = useParams<{ journalId: string }>();
  const searchParams = useSearchParams();
  const returnTo = safeLedgerReturnTo(searchParams.get("returnTo"), "/accountant/ledger?tab=journal&page=1");
  const [attempt, setAttempt] = useState(0);
  return <JournalDetail key={`${journalId}:${attempt}`} journalId={journalId} returnTo={returnTo} onRetry={() => setAttempt(value => value + 1)} />;
}

function JournalLoading() {
  return <div className="mx-auto w-full max-w-6xl space-y-4"><div className="h-32 animate-pulse rounded-3xl bg-blue-100" /><div className="h-52 animate-pulse rounded-2xl bg-white" /><div className="h-64 animate-pulse rounded-2xl bg-white" /></div>;
}

function JournalDetail({ journalId, returnTo, onRetry }: { journalId: string; returnTo: string; onRetry: () => void }) {
  const [result, setResult] = useState<{ journal: AccountingJournalDetail | null } | { error: string } | null>(null);

  useEffect(() => {
    let active = true;
    api.get<AccountingJournalDetail>(`/api/v1/accountant/ledger/journals/${journalId}`)
      .then(({ data }) => { if (active) setResult({ journal: data }); })
      .catch((reason) => {
        if (!active) return;
        const error = reason instanceof ApiError
          ? reason.status === 404 ? "Không tìm thấy bút toán." : reason.apiMessage
          : "Không tải được chi tiết bút toán.";
        setResult({ error });
      });
    return () => { active = false; };
  }, [journalId]);

  if (!result) return <JournalLoading />;
  if ("error" in result) return <div role="alert" className="mx-auto w-full max-w-6xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-sm text-rose-800">{result.error}<button type="button" className="ml-4 font-semibold underline" onClick={onRetry}>Thử lại</button><Link href={returnTo} className="ml-4 font-semibold underline">Về danh sách</Link></div>;
  const { journal } = result;
  if (!journal) return <div className="mx-auto w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-8 text-center"><p>Không tìm thấy bút toán.</p><Link href={returnTo} className="mt-3 inline-block font-semibold text-blue-700">Về danh sách</Link></div>;

  const allocations = journal.eventType === "PAYROLL_SETTLEMENT" ? payrollEvidence(journal.sourceSnapshot) : [];
  const currentDetail = withLedgerReturnTo(`/accountant/ledger/journals/${journal.id}`, returnTo);
  const sourceType = journal.sourceType?.trim();
  const recordedSourceId = journal.sourceId?.trim();
  const relatedSourceIds: Record<string, number | null | undefined> = {
    REQUEST: journal.requestId,
    TRANSACTION: journal.walletTransactionId,
    JOURNAL_REVERSAL: journal.originalJournalId,
  };
  const relatedSourceId = sourceType ? relatedSourceIds[sourceType] : null;
  const sourceId = recordedSourceId && !/^(undefined|null)$/i.test(recordedSourceId)
    ? recordedSourceId : relatedSourceId ? String(relatedSourceId) : "";
  const sourceLabel = [sourceType, sourceId || "Chưa có mã nguồn"].filter(Boolean).join(" · ");
  const payslipId = sourceType === "PAYSLIP" && /^\d+$/.test(sourceId) ? sourceId : null;
  const hasRelatedLinks = Boolean(journal.requestId || payslipId || journal.walletTransactionId || journal.advanceBalanceId || journal.originalJournalId || journal.reversalJournalId);

  return <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
    <nav aria-label="Đường dẫn sổ cái" className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 text-slate-500"><Link href={returnTo} className="font-semibold text-blue-700 hover:underline">{ledgerReturnLabel(returnTo)}</Link><span>/</span><span className="font-mono text-slate-700">{journal.journalCode}</span></div>
      <Link href={returnTo} className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">← Quay lại màn hình trước</Link>
    </nav>

    <header className="overflow-hidden rounded-3xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 p-6 text-white shadow-lg sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-100">Sổ cái kế toán · chi tiết bút toán</p>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="font-mono text-2xl font-bold sm:text-3xl">{journal.journalCode}</h1><p className="mt-2 text-sm text-blue-100">{labels[journal.eventType]}</p></div>
        <span className={`rounded-full border px-3 py-1.5 text-xs font-bold ${journal.balanced ? "border-emerald-200/50 bg-emerald-300/20 text-emerald-50" : "border-rose-200/50 bg-rose-300/20 text-rose-50"}`}>{journal.balanced ? "Hai phía cân bằng" : "Cần kiểm tra cân bằng"}</span>
      </div>
    </header>

    <section aria-label="Tóm tắt bút toán" className="grid gap-3 sm:grid-cols-3">
      <SummaryCard label="Giá trị nghiệp vụ" value={formatExactCurrency(journal.totalAmount)} note="Giá trị bút toán được tính một lần" tone="blue" />
      <SummaryCard label="Ngày ghi sổ" value={formatDate(journal.postingDate)} note={journal.businessDate ? `Ngày nghiệp vụ: ${formatDate(journal.businessDate)}` : "Theo kỳ kế toán hiện hành"} tone="slate" />
      <SummaryCard label="Kỳ kế toán" value={journal.postingPeriod} note="Kỳ dùng để tổng hợp sổ kế toán" tone="slate" />
    </section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-blue-100 bg-blue-50/60 px-5 py-4"><h2 className="text-base font-bold text-slate-900">Căn cứ và đối tượng ghi nhận</h2><p className="mt-1 text-xs text-slate-600">Dùng thông tin này để đối chiếu bút toán với yêu cầu, nhân viên và dự án.</p></div>
      <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
        <Info label="Nghiệp vụ" value={labels[journal.eventType]} />
        <Info label="Nguồn dữ liệu" value={sourceLabel} />
        <Info label="Nhân viên" value={journal.employeeName || "—"} />
        <Info label="Dự án" value={journal.projectName || "—"} />
        <Info label="Phòng ban" value={journal.departmentName || "—"} />
        <Info label="Giai đoạn" value={journal.phaseName || "—"} />
        <Info label="Danh mục chi" value={journal.categoryName || "—"} />
        <Info label="Tạm ứng liên quan" value={journal.advanceBalanceId ? `Khoản #${journal.advanceBalanceId}` : "—"} />
      </div>
      <div className="mx-5 mb-5 rounded-xl border border-slate-100 bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">Nội dung ghi sổ</p><p className="mt-1 text-sm leading-6 text-slate-800">{journal.description || "Chưa có mô tả."}</p></div>
    </section>

    {journal.eventType === "PAYROLL_SETTLEMENT" && <section aria-labelledby="payroll-evidence-heading" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 id="payroll-evidence-heading" className="font-bold text-slate-900">Căn cứ khấu trừ tạm ứng</h2>
      {allocations.length ? <ul className="mt-3 divide-y divide-slate-100">
        {allocations.map((allocation) => <li key={allocation.advanceBalanceId} className="grid gap-2 py-3 text-sm sm:grid-cols-3">
          <span className="font-semibold"> {allocation.requestCode || `Khoản #${allocation.advanceBalanceId}`}</span>
          <span>{formatExactCurrency(allocation.amount)}</span>
          <span className="whitespace-pre-wrap break-words">{allocation.evidenceRef || "Thiếu căn cứ trong bản chụp"}</span>
        </li>)}
      </ul> : <p className="mt-2 text-sm text-slate-600">Bản chụp chưa lưu căn cứ theo từng khoản ứng.</p>}
    </section>}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-base font-bold text-slate-900">Tài khoản bị ảnh hưởng</h2><p className="mt-1 text-xs text-slate-600">Mỗi dòng cho biết tài khoản và tác động của nghiệp vụ. Tổng hai phía cần bằng nhau.</p></div>
      <div role="region" aria-label="Bảng phát sinh Nợ Có" tabIndex={0} className="max-h-[65vh] overflow-auto focus-visible:outline-2 focus-visible:outline-blue-700">
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead className="sticky top-0 z-10 bg-blue-50 text-xs font-semibold text-slate-700">
            <tr>
              <th scope="col" className="px-3 py-3 sm:px-5">Tài khoản</th>
              <th scope="col" className="hidden px-5 py-3 lg:table-cell">Tác động</th>
              <th scope="col" className="px-3 py-3 text-right sm:px-5">Nợ</th>
              <th scope="col" className="px-3 py-3 text-right sm:px-5">Có</th>
            </tr>
          </thead>
          <tbody>
            {journal.lines.map((line) => (
              <tr key={line.id} className="motion-safe:transition-colors hover:bg-blue-50/50">
                <th scope="row" className="border-t border-slate-200 px-3 py-3 align-top sm:px-5">
                  <p className="break-words text-sm font-semibold text-slate-900">{line.accountName}</p>
                  <p className="mt-1 font-mono text-xs font-normal text-slate-600">{line.accountCode}</p>
                  <p className="mt-1 break-words text-xs font-normal leading-5 text-slate-600 lg:hidden">{line.effectDescription}</p>
                </th>
                <td className="hidden border-t border-slate-200 px-5 py-3 text-xs leading-5 text-slate-600 lg:table-cell">{line.effectDescription}</td>
                <td className="border-t border-slate-200 px-3 py-3 text-right align-top text-sm font-semibold tabular-nums text-emerald-800 sm:px-5">{line.debitAmount > 0 ? formatExactCurrency(line.debitAmount) : "—"}</td>
                <td className="border-t border-slate-200 px-3 py-3 text-right align-top text-sm font-semibold tabular-nums text-blue-800 sm:px-5">{line.creditAmount > 0 ? formatExactCurrency(line.creditAmount) : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50">
            <tr>
              <th scope="row" className="border-t-2 border-slate-200 px-3 py-3 text-sm font-bold text-slate-800 sm:px-5">Tổng hai phía</th>
              <td className="hidden border-t-2 border-slate-200 lg:table-cell" />
              <td className="border-t-2 border-slate-200 px-3 py-3 text-right text-sm font-bold tabular-nums text-emerald-800 sm:px-5">{formatExactCurrency(journal.totalDebit)}</td>
              <td className="border-t-2 border-slate-200 px-3 py-3 text-right text-sm font-bold tabular-nums text-blue-800 sm:px-5">{formatExactCurrency(journal.totalCredit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-base font-bold text-slate-900">Liên kết kiểm tra chéo</h2><p className="mt-1 text-xs text-slate-600">Mở hồ sơ nguồn hoặc giao dịch tiền tương ứng, sau đó quay lại bút toán này.</p></div>
      <div className="flex flex-wrap gap-2 p-5">
        {journal.requestId && <Link href={withLedgerReturnTo(`/accountant/ledger/sources/requests/${journal.requestId}`, currentDetail)} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-800 hover:bg-violet-100">Yêu cầu nguồn #{journal.requestId} →</Link>}
        {payslipId && <Link href={withLedgerReturnTo(`/accountant/payslips/${payslipId}`, currentDetail)} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-800 hover:bg-violet-100">Phiếu lương nguồn #{payslipId} →</Link>}
        {journal.walletTransactionId && <Link href={withLedgerReturnTo(`/accountant/ledger/${journal.walletTransactionId}`, currentDetail)} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Giao dịch ví #{journal.walletTransactionId} →</Link>}
        {journal.advanceBalanceId && journal.employeeName && <Link href={`/accountant/ledger?tab=advances&search=${encodeURIComponent(journal.employeeName)}`} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 hover:bg-amber-100">Tạm ứng của {journal.employeeName} →</Link>}
        {journal.originalJournalId && <Link href={withLedgerReturnTo(`/accountant/ledger/journals/${journal.originalJournalId}`, currentDetail)} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-100">Bút toán gốc →</Link>}
        {journal.reversalJournalId && <Link href={withLedgerReturnTo(`/accountant/ledger/journals/${journal.reversalJournalId}`, currentDetail)} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-100">Bút toán đảo →</Link>}
        {!hasRelatedLinks && <p className="text-sm text-slate-600">Bút toán này chưa có liên kết khác để mở trực tiếp.</p>}
      </div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 shadow-sm"><h2 className="text-sm font-bold text-slate-900">Dấu vết ghi sổ</h2><p className="mt-2">Người tạo: <strong>{journal.createdByName || "Không có thông tin người tạo"}</strong> · Thời điểm tạo: <strong>{journal.createdAt ? formatDateTime(journal.createdAt) : "Không rõ (bút toán lịch sử)"}</strong></p></section>
    <JournalActions key={journal.id} journal={journal} originalHref={currentDetail} />
  </div>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-words text-sm font-semibold text-slate-900">{value}</p></div>;
}

function SummaryCard({ label, value, note, tone }: { label: string; value: string; note: string; tone: "blue" | "slate" }) {
  return <div className={`rounded-2xl border p-4 shadow-sm ${tone === "blue" ? "border-blue-200 bg-blue-50/60" : "border-slate-200 bg-white"}`}><p className="text-xs text-slate-600">{label}</p><p className={`mt-1 text-xl font-bold ${tone === "blue" ? "text-blue-800" : "text-slate-900"}`}>{value}</p><p className="mt-2 text-xs text-slate-500">{note}</p></div>;
}
