"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api-client";
import { getNotifications, markAllAsRead, markAsRead } from "@/lib/api";
import { useAuth } from "@/contexts/auth-context";
import { notifyReadSaved, subscribeToNotificationChanges } from "@/lib/notification-sync";
import { NotificationListResponse, NotificationResponse, NotificationType } from "@/types";
import { getNotificationTarget } from "@/lib/adapters/notification-routing";
import { formatRelativeTime } from "@/lib/format";

const PAGE_SIZE = 20;

type NotificationFilterTab = "ALL" | "UNREAD";

function getTypeIcon(type: string): React.ReactNode {
  switch (type) {
    case NotificationType.REQUEST_SUBMITTED:
    case NotificationType.REQUEST_APPROVED_BY_TL:
    case NotificationType.REQUEST_PAID:
    case NotificationType.EXPENSE_VERIFIED:
    case NotificationType.EXPENSE_PAID:
    case NotificationType.PROJECT_TOPUP_APPROVED:
    case NotificationType.DEPT_TOPUP_APPROVED:
      return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    case NotificationType.REQUEST_REJECTED:
    case NotificationType.PROJECT_TOPUP_REJECTED:
    case NotificationType.DEPT_TOPUP_REJECTED:
      return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 18L18 6M6 6l12 12" />
        </svg>
      );
    case NotificationType.SALARY_PAID:
      return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2z" />
        </svg>
      );
    case NotificationType.SECURITY_ALERT:
      return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M12 9v2m0 4h.01M10.29 3.86l-8.03 14A2 2 0 004 21h16a2 2 0 001.74-3.14l-8.03-14a2 2 0 00-3.48 0z" />
        </svg>
      );
    default:
      return (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M15 17h5l-1.4-1.4A2 2 0 0118 14.16V11a6 6 0 00-4-5.66V5a2 2 0 10-4 0v.34A6 6 0 006 11v3.16c0 .53-.21 1.04-.6 1.43L4 17h5" />
        </svg>
      );
  }
}

function getTypeIconClass(type: string): string {
  switch (type) {
    case NotificationType.REQUEST_SUBMITTED:
    case NotificationType.REQUEST_APPROVED_BY_TL:
    case NotificationType.REQUEST_PAID:
    case NotificationType.EXPENSE_VERIFIED:
    case NotificationType.EXPENSE_PAID:
    case NotificationType.PROJECT_TOPUP_APPROVED:
    case NotificationType.DEPT_TOPUP_APPROVED:
      return "border-emerald-100 bg-emerald-50 text-emerald-700";
    case NotificationType.REQUEST_REJECTED:
    case NotificationType.PROJECT_TOPUP_REJECTED:
    case NotificationType.DEPT_TOPUP_REJECTED:
      return "border-rose-100 bg-rose-50 text-rose-700";
    case NotificationType.SALARY_PAID:
      return "border-blue-100 bg-blue-50 text-blue-700";
    case NotificationType.SECURITY_ALERT:
      return "border-amber-100 bg-amber-50 text-amber-700";
    default:
      return "border-blue-100 bg-blue-50 text-blue-700";
  }
}

function toUserFacingText(value: string): string {
  return value
    .replaceAll("DEPARTMENT_TOPUP", "cấp ngân sách phòng ban")
    .replaceAll("PROJECT_TOPUP", "cấp vốn dự án")
    .replaceAll("ADVANCE", "tạm ứng")
    .replaceAll("EXPENSE", "thanh toán chi phí")
    .replaceAll("REIMBURSE", "hoàn ứng");
}

export default function NotificationsPage() {
  const { user } = useAuth();
  return user ? <NotificationList key={user.id} userId={user.id} /> : null;
}

