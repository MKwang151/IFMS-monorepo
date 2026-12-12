"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";
import { getRequestProcessingStep, normalizeRequestStatus } from "@/lib/adapters/request-status";
import { formatDateTime } from "@/lib/format";
import { formatRequestAmount } from "@/lib/request-amount";
import { listDetailHref } from "@/lib/list-navigation";
import { rememberListAnchor, useListReturnFocus } from "@/lib/use-list-return-focus";
import { useAuth } from "@/contexts/auth-context";
import { ExcelImportPanel } from "@/components/data-exchange/excel-import-panel";
import {
  RequestStatusBadge,
  RequestTypeBadge,
} from "@/components/ui/status-badge";
import {
  PaginatedResponse,
  RequestListItem,
  RequestStatus,
  RequestSummaryResponse,
  RequestType,
  RoleName,
} from "@/types";

const PAGE_LIMIT = 8;

const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  [RequestStatus.PENDING]: "Chờ duyệt",
  [RequestStatus.APPROVED_BY_TEAM_LEADER]: "Trưởng nhóm đã duyệt",
  [RequestStatus.ACCOUNTANT_VERIFIED]: "Chứng từ đã xác nhận — chờ hoàn tiền",
  [RequestStatus.APPROVED_BY_MANAGER]: "Manager đã duyệt",
  [RequestStatus.APPROVED_BY_CFO]: "CFO đã duyệt",
  [RequestStatus.PAID]: "Đã xử lý",
  [RequestStatus.REJECTED]: "Từ chối",
  [RequestStatus.CANCELLED]: "Đã hủy",
  [RequestStatus.REVERSED]: "Đã đảo nghiệp vụ",
};

const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  [RequestType.ADVANCE]: "Tạm ứng",
  [RequestType.EXPENSE]: "Hoàn chi nhân viên",
  [RequestType.REIMBURSE]: "Quyết toán tạm ứng",
  [RequestType.PROJECT_TOPUP]: "Cấp vốn dự án",
  [RequestType.DEPARTMENT_TOPUP]: "Cấp vốn phòng ban",
};

const CREATE_ACTION_BY_ROLE: Partial<
  Record<RoleName, { href: string; label: string; description: string }>
> = {
  [RoleName.EMPLOYEE]: {
    href: "/requests/new",
    label: "Tạo yêu cầu mới",
    description: "Theo dõi tạm ứng, hoàn chi nhân viên và quyết toán tạm ứng theo từng bước xử lý.",
  },
  [RoleName.TEAM_LEADER]: {
    href: "/team-leader/projects",
    label: "Xin cấp vốn dự án",
    description: "Theo dõi các yêu cầu bạn đã tạo; Trưởng nhóm tạo yêu cầu cấp vốn từ màn hình chi tiết dự án.",
  },
  [RoleName.MANAGER]: {
    href: "/dashboard",
    label: "Xin cấp vốn phòng ban",
    description: "Theo dõi các yêu cầu bạn đã tạo; Manager tạo yêu cầu cấp vốn phòng ban từ dashboard.",
  },
};

function requestTypesForRole(role: RoleName | undefined): RequestType[] {
  if (role === RoleName.EMPLOYEE) {
    return [RequestType.ADVANCE, RequestType.EXPENSE, RequestType.REIMBURSE];
  }
  if (role === RoleName.TEAM_LEADER) {
    return [RequestType.PROJECT_TOPUP];
  }
  if (role === RoleName.MANAGER) {
    return [RequestType.DEPARTMENT_TOPUP];
  }
  return [];
}

function parseStatus(value: string | null): RequestStatus | undefined {
  if (!value) return undefined;
  const valid = new Set<string>(Object.values(RequestStatus));
  return valid.has(value) ? (value as RequestStatus) : undefined;
}

function parseType(value: string | null): RequestType | undefined {
  if (!value) return undefined;
  const valid = new Set<string>(Object.values(RequestType));
  return valid.has(value) ? (value as RequestType) : undefined;
}

