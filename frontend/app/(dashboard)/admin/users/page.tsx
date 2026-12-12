"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { rememberListAnchor, useListReturnFocus } from "@/lib/use-list-return-focus";
import { listDetailHref } from "@/lib/list-navigation";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";
import { departmentOptions, resolveRoleId } from "@/lib/api/admin-organization";
import { useToast } from "@/contexts/toast-context";
import {
  AdminUserFilterParams,
  AdminUserListItem,
  CreateUserBody,
  DepartmentListItem,
  LockUserResponse,
  PaginatedResponse,
  RoleName,
  UnlockUserResponse,
  UserStatus,
} from "@/types";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { TableRowSkeleton } from "@/components/ui/skeleton";
import { KebabMenu } from "@/components/ui/kebab-menu";
import { SideDrawer } from "@/components/ui/side-drawer";
import { ExcelImportPanel } from "@/components/data-exchange/excel-import-panel";

const PAGE_LIMIT = 10;

const ROLE_OPTIONS: { value: RoleName; label: string }[] = [
  { value: RoleName.EMPLOYEE, label: "Nhân viên" },
  { value: RoleName.TEAM_LEADER, label: "Trưởng nhóm" },
  { value: RoleName.MANAGER, label: "Manager" },
  { value: RoleName.ACCOUNTANT, label: "Kế toán" },
  { value: RoleName.CFO, label: "CFO" },
  { value: RoleName.ADMIN, label: "Admin" },
];

function parsePage(value: string | null): number {
  const page = Number(value ?? "1");
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function pickItems<T>(payload: PaginatedResponse<T> | T[]): T[] {
  return Array.isArray(payload) ? payload : payload.items;
}

function getTotal<T>(payload: PaginatedResponse<T> | T[]): number {
  return Array.isArray(payload) ? payload.length : payload.total;
}

function roleLabel(role: string): string {
  const match = ROLE_OPTIONS.find((item) => item.value === role);
  return match?.label ?? role;
}

function roleBadgeClass(role: string): string {
  switch (role) {
    case RoleName.ADMIN:
      return "bg-rose-100 border-rose-200 text-rose-700";
    case RoleName.CFO:
      return "bg-violet-100 border-violet-200 text-violet-700";
    case RoleName.ACCOUNTANT:
      return "bg-amber-100 border-amber-200 text-amber-700";
    case RoleName.MANAGER:
      return "bg-blue-100 border-blue-200 text-blue-700";
    case RoleName.TEAM_LEADER:
      return "bg-indigo-100 border-indigo-200 text-indigo-700";
    default:
      return "bg-slate-100 border-slate-200 text-slate-600";
  }
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case UserStatus.ACTIVE:
      return "bg-emerald-100 border-emerald-200 text-emerald-700";
    case UserStatus.LOCKED:
      return "bg-rose-100 border-rose-200 text-rose-700";
    case UserStatus.PENDING:
      return "bg-amber-100 border-amber-200 text-amber-700";
    default:
      return "bg-slate-100 border-slate-200 text-slate-600";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case UserStatus.ACTIVE:
      return "Đang hoạt động";
    case UserStatus.LOCKED:
      return "Đã khóa";
    case UserStatus.PENDING:
      return "Chờ kích hoạt";
    default:
      return status;
  }
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "U";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return `${first}${last}`.toUpperCase();
}

