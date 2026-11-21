"use client";

import { useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiClientError } from "@/lib/fetch-client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/components/shop/lang-provider";
import { MailCheck } from "lucide-react";

/** Password strength: 0-3 (length / char variety / special chars) */
function passwordStrength(plain: string): 0 | 1 | 2 | 3 {
  let score = 0;
  if (plain.length >= 8) score++;
  if (/[a-z]/.test(plain) && /[A-Z]/.test(plain) && /[0-9]/.test(plain)) score++;
  if (/[^a-zA-Z0-9]/.test(plain)) score++;
  return Math.min(score, 3) as 0 | 1 | 2 | 3;
}

const STRENGTH_COLORS = ["bg-destructive", "bg-warning", "bg-info", "bg-success"] as const;

/**
 * 注册接口的响应形状（两种模式共用一个接口，形状告诉前端走哪条路）：
 *   - 默认（注册即用）：`{ user }` —— 账号已建好、会话已下发；
 *   - 严格模式（零枚举）：`{ ok, message }` —— 只受理申请，等邮件确认。
 */
interface RegisterResult {
  user?: { id: string; email: string; name: string; role: string };
  ok?: boolean;
  message?: string;
}

/** Register page (client) */
export default function RegisterPage() {
  const t = useT();
  const [submitting, setSubmitting] = useState(false);
  /**
   * 注册有两种模式，**由服务端返回的响应体形状告诉页面走哪条**（前端不猜）：
   *   - 默认（注册即用）：响应里有 `user` → 账号已建好且会话已下发 → 直接登录跳首页；
   *   - 严格模式（零枚举，需邮件确认）：响应里只有 `ok/message` → 切到「去查收邮件」。
   * 前端不自己判断模式，避免客户端与服务端口径漂移。
   */
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [resending, setResending] = useState(false);
  /** 最近一次提交成功的表单值 —— 「没收到邮件？再发一次」复用同一份值 */
  const [lastValues, setLastValues] = useState<RegisterValues | null>(null);
  /** 该邮箱已注册：给出「去登录 / 换个邮箱」的出口，而不是干巴巴一个报错 */
  const [taken, setTaken] = useState(false);
  const [takenEmail, setTakenEmail] = useState("");

  const STRENGTH_LABELS = [t("Weak"), t("Fair"), t("Good"), t("Strong")] as const;

  const registerSchema = z.object({
    email: z.string().trim().toLowerCase().email(t("Invalid email format")).max(254),
    /* 原站注册页是 4 个「只有 placeholder」的输入框：First name / Last name / E-mail / Password，
       没有框外 label。本站 users 表只有一个 name 字段，故拆成两个输入框、提交时拼成一个 name。 */
    firstName: z
      .string()
      .trim()
      .min(1, t("Please enter your first name"))
      .max(30, t("Name can be at most 30 characters")),
    lastName: z
      .string()
      .trim()
      .min(1, t("Please enter your last name"))
      .max(29, t("Name can be at most 30 characters")),
    password: z
      .string()
      .min(8, t("Password must be at least 8 characters"))
      .max(72, t("Password can be at most 72 characters"))
      .regex(/[a-z]/, t("Password must contain a lowercase letter"))
      .regex(/[A-Z]/, t("Password must contain an uppercase letter"))
      .regex(/[0-9]/, t("Password must contain a digit")),
  });

  type RegisterValues = z.infer<typeof registerSchema>;

  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", firstName: "", lastName: "", password: "" },
  });

  const password = form.watch("password");
  const strength = passwordStrength(password);

  /** 提交注册：默认模式直接建号登录，严格模式只受理申请 */
  const submitRegister = async (values: RegisterValues, honeypot: string) => {
    const res = await apiFetch<RegisterResult>("/api/auth/register", {
      method: "POST",
      // 两个输入框拼回单字段 name（服务端 users.name 只有一个）
      body: JSON.stringify({
        email: values.email,
        name: `${values.firstName} ${values.lastName}`.trim(),
        password: values.password,
        company: honeypot,
      }),
    });
    return res;
  };

  const onSubmit = async (values: RegisterValues, e?: React.BaseSyntheticEvent) => {
    setSubmitting(true);
    try {
      // 蜜罐：不进 RHF 状态，直接从 form 元素取值（对人类不可见的 input，机器人才会填）
      const formEl = e?.currentTarget as HTMLFormElement | undefined;
      const honeypot =
        (formEl?.elements.namedItem("company") as HTMLInputElement | null)?.value ?? "";
      const res = await submitRegister(values, honeypot);
      if (res.user) {
        // 默认模式：账号已建好、会话已下发 —— 顾客点一下就能逛能买（漏斗最上游不做摩擦）
        toast.success(t("Registration successful!"));
        window.dispatchEvent(new CustomEvent("auth:login"));
        // 整页导航：注册后服务端渲染的 Header 需重新读取会话
        // （router.push() 在同一 layout 内不会重渲染 layout，顶栏会残留 Login）
        window.location.href = "/";
        return;
      }
      // 严格模式：账号还没建，等邮件里的确认链接
      setLastValues(values);
      setSentEmail(values.email);
      setSent(true);
    } catch (err) {
      // 409 = 该邮箱已注册：给「去登录 / 换个邮箱」的出口，别让顾客自己猜
      if (err instanceof ApiClientError && err.status === 409) {
        setTakenEmail(values.email);
        setTaken(true);
      }
      toast.error(
        err instanceof Error ? err.message : t("Registration failed, please try again later"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 没收到确认邮件？用同一份表单值再发一次（仅严格模式会出现这个状态）。
   * 复用注册接口是刻意的：它对「已注册 / 未注册」返回完全一致的结果，
   * 所以重发不会泄露邮箱是否存在；服务端按邮箱限流（3 次/小时）也不会被刷爆。
   */
  const resend = async () => {
    if (!lastValues) return;
    setResending(true);
    try {
      await submitRegister(lastValues, "");
      toast.success(t("Confirmation link sent again — please check your inbox."));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("Failed to resend, please try again later"),
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <h1 className="text-center text-[22px] font-normal tracking-[0.01em] text-foreground">
          {t("Sign Up")}
        </h1>
        {/* 原站实测：副标题是**纯黑**，不是灰；已提交后这一步没有表单可填了 */}
        {!sent && !taken ? (
          <p className="mt-5 text-center text-[13px] text-foreground">
            {t("Please fill in the information below:")}
          </p>
        ) : null}
        {taken ? (
          /* 「该邮箱已注册」：不给顾客一句死胡同式的报错，而是直接给出两个出口 ——
             去登录（邮箱已预填）/ 换个邮箱。 */
          <div className="mt-6 flex flex-col items-center gap-4 text-center">
            <MailCheck className="h-12 w-12 text-foreground/60" />
            <h2 className="text-[17px] font-normal text-foreground">
              {t("This email is already registered — please sign in or reset your password.")}
            </h2>
            <p className="text-[13px] leading-5 text-foreground/70">
              {t(
                "Sign in with the password you used when registering, or reset it if you have forgotten it.",
              )}
            </p>
            <Button asChild className="h-[46px] w-full text-[15px]">
              <Link href={`/auth/login?email=${encodeURIComponent(takenEmail)}`}>{t("Sign in")}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-[46px] w-full text-[15px]"
              onClick={() => setTaken(false)}
            >
              {t("Use a different email")}
            </Button>
          </div>
        ) : sent ? (
          /* 「已受理，去查收邮件」状态：文案刻意不承诺账号已建好 ——
             服务端对已注册邮箱也返回同样的回执，页面不能替它下结论。 */
          <div className="mt-6 flex flex-col items-center gap-4 text-center">
            <MailCheck className="h-12 w-12 text-success" />
            <h2 className="text-[17px] font-normal text-foreground">
              {t("Check your email to confirm your registration.")}
            </h2>
            <p className="text-[13px] leading-5 text-foreground/70">
              {t(
                "We sent a confirmation link to {email}. Open it to finish creating your account.",
                { email: sentEmail },
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-[46px] w-full text-[15px]"
              disabled={resending}
              onClick={() => void resend()}
            >
              {resending ? t("Sending…") : t("Send the link again")}
            </Button>
            <Button asChild variant="outline" className="h-[46px] w-full text-[15px]">
              <Link href="/auth/login">{t("Sign in")}</Link>
            </Button>
          </div>
        ) : (
        <Form {...form}>
          <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="auth-form">
            {/* 蜜罐字段：屏幕外隐藏 + 不可聚焦；机器人自动填表会带上，服务端静默拒绝 */}
            <input
              type="text"
              name="company"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="pointer-events-none absolute left-[-9999px] top-auto h-0 w-0 opacity-0"
            />
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  {/* 原站形态：字段名是**框内 placeholder**，没有框外 label */}
                  <FormControl>
                    <Input
                      placeholder={t("First name")}
                      aria-label={t("First name")}
                      autoComplete="given-name"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input
                      placeholder={t("Last name")}
                      aria-label={t("Last name")}
                      autoComplete="family-name"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input
                      type="email"
                      placeholder={t("E-mail")}
                      aria-label={t("E-mail")}
                      autoComplete="email"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input
                      type="password"
                      placeholder={t("Password")}
                      aria-label={t("Password")}
                      autoComplete="new-password"
                      {...field}
                    />
                  </FormControl>
                  {/* 密码强度条：原站没有，属本站保留的实用增强 */}
                  {/* Note: must not go inside FormDescription (<p>) — div nesting p triggers a hydration error */}
                  <div className="space-y-1">
                    <div className="flex gap-1">
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          className={cn(
                            "h-1 flex-1 rounded-full",
                            strength > i ? STRENGTH_COLORS[strength] : "bg-muted",
                          )}
                        />
                      ))}
                    </div>
                    <span
                      className={cn(
                        "text-xs",
                        strength > 0 ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {t("Password strength")}: {STRENGTH_LABELS[strength]}
                    </span>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="h-[46px] w-full text-[15px]" disabled={submitting}>
              {submitting ? t("Signing up…") : t("Sign up")}
            </Button>
          </form>
        </Form>
        )}
        {/* 原站实测：整行（含 Login 链接）同为 60% 黑、**无下划线** */}
        <p className="mt-6 text-center text-sm text-foreground/60">
          <span>{t("Already have an account?")} </span>
          <Link href="/auth/login" className="transition-colors hover:text-foreground">
            {t("Login")}
          </Link>
        </p>
      </div>
    </div>
  );
}
