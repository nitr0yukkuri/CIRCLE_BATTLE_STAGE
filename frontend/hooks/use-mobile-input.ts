"use client";

import { useEffect, useRef, useState } from "react";

export function useMobileInput() {
  const shellRef = useRef<HTMLElement>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const originalViewport = viewportMeta?.content;
    if (isIOS && viewportMeta && originalViewport) {
      viewportMeta.content = `${originalViewport}, maximum-scale=1`;
    }

    const viewport = window.visualViewport;
    if (!viewport) return () => {
      if (viewportMeta && originalViewport) viewportMeta.content = originalViewport;
    };

    let frame = 0;
    const updateOffset = () => {
      const focused = document.activeElement;
      const isComposerInput = focused instanceof HTMLElement &&
        Boolean(focused.closest(".reply-composer.detail-composer, .message-composer")) &&
        focused.matches("input, textarea");
      const shell = shellRef.current;
      const viewportHeightDifference = window.innerHeight - viewport.height;
      if (!shell || !isComposerInput || viewport.scale > 1.01 || viewportHeightDifference < 60) {
        setKeyboardOffset(0);
        return;
      }
      setKeyboardOffset(Math.max(0, Math.round(shell.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height)));
    };
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateOffset);
    };

    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    viewport.addEventListener("resize", scheduleUpdate);
    viewport.addEventListener("scroll", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", scheduleUpdate);
      document.removeEventListener("focusout", scheduleUpdate);
      viewport.removeEventListener("resize", scheduleUpdate);
      viewport.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (viewportMeta && originalViewport) viewportMeta.content = originalViewport;
    };
  }, []);

  return { shellRef, keyboardOffset };
}