export default function AdminUsersPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useToast();

  const searchParamsString = searchParams.toString();
  const roleFilter = useMemo(() => searchParams.get("role") ?? "", [searchParams]);
  const statusFilter = useMemo(() => searchParams.get("status") ?? "", [searchParams]);
  const search = useMemo(() => searchParams.get("search") ?? "", [searchParams]);
  const page = useMemo(() => parsePage(searchParams.get("page")), [searchParams]);

  const [items, setItems] = useState<AdminUserListItem[]>([]);
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const loadKey = JSON.stringify([page, roleFilter, statusFilter, search, reload]);
  const [departments, setDepartments] = useState<DepartmentListItem[]>([]);
  const [sortBy, setSortBy] = useState<"fullName" | "role" | "status" | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(search);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<RoleName>(RoleName.EMPLOYEE);
  const [newDepartmentId, setNewDepartmentId] = useState("");
  const [createError, setCreateError] = useState<{ message: string; field?: "name" | "email" | "role" } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const roleInput = useRef<HTMLSelectElement>(null);
  const createErrorElement = useRef<HTMLParagraphElement>(null);
  const createdSuccessfully = useRef(false);

  const [processingUserId, setProcessingUserId] = useState<number | null>(null);
  const [lastChangedUserId, setLastChangedUserId] = useState<number | null>(null);
  const highlightedUserId = lastChangedUserId ?? Number(searchParams.get("updatedUser"));
  const sensitiveInFlight = useRef(false);
  useListReturnFocus(!loading && processingUserId == null, "admin-users-list");
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    message: string;
    onConfirm: () => void;
  }>({ open: false, message: "", onConfirm: () => {} });

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    if (createError && !createError.field) createErrorElement.current?.focus();
  }, [createError]);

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
      if (value && value.trim()) {
        params.set(key, value.trim());
      } else {
        params.delete(key);
      }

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

    const loadDepartments = async () => {
      try {
        const options = await departmentOptions();
        if (cancelled) return;
        setDepartments(options);
      } catch {
        if (cancelled) return;
        setDepartments([]);
      }
    };

    void loadDepartments();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadUsers = async () => {
      setLoading(true);
      setLoadError(null);

      try {
        const filters: AdminUserFilterParams = {
          role: roleFilter || undefined,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
          page,
          limit: PAGE_LIMIT,
        };

        const query = new URLSearchParams();
        if (filters.role) query.set("role", filters.role);
        if (filters.status) query.set("status", filters.status);
        if (filters.search) query.set("search", filters.search);
        query.set("page", String(filters.page ?? 1));
        query.set("limit", String(filters.limit ?? PAGE_LIMIT));

        const res = await api.get<PaginatedResponse<AdminUserListItem> | AdminUserListItem[]>(
          `/api/v1/admin/users?${query.toString()}`
        );

        if (cancelled) return;

        setItems(pickItems(res.data));
        setTotal(getTotal(res.data));
        setTotalPages(Math.max(1, Array.isArray(res.data) ? Math.ceil(getTotal(res.data) / PAGE_LIMIT) : res.data.totalPages));
        setLoadedKey(loadKey);
      } catch (err) {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setTotalPages(1);
        setLoadError(err instanceof ApiError ? err.apiMessage : "Không thể tải danh sách người dùng.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadUsers();

    return () => {
      cancelled = true;
    };
  }, [page, roleFilter, search, statusFilter, loadKey]);

  const handleCreateUser = async () => {
    const selectedRole = ROLE_OPTIONS.find((option) => option.value === newRole);
    if (!selectedRole) {
      setCreateError({ field: "role", message: "Chọn một vai trò hợp lệ." });
      roleInput.current?.focus();
      return;
    }

    if (!newFullName.trim()) {
      setCreateError({ field: "name", message: "Nhập họ tên của người dùng." });
      nameInput.current?.focus();
      return;
    }

    if (!newEmail.trim() || emailInput.current?.validity.typeMismatch) {
      setCreateError({ field: "email", message: "Nhập email hợp lệ." });
      emailInput.current?.focus();
      return;
    }

    setCreateError(null);
    setCreating(true);

    const departmentIdNumber = Number(newDepartmentId);

    try {
      const body: CreateUserBody = {
        fullName: newFullName.trim(),
        email: newEmail.trim(),
        roleId: await resolveRoleId(selectedRole.value),
        departmentId: Number.isFinite(departmentIdNumber) && departmentIdNumber > 0 ? departmentIdNumber : undefined,
      };
      await api.post("/api/v1/admin/users", body);
      setReload(previous => previous + 1);
      createdSuccessfully.current = true;
      setShowCreateModal(false);
      setNewFullName("");
      setNewEmail("");
      setNewRole(RoleName.EMPLOYEE);
      setNewDepartmentId("");
    } catch (err) {
      setCreateError({ message: err instanceof ApiError ? err.apiMessage : "Không thể tạo người dùng. Thử lại khi kết nối ổn định." });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleLock = (user: AdminUserListItem) => {
    if (sensitiveInFlight.current) return;
    const isLocked = user.status === UserStatus.LOCKED;
    setConfirmState({
      open: true,
      message: `${isLocked ? "Mở khóa" : "Khóa"} tài khoản ${user.fullName} (${user.email})?`,
      onConfirm: async () => {
        if (sensitiveInFlight.current) return;
        sensitiveInFlight.current = true;
        setConfirmState((prev) => ({ ...prev, open: false }));
        setProcessingUserId(user.id);
        try {
          if (isLocked) {
            const res = await api.post<UnlockUserResponse>(`/api/v1/admin/users/${user.id}/unlock`);
            setItems((prev) => prev.map((item) => (item.id === user.id ? { ...item, status: res.data.status } : item)));
            toast.success(`Đã mở khóa ${user.fullName}.`);
          } else {
            const res = await api.post<LockUserResponse>(`/api/v1/admin/users/${user.id}/lock`);
            setItems((prev) => prev.map((item) => (item.id === user.id ? { ...item, status: res.data.status } : item)));
            toast.success(`Đã khóa ${user.fullName}.`);
          }
          rememberListAnchor(`user-${user.id}`);
          setLastChangedUserId(user.id);
          if (statusFilter) setReload((value) => value + 1);
        } catch (err) {
          toast.error(err instanceof ApiError ? err.apiMessage : "Không thể thực hiện thao tác. Vui lòng thử lại.");
        } finally {
          sensitiveInFlight.current = false;
          setProcessingUserId(null);
        }
      },
    });
  };

  const handleResetPassword = (user: AdminUserListItem) => {
    setConfirmState({
      open: true,
      message: `Reset mật khẩu tạm cho ${user.fullName}?`,
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        setProcessingUserId(user.id);
        try {
          await api.post<{ message: string }>(`/api/v1/admin/users/${user.id}/reset-password`);
          toast.success(`Đã reset mật khẩu và gửi email cho ${user.email}.`);
        } catch (err) {
          toast.error(err instanceof ApiError ? err.apiMessage : "Không thể reset mật khẩu. Vui lòng thử lại.");
        } finally {
          setProcessingUserId(null);
        }
      },
    });
  };

  const activeOnPage = items.filter((user) => user.status === UserStatus.ACTIVE).length;
  const lockedOnPage = items.filter((user) => user.status === UserStatus.LOCKED).length;
  const metricsReady = !loading && !loadError && loadedKey === loadKey;
  const filtered = Boolean(roleFilter || statusFilter || search);

  const sortedItems = useMemo(() => {
    if (!sortBy) return items;
    return [...items].sort((a, b) => {
      const av = a[sortBy] ?? "";
      const bv = b[sortBy] ?? "";
      const cmp = String(av).localeCompare(String(bv), "vi");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [items, sortBy, sortDir]);

  const handleSort = (col: "fullName" | "role" | "status") => {
    if (sortBy === col) setSortDir((d) => d === "asc" ? "desc" : "asc");
    else { setSortBy(col); setSortDir("asc"); }
  };

  const SortIcon = ({ col }: { col: "fullName" | "role" | "status" }) => (
    <span className="ml-1 inline-flex opacity-50">
      {sortBy === col ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
    </span>
  );

  function renderUserActions(user: AdminUserListItem, mobile = false) {
    if (processingUserId === user.id) {
      return <span role="status" className="text-sm text-slate-600">Đang xử lý…</span>;
    }
    const query = new URLSearchParams(searchParamsString);
    query.delete("updatedUser");
    const anchor = `user-${user.id}`;
    const href = listDetailHref(`/admin/users/${user.id}`, "/admin/users", query.toString(), anchor);
    const lockLabel = user.status === UserStatus.LOCKED ? "Mở khóa" : "Khóa tài khoản";
    if (mobile) {
      const control = "inline-flex min-h-11 items-center justify-center rounded-lg px-2 py-2 text-center text-sm font-semibold motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
      return (
        <div className="flex flex-wrap items-center gap-1">
          <Link href={href} onClick={() => rememberListAnchor(anchor)} className={`${control} border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}>Xem chi tiết</Link>
          <button type="button" onClick={() => handleToggleLock(user)} className={`${control} text-slate-700 hover:bg-slate-100`}>{lockLabel}</button>
          <button type="button" onClick={() => handleResetPassword(user)} className={`${control} text-slate-700 hover:bg-slate-100`}>Reset mật khẩu</button>
        </div>
      );
    }
    return <KebabMenu items={[
      { label: "Xem chi tiết", onClick: () => { rememberListAnchor(anchor); router.push(href); } },
      { label: lockLabel, onClick: () => handleToggleLock(user), tone: user.status === UserStatus.LOCKED ? "default" : "danger" },
      { label: "Reset mật khẩu", onClick: () => handleResetPassword(user), tone: "warning" },
    ]} />;
  }


  return (
    <div className="min-w-0 space-y-5">
      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 text-white shadow-xl shadow-blue-900/10">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <h1 id="admin-users-list" tabIndex={-1} className="text-3xl font-bold tracking-tight">Quản lý nhân sự</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              Theo dõi tài khoản, phân quyền truy cập và trạng thái vận hành của toàn bộ nhân sự trong hệ thống IFMS.
            </p>
          </div>

          <button
            type="button"
            onClick={() => { setCreateError(null); setShowCreateModal(true); }}
            className="inline-flex items-center justify-center rounded-2xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-lg shadow-blue-950/10 motion-safe:transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Tạo người dùng
          </button>
        </div>
      </section>

      <details className="group">
        <summary className="cursor-pointer rounded-2xl border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50">Nhập danh sách nhân sự từ Excel</summary>
        <div className="mt-3"><ExcelImportPanel datasetCode="employees" title="Nhập nhân sự" /></div>
      </details>

      <section aria-label="Thống kê người dùng" aria-busy={loading} className="grid grid-cols-2 gap-2 sm:gap-4 md:grid-cols-4">
        <MetricCard label="Tổng theo bộ lọc" value={metricsReady ? total.toLocaleString("vi-VN") : "—"} tone="blue" />
        <MetricCard label="Đang hoạt động · trang này" value={metricsReady ? activeOnPage.toLocaleString("vi-VN") : "—"} tone="emerald" />
        <MetricCard label="Đã khóa · trang này" value={metricsReady ? lockedOnPage.toLocaleString("vi-VN") : "—"} tone="rose" />
        <MetricCard label="Bộ lọc" value={filtered ? "Đang áp dụng" : "Tất cả"} tone="indigo" />
      </section>

      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Bộ lọc nhân sự</h2>
            <p className="mt-1 text-sm text-slate-500">Lọc nhanh theo vai trò, trạng thái hoặc thông tin định danh.</p>
          </div>
          {filtered && (
            <button
              type="button"
              onClick={() => pushWithParams(new URLSearchParams())}
              className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <select
            aria-label="Vai trò nhân sự"
            value={roleFilter}
            onChange={(event) => updateParam("role", event.target.value || undefined)}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 min-w-0 text-base text-slate-900 motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <option value="">Tất cả vai trò</option>
            {ROLE_OPTIONS.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Trạng thái nhân sự"
            value={statusFilter}
            onChange={(event) => updateParam("status", event.target.value || undefined)}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 min-w-0 text-base text-slate-900 motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <option value="">Tất cả trạng thái</option>
            <option value={UserStatus.ACTIVE}>Đang hoạt động</option>
            <option value={UserStatus.LOCKED}>Đã khóa</option>
            <option value={UserStatus.PENDING}>Chờ kích hoạt</option>
          </select>

          <div className="relative sm:col-span-2">
            <svg
              className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M21 21l-4.35-4.35m1.6-5.65a7.25 7.25 0 11-14.5 0 7.25 7.25 0 0114.5 0z"
              />
            </svg>
            <input
              aria-label="Tìm nhân sự"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Tìm theo tên, email, mã nhân viên..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            />
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-1 border-b border-slate-200 bg-blue-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Danh sách người dùng</h2>
          </div>
          <span className="text-sm font-medium text-blue-700">Trang {page}/{totalPages}</span>
        </div>

        <div className="xl:hidden">
          <div className="border-b border-slate-200 px-4 py-3">
            <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
              Sắp xếp trang hiện tại
              <select
                value={sortBy ? `${sortBy}-${sortDir}` : ""}
                onChange={(event) => {
                  const [field, direction] = event.target.value.split("-") as ["fullName" | "role" | "status" | "", "asc" | "desc"];
                  setSortBy(field || null);
                  setSortDir(direction ?? "asc");
                }}
                className="min-h-11 min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <option value="">Mặc định</option>
                <option value="fullName-asc">Tên A–Z</option><option value="fullName-desc">Tên Z–A</option>
                <option value="role-asc">Vai trò A–Z</option><option value="role-desc">Vai trò Z–A</option>
                <option value="status-asc">Trạng thái A–Z</option><option value="status-desc">Trạng thái Z–A</option>
              </select>
            </label>
          </div>
          {loading ? <p role="status" className="px-4 py-8 text-center text-sm text-slate-600">Đang tải danh sách nhân sự…</p>
          : loadError ? <div role="alert" className="space-y-3 px-4 py-8 text-center text-sm text-rose-700"><p>{loadError}</p><button type="button" className="min-h-11 rounded-lg border border-rose-200 px-3 font-semibold hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-700" onClick={() => setReload((value) => value + 1)}>Thử lại</button></div>
          : !items.length ? <p role="status" className="px-4 py-8 text-center text-sm text-slate-600">Không có người dùng phù hợp bộ lọc hiện tại.</p>
          : (
            <ul aria-label="Danh sách người dùng" className="divide-y divide-slate-200">
              {sortedItems.map((user) => (
                <li key={user.id} data-return-anchor={`user-${user.id}`} tabIndex={-1} className={`grid gap-3 px-4 py-4 focus-visible:outline-2 focus-visible:outline-blue-700 ${highlightedUserId === user.id ? "bg-blue-50" : ""}`}>
                  <div className="min-w-0">
                    <h3 className="break-words text-base font-bold text-slate-950">{user.fullName}</h3>
                    <p className="break-all text-sm text-slate-600">{user.email}</p>
                    {highlightedUserId === user.id && <span className="text-xs font-semibold text-blue-800">Vừa cập nhật</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className={`rounded-full border px-2.5 py-1 text-sm font-medium ${roleBadgeClass(user.role)}`}>{roleLabel(user.role)}</span>
                    <span className={`rounded-full border px-2.5 py-1 text-sm font-medium ${statusBadgeClass(user.status)}`}>{statusLabel(user.status)}</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-slate-600">Mã nhân viên</dt><dd className="break-words font-medium text-slate-900">{user.employeeCode ?? "Chưa gán"}</dd></div>
                    <div><dt className="text-slate-600">Phòng ban</dt><dd className="break-words font-medium text-slate-900">{user.departmentName ?? "Chưa gán"}</dd></div>
                  </dl>
                  {renderUserActions(user, true)}
                </li>
              ))}
            </ul>
          )}
        </div>


        <div className="hidden xl:block">
          <table className="w-full table-fixed">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-slate-200 bg-white">
                <th scope="col" aria-sort={sortBy === "fullName" ? (sortDir === "asc" ? "ascending" : "descending") : "none"} className="w-[29%] px-3 py-2 text-left"><button type="button" className="min-h-10 rounded-md px-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600" onClick={() => handleSort("fullName")}>Nhân sự<SortIcon col="fullName" /></button></th>
                <th className="px-5 py-4 text-left text-xs font-semibold text-slate-700">Mã NV</th>
                <th scope="col" aria-sort={sortBy === "role" ? (sortDir === "asc" ? "ascending" : "descending") : "none"} className="w-[16%] px-3 py-2 text-left"><button type="button" className="min-h-10 rounded-md px-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600" onClick={() => handleSort("role")}>Vai trò<SortIcon col="role" /></button></th>
                <th className="px-5 py-4 text-left text-xs font-semibold text-slate-700">Phòng ban</th>
                <th scope="col" aria-sort={sortBy === "status" ? (sortDir === "asc" ? "ascending" : "descending") : "none"} className="w-[16%] px-3 py-2 text-left"><button type="button" className="min-h-10 rounded-md px-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600" onClick={() => handleSort("status")}>Trạng thái<SortIcon col="status" /></button></th>
                <th className="px-5 py-4 text-right text-xs font-semibold text-slate-700">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableRowSkeleton colSpan={6} rows={6} />
              ) : loadError ? (
                <tr><td colSpan={6} className="space-y-3 px-5 py-12 text-center text-sm text-rose-700"><p role="alert">{loadError}</p><button type="button" className="min-h-11 rounded-lg border border-rose-200 px-3 font-semibold hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-700" onClick={() => setReload((value) => value + 1)}>Thử lại</button></td></tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center text-sm text-slate-500">
                    Không có người dùng phù hợp bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                sortedItems.map((user) => (
                  <tr key={user.id} data-return-anchor={`user-${user.id}`} tabIndex={-1} className={`border-b border-slate-100 last:border-b-0 motion-safe:transition-colors hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-blue-700 ${highlightedUserId === user.id ? "bg-blue-50" : ""}`}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-sm font-bold text-blue-700">
                          {initials(user.fullName)}
                        </div>
                        <div>
                          <p className="break-words text-sm font-semibold text-slate-900">{user.fullName}</p>
                          <p className="mt-1 break-all text-sm text-slate-600">{user.email}</p>
                          {highlightedUserId === user.id && <span className="text-xs font-semibold text-blue-800">Vừa cập nhật</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm font-medium text-slate-600">{user.employeeCode ?? "Chưa gán"}</td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${roleBadgeClass(user.role)}`}>
                        {roleLabel(user.role)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">{user.departmentName ?? "Chưa gán"}</td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(user.status)}`}>
                        {statusLabel(user.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      {renderUserActions(user)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Hiển thị {items.length} trong tổng {total.toLocaleString("vi-VN")} người dùng
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goToPage(page - 1)}
            disabled={page <= 1}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Trước
          </button>
          <button
            type="button"
            onClick={() => goToPage(page + 1)}
            disabled={page >= totalPages}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Sau
          </button>
        </div>
      </div>

      <SideDrawer
        open={showCreateModal}
        title="Tạo người dùng mới"
        description="Hệ thống sẽ tạo mật khẩu tạm và gửi email onboarding cho người dùng."
        onClose={() => { if (!creating) setShowCreateModal(false); }}
        onClosed={() => {
          if (createdSuccessfully.current) {
            createdSuccessfully.current = false;
            toast.success("Đã tạo tài khoản mới.");
          }
        }}
        footer={
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              disabled={creating}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleCreateUser}
              disabled={creating}
              className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? "Đang tạo..." : "Tạo user"}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          {createError && (
            <p ref={createErrorElement} id="create-user-error" role="alert" tabIndex={-1} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {createError.message}
            </p>
          )}
          <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-800">
            Tài khoản mới cần email công ty hợp lệ. Phòng ban có thể để trống nếu nhân sự chưa được phân công.
          </div>

          <div>
            <label htmlFor="create-user-name" className="mb-2 block text-sm font-semibold text-slate-700">Họ tên</label>
            <input
              ref={nameInput}
              id="create-user-name"
              aria-invalid={createError?.field === "name"}
              aria-describedby={createError?.field === "name" ? "create-user-error" : undefined}
              value={newFullName}
              onChange={(event) => {
                setNewFullName(event.target.value);
                if (createError?.field === "name") setCreateError(null);
              }}
              placeholder="Nhập họ tên"
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <div>
            <label htmlFor="create-user-email" className="mb-2 block text-sm font-semibold text-slate-700">Email công ty</label>
            <input
              ref={emailInput}
              id="create-user-email"
              aria-invalid={createError?.field === "email"}
              aria-describedby={createError?.field === "email" ? "create-user-error" : undefined}
              type="email"
              value={newEmail}
              onChange={(event) => {
                setNewEmail(event.target.value);
                if (createError?.field === "email") setCreateError(null);
              }}
              placeholder="name@ifms.vn"
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="create-user-role" className="mb-2 block text-sm font-semibold text-slate-700">Vai trò</label>
              <select
                ref={roleInput}
                id="create-user-role"
                aria-invalid={createError?.field === "role"}
                aria-describedby={createError?.field === "role" ? "create-user-error" : undefined}
                value={newRole}
                onChange={(event) => setNewRole(event.target.value as RoleName)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-user-department" className="mb-2 block text-sm font-semibold text-slate-700">Phòng ban</label>
              <select
                id="create-user-department"
                value={newDepartmentId}
                onChange={(event) => setNewDepartmentId(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              >
                <option value="">Không gán phòng ban</option>
                {departments.map((department) => (
                  <option key={department.id} value={String(department.id)}>
                    {department.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </SideDrawer>

      <ConfirmModal
        open={confirmState.open}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "blue" | "emerald" | "rose" | "indigo";
}) {
  const toneClassName = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-100",
    rose: "bg-rose-50 text-rose-700 border-rose-100",
    indigo: "bg-indigo-50 text-indigo-700 border-indigo-100",
  }[tone];

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
      <div className={`mb-3 hidden h-1.5 w-10 rounded-full border sm:block ${toneClassName}`} />
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
    </div>
  );
}
