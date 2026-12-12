"use client";

import Link from "next/link";
import { listDetailHref } from "@/lib/list-navigation";
import { rememberListAnchor, useListReturnFocus } from "@/lib/use-list-return-focus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";
import { ApprovalListState } from "@/components/ui/approval-list-state";
import {
  AdminApprovalListItem,
  CfoDashboardResponse,
  CompanyFundResponse,
  PaginatedResponse,
  RequestStatus,
  RequestType,
} from "@/types";
import { formatExactCurrency, formatDateTime } from "@/lib/format";
import { CardListSkeleton } from "@/components/ui/skeleton";

const PAGE_LIMIT = 10;
const UNASSIGNED_DEPARTMENT = "unassigned";
const UNASSIGNED_LABEL = "Chưa xác định phòng ban";

type ApprovalTab = "pending" | "approved";
type CfoApprovalItem = Omit<AdminApprovalListItem, "department"> & {
  department: AdminApprovalListItem["department"] | null;
};
type PendingDepartment = {
  departmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  requestCount: number;
  requestedAmount: number;
};
type DepartmentGrouping = { key: string; groups: PendingDepartment[] } | { key: string; error: string };

function parseApprovalTab(value: string | null): ApprovalTab {
  return value === "approved" ? "approved" : "pending";
}