export default function RequestsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const currentRole = user?.role as RoleName | undefined;
  const createAction = currentRole ? CREATE_ACTION_BY_ROLE[currentRole] : undefined;
  const requestTypeOptions = requestTypesForRole(currentRole);
  const status = parseStatus(params.get("status"));
  const type = parseType(params.get("type"));
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const search = params.get("search")?.trim() ?? "";
  const pageParam = Number(params.get("page") ?? "1");
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const urlQuery = params.toString();
  const filtered = Boolean(search || status || type || from || to);
  const dateError = from && to && from > to ? "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." : "";
  const searchRef = useRef<HTMLInputElement>(null);
  const [previousSearch, setPreviousSearch] = useState(search);
  const [searchInput, setSearchInput] = useState(search);
  if (previousSearch !== search) {
    setPreviousSearch(search);
    setSearchInput(search);
  }

  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const [result, setResult] = useState<{
    key: string;
    data?: PaginatedResponse<RequestListItem>;
    error?: string;
  }>();
  const [summary, setSummary] = useState<{ userId: number; data: RequestSummaryResponse }>();
  const userId = user?.id;
  const query = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) });
  if (search) query.set("search", search);
  if (status) query.set("status", status);
  if (type) query.set("type", type);
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const requestQuery = query.toString();
  const key = JSON.stringify([userId, revision, requestQuery]);
  const current = result?.key === key ? result : undefined;
  const loading = !dateError && !current;
  const error = dateError || current?.error;
  const requests = current?.data?.items ?? [];
  const total = current?.data?.total ?? 0;
  const totalPages = Math.max(1, current?.data?.totalPages ?? 1);

  useEffect(() => {
    const handleNotification = (event: Event) => {
      const notification = (event as CustomEvent).detail as { refType?: string | null };
      if (notification?.refType === "REQUEST") refresh();
    };
    window.addEventListener("notifications:new", handleNotification);
    return () => window.removeEventListener("notifications:new", handleNotification);
  }, []);

  useEffect(() => {
    if (!userId || dateError) return;
    const controller = new AbortController();
    void api.get<PaginatedResponse<RequestListItem>>(
      `/api/v1/requests?${requestQuery}`, { signal: controller.signal },
    ).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setResult({
        key, error: err instanceof ApiError ? err.apiMessage : "Không thể tải danh sách yêu cầu.",
      });
    });
    return () => controller.abort();
  }, [dateError, key, requestQuery, userId]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    void api.get<RequestSummaryResponse>("/api/v1/requests/summary", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setSummary({ userId, data });
      }).catch(() => {
        if (!controller.signal.aborted) setSummary(undefined);
      });
    return () => controller.abort();
  }, [revision, userId]);

  const updateFilter = (field: "search" | "type" | "status" | "from" | "to", value: string) => {
    const next = new URLSearchParams(urlQuery);
    if (value) next.set(field, value);
    else next.delete(field);
    next.delete("page");
    router.push(next.size ? `/requests?${next}` : "/requests", { scroll: false });
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    const next = new URLSearchParams(urlQuery);
    if (nextPage === 1) next.delete("page");
    else next.set("page", String(nextPage));
    router.push(next.size ? `/requests?${next}` : "/requests", { scroll: false });
  };

  const clearFilters = () => {
    setSearchInput("");
    searchRef.current?.focus();
    router.push("/requests", { scroll: false });
  };

  const counts = summary && summary.userId === userId ? summary.data : undefined;
  const pendingCount = counts?.pendingApproval ?? counts?.totalPendingApproval ?? counts?.totalPendingManagerApproval ?? counts?.totalPendingCfoApproval ?? 0;
  const approvedCount = counts?.totalApproved ?? 0;
  const rejectedCount = counts?.totalRejected ?? 0;
  const paidCount = counts?.totalPaid ?? 0;
  const cancelledCount = counts?.totalCancelled ?? 0;
  const reversedCount = counts?.totalReversed ?? 0;
  const totalCount = counts?.totalRequests ?? (pendingCount + approvedCount + paidCount + rejectedCount + cancelledCount + reversedCount + (counts?.totalVerified ?? 0));
  useListReturnFocus(!loading, "request-list");
  const detailHref = (id: number) => listDetailHref(`/requests/${id}`, "/requests", urlQuery, `request-${id}`);
  const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
  const action = `inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 motion-safe:transition-colors hover:border-blue-200 hover:bg-blue-50 ${focus}`;
  const filterLabel = "grid min-w-0 gap-1 text-sm font-medium text-slate-700";
  const filterField = `min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 ${focus}`;


  return (
    <div className="min-w-0 space-y-5 xl:space-y-3">
      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-700 via-blue-600 to-cyan-600 text-white shadow-xl shadow-blue-900/15">
        <div className="relative px-6 py-7 sm:px-8 xl:px-5 xl:py-4">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.28),_transparent_32%),radial-gradient(circle_at_bottom_left,_rgba(125,211,252,0.24),_transparent_34%)]" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between xl:items-center xl:gap-4">
            <div className="max-w-2xl">
              <h1 id="request-list" tabIndex={-1} className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl xl:mt-0 xl:text-2xl">Yêu cầu của tôi</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100 xl:mt-1 xl:max-w-2xl xl:leading-5">
                {createAction?.description ??
                  "Theo dõi các yêu cầu liên quan đến tài khoản của bạn với trạng thái xử lý rõ ràng theo từng bước phê duyệt."}
              </p>
            </div>

            {createAction && (
              <Link
                href={listDetailHref(createAction.href, "/requests", urlQuery)}
                className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-2 text-sm font-bold text-blue-700 shadow-lg shadow-blue-950/20 motion-safe:transition-colors hover:bg-blue-50 ${focus}`}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6v12m6-6H6" />
                </svg>
                {createAction.label}
              </Link>
            )}
          </div>
        </div>
      </section>

      {currentRole === RoleName.EMPLOYEE && <details className="group">
        <summary className={`cursor-pointer rounded-2xl border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50 xl:py-2.5 ${focus}`}>Nhập yêu cầu từ Excel</summary>
        <div className="mt-3"><ExcelImportPanel datasetCode="requests" title="Nhập yêu cầu" /></div>
      </details>}

      <section className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4 xl:gap-3">
        <MetricCard label="Tổng yêu cầu" value={totalCount.toLocaleString("vi-VN")} helper={`Toàn bộ lịch sử · ${paidCount} đã chi trả`} tone="blue" />
        <MetricCard label="Đang chờ" value={String(pendingCount)} helper="Yêu cầu của tôi chờ cấp duyệt đầu tiên" tone="amber" />
        <MetricCard label="Đã duyệt" value={String(approvedCount)} helper="Đã qua bước phê duyệt" tone="emerald" />
        <MetricCard label="Đóng luồng" value={String(rejectedCount + cancelledCount + (reversedCount ?? 0))} helper={`${rejectedCount} từ chối, ${cancelledCount} hủy, ${reversedCount ?? 0} đã đảo`} tone="rose" />
      </section>

      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm xl:p-4">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between xl:mb-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Bộ lọc yêu cầu</h2>
            <p className="mt-1 text-sm text-slate-500">Tìm theo mã REQ và lọc theo trạng thái, loại hoặc ngày tạo.</p>
          </div>
          {filtered && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="xl:grid xl:grid-cols-[minmax(14rem,1.6fr)_repeat(4,minmax(0,1fr))] xl:items-end xl:gap-3">
          <form
            role="search"
            className="mb-3 flex min-w-0 gap-2 xl:mb-0"
            onSubmit={(event) => {
              event.preventDefault();
              updateFilter("search", searchInput.trim());
            }}
          >
            <input
              ref={searchRef}
              type="search"
              aria-label="Tìm theo mã yêu cầu"
              placeholder="Nhập mã REQ"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            />
            <button type="submit" className={`min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white motion-safe:transition-colors hover:bg-blue-800 ${focus}`}>Tìm</button>
          </form>


          <div className="grid gap-3 sm:grid-cols-2 xl:contents">
            <label className={filterLabel}>
              Trạng thái
              <select aria-label="Trạng thái yêu cầu" value={status ?? ""} className={filterField}
                onChange={(event) => updateFilter("status", event.target.value)}>
                <option value="">Tất cả trạng thái</option>
                {Object.values(RequestStatus).map((status) => (
                  <option key={status} value={status}>{REQUEST_STATUS_LABELS[status]}</option>
                ))}
              </select>
            </label>
            <label className={filterLabel}>
              Loại yêu cầu
              <select value={type ?? ""} className={filterField}
                onChange={(event) => updateFilter("type", event.target.value)}>
                <option value="">Tất cả loại</option>
                {requestTypeOptions.map((type) => (
                  <option key={type} value={type}>{REQUEST_TYPE_LABELS[type]}</option>
                ))}
              </select>
            </label>
            <label className={filterLabel}>
              Từ ngày
              <input type="date" aria-label="Yêu cầu từ ngày" value={from} className={filterField}
                onChange={(event) => updateFilter("from", event.target.value)} />
            </label>
            <label className={filterLabel}>
              Đến ngày
              <input type="date" aria-label="Yêu cầu đến ngày" value={to} className={filterField}
                onChange={(event) => updateFilter("to", event.target.value)} />
            </label>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-1 border-b border-slate-200 bg-blue-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between xl:py-2.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Danh sách yêu cầu</h2>
            <p className="text-sm text-slate-500">Mở chi tiết để xem từng bước xử lý.</p>
          </div>
          <span className="text-sm font-medium text-blue-700">Trang {page}/{totalPages}</span>
        </div>

        {loading ? (
          <p role="status" className="px-4 py-10 text-center text-sm text-slate-600">Đang tải dữ liệu yêu cầu…</p>
        ) : error ? (
          <div role="alert" className="space-y-3 px-4 py-10 text-center text-sm font-medium text-rose-700">
            <p>{error}</p>
            {!dateError && <button type="button" className={action} onClick={refresh}>Thử lại</button>}
          </div>
        ) : !requests.length ? (
          <div role="status" className="px-4 py-10 text-center text-sm text-slate-600">
            <p>{total > 0 ? "Trang này không còn yêu cầu." : filtered ? "Không có yêu cầu phù hợp bộ lọc." : "Bạn chưa tạo yêu cầu nào."}</p>
            {total > 0 && <button type="button" className={`mt-3 ${action}`} onClick={() => handlePageChange(1)}>Về trang đầu</button>}
          </div>
        ) : (
          <>
            <ul className="divide-y divide-slate-200 xl:hidden">
              {requests.map((request) => (
                <li key={request.id} className={`grid gap-3 px-4 py-4 ${currentRole === RoleName.EMPLOYEE && request.status === RequestStatus.REJECTED ? "bg-amber-50/70" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={detailHref(request.id)} onClick={() => rememberListAnchor(`request-${request.id}`)} className={`break-all text-base font-bold text-blue-700 hover:underline ${focus}`}>{request.requestCode}</Link>
                    <span className="text-base font-bold tabular-nums text-slate-950">{formatRequestAmount(request.amount)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <RequestTypeBadge type={request.type} />
                    <RequestProcessingState request={request} />
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div className="min-w-0"><dt className="text-slate-600">Dự án</dt><dd className="mt-0.5 break-words font-medium text-slate-900">{request.projectName ?? "—"}</dd></div>
                    <div><dt className="text-slate-600">Ngày tạo</dt><dd className="mt-0.5 font-medium text-slate-900">{formatDateTime(request.createdAt)}</dd></div>
                  </dl>
                  {currentRole === RoleName.EMPLOYEE && <RequestReviewNote request={request} />}
                  <Link data-return-anchor={`request-${request.id}`} href={detailHref(request.id)} onClick={() => rememberListAnchor(`request-${request.id}`)} className={`justify-self-start ${action}`}>{currentRole === RoleName.EMPLOYEE && request.status === RequestStatus.REJECTED ? "Xem hồ sơ và lý do" : "Xem chi tiết"}</Link>
                </li>
              ))}
            </ul>

            <table className="hidden w-full table-fixed text-sm xl:table">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="w-[18%] px-4 py-3">Mã yêu cầu</th>
                  <th scope="col" className="w-[12%] px-3 py-3">Loại</th>
                  <th scope="col" className="w-[13%] px-3 py-3 text-right">Số tiền</th>
                  <th scope="col" className="w-[17%] px-3 py-3">Trạng thái</th>
                  <th scope="col" className="w-[15%] px-3 py-3">Dự án</th>
                  <th scope="col" className="w-[13%] px-3 py-3">Ngày tạo</th>
                  <th scope="col" className="px-3 py-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((request) => (
                  <tr key={request.id} className={`motion-safe:transition-colors hover:bg-blue-50/60 ${currentRole === RoleName.EMPLOYEE && request.status === RequestStatus.REJECTED ? "bg-amber-50/70" : ""}`}>
                    <td className="break-words px-4 py-3 font-semibold text-slate-900">{request.requestCode}{currentRole === RoleName.EMPLOYEE && <RequestReviewNote request={request} />}</td>
                    <td className="px-3 py-3"><RequestTypeBadge type={request.type} /></td>
                    <td className="break-words px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{formatRequestAmount(request.amount)}</td>
                    <td className="px-3 py-3"><RequestProcessingState request={request} /></td>
                    <td className="break-words px-3 py-3 text-slate-700">{request.projectName ?? "—"}</td>
                    <td className="px-3 py-3 text-slate-600">{formatDateTime(request.createdAt)}</td>
                    <td className="px-3 py-3"><Link data-return-anchor={`request-${request.id}`} href={detailHref(request.id)} onClick={() => rememberListAnchor(`request-${request.id}`)} className={action}>{currentRole === RoleName.EMPLOYEE && request.status === RequestStatus.REJECTED ? "Xem hồ sơ và lý do" : "Xem chi tiết"}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

      </section>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Hiển thị <span className="font-semibold text-slate-900">{requests.length}</span> trong tổng{" "}
            <span className="font-semibold text-slate-900">{total.toLocaleString("vi-VN")}</span> yêu cầu
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePageChange(page - 1)}
              disabled={loading || Boolean(error) || page <= 1}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Trước
            </button>
            <button
              type="button"
              onClick={() => handlePageChange(page + 1)}
              disabled={loading || Boolean(error) || page >= totalPages}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Sau
            </button>
          </div>
        </div>

    </div>
  );
}