function NotificationList({ userId }: { userId: number }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<NotificationFilterTab>("ALL");
  const [snapshot, setSnapshot] = useState<{ query: string; data: NotificationListResponse } | null>(null);
  const [loadError, setLoadError] = useState<{ query: string; message: string } | null>(null);
  const [readError, setReadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const active = useRef(false);
  const query = filter + "/" + page;
  const data = snapshot?.query === query ? snapshot.data : null;
  const notifications = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const unreadCount = snapshot?.data.unreadCount ?? 0;
  const error = loadError?.query === query ? loadError.message : "";

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const { data } = await getNotifications(filter === "UNREAD" ? false : undefined, page, PAGE_SIZE);
        if (version !== request) return;
        setLoadError(null);
        const lastPage = Math.max(1, data.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setSnapshot({ query, data });
      } catch (err) {
        if (request === version) {
          setLoadError({ query, message: err instanceof ApiError ? err.apiMessage : "Không thể tải thông báo." });
        }
      }
    }
    const unsubscribe = subscribeToNotificationChanges(userId, refresh);
    void refresh();
    return () => {
      version++;
      unsubscribe();
    };
  }, [filter, page, query, retry, userId]);

  const handleTabChange = (nextFilter: NotificationFilterTab) => {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    setPage(1);
  };

  const saveRead = async (item?: NotificationResponse) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setReadError("");
    try {
      if (!item || !item.isRead) {
        if (item) await markAsRead(item.id);
        else await markAllAsRead();
        notifyReadSaved(userId);
      }
      const target = item && getNotificationTarget(item);
      if (target && active.current) router.push(target);
    } catch (err) {
      if (active.current) {
        setReadError(err instanceof ApiError ? err.apiMessage : "Không lưu được trạng thái đã đọc. Vui lòng thử lại.");
      }
    } finally {
      busy.current = false;
      if (active.current) setSaving(false);
    }
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    setPage(nextPage);
  };

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-blue-200 bg-linear-to-br from-blue-700 via-blue-600 to-indigo-700 p-6 text-white shadow-xl shadow-blue-900/10">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-blue-50">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Notification center
            </div>
            <h1 className="text-3xl font-bold tracking-tight">Thông báo</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
              Theo dõi cập nhật yêu cầu, lương, dự án và cảnh báo hệ thống trong một luồng thông báo thống nhất.
            </p>
          </div>

          <button
            type="button"
            disabled={saving || !data || unreadCount === 0}
            onClick={() => void saveRead()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-lg shadow-blue-950/10 transition hover:bg-blue-50"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M5 13l4 4L19 7" />
            </svg>
            Đánh dấu tất cả đã đọc
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard label="Tổng thông báo" value={data ? total.toLocaleString("vi-VN") : "—"} />
        <MetricCard label="Chưa đọc" value={snapshot ? unreadCount.toLocaleString("vi-VN") : "—"} />
        <MetricCard label="Trang hiện tại" value={`${page}/${totalPages}`} />
      </section>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-blue-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Luồng thông báo</h2>
            <p className="mt-1 text-sm text-slate-500">Thông báo mới được cập nhật theo thời gian thực khi hệ thống phát sự kiện.</p>
          </div>
          <div className="flex items-center gap-2">
            <TabButton active={filter === "ALL"} onClick={() => handleTabChange("ALL")}>
              Tất cả
            </TabButton>
            <TabButton active={filter === "UNREAD"} onClick={() => handleTabChange("UNREAD")}>
              Chưa đọc ({unreadCount})
            </TabButton>
          </div>
        </div>

        {readError && <p className="px-5 py-3 text-sm text-rose-700" role="alert">{readError}</p>}
        {error && (
          <div role="alert" className="flex items-center gap-3 px-5 py-3 text-sm text-rose-700">
            {error}
            <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Thử tải lại</button>
          </div>
        )}
        {!data && !error ? (
          <div className="py-16 text-center text-sm text-slate-500">Đang tải thông báo...</div>
        ) : !data ? null : notifications.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">Không có thông báo phù hợp.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notifications.map((item) => {
              const target = getNotificationTarget(item);
              const isDemoDataNotice = item.type === NotificationType.SYSTEM && item.refType === "DEMO_DATASET";
              const displayTitle = isDemoDataNotice ? "Cập nhật hệ thống" : toUserFacingText(item.title);
              const displayMessage = isDemoDataNotice
                ? "Hệ thống có thông tin mới. Truy cập các trang chức năng để xem nội dung liên quan."
                : toUserFacingText(item.message);
              const rowClassName = `w-full px-5 py-4 text-left transition ${
                item.isRead
                  ? target
                    ? "bg-white hover:bg-blue-50/40"
                    : "bg-white"
                  : target
                    ? "bg-blue-50/70 hover:bg-blue-100/70"
                    : "bg-blue-50/50"
              }`;
              const rowContent = (
                <div className="flex items-start gap-4">
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${getTypeIconClass(item.type)}`}>
                    {getTypeIcon(item.type)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 md:text-base">{displayTitle}</p>
                        <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">{displayMessage}</p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-slate-500">{formatRelativeTime(item.createdAt)}</span>
                    </div>
                  </div>

                  {!item.isRead && <span className="mt-2 inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-blue-500" />}
                </div>
              );

              return (
                <li key={item.id}>
                  {(target || !item.isRead) ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveRead(item)}
                      className={rowClassName}
                    >
                      {rowContent}
                    </button>
                  ) : (
                    <div className={rowClassName}>{rowContent}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-col gap-3 border-t border-slate-200 bg-blue-50/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Tổng {total.toLocaleString("vi-VN")} thông báo
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePageChange(page - 1)}
              disabled={page <= 1}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Trước
            </button>
            <button
              type="button"
              onClick={() => handlePageChange(page + 1)}
              disabled={page >= totalPages}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Sau
            </button>
          </div>
        </div>
      </section>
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
