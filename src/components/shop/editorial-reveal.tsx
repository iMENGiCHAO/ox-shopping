"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * EditorialReveal —— 滚动进入视口时的编辑式渐现（获奖站标配的滚动节奏）。
 * 实现：IntersectionObserver 一次性观察，进入视口加 .is-visible，CSS 负责过渡。
 * 无障碍：prefers-reduced-motion 用户直接呈现终态，不挂观察器、无位移动画；
 * 内容初始即存在于 DOM（SEO/no-JS 不受影响，CSS 隐藏仅作用于支持 JS 时）。
 */
export function EditorialReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  /** 同组元素的阶梯延迟（ms），最多 400，避免长尾拖沓。 */
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      el.classList.add("is-visible");
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`editorial-reveal ${className}`.trim()}
      style={delay ? { transitionDelay: `${Math.min(delay, 400)}ms` } : undefined}
    >
      {children}
    </div>
  );
}
