"use client";

import { useEffect,useRef,useState } from "react";
import { flushSync } from "react-dom";

export type PageTransition = "forward" | "back";

export function usePageTransition(page: string) {
  const [pageTransition, setPageTransition] = useState<PageTransition | null>(null);
  const pendingRouteTransition = useRef<PageTransition | null>(null);
  const viewTransitionId = useRef(0);

  function runPageTransition(direction: PageTransition, update: () => void) {
    const root = document.documentElement;
    const transitionClass = `route-view-transition-${direction}`;
    const otherTransitionClass = `route-view-transition-${direction === "forward" ? "back" : "forward"}`;
    const canUseViewTransition = typeof document.startViewTransition === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canUseViewTransition) {
      root.classList.remove("route-view-transition-forward", "route-view-transition-back");
      setPageTransition(direction);
      update();
      return;
    }

    const currentTransitionId = ++viewTransitionId.current;
    root.classList.remove(otherTransitionClass);
    root.classList.add(transitionClass);
    const finishTransition = () => {
      if (viewTransitionId.current === currentTransitionId) {
        root.classList.remove(transitionClass);
      }
    };
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        setPageTransition(null);
        update();
      });
    });
    void transition.finished.then(finishTransition, finishTransition);
  }

  useEffect(() => {
    if (!pageTransition) return;
    const timer = window.setTimeout(() => setPageTransition(null), 320);
    return () => window.clearTimeout(timer);
  }, [page, pageTransition]);

  return { pageTransition, setPageTransition, pendingRouteTransition, runPageTransition };
}