function parsePage(value: string | null): number {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function parseDepartment(value: string | null): string | null {
  if (value === UNASSIGNED_DEPARTMENT) return value;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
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
  const department = isApprovedTab ? null : parseDepartment(searchParams.get("departmentId"));

  const [items, setItems] = useState<CfoApprovalItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [systemFundBalance, setSystemFundBalance] = useState<number | null>(null);
  const [totals, setTotals] = useState<CfoDashboardResponse | null>(null);

  const [loadedScope, setLoadedScope] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showDepartmentGroups, setShowDepartmentGroups] = useState(false);
  const [departmentGrouping, setDepartmentGrouping] = useState<DepartmentGrouping | null>(null);
  const [groupAttempt, setGroupAttempt] = useState(0);
  const groupToggleRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | undefined>(undefined);
  const [searchInput, setSearchInput] = useState(search);
  const listScope = JSON.stringify([approvalStatus, page, search, department, attempt]);
  const groupingKey = JSON.stringify([search, groupAttempt]);
  const loading = loadedScope !== listScope;
  const currentGrouping = departmentGrouping?.key === groupingKey ? departmentGrouping : null;
  const groups = currentGrouping && "groups" in currentGrouping ? currentGrouping.groups : [];
  const selectedGroup = groups.find((group) => String(group.departmentId ?? UNASSIGNED_DEPARTMENT) === department);
  const selectedDepartmentName = selectedGroup?.departmentName ?? (department === UNASSIGNED_DEPARTMENT
    ? UNASSIGNED_LABEL
    : (!loading && items[0]?.department?.name) || `Phòng ban #${department}`);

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
      params.delete("departmentId");
      pushWithParams(params);
    },
    [pushWithParams, searchParamsString]
  );

  const selectDepartment = (value: string | null) => {
    window.clearTimeout(searchTimer.current);
    setShowDepartmentGroups(false);
    groupToggleRef.current?.focus();
    const params = new URLSearchParams(searchParamsString);
    if (value) params.set("departmentId", value);
    else params.delete("departmentId");
    if (searchInput.trim()) params.set("search", searchInput.trim());
    else params.delete("search");
    params.delete("page");
    pushWithParams(params);
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === search) return;
      updateParam("search", trimmed || undefined);
    }, 300);
    searchTimer.current = timeoutId;

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [searchInput, search, updateParam]);

  useEffect(() => {
    let cancelled = false;

    const loadApprovals = async () => {
      try {
        const query = new URLSearchParams({
          status: approvalStatus,
          page: String(page - 1),
          size: String(PAGE_LIMIT),
        });
        if (search.trim()) query.set("search", search.trim());
        if (department === UNASSIGNED_DEPARTMENT) query.set("unassignedDepartment", "true");
        else if (department) query.set("departmentId", department);

        const [approvalsRes, companyFundRes] = await Promise.all([
          api.get<PaginatedResponse<CfoApprovalItem> | CfoApprovalItem[]>(
            `/api/v1/cfo/approvals?${query.toString()}`
          ),
          api.get<CompanyFundResponse>("/api/v1/company-fund").catch(() => null),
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
        setSystemFundBalance(companyFundRes?.data?.currentWalletBalance ?? null);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setTotalPages(1);
        setSystemFundBalance(null);
        setError(err instanceof ApiError ? err.apiMessage : "Kiểm tra kết nối rồi thử tải lại.");
      } finally {
        if (!cancelled) setLoadedScope(listScope);
      }
    };

    void loadApprovals();

    return () => {
      cancelled = true;
    };
  }, [approvalStatus, page, search, department, listScope, goToPage]);

  useEffect(() => {
    if (isApprovedTab) return;
    const controller = new AbortController();
    const query = search.trim() ? `?${new URLSearchParams({ search: search.trim() })}` : "";
    void api.get<PendingDepartment[]>(`/api/v1/cfo/approvals/departments${query}`, { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error("Invalid department grouping response");
        if (!controller.signal.aborted) setDepartmentGrouping({ key: groupingKey, groups: data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setDepartmentGrouping({ key: groupingKey, error: "Không thể tải tổng hợp theo phòng ban." });
      });
    return () => controller.abort();
  }, [isApprovedTab, search, groupingKey]);

  useEffect(() => {
    const controller = new AbortController();
    void api.get<CfoDashboardResponse>("/api/v1/dashboard/cfo", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setTotals(data ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setTotals(null);
    });
    return () => controller.abort();
  }, [attempt]);

  useListReturnFocus(!loading, "cfo-approval-list");

  const clearSearch = () => {
    setSearchInput("");
    updateParam("search", undefined);
    searchRef.current?.focus();
  };

  const filtered = Boolean(search.trim());

  return (
    <div className="space-y-6 xl:space-y-3">
      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 text-white shadow-xl shadow-blue-900/10 xl:px-5 xl:py-4">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between xl:gap-4">
          <div className="max-w-3xl">
            <h1 id="cfo-approval-list" tabIndex={-1} className="text-3xl font-bold tracking-tight xl:text-2xl">Duyệt ngân sách phòng ban</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100 xl:mt-1 xl:max-w-none xl:leading-5">
              Khi CFO duyệt đề nghị của Trưởng phòng, tiền chuyển từ quỹ hệ thống sang ví phòng ban.
            </p>
          </div>

          <span role="status" className="inline-flex w-fit rounded-2xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-lg shadow-blue-950/10">
            {loading || error ? "—" : total.toLocaleString("vi-VN")} {isApprovedTab ? "đã duyệt" : "chờ duyệt"}
          </span>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-3">
        <MetricCard label="Quỹ hệ thống khả dụng" value={loading || systemFundBalance == null ? "—" : formatExactCurrency(systemFundBalance)} />
        <MetricCard label="Số tiền đang chờ · tất cả phòng ban" value={totals?.pendingApprovalsAmount == null ? "—" : formatExactCurrency(totals.pendingApprovalsAmount)} />
        <MetricCard label="Đã cấp trong tháng · tất cả phòng ban" value={totals?.monthlyApprovedAmount == null ? "—" : formatExactCurrency(totals.monthlyApprovedAmount)} />
        <MetricCard label={isApprovedTab ? "Số yêu cầu đã duyệt" : "Số yêu cầu chờ duyệt"} value={loading || error ? "—" : total.toLocaleString("vi-VN")} />
      </section>

      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm xl:p-4">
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

        <div className="mt-4 grid gap-4 xl:mt-2 xl:grid-cols-[auto_minmax(16rem,1fr)] xl:items-center xl:gap-3">
          <div className="flex flex-wrap gap-2">
            <TabButton active={approvalTab === "pending"} onClick={() => handleTabChange("pending")}>
              Chưa duyệt
            </TabButton>
            <TabButton active={approvalTab === "approved"} onClick={() => handleTabChange("approved")}>
              Đã duyệt
            </TabButton>
            {!isApprovedTab && (
              <button
                ref={groupToggleRef}
                type="button"
                aria-expanded={showDepartmentGroups}
                aria-controls="cfo-department-groups"
                onClick={() => setShowDepartmentGroups((shown) => !shown)}
                className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Theo phòng ban
              </button>
            )}
          </div>

          <div className="relative">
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
        </div>
        {!isApprovedTab && (
          <section
            id="cfo-department-groups"
            aria-label="Tổng hợp hàng chờ theo phòng ban"
            hidden={!showDepartmentGroups}
            className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3"
          >
            {currentGrouping === null ? (
              <p role="status" className="text-sm text-slate-600">Đang tải tổng hợp theo phòng ban…</p>
            ) : "error" in currentGrouping ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <p role="alert" className="text-rose-700">{currentGrouping.error}</p>
                <button type="button" onClick={() => setGroupAttempt((value) => value + 1)} className="rounded-lg border border-blue-200 bg-white px-3 py-2 font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700">Tải lại tổng hợp</button>
              </div>
            ) : groups.length === 0 ? (
              <p role="status" className="text-sm text-slate-600">
                {filtered ? "Không có phòng ban khớp kết quả tìm kiếm trong hàng chờ." : "Chưa có yêu cầu chờ duyệt theo phòng ban."}
              </p>
            ) : (
              <ul className="grid max-h-72 gap-2 overflow-y-auto p-1 sm:grid-cols-2 xl:grid-cols-3">
                {groups.map((group) => {
                  const value = String(group.departmentId ?? UNASSIGNED_DEPARTMENT);
                  return (
                    <li key={value} className="min-w-0">
                      <button
                        type="button"
                        aria-pressed={value === department}
                        onClick={() => selectDepartment(value)}
                        className="flex h-full w-full flex-wrap items-start justify-between gap-x-4 gap-y-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 aria-pressed:border-blue-400 aria-pressed:bg-blue-50"
                      >
                        <span className="min-w-0 break-words text-sm font-semibold text-slate-900">
                          {group.departmentName ?? UNASSIGNED_LABEL}
                          {group.departmentCode && <span className="ml-2 text-xs font-medium text-slate-500">{group.departmentCode}</span>}
                        </span>
                        <span className="flex flex-wrap gap-x-3 text-sm tabular-nums">
                          <span className="text-slate-600">{group.requestCount.toLocaleString("vi-VN")} yêu cầu</span>
                          <span className="font-semibold text-blue-700">{formatExactCurrency(group.requestedAmount)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
        {department && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <p className="break-words text-slate-600">Đang xem <strong className="text-slate-900">{selectedDepartmentName}</strong></p>
            <button type="button" onClick={() => selectDepartment(null)} className="rounded-lg border border-blue-200 px-3 py-2 font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700">
              Xem tất cả phòng ban
            </button>
          </div>
        )}
      </section>

      {loading ? (
        <CardListSkeleton rows={5} height="h-44" />
      ) : !error && items.length === 0 && department && !filtered ? (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-9 text-center text-sm text-slate-600">
          Phòng ban đã chọn hiện không có yêu cầu chờ duyệt.
        </div>
      ) : error || items.length === 0 ? (
        <ApprovalListState
          error={error}
          search={search.trim()}
          approved={isApprovedTab}
          onRetry={() => setAttempt((value) => value + 1)}
          onClearSearch={clearSearch}
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2 xl:gap-3">
          {items.map((item) => {
            const deptCurrent = item.department?.totalAvailableBalance ?? null;
            const deptAfter = deptCurrent === null ? null : isApprovedTab ? deptCurrent : deptCurrent + item.amount;
            const enoughFund = systemFundBalance == null ? null : systemFundBalance >= item.amount;

            return (
              <Link
                key={item.id}
                data-return-anchor={`approval-${item.id}`}
                href={listDetailHref(`/cfo/approvals/${item.id}`, pathname, searchParamsString, `approval-${item.id}`)}
                onNavigate={() => {
                  window.clearTimeout(searchTimer.current);
                  rememberListAnchor(`approval-${item.id}`);
                }}
                className="block min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 w-full overflow-hidden rounded-3xl border border-slate-200 bg-white text-left shadow-sm motion-safe:transition-colors hover:border-blue-200 hover:bg-blue-50/40"
              >
                <div className="flex h-full flex-col gap-4 p-5 xl:gap-2.5 xl:p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between xl:gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 xl:hidden">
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
                      <h2 className="mt-3 break-words text-lg font-bold text-slate-900 xl:mt-1">{item.department?.name ?? UNASSIGNED_LABEL}</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Người gửi: {item.requester.fullName}
                        <span className="text-slate-500"> - {item.requester.jobTitle ?? "Manager"}</span>
                      </p>
                    </div>

                    {!isApprovedTab && <span
                      className={`inline-flex w-fit rounded-full border px-3 py-1 text-xs font-bold ${
                        enoughFund == null ? "border-slate-200 bg-slate-50 text-slate-700" : enoughFund ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      {enoughFund == null ? "Chưa tải được số dư quỹ" : enoughFund ? "Đủ quỹ" : "Vượt quỹ khả dụng"}
                    </span>}
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:gap-2">
                    <AmountBox
                      label={isApprovedTab ? "Số tiền đã duyệt" : "Quỹ phòng ban hiện tại"}
                      value={isApprovedTab ? (item.approvedAmount == null ? "Chưa ghi nhận" : formatExactCurrency(item.approvedAmount)) : deptCurrent === null ? "—" : formatExactCurrency(deptCurrent)}
                    />
                    <AmountBox label="Số tiền đề xuất" value={formatExactCurrency(item.amount)} highlight="blue" />
                    <AmountBox
                      label={isApprovedTab ? "Quỹ phòng ban hiện tại" : "Nếu duyệt đủ đề xuất"}
                      value={deptAfter === null ? "—" : formatExactCurrency(deptAfter)}
                      highlight="emerald"
                    />
                  </div>

                  {item.description && <p className="line-clamp-2 text-sm leading-6 text-slate-500">{item.description}</p>}

                  <div className="mt-auto flex justify-end">
                    <span className="inline-flex rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
                      Xem chi tiết
                    </span>
                  </div>
                </div>
              </Link>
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
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm xl:p-3.5">
      <div className="mb-4 h-2 w-12 rounded-full bg-blue-600 xl:hidden" />
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 xl:mt-1 xl:text-xl">{value}</p>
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
      aria-pressed={active}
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
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 xl:p-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-2 break-words text-sm font-bold tabular-nums xl:mt-1 ${valueClass}`}>{value}</p>
    </div>
  );
}
