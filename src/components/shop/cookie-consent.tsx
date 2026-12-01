"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/shop/lang-provider";
import { apiFetch } from "@/lib/fetch-client";
import { toast } from "sonner";

const CONSENT_KEY = "cookie-consent";

/**
 * Cookie consent banner: shown when localStorage has no record; resettable on /policies/cookies.
 *
 * 页脚「Cookie Consent」按原站实测指向 `?preview_privacy_banner=1`（原站点击该链接
 * 会重新唤起同意横幅，而不是打开政策页）——该链接用原生 <a> 全页导航（见 footer.tsx
 * 的 hard 链接），组件挂载时读取 query 强制展示，供用户随时改选。
 * 注意：这里刻意不用 useSearchParams（它会让整棵子树在静态渲染下 bailout 成
 * fallback，实测横幅会完全不渲染）。
 */
export function CookieConsent() {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const forceOpen =
        new URLSearchParams(window.location.search).get("preview_privacy_banner") === "1";
      if (forceOpen || !localStorage.getItem(CONSENT_KEY)) setVisible(true);
    } catch {
      /* private mode ignore */
    }
  }, []);

  /**
   * 把横幅的实际高度写进 CSS 变量 `--cookie-banner-h`，并给 body 挂标记类。
   *
   * 为什么必须有这个：横幅是 `fixed bottom-0`，**不占文档流** —— 页面底部
   * （页脚）不会为它让位。滚动到底时，横幅那 95% 不透明的**白底**正好压在
   * 黑色页脚底部（桌面 73px / 移动 137px），视觉上就是「页脚底下留了一条白」，
   * 大爷 2026-10-22 反馈的「底栏后面不同尺寸窗口下有留白」正是此物。
   *
   * 处理方式：给内容容器加 `padding-bottom: var(--cookie-banner-h)`，
   * 让页脚整体上移、横幅落在一段等高的空白垫底区域上 —— 页脚完整可见，
   * 横幅也仍然常驻可见（GDPR 语义不变）。
   *
   * 高度必须**实测**（ResizeObserver）：移动端横幅是竖排两行，明显比桌面高，
   * 写死一个数值要么留缝、要么遮挡。
   */
  useLayoutEffect(() => {
    if (!visible) return;
    const el = boxRef.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty(
        "--cookie-banner-h",
        `${Math.ceil(el.getBoundingClientRect().height)}px`,
      );
      document.body.classList.add("has-cookie-banner");
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--cookie-banner-h");
      document.body.classList.remove("has-cookie-banner");
    };
  }, [visible]);

  if (!visible) return null;

  const accept = async (value: "all" | "necessary") => {
    setPending(true);
    try {
      // 跟踪授权以服务端 Cookie 为准；localStorage 只负责横幅展示状态。
      await apiFetch("/api/consent", { method: "POST", body: JSON.stringify({ value }) });
      try {
        localStorage.setItem(CONSENT_KEY, value);
      } catch {
        /* private mode ignore */
      }
      setVisible(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("Failed to save cookie preferences"));
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      ref={boxRef}
      className="editorial-cookie-bar fixed inset-x-0 bottom-0 z-50 border-t bg-background p-4"
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
        <p className="text-center text-sm text-muted-foreground sm:text-left">
          {t(
            'We use cookies to improve your browsing experience and analyze traffic. Clicking "Accept all" means you agree to our use of cookies. See our',
          )}{" "}
          <Link href="/policies/cookies" className="underline underline-offset-2">
            {t("Cookie Policy")}
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void accept("necessary")}
          >
            {t("Necessary only")}
          </Button>
          <Button size="sm" disabled={pending} onClick={() => void accept("all")}>
            {t("Accept all")}
          </Button>
        </div>
      </div>
    </div>
  );
}
