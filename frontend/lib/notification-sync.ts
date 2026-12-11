const CHANGED = "notifications:changed";
const readKey = (userId: number) => `ifms:notifications:read:${userId}`;

export function refreshNotifications() {
  window.dispatchEvent(new Event(CHANGED));
}

export function notifyReadSaved(userId: number) {
  refreshNotifications();
  try {
    // Other tabs receive the storage event. No notification contents are shared.
    localStorage.setItem(readKey(userId), JSON.stringify([Date.now(), Math.random()]));
  } catch {
    // Visibility and periodic reconciliation also work with storage disabled.
  }
}

export function subscribeToNotificationChanges(userId: number, refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === readKey(userId)) refresh();
  };
  const refreshVisible = () => {
    if (!document.hidden) refresh();
  };
  window.addEventListener(CHANGED, refresh);
  window.addEventListener("storage", onStorage);
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", refreshVisible);
  const timer = window.setInterval(refreshVisible, 15_000);
  return () => {
    window.removeEventListener(CHANGED, refresh);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("online", refresh);
    document.removeEventListener("visibilitychange", refreshVisible);
    window.clearInterval(timer);
  };
}
