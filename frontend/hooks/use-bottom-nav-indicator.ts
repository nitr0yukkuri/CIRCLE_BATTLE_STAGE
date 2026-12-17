"use client";

import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export function useBottomNavIndicator(page: string, bottomNavRef: RefObject<HTMLElement | null>, bottomNavIndicatorRef: RefObject<HTMLSpanElement | null>) {
  useLayoutEffect(() => {
    const nav = bottomNavRef.current;
    const indicator = bottomNavIndicatorRef.current;
    const activeItem = nav?.querySelector<HTMLElement>(".nav-active");
    if (!nav || !indicator || !activeItem) return;

    const updateIndicator = () => {
      const navRect = nav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      const navStyle = window.getComputedStyle(nav);
      const borderLeft = Number.parseFloat(navStyle.borderLeftWidth) || 0;
      const borderTop = Number.parseFloat(navStyle.borderTopWidth) || 0;
      indicator.style.width = `${Math.max(0, itemRect.width - 6)}px`;
      indicator.style.height = `${Math.max(0, itemRect.height - 4)}px`;
      indicator.style.transform = `translate3d(${itemRect.left - navRect.left - borderLeft + 3}px, ${itemRect.top - navRect.top - borderTop + 2}px, 0)`;
    };

    updateIndicator();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateIndicator);
    resizeObserver?.observe(nav);
    resizeObserver?.observe(activeItem);
    window.addEventListener("resize", updateIndicator);
    let readyFrame = 0;
    if (!indicator.classList.contains("is-ready")) {
      readyFrame = window.requestAnimationFrame(() => {
        indicator.classList.add("is-ready");
        nav.classList.add("has-moving-indicator");
      });
    }

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateIndicator);
      if (readyFrame) window.cancelAnimationFrame(readyFrame);
    };
  }, [page]);

}
