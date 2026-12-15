import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import {
  getAdminSession,
  createAdminSessionToken,
  ADMIN_ACTIVITY_COOKIE,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { getClientIp } from "@/lib/security/request";
import { consumeRateLimit, clearRateLimit } from "@/lib/security/rateLimit";
import { prisma } from "@/lib/prisma";
import { shouldForceAdminPasswordChange } from "@/lib/adminPasswordPolicy";

type ChangePasswordBody = {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
};

function jsonError(error: string, status: number) {
  const response = NextResponse.json({ ok: false, error }, { status });
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

function meetsPasswordPolicy(password: string, email: string) {
  return (
    password.length >= (email === "nilce@pousada.local" ? 8 : 14) &&
    Buffer.byteLength(password, "utf8") <= 72 &&
    password.length <= 128 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export async function POST(request: Request) {
  if (!(await validateAdminCsrf(request))) return jsonError("CSRF_INVALID", 403);

  const session = await getAdminSession();
  if (!session) return jsonError("SESSION_EXPIRED", 401);
  if (!session.mustChangePassword) return jsonError("PASSWORD_CHANGE_NOT_REQUIRED", 409);

  const rate = await consumeRateLimit({
    scope: "admin_password_change",
    identifier: session.userId,
    limit: 5,
    windowMs: 15 * 60 * 1000,
    blockMs: 30 * 60 * 1000,
    failClosed: true,
  });
  if (!rate.ok) return jsonError("TOO_MANY_ATTEMPTS", 429);

  let body: ChangePasswordBody;
  try {
    body = (await request.json()) as ChangePasswordBody;
  } catch {
    return jsonError("INVALID_REQUEST", 400);
  }

  const currentPassword = String(body.currentPassword ?? "");
  const newPassword = String(body.newPassword ?? "");
  const confirmPassword = String(body.confirmPassword ?? "");

  if (!currentPassword || currentPassword.length > 128 || !newPassword || newPassword.length > 128) {
    return jsonError("MISSING_FIELDS", 400);
  }
  const user = await prisma.adminUser.findUnique({ where: { id: session.userId } });
  if (!user || !user.isActive || user.sessionVersion !== session.sessionVersion || !shouldForceAdminPasswordChange(user)) {
    return jsonError("SESSION_EXPIRED", 401);
  }

  if (newPassword !== confirmPassword) return jsonError("PASSWORD_CONFIRM_MISMATCH", 400);
  if (!meetsPasswordPolicy(newPassword, user.email)) return jsonError("PASSWORD_POLICY", 400);
  if (newPassword === currentPassword) return jsonError("PASSWORD_REUSE", 400);


  const currentPasswordValid = await bcrypt.compare(currentPassword, user.password);
  if (!currentPasswordValid) {
    await prisma.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "admin.password.change_failed",
        resource: "auth",
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent"),
        metadata: { reason: "current_password_invalid" },
      },
    });
    return jsonError("CURRENT_PASSWORD_INVALID", 401);
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent");

  const updatedUser = await prisma.$transaction(async (tx) => {
    const changed = await tx.adminUser.updateMany({
      where: {
        id: user.id,
        sessionVersion: session.sessionVersion,
        isActive: true,
        OR: [
          { mustChangePassword: true },
          { expiresAt: { not: null }, passwordChangedAt: null },
        ],
      },
      data: {
        password: passwordHash,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        sessionVersion: { increment: 1 },
      },
    });

    if (changed.count !== 1) return null;

    const updated = await tx.adminUser.findUnique({ where: { id: user.id } });
    if (!updated) return null;

    await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "admin.password.changed",
        resource: "auth",
        ip,
        userAgent,
        metadata: { method: "forced_first_login_rotation" },
      },
    });

    return updated;
  });

  if (!updatedUser) return jsonError("SESSION_EXPIRED", 409);

  await clearRateLimit("admin_password_change", session.userId);
  const token = await createAdminSessionToken({
    userId: updatedUser.id,
    email: updatedUser.email,
    sessionVersion: updatedUser.sessionVersion,
    mustChangePassword: false,
  });

  const response = NextResponse.json({ ok: true });
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
  response.cookies.set(ADMIN_SESSION_COOKIE, token, cookieOptions);
  response.cookies.set(ADMIN_ACTIVITY_COOKIE, String(Date.now()), cookieOptions);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  return response;
}
