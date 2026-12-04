import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import {
  ADMIN_ACTIVITY_COOKIE,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from "@/lib/adminConstants";
import { getAdminSessionSecretValue } from "@/lib/adminSecrets";

function getSecret() {
  return new TextEncoder().encode(getAdminSessionSecretValue());
}

async function readSession(request: NextRequest): Promise<{ mustChangePassword: boolean } | null> {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const activityRaw = request.cookies.get(ADMIN_ACTIVITY_COOKIE)?.value;
  if (!token || !activityRaw) return null;

  const lastActivity = Number(activityRaw);
  if (!Number.isFinite(lastActivity)) return null;
  if (Date.now() - lastActivity > ADMIN_IDLE_TIMEOUT_SECONDS * 1000) return null;

  try {
    const verified = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    const payload = verified.payload;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      payload.role !== "admin" ||
      typeof payload.sessionVersion !== "number" ||
      !Number.isInteger(payload.sessionVersion) ||
      typeof payload.mustChangePassword !== "boolean"
    ) {
      return null;
    }
    return { mustChangePassword: payload.mustChangePassword };
  } catch {
    return null;
  }
}

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isAdminRoute = pathname.startsWith("/admin") || pathname.startsWith("/api/admin");
  if (!isAdminRoute) return NextResponse.next();

  const isLoginRoute = pathname === "/admin/login";
  const isPasswordChangeRoute = pathname === "/admin/change-password";
  const isApiAdmin = pathname.startsWith("/api/admin");
  const isLoginApi = pathname === "/api/admin/auth/login";
  const isCsrfApi = pathname === "/api/admin/auth/csrf";
  const isLogoutApi = pathname === "/api/admin/auth/logout";
  const isPasswordChangeApi = pathname === "/api/admin/auth/change-password";
  const isPublicAdminPwaAsset = pathname === "/admin/sw.js";
  const session = await readSession(request);
  const authed = session !== null;

  if (!authed && !isLoginRoute && !isLoginApi && !isCsrfApi && !isPublicAdminPwaAsset) {
    if (isApiAdmin) {
      return noStore(NextResponse.json({ ok: false, error: "SESSION_EXPIRED" }, { status: 401 }));
    }
    const loginUrl = new URL("/admin/login?reason=expired", request.url);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.set(ADMIN_SESSION_COOKIE, "", {
      httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0,
    });
    response.cookies.set(ADMIN_ACTIVITY_COOKIE, "", {
      httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0,
    });
    return noStore(response);
  }

  if (authed && isLoginRoute) {
    return noStore(NextResponse.redirect(new URL(
      session.mustChangePassword ? "/admin/change-password" : "/admin",
      request.url,
    )));
  }

  if (authed && isPasswordChangeRoute && !session.mustChangePassword) {
    return noStore(NextResponse.redirect(new URL("/admin", request.url)));
  }

  if (
    authed &&
    session.mustChangePassword &&
    !isPasswordChangeRoute &&
    !isPasswordChangeApi &&
    !isLogoutApi &&
    !isCsrfApi &&
    !isPublicAdminPwaAsset
  ) {
    if (isApiAdmin) {
      return noStore(NextResponse.json({ ok: false, error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 }));
    }
    return noStore(NextResponse.redirect(new URL("/admin/change-password", request.url)));
  }

  const response = noStore(NextResponse.next());
  if (authed) {
    response.cookies.set(ADMIN_ACTIVITY_COOKIE, String(Date.now()), {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
  }
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
