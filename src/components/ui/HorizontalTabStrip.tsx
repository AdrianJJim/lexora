"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface HorizontalTabStripProps {
  children: ReactNode;
  ariaLabel?: string;
  role?: "tablist";
  className?: string;
  listClassName?: string;
  indicatorClassName?: string;
}

export function HorizontalTabStrip({
  children,
  ariaLabel,
  role = "tablist",
  className = "",
  listClassName = "",
  indicatorClassName = "mt-1.5",
}: HorizontalTabStripProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState<{
    canScroll: boolean;
    thumbWidthPercent: number;
    thumbLeftPercent: number;
  }>({
    canScroll: false,
    thumbWidthPercent: 100,
    thumbLeftPercent: 0,
  });

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = scrollWidth - clientWidth;

    if (maxScroll <= 2 || clientWidth <= 0) {
      setScrollState((prev) =>
        prev.canScroll
          ? { canScroll: false, thumbWidthPercent: 100, thumbLeftPercent: 0 }
          : prev
      );
      return;
    }

    const thumbRatio = Math.max(0.2, Math.min(1, clientWidth / scrollWidth));
    const thumbWidthPercent = thumbRatio * 100;
    const progress = Math.max(0, Math.min(1, scrollLeft / maxScroll));
    const thumbLeftPercent = progress * (100 - thumbWidthPercent);

    setScrollState({
      canScroll: true,
      thumbWidthPercent,
      thumbLeftPercent,
    });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollState();

    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateScrollState())
        : null;
    resizeObserver?.observe(el);

    const mutationObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => updateScrollState())
        : null;
    mutationObserver?.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    window.addEventListener("resize", updateScrollState);

    return () => {
      el.removeEventListener("scroll", onScroll);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState]);

  return (
    <div className={`min-w-0 ${className}`}>
      <div
        ref={scrollRef}
        role={role}
        aria-label={ariaLabel}
        className={`flex flex-nowrap items-center overflow-x-auto no-scrollbar ${listClassName}`}
      >
        {children}
      </div>

      {scrollState.canScroll && (
        <div
          aria-hidden="true"
          className={`relative h-[3px] w-full overflow-hidden rounded-[var(--dd-radius-full)] bg-[var(--dd-border-subtle)] ${indicatorClassName}`}
        >
          <div
            className="absolute inset-y-0 rounded-[var(--dd-radius-full)] bg-[var(--dd-primary)]/75 transition-[left,width] duration-75"
            style={{
              width: `${scrollState.thumbWidthPercent}%`,
              left: `${scrollState.thumbLeftPercent}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}
