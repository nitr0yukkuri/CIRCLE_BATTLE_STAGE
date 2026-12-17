"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const REFRESH_THRESHOLD = 42;
const MAX_PULL_DISTANCE = 58;

export function usePullToRefresh(
  scrollRef: RefObject<HTMLDivElement | null>,
  viewKey: string,
  enabled: boolean,
  onRefresh: () => Promise<unknown>,
) {
  const refreshCallback = useRef(onRefresh);
  const refreshing = useRef(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  refreshCallback.current = onRefresh;

  useEffect(() => {
    const scrollElement = scrollRef.current;
    if (scrollElement === null || !enabled) {
      setPullDistance(0);
      return;
    }
    const scroll: HTMLDivElement = scrollElement;

    let startY: number | null = null;
    let isPulling = false;
    let currentPullDistance = 0;

    function isAtFeedStart() {
      const feed = scroll.querySelector<HTMLElement>(".feed-list");
      if (!feed) return scroll.scrollTop <= 0;
      const scrollTop = scroll.scrollTop;
      const feedOffset = feed.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scrollTop;
      const stickyTabsHeight = scroll.querySelector<HTMLElement>(".home-tabs")?.getBoundingClientRect().height ?? 0;
      return scrollTop <= Math.max(0, feedOffset - stickyTabsHeight) + 2;
    }

    function handleTouchStart(event: TouchEvent) {
      if (refreshing.current || !isAtFeedStart() || event.touches.length !== 1) {
        startY = null;
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) {
        startY = null;
        return;
      }
      startY = event.touches[0].clientY;
      isPulling = false;
      currentPullDistance = 0;
    }

    function handleTouchMove(event: TouchEvent) {
      if (startY === null || event.touches.length !== 1) return;
      if (!isAtFeedStart()) {
        startY = null;
        isPulling = false;
        currentPullDistance = 0;
        setPullDistance(0);
        return;
      }

      const distance = event.touches[0].clientY - startY;
      if (distance <= 0) {
        currentPullDistance = 0;
        setPullDistance(0);
        return;
      }

      if (distance > 8) {
        event.preventDefault();
        isPulling = true;
      }
      currentPullDistance = Math.min(MAX_PULL_DISTANCE, distance * 0.55);
      setPullDistance(currentPullDistance);
    }

    function handleTouchEnd() {
      startY = null;
      if (!isPulling || currentPullDistance < REFRESH_THRESHOLD || refreshing.current) {
        isPulling = false;
        currentPullDistance = 0;
        setPullDistance(0);
        return;
      }

      isPulling = false;
      refreshing.current = true;
      setIsRefreshing(true);
      setPullDistance(REFRESH_THRESHOLD);
      void refreshCallback.current().catch(() => undefined).finally(() => {
        refreshing.current = false;
        setIsRefreshing(false);
        currentPullDistance = 0;
        setPullDistance(0);
      });
    }

    function handleTouchCancel() {
      startY = null;
      isPulling = false;
      currentPullDistance = 0;
      setPullDistance(0);
    }

    scroll.addEventListener("touchstart", handleTouchStart, { passive: true });
    scroll.addEventListener("touchmove", handleTouchMove, { passive: false });
    scroll.addEventListener("touchend", handleTouchEnd, { passive: true });
    scroll.addEventListener("touchcancel", handleTouchCancel, { passive: true });
    return () => {
      scroll.removeEventListener("touchstart", handleTouchStart);
      scroll.removeEventListener("touchmove", handleTouchMove);
      scroll.removeEventListener("touchend", handleTouchEnd);
      scroll.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [enabled, scrollRef, viewKey]);

  return { pullDistance, isRefreshing };
}