function RequestProcessingState({ request }: { request: RequestListItem }) {
  const step = getRequestProcessingStep(request.type, request.status);
  const reviewed = normalizeRequestStatus(request.status) === RequestStatus.APPROVED_BY_TEAM_LEADER;
  return (
    <div className="min-w-0">
      {request.status && <RequestStatusBadge
        status={request.status}
        type={request.type}
        labelOverride={reviewed ? "Trưởng nhóm đã duyệt" : undefined}
      />}
      {step && <p className="mt-1 break-words text-xs font-medium leading-4 text-slate-700">{step}</p>}
    </div>
  );
}

function RequestReviewNote({ request }: { request: RequestListItem }) {
  if (request.status !== RequestStatus.REJECTED) return null;
  return <p className="mt-1 break-words text-xs font-medium leading-5 text-amber-900">{request.rejectReason?.trim() ? `Lý do: ${request.rejectReason.trim()}` : "Phiếu đã bị từ chối. Chưa có lý do chi tiết."}</p>;
}

function MetricCard({
  label,
  value,
  helper,
  tone,
}: {
  label: string;
  value: string;
  helper: string;
  tone: "blue" | "amber" | "emerald" | "rose";
}) {
  const toneClassName = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-100",
    rose: "bg-rose-50 text-rose-700 border-rose-100",
  }[tone];

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 xl:grid xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center xl:gap-x-3 xl:p-3">
      <div className={`mb-3 hidden h-1.5 w-10 rounded-full border sm:block xl:hidden ${toneClassName}`} />
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 xl:mt-0 xl:text-xl">{value}</p>
      <p className="mt-1 text-sm text-slate-500 xl:col-span-2 xl:text-xs">{helper}</p>
    </div>
  );
}
