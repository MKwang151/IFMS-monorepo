// =============================================================
// Notification API — khớp với NotificationController
// Base URL: /api/v1/notifications (context-path /api/v1 + mapping /notifications)
// =============================================================

import { api } from "@/lib/api-client";
import type { NotificationPageResponse, NotificationResponse } from "@/types";

/** GET /api/v1/notifications — Danh sách notification (PageResponse, page bắt đầu từ 1) */
export async function getNotifications(
  isRead?: boolean,
  page = 1,
  size = 20
) {
  const params = new URLSearchParams();
  if (isRead !== undefined) params.set("isRead", String(isRead));
  params.set("page", String(page));
  params.set("size", String(size));
  return api.get<NotificationPageResponse>(
    `/api/v1/notifications?${params.toString()}`
  );
}

/** GET /api/v1/notifications/unread-count — Số chưa đọc (badge) */
export async function getUnreadCount() {
  return api.get<number>("/api/v1/notifications/unread-count");
}

/** PATCH /api/v1/notifications/{id}/read — Đánh dấu đã đọc 1 noti */
export async function markAsRead(id: number) {
  return api.patch<NotificationResponse>(`/api/v1/notifications/${id}/read`);
}

/** PATCH /api/v1/notifications/read-all — Đánh dấu tất cả đã đọc */
export async function markAllAsRead() {
  return api.patch<void>("/api/v1/notifications/read-all");
}
