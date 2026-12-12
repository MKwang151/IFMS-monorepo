"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";
import { ApprovalListState } from "@/components/ui/approval-list-state";
import {
  AdminApprovalFilterParams,
  AdminApprovalListItem,
  CompanyFundResponse,
  PaginatedResponse,
  RequestStatus,
  RequestType,
} from "@/types";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { CardListSkeleton } from "@/components/ui/skeleton";

const PAGE_LIMIT = 10;

type ApprovalTab = "pending" | "approved";

function parseApprovalTab(value: string | null): ApprovalTab {
  return value === "approved" ? "approved" : "pending";
}

function parsePage(value: string | null): number {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function pickItems<T>(payload: PaginatedResponse<T> | T[]): T[] {
  return Array.isArray(payload) ? payload : payload.items;
}

export default function CfoApprovalsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const searchParamsString = searchParams.toString();
  const search = useMemo(() => searchParams.get("search") ?? "", [searchParams]);
  const page = useMemo(() => parsePage(searchParams.get("page")), [searchParams]);
  const approvalTab = useMemo(() => parseApprovalTab(searchParams.get("tab")), [searchParams]);
  const approvalStatus = approvalTab === "approved" ? RequestStatus.PAID : RequestStatus.PENDING;
  const isApprovedTab = approvalTab === "approved";

  const [items, setItems] = useState<AdminApprovalListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [systemFundBalance, setSystemFundBalance] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchInput, setSearchInput] = useState(search);

  const [previousSearch, setPreviousSearch] = useState(search);
  if (previousSearch !== search) {
    setPreviousSearch(search);
    setSearchInput(search);
  }

  const pushWithParams = useCallback(
    (params: URLSearchParams) => {
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router]
  );

  const updateParam = useCallback(
    (key: string, value: string | undefined) => {
      const params = new URLSearchParams(searchParamsString);

      if (value && value.trim()) params.set(key, value.trim());
      else params.delete(key);

      if (key !== "page") params.delete("page");
      pushWithParams(params);
    },
    [pushWithParams, searchParamsString]
  );

  const goToPage = useCallback(
    (nextPage: number) => {
      const params = new URLSearchParams(searchParamsString);
      if (nextPage <= 1) params.delete("page");
      else params.set("page", String(nextPage));
      pushWithParams(params);
    },
    [pushWithParams, searchParamsString]
  );

  const handleTabChange = useCallback(
    (nextTab: ApprovalTab) => {
      const params = new URLSearchParams(searchParamsString);
      if (nextTab === "pending") params.delete("tab");
      else params.set("tab", nextTab);
      params.delete("page");
      pushWithParams(params);
    },
    [pushWithParams, searchParamsString]
  );

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === search) return;
      updateParam("search", trimmed || undefined);
    }, 300);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [searchInput, search, updateParam]);

  useEffect(() => {
    let cancelled = false;

    const loadApprovals = async () => {
      setLoading(true);
      setError(null);

      try {
        const filters: AdminApprovalFilterParams = {
          status: approvalStatus,
          search: search.trim() || undefined,
          page,
          limit: PAGE_LIMIT,
        };

        const query = new URLSearchParams();
        query.set("status", filters.status ?? RequestStatus.PENDING);
        if (filters.search) query.set("search", filters.search);
        query.set("page", String(Math.max(0, (filters.page ?? 1) - 1)));
        query.set("size", String(filters.limit ?? PAGE_LIMIT));

        const [approvalsRes, companyFundRes] = await Promise.all([
          api.get<PaginatedResponse<AdminApprovalListItem> | AdminApprovalListItem[]>(
            `/api/v1/cfo/approvals?${query.toString()}`
          ),
          api.get<CompanyFundResponse>("/api/v1/company-fund"),
        ]);

        if (cancelled) return;

        const filteredItems = pickItems(approvalsRes.data).filter(
          (item) => item.type === RequestType.DEPARTMENT_TOPUP && item.status === approvalStatus
        );

        const apiTotal = Array.isArray(approvalsRes.data) ? filteredItems.length : approvalsRes.data.total;
        const apiTotalPages = Array.isArray(approvalsRes.data)
          ? Math.max(1, Math.ceil(apiTotal / PAGE_LIMIT))
          : approvalsRes.data.totalPages;

        if (page > Math.max(1, apiTotalPages)) {
          goToPage(Math.max(1, apiTotalPages));
          return;
        }

        setItems(filteredItems);
        setTotal(apiTotal);
        setTotalPages(Math.max(1, apiTotalPages));
        setSystemFundBalance(companyFundRes.data.currentWalletBalance);
      } catch (err) {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setTotalPages(1);
        setSystemFundBalance(0);
        setError(err instanceof ApiError ? err.apiMessage : "Kiểm tra kết nối rồi thử tải lại.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadApprovals();

    return () => {
      cancelled = true;
    };
  }, [approvalStatus, page, search, attempt, goToPage]);

  const totalRequestedAmount = useMemo(
    () => items.reduce((sum, item) => sum + item.amount, 0),
    [items]
  );

  const clearSearch = () => {
    setSearchInput("");
    updateParam("search", undefined);
    searchRef.current?.focus();
  };

  const filtered = Boolean(search.trim());

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 text-white shadow-xl shadow-blue-900/10">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-blue-50">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
              CFO approval center
            </div>
            <h1 className="text-3xl font-bold tracking-tight">Duyệt ngân sách phòng ban</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              CFO duyệt yêu cầu cấp ngân sách phòng ban từ Manager. Khi phê duyệt, tiền chuyển trực tiếp từ quỹ hệ thống sang ví phòng ban.
            </p>
          </div>

          <span className="inline-flex w-fit rounded-2xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-lg shadow-blue-950/10">
            {total.toLocaleString("vi-VN")} {isApprovedTab ? "đã duyệt" : "chờ duyệt"}
          </span>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard label="Quỹ hệ thống khả dụng" value={formatCurrency(systemFundBalance)} />
        <MetricCard label={isApprovedTab ? "Tổng đã cấp trang này" : "Tổng đề xuất trang này"} value={formatCurrency(totalRequestedAmount)} />
        <MetricCard label={isApprovedTab ? "Số yêu cầu đã duyệt" : "Số yêu cầu chờ duyệt"} value={total.toLocaleString("vi-VN")} />
      </section>

      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Bộ lọc phê duyệt</h2>
            <p className="mt-1 text-sm text-slate-500">Tìm theo mã yêu cầu, phòng ban hoặc người gửi yêu cầu.</p>
          </div>
          {filtered && (loading || error || items.length > 0) && (
            <button
              type="button"
              onClick={clearSearch}
              className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              Xóa tìm kiếm
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <TabButton active={approvalTab === "pending"} aria-pressed={!isApprovedTab}
            onClick={() => handleTabChange("pending")}>
            Chưa duyệt
          </TabButton>
          <TabButton active={approvalTab === "approved"} aria-pressed={isApprovedTab}
            onClick={() => handleTabChange("approved")}>
            Đã duyệt
          </TabButton>
        </div>

        <div className="relative mt-4">
          <svg className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-4.35-4.35m1.6-5.65a7.25 7.25 0 11-14.5 0 7.25 7.25 0 0114.5 0z" />
          </svg>
          <input
            ref={searchRef}
            aria-label="Tìm yêu cầu cần duyệt"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm theo mã yêu cầu, phòng ban, Manager..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
          />
        </div>
      </section>

      {loading ? (
        <CardListSkeleton rows={5} height="h-44" />
      ) : error || items.length === 0 ? (
        <ApprovalListState
          error={error}
          search={search.trim()}
          approved={isApprovedTab}
          onRetry={() => setAttempt((value) => value + 1)}
          onClearSearch={clearSearch}
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const deptCurrent = item.department.totalAvailableBalance;
            const deptAfter = isApprovedTab ? deptCurrent : deptCurrent + item.amount;
            const enoughFund = systemFundBalance >= item.amount;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => router.push(`/cfo/approvals/${item.id}`)}
                className="w-full overflow-hidden rounded-3xl border border-slate-200 bg-white text-left shadow-sm motion-safe:transition-colors hover:border-blue-200 hover:bg-blue-50/40"
              >
                <div className="flex flex-col gap-4 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
                          Cấp ngân sách phòng ban
                        </span>
                        <span className={`inline-flex rounded-full border px-2.5 py-1 font-semibold ${
                          isApprovedTab
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}>
                          {isApprovedTab ? "Đã duyệt" : "Chưa duyệt"}
                        </span>
                        <span className="font-mono text-slate-500">{item.requestCode}</span>
                        <span className="text-slate-500">{formatDateTime(item.createdAt)}</span>
                      </div>
                      <h2 className="mt-3 text-lg font-bold text-slate-900">{item.department.name}</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Người gửi: {item.requester.fullName}
                        <span className="text-slate-500"> - {item.requester.jobTitle ?? "Manager"}</span>
                      </p>
                    </div>

                    {!isApprovedTab && <span
                      className={`inline-flex w-fit rounded-full border px-3 py-1 text-xs font-bold ${
                        enoughFund ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      {enoughFund ? "Đủ quỹ" : "Vượt quỹ khả dụng"}
                    </span>}
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <AmountBox
                      label={isApprovedTab ? "Số tiền đã duyệt" : "Quỹ phòng ban hiện tại"}
                      value={isApprovedTab ? (item.approvedAmount == null ? "Chưa ghi nhận" : formatCurrency(item.approvedAmount)) : formatCurrency(deptCurrent)}
                    />
                    <AmountBox label="Số tiền đề xuất" value={formatCurrency(item.amount)} highlight="blue" />
                    <AmountBox
                      label={isApprovedTab ? "Quỹ phòng ban hiện tại" : "Sau phê duyệt"}
                      value={formatCurrency(deptAfter)}
                      highlight="emerald"
                    />
                  </div>

                  {item.description && <p className="line-clamp-2 text-sm leading-6 text-slate-500">{item.description}</p>}

                  <div className="flex justify-end">
                    <span className="inline-flex rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                      Xem chi tiết
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Trang {page}/{totalPages} - Tổng {total.toLocaleString("vi-VN")} yêu cầu
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goToPage(page - 1)}
            disabled={loading || Boolean(error) || page <= 1}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 motion-safe:transition-colors hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Trước
          </button>
          <button
            type="button"
            onClick={() => goToPage(page + 1)}
            disabled={loading || Boolean(error) || page >= totalPages}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 motion-safe:transition-colors hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 h-2 w-12 rounded-full bg-blue-600" />
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
        active
          ? "border-blue-200 bg-blue-600 text-white shadow-sm shadow-blue-900/10"
          : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
      }`}
    >
      {children}
    </button>
  );
}

function AmountBox({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "blue" | "emerald";
}) {
  const valueClass = highlight === "blue" ? "text-blue-700" : highlight === "emerald" ? "text-emerald-700" : "text-slate-900";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-2 text-sm font-bold ${valueClass}`}>{value}</p>
    </div>
  );
}
