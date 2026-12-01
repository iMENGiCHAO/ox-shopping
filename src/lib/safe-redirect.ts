/** Only same-origin application URLs may be used after login. */
export function safeInternalNext(raw: string | null | undefined, siteUrl: string): string {
  const value = raw?.trim() ?? "";
  if (!value || /[\u0000-\u001F\u007F\\]/.test(value)) return "/";
  try {
    const base = new URL(siteUrl);
    const target = new URL(value, base);
    if (target.origin !== base.origin || !target.pathname.startsWith("/")) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}
