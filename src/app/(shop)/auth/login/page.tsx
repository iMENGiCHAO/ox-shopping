import type { Metadata } from "next";
import { LoginForm } from "@/components/shop/login-form";
import { getT, getLang } from "@/lib/shop-i18n-server";
import { getSiteSettings, pickLang } from "@/server/services/settings.service";
import { brandFallback, env } from "@/lib/env";
import { safeInternalNext } from "@/lib/safe-redirect";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // 描述按当前语言 + 站点品牌生成，不写死英文与品牌名
  const lang = await getLang();
  const settings = await getSiteSettings();
  const brand = pickLang(settings.siteName, lang).trim() || brandFallback;
  return {
    title: t("Login"),
    description: t("Sign in to your {brand} account", { brand }),
    robots: { index: false, follow: false },
  };
}

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** 登录页(服务端包装：读取 next 参数传给客户端表单) */
export default async function LoginPage(props: LoginPageProps) {
  const searchParams = await props.searchParams;
  const rawNext = typeof searchParams.next === "string" ? searchParams.next : "";
  // 字符串前缀检查不足以阻止 /\evil.example 这类浏览器标准化后的站外跳转。
  const next = safeInternalNext(rawNext, env.SITE_URL);

  // 邮箱预填：注册页发现「该邮箱已注册」时把顾客送到这里并带上邮箱，省一次手输。
  // 只接受看起来像邮箱的短字符串，避免把任意 query 灌进输入框。
  const rawEmail = typeof searchParams.email === "string" ? searchParams.email.trim() : "";
  const email =
    rawEmail.length > 0 && rawEmail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : "";

  return <LoginForm next={next} email={email} />;
}
