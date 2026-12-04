import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureRoomsSeeded } from "@/lib/reservations/ensureRoomsSeeded";
import { createPendingReservation } from "@/lib/reservations/engine";
import { getManualPixConfig } from "@/lib/pix/manualConfig";
import { createStaticPixPayload, customizeStaticPixCopyPaste } from "@/lib/pix/payload";
import { validatePixConfig } from "@/lib/pix/manualConfig";
import { prisma } from "@/lib/prisma";
import { logSecurityEvent } from "@/lib/security/logger";
import { consumeRateLimit } from "@/lib/security/rateLimit";
import { getClientIp, isTrustedOrigin } from "@/lib/security/request";

export const runtime = "nodejs";

const bodySchema = z.object({
  roomSlug: z.string().min(1),
  checkin: z.string().min(1),
  checkout: z.string().min(1),
  adults: z.coerce.number().int().min(1),
  childrenFree: z.coerce.number().int().min(0),
  childrenHalf: z.coerce.number().int().min(0),
  guest: z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(8),
    cpf: z.string().optional(),
  }),
  arrivalTime: z.string().optional(),
  notes: z.string().optional(),
  voucherCode: z.string().optional(),
});

export async function POST(request: Request) {
  // Fail closed until every existing booking is reconciled with this inventory.
  if (process.env.PUBLIC_BOOKING_ENABLED !== "true") {
    return NextResponse.json(
      { ok: false, error: "ONLINE_BOOKING_TEMPORARILY_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
  try {
    const ip = getClientIp(request);
    const originOk = isTrustedOrigin(request);
    if (!originOk) {
      logSecurityEvent("reservation.hold.invalid_origin", { ip });
      return NextResponse.json({ ok: false, error: "INVALID_ORIGIN" }, { status: 403 });
    }

    const rate = await consumeRateLimit({
      scope: "reservation_hold",
      identifier: ip,
      limit: 30,
      windowMs: 10 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
    });
    if (!rate.ok) {
      return NextResponse.json({ ok: false, error: "RATE_LIMITED", retryAfterMs: rate.retryAfterMs }, { status: 429 });
    }

    await ensureRoomsSeeded();
    const json = await request.json();
    const data = bodySchema.parse(json);
    const config = await getManualPixConfig();
    if (config.mode === "disabled") {
      return NextResponse.json({ ok:false, error:"PIX_NOT_CONFIGURED" }, {status:503});
    }
    if (!validatePixConfig(config)) {
      return NextResponse.json({ ok:false, error:"INVALID_PIX_CONFIG" }, {status:503});
    }

    const { reservation, payment } = await createPendingReservation({
      roomSlug: data.roomSlug,
      checkin: data.checkin,
      checkout: data.checkout,
      adults: data.adults,
      childrenFree: data.childrenFree,
      childrenHalf: data.childrenHalf,
      guest: data.guest,
      arrivalTime: data.arrivalTime,
      notes: data.notes,
      holdMinutes: 1440,
      paymentProvider: "MANUAL_PIX",
    });
    const pixCode = config.mode === "key"
      ? createStaticPixPayload(config, Number(payment.amount), reservation.code)
      : customizeStaticPixCopyPaste(config.copyPaste, Number(payment.amount), reservation.code);
    await prisma.payment.update({
      where: { id: payment.id },
      data: { provider: "MANUAL_PIX", pixPayload: pixCode },
    });
    const checkoutUrl = `/reserva/pix?code=${encodeURIComponent(reservation.code)}&t=${encodeURIComponent(reservation.publicAccessToken ?? "")}`;

    return NextResponse.json({
      ok:true,
      mode:"manual_pix",
      reservationCode:reservation.code,
      reservationId:reservation.id,
      pixCode,
      pixMode:config.mode,
      amount:Number(payment.amount),
      expiresAt:reservation.expiresAt?.toISOString() ?? null,
      checkoutUrl,
      message:"AGUARDANDO_COMPROVACAO_MANUAL",
    },{headers:{"Cache-Control":"no-store, max-age=0"}});
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: "INVALID_BODY", issues: error.issues }, { status: 400 });
    }

    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "ROOM_NOT_AVAILABLE") {
      return NextResponse.json({ ok: false, error: "ROOM_NOT_AVAILABLE" }, { status: 409 });
    }
    if (message === "ROOM_INACTIVE") {
      return NextResponse.json({ ok: false, error: "ROOM_INACTIVE" }, { status: 400 });
    }
    if (message === "INVALID_DATE_RANGE") {
      return NextResponse.json({ ok: false, error: "INVALID_DATE_RANGE" }, { status: 400 });
    }
    if (message === "ROOM_CAPACITY_EXCEEDED") {
      return NextResponse.json({ ok: false, error: "ROOM_CAPACITY_EXCEEDED" }, { status: 400 });
    }
    if (message === "HOUSE_MIN_GUESTS") {
      return NextResponse.json({ ok: false, error: "HOUSE_MIN_GUESTS" }, { status: 400 });
    }
    if (message === "HOUSE_MIN_NIGHTS") {
      return NextResponse.json({ ok: false, error: "HOUSE_MIN_NIGHTS" }, { status: 400 });
    }



    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
