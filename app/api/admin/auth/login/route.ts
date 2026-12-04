import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { ADMIN_ACTIVITY_COOKIE, ADMIN_SESSION_COOKIE, ADMIN_SESSION_TTL_SECONDS, createAdminSessionToken } from "@/lib/adminAuth";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { assertAdminLoginRateLimit, clearAdminLoginAttempts } from "@/lib/adminRateLimit";
import { getClientIp } from "@/lib/security/request";
import { prisma } from "@/lib/prisma";
import { canUseTemporaryAdminBootstrap, shouldForceAdminPasswordChange } from "@/lib/adminPasswordPolicy";

type LoginBody = {
  email?: string;
  username?: string;
  password?: string;
};

const DUMMY_PASSWORD_HASH = "$2a$12$ODdVNmlZisKkpJey0gMwNupzIMFYFc21dh5Eo3aHVn/7mZ13ha1jO";

function unauthorized() {
  return NextResponse.json({ ok: false, error: "INVALID_CREDENTIALS" }, { status: 401 });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent");
  const csrfOk = await validateAdminCsrf(request);
  if (!csrfOk) {
    return NextResponse.json({ ok: false, error: "CSRF_INVALID" }, { status: 403 });
  }

  let body: LoginBody;
  try {
    body = (await request.json()) as LoginBody;
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_REQUEST" }, { status: 400 });
  }

  const identifier = String(body.username ?? body.email ?? "").trim().toLowerCase();
  const email = identifier === "adm¶»§q«^At <= new Date()) || !valid) {
    await writeAdminAuditLog({
      adminUserId: user?.id ?? null,
      action: "admin.login.failed",
      resource: "auth",
      ip,
      userAgent,
      metadata: { reason: "invalid_credentials", email },
    });
    return unauthorized();
  }

  const updatedUser = bootstrapCredentialUsed
    ? await prisma.adminUser.update({
        where: { id: user.id },
        data: {
          password: await bcrypt.hash(password, 12),
          mustChangePassword: true,
          passwordChangedAt: null,
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      })
    : await prisma.adminUser.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

  await clearAdminLoginAttempts(ip, email);
  const mustChangePassword = shouldForceAdminPasswordChange(updatedUser);
  const token = await createAdminSessionToken({
    userId: updatedUser.id,
    email: updatedUser.email,
    sessionVersion: updatedUser.sessionVersion,
    mustChangePassword,
  });

  await writeAdminAuditLog({
    adminUserId: updatedUser.id,
    action: "admin.login.success",
    resource: "auth",
    ip,
    userAgent,
    metadata: { email: updatedUser.email, forcedPasswordChange: mustChangePassword, bootstrapCredentialUsed },
  });

  const response = NextResponse.json({ ok: true, mustChangePassword });
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env¶»§q«^