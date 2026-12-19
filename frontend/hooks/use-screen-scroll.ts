"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

export function useScreenScroll(viewKey: string) {
  const screenScrollRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const activeView = useRef(viewKey);
  const stopRestoring = useRef<(() => void) | null>(null);

  const rememberScrollPosition = useCallback(() => {
    const scroll = screenScrollRef.current;
    if (!scroll || stopRestoring.current) return;

    const top = Math.max(0, Math.min(scroll.scrollTop, scroll.scrollHeight - scroll.clientHeight));
    if (top > 0) positions.current.set(activeView.current, top);
    else positions.current.delete(activeView.current);
  }, []);

  const scrollToTop = useCallback(() => {
    stopRestoring.current?.();
    positions.current.delete(activeView.current);
    const scroll = screenScrollRef.current;
    if (!scroll) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) scroll.scrollTop = 0;
    else scroll.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const scrollToPosition = useCallback((top: number) => {
    stopRestoring.current?.();
    const scroll = screenScrollRef.current;
    if (!scroll) return;
    scroll.scrollTop = top;
    rememberScrollPosition();
  }, [rememberScrollPosition]);

  useLayoutEffect(() => {
    activeView.current = viewKey;
    const scroll = screenScrollRef.current;
    if (!scroll) return;

    const top = positions.current.get(viewKey) ?? 0;
    scroll.scrollTop = top;
    if (scroll.scrollTop >= top - 1) return;

    // A loading screen may be too short to reach the saved position yet.
    let waiting = true;
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(restore);
    const mutationObserver = new MutationObserver(() => {
      observeContent();
      restore();
    });
    const timeout = window.setTimeout(stop, 5000);

    function observeContent() {
      if (!scroll || !resizeObserver || !waiting) return;
      resizeObserver.disconnect();
      resizeObserver.observe(scroll);
      for (const child of scroll.children) resizeObserver.observe(child);
    }

    function restore() {
      if (!scroll || !waiting) return;
      scroll.scrollTop = top;
      if (scroll.scrollTop >= top - 1) stop();
    }

    function stop() {
      if (!waiting) return;
      waiting = false;
      stopRestoring.current = null;
      window.clearTimeout(timeout);
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      scroll?.removeEventListener("pointerdown", stop);
      scroll?.removeEventListener("wheel", stop);
      scroll?.removeEventListener("keydown", stop);
    }

    stopRestoring.current = stop;
    observeContent();
    mutationObserver.observe(scroll, { childList: true, subtree: true });
    scroll.addEventListener("pointerdown", stop);
    scroll.addEventListener("wheel", stop, { passive: true });
    scroll.addEventListener("keydown", stop);
    return stop;
  }, [viewKey]);

  return { screenScrollRef, rememberScrollPosition, scrollToTop, scrollToPosition };
}
