export interface ProductionMailEnvInput {
  MAIL_PROVIDER?: unknown;
  RESEND_API_KEY?: unknown;
  SMTP_HOST?: unknown;
  SMTP_USER?: unknown;
  SMTP_PASS?: unknown;
}

export interface RuntimeMailInput {
  provider: string;
  smtp: { host: string; user: string; pass: string };
  resend: { apiKey: string };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Validate the real delivery channel, not merely a declared provider name. */
export function productionMailConfigIssues(input: ProductionMailEnvInput): string[] {
  const provider = text(input.MAIL_PROVIDER) || "console";
  if (provider === "console") {
    return ["MAIL_PROVIDER=console does not deliver production mail"];
  }
  if (provider === "resend" && !text(input.RESEND_API_KEY)) {
    return ["RESEND_API_KEY is required when MAIL_PROVIDER=resend"];
  }
  if (provider === "smtp") {
    const missing = [
      !text(input.SMTP_HOST) && "SMTP_HOST",
      !text(input.SMTP_USER) && "SMTP_USER",
      !text(input.SMTP_PASS) && "SMTP_PASS",
    ].filter((key): key is string => Boolean(key));
    if (missing.length) return [`Missing SMTP configuration: ${missing.join(", ")}`];
  }
  return [];
}

export function mailRuntimeConfigIssues(input: RuntimeMailInput): string[] {
  if (input.provider === "console") return ["Runtime mail provider is console"];
  if (input.provider === "resend" && !input.resend.apiKey.trim()) {
    return ["Runtime Resend API key is missing"];
  }
  if (input.provider === "smtp") {
    const missing = [
      !input.smtp.host.trim() && "host",
      !input.smtp.user.trim() && "user",
      !input.smtp.pass.trim() && "pass",
    ].filter((key): key is string => Boolean(key));
    if (missing.length) return [`Runtime SMTP configuration is missing: ${missing.join(", ")}`];
  }
  return [];
}
