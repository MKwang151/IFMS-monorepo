"use client";

import { useEffect, useState } from "react";
import { getUnreadCount } from "@/lib/api/notification";
import { subscribeToNotificationChanges } from "@/lib/notification-sync";

export function useUnreadNotificationCount(userId: number | undefined) {
  const [result, setResult] = useState<{userId: number; count: number} | null>(null);
  useEffect(() => {
    if (userId === undefined) return;
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const { data } = await getUnreadCount();
        if (request === version && userId !== undefined) setResult({userId, count: data});
      } catch {
        // Keep the last confirmed count while the service is unavailable.
      }
    }
    const unsubscribe = subscribeToNotificationChanges(userId, refresh);
    void refresh();
    return () => {
      version++;
      unsubscribe();
    };
  }, [userId]);
  return result && result.userId === userId ? result.count : 0;
}
