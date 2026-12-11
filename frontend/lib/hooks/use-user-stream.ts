"use client";

import { useEffect } from "react";
import { fetchEventSource } from "@microsoft/fetch-event-source";
import { useAuth } from "@/contexts/auth-context";
import { useWallet } from "@/contexts/wallet-context";
import { fetchWithAuth } from "@/lib/api-client";
import { getMe } from "@/lib/auth";
import { refreshNotifications } from "@/lib/notification-sync";
import {
  NotificationEvent,
  TransactionCreatedEvent,
  WalletUpdatedEvent,
} from "@/types";

const USER_STREAM_URL = "/api/v1/users/stream";

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export function useUserStream() {
  const { user, isLoading, setUser } = useAuth();
  const userId = user?.id;
  const role = user?.role;
  const { fetchWallet, updateFromSse } = useWallet();

  useEffect(() => {
    if (isLoading || userId === undefined) return;

    const controller = new AbortController();
    let userCheck = 0;

    const syncRole = async () => {
      const check = ++userCheck;
      try {
        const current = await getMe(controller.signal);
        if (controller.signal.aborted || check !== userCheck || current?.id !== userId || !current.role || current.role === role) return;
        setUser(current);
        window.location.replace("/dashboard");
      } catch {
        // The next stream connection can recheck after a temporary API failure.
      }
    };

    const pushTransactionEvent = (payload: TransactionCreatedEvent) => {
      window.dispatchEvent(
        new CustomEvent<TransactionCreatedEvent>("wallet:transaction-created", {
          detail: payload,
        }),
      );
    };

    const pushNotificationEvent = (payload: NotificationEvent) => {
      window.dispatchEvent(
        new CustomEvent<NotificationEvent>("notifications:new", {
          detail: payload,
        }),
      );
      refreshNotifications();
    };

    const handlePayload = (eventName: string, payload: unknown) => {
      if (!isObject(payload)) return;
      if (eventName === "session.role-changed" && payload.userId === userId) {
        void syncRole();
        return;
      }

      if (eventName === "wallet.updated") {
        updateFromSse(payload as unknown as WalletUpdatedEvent);
        return;
      }

      if (eventName === "transaction.created") {
        pushTransactionEvent(payload as unknown as TransactionCreatedEvent);
        return;
      }

      if (eventName === "notification") {
        pushNotificationEvent(payload as unknown as NotificationEvent);
      }
    };

    void fetchEventSource(USER_STREAM_URL, {
      method: "GET",
      signal: controller.signal,
      openWhenHidden: true,
      fetch: fetchWithAuth,
      onopen: async (response) => {
        if (!response.ok || !response.headers.get("content-type")?.startsWith("text/event-stream")) {
          throw new Error(`SSE connect failed (${response.status})`);
        }
        refreshNotifications();
        void fetchWallet();
        void syncRole();
      },
      onmessage: (event) => {
        if (!event.data) return;
        if (event.event === "connected") return;

        try {
          const parsed = JSON.parse(event.data) as unknown;
          handlePayload(event.event ?? "", parsed);
        } catch {
          // Ignore malformed stream payloads.
        }
      },
      onclose: () => {
        if (!controller.signal.aborted) {
          throw new Error("SSE closed unexpectedly");
        }
      },
      onerror: (error) => {
        if (controller.signal.aborted) return;
        // Keep default auto-reconnect behavior from fetch-event-source.
        // Use debug level (hidden by default in devtools) to avoid repeating noise
        // from the normal retry cycle when the backend closes the SSE connection.
        console.debug("User stream error", error);
      },
    });

    return () => {
      controller.abort();
    };
  }, [fetchWallet, userId, role, isLoading, setUser, updateFromSse]);
}

