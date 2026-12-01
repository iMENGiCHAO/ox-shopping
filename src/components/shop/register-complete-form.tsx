"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/fetch-client";
import { toast } from "sonner";
import { useT } from "@/components/shop/lang-provider";

/**
 * 完成注册（安全审计 P0-3 后的新注册流程）。
 *
 * 为什么还要再输一次密码：确认链接是发到**填写的那个邮箱**的。
 * 若有人拿别人的邮箱注册，链接会落到邮箱所有者手里 —— 此时要求
 * 「再输一次注册时设置的口令」，就只有同时知道链接和口令的人能建号。
 * 邮箱被抢注时，受害者点开链接也建不出账号，自己的邮箱仍可正常注册。
 */
export function RegisterCompleteForm({ token }: { token: string }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");

  // 建号成功后会话 Cookie 已由服务端下发：整页导航让顶栏重新读取会话
  // （router.push() 在同一 layout 内不会重渲染 layout，顶栏会残留 Login）。
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("auth:login"));
      window.location.href = "/";
    }, 800);
    return () => clearTimeout(timer);
  }, [done]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setMessage(
        t("Missing registration token — please open this page through the link in the email."),
      );
      return;
    }
    setSubmitting(true);
    setMessage("");
    try {
      await apiFetch("/api/auth/register/complete", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
      toast.success(t("Registration complete!"));
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : t("Registration failed, please try again later"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="flex justify-center py-12">
        <Card className="w-full max-w-sm">
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            <CheckCircle2 className="h-16 w-16 text-success" />
            <h1 className="text-xl font-bold">{t("Registration complete!")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("Your account is ready — welcome!")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex justify-center py-12">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <h1 className="text-xl font-bold">{t("Confirm your password")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Enter the password you chose when signing up to finish creating your account.")}
          </p>
          <form onSubmit={submit} className="w-full space-y-4">
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("Password")}
              aria-label={t("Password")}
              autoComplete="current-password"
              autoFocus
              required
            />
            {message ? (
              <p className="text-sm text-destructive" role="alert">
                {message}
              </p>
            ) : null}
            <Button type="submit" className="h-[46px] w-full text-[15px]" disabled={submitting}>
              {submitting ? t("Signing up…") : t("Complete registration")}
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            <Link href="/auth/login" className="transition-colors hover:text-foreground">
              {t("Back to sign in")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
