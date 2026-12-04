import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSessionSecretValue } from "@/lib/adminSecrets";
import { shouldForceAdminPasswordChange } from "@/lib/adminPasswordPolicy";
import {
  ADMIN_ACTIVITY_COOKIE,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from "@/lib/adminConstants";

export {
  ADMIN_ACTIVITY_COOKIE,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from "@/lib/adminConstants";

type AdminJwtPayload = {
  sub: string;
  email: string;
  role: "admin";
  sessionVersion: number;
  mustChangePassword: boolean;
};

function getSessionSecret() {
  return new TextEncoder().encode(getAdminSessionSecretValue());
}

export async function createAdminSessionToken(input: {
  userId: string;
  email: string;
  sessionVersion: number;
  mustChangePassword: boolean;
}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    email: input.email,
    role: "admin",
    sessionVersion: input.sessionVersion,
    mustChangePassword: input.mustChangePassword,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(input.userId)
    .setIssuedAt(now)
    .setExpirationTime(now + ADMIN_SESSION_TTL_SECONDS)
    .sign(getSessionSecret());
}

export async function verifyAdminSessionToken(token: string) {
  const verified = await jwtVerify<AdminJwtPayload>(token, getSessionSecret(), { algorithms: ["HS256"] });
  const payload = verified.payload;
  if (
    !payload.sub ||
    !payload.email ||
    payload.role !== "admin" ||
    typeof payload.sessionVersion !== "number" ||
    !Number.isInteger(payload.sessionVersion) ||
    typeof payload.mustChangePassword !== "boolean"
  ) {
    throw new Error("INVALID_ADMIN_SESSION");
  }
  return {
    userId: payload.sub,
    email: payload.email,
    sessionVersion: payload.sessionVersion,
    mustChangePassword: payload.mustChangePassword,
    exp: payload.exp ?? 0,
  };
}

export async function setAdminSessionCookie(token: string) {
  const store = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
  store.set(ADMIN_SESSION_COOKIE, token, options);
  store.set(ADMIN_ACTIVITY_COOKIE, String(Date.now()), options);
}

export async function clearAdminSessionCookie() {
  const store = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
  store.set(ADMIN_SESSION_COOKIE, "", options);
  store.set(ADMIN_ACTIVITY_COOKIE, "", options);
}

export async function getAdminSession() {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;
  const activityRaw = store.get(ADMIN_ACTIVITY_COOKIE)?.value;
  if (!token || !activityRaw) return null;

  const lastActivity = Number(activityRaw);
  if (!Number.isFinite(lastActivity)) return null;
  if (Date.now() - lastActivity > ADMIN_IDLE_TIMEOUT_SECONDS * 1000) return null;

  try {
    const tokenSession = await verifyAdminSessionToken(token);
    const user = await prisma.adminUser.findUnique({
      where: { id: tokenSession.userId },
      select: {
        email: true,
        isActive: true,
        sessionVersion: true,
        mustChangePassword: true,
        passwordChangedAt: true,
        expiresAt: true,
      },
    });

    if (!user || !user.isActive || (user.expiresAt && user.expiresAt <= new Date()) || user.sessionVersion !== tokenSession.sessionVersion) return null;

    return {
      ...tokenSession,
      email: user.email,
      mustChangePassword: shouldForceAdminPasswordChange(user),
    };
  } catch {
    return null;
  }
}

export async function requireAdminSession() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.mustChangePassword) redirect("/admin/change-password");
  return session;
}
