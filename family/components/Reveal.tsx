"use client";
import { useEffect, useRef } from "react";

/**
 * A block on the landing page that fades up when it scrolls into view (app/welcome/welcome.css,
 * .rv-ready and .in). Only a block that starts below the screen is hidden first, and only once
 * this has run, so the page reads in full without JavaScript.
 */
export function Reveal({ children, className = "", delay = 0, style }: { children: React.ReactNode; className?: string; delay?: number; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.classList.add("rv-ready");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        el.classList.add("in");
        io.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} style={{ ...style, ...(delay ? ({ "--rv-delay": `${delay}ms` } as React.CSSProperties) : null) }}>
      {children}
    </div>
  );
}
