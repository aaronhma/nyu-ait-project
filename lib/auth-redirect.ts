export const AUTH_NEXT_COOKIE = "polytrading-auth-next";

export function safeNext(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  return value;
}
