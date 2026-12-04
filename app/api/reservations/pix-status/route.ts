import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/security/rateLimit";
import { getClientIp, isTrustedOrigin } from "@/lib/security/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  code: z.string().trim().min(1).max(40),
  token: z.string().trim().min(32).max(128),
});

function matchesAccessToken(expected: string, received: string) {
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json({ ok: false, error: "INVALID_ORIGIN" }, { status: 403 });
  }

  const rate = await consumeRateLimit({
    scope: "reservation_pix_status",
    identifier: getClientIp(request),
    limit: 180,
    windowMs: 60_000,
    blockMs: 60_000,
    failClosed: true,
  });
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, error: "RATE_LIMITED" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(Math.ceil(rate.retryAfterMs / 1000)) } },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }

  try {
    const reservation = await prisma.reservation.findUnique({
      where: { code: body.code },
      select: {
        publicAccessToken: true,
        status: true,
        expiresAt: true,
        payments: {
          where: { provider: "MANUAL_PIX" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true },
        },
      },
    });

    if (!reservation?.publicAccessToken || !matchesAccessToken(reservation.publicAccessToken, body.token)) {
      return NextResponse.json({ ok: false, error: "RESERVATION_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const payment = reservation.payments[0];
    if (!payment) {
      return NextResponse.json({ ok: false, error: "PAYMENT_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const confirmed =
      payment.status === "APPROVED" &&
      ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(reservation.status);
    const needsReview = payment.status === "APPROVED" && !confirmed;
    const expired =
      reservation.status === "EXPIRED" ||
      reservation.status === "CANCELLED" ||
      (reservation.status === "PENDING_PAYMENT" && reservation.expiresAt !== null && reservation.expiresAt <= new Date());

    const state = confirmed
      ? "confirmed"
      : needsReview
        ? "review"
        : expired
          ? "expired"
          : payment.status === "REJECTED"
            ? "rejected"
            : "pending";

    return NextResponse.json(
      {
        ok: true,
        state,
        reservationStatus: reservation.status,
        paymentStatus: payment.status,
        expiresAt: reservation.expiresAt?.toISOString() ?? null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json({ ok: false, error: "STATUS_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
