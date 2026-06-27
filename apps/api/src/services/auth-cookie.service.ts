import type { Request, Response } from "express";
import { env } from "../config/env.js";

export const refreshCookieName = "ibms.refresh";

function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.SECURE_COOKIES,
    sameSite: "strict" as const,
    path: "/api/auth",
    domain: env.COOKIE_DOMAIN,
    maxAge: env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000
  };
}

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(refreshCookieName, token, cookieOptions());
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(refreshCookieName, cookieOptions());
}

export function readRefreshCookie(req: Request) {
  const cookieHeader = req.get("cookie");
  if (!cookieHeader) return undefined;
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${refreshCookieName}=`));
  return entry ? decodeURIComponent(entry.slice(refreshCookieName.length + 1)) : undefined;
}
