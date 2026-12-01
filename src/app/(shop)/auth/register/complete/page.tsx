import type { Metadata } from "next";
import { RegisterCompleteForm } from "@/components/shop/register-complete-form";

export const metadata: Metadata = {
  title: "Complete Registration",
  description: "Finish creating your account",
  robots: { index: false, follow: false },
};

interface RegisterCompletePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** 完成注册页（服务端包装：读取 token 传给客户端组件） */
export default async function RegisterCompletePage(props: RegisterCompletePageProps) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  return <RegisterCompleteForm token={token} />;
}
