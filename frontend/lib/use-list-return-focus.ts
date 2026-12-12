"use client";

import { useEffect, useRef } from "react";

export function rememberListAnchor(anchor: string) {
  const url = new URL(window.location.href);
  url.hash = anchor;
  window.history.replaceState(window.history.state, "", url);
}

export function focusListAnchor(anchor: string, fallbackId: string) {
  const target = [...document.querySelectorAll<HTMLElement>(`[data-return-anchor="${CSS.escape(anchor)}"]`)]
    .find((element) => element.getClientRects().length > 0) ?? document.getElementById(fallbackId);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "nearest", behavior: "instant" });
}

export function useListReturnFocus(ready: boolean, fallbackId: string) {
  const restored = useRef("");
  useEffect(() => {
    if (!ready) {
      restored.current = "";
      return;
    }
    const anchor = window.location.hash.slice(1);
    if (!/^[a-z][a-z0-9-]*$/.test(anchor) || restored.current === window.location.href) return;
    const frame = requestAnimationFrame(() => {
      focusListAnchor(anchor, fallbackId);
      restored.current = window.location.href;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, fallbackId]);
}
