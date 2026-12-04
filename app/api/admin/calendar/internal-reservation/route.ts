import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { prisma } from "@/lib/prisma";
import { brazilDayBounds, isValidIsoCalendarDate } from "@/lib/timezone";

const bodySchema = z.object({
  roomId: z.string().min(1),
  date: z.string().refine(isValidIsoCalendarDate, "INVALID_DATE"),
  action: z.enum(["reserve", "release"]),
});

export async function POST(request: Request) {
  try {
    const session = await requireAdminSession();
    if (!(await validateAdminCsrf(request))) {
      return NextResponse.json({ ok: false, error: "INVALID_CSRF" }, { status: 403 });
    }

    const body = bodySchema.parse(await request.json());
    const { start, end } = brazilDayBounds(body.date);

    const result = await prisma.$transaction(async (tx) => {
      // Use the same per-room lock as reservations and manual blocks.
      await tx.$executeRaw\`SELECT pg_advisory_xact_lock(hashtext(\${body.roomId}))\`;

      const room = await tx.room.findUnique({
        where: { id: body.roomId },
        select: { id: true, isActive: true },
      });
      if (!room) return "ROOM_NOT_FOUND" as const;

      if (body.action === "release") {
        const existing = await tx.blockedDate.findFirst({
          where: {
            roomId: body.roomId,
            reason: "internal_reservation",
            startDate: start,
            endDate: end,
          },
          select: { id: true },
        });
        if (!existing) return "INTERNAL_RESERVATION_NOT_FOUND" as const;

        await tx.blockedDate.delete({ where: { id: existing.id } });
        await tx.adminAuditLog.create({
          data: {
            adminUserId: session.userId,
            action: "admin.calendar.internal_reservation.released",
            resource: "blocked_date",
            metadata: { roomId: body.roomId, date: body.date, reason: "internal_reservation" },
          },
        });
        return "OK" as const;
      }

      if (!room.isActive) return "ROOM_INACTIVE" as const;

      const now = new Date();
      const reservation = await tx.reservation.findFirst({
        where: {
          roomId: body.roomId,
          status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
          checkinAt: { lt: end },
          checkoutAt: { gt: start },
          OR: [
            { status: { in: ["CONFIRMED", "CHECKED_IN"] } },
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
        },
        select: { id: true },
      });
      if (reservation) return "RESERVATION_EXISTS" as const;

      const existingBlock = await tx.blockedDate.findFirst({
        where: {
          roomId: body.roomId,
          startDate: { lt: end },
          endDate: { gt: start },
        },
        select: { reason: true },
      });
      if (existingBlock) {
        return existingBlock.reason === "internal_reservation"
          ? "ALREADY_INTERNAL_RESERVED" as const
          : "DATE_ALREADY_BLOCKED" as const;
      }

      await tx.blockedDate.create({
        data: {
          roomId: body.roomId,
          startDate: start,
          endDate: end,
          reason: "internal_reservation",
        },
      });
      await tx.adminAuditLog.create({
        data: {
          adminUserId: session.userId,
          action: "admin.calendar.internal_reservation.created",
          resource: "blocked_date",
          metadata: { roomId: body.roomId, date: body.date, reason: "internal_reservation" },
        },
      });
      return "OK" as const;
    }, { isolationLevel: "Serializable", maxWait: 5000, timeout: 10000 });

    if (result === "ROOM_NOT_FOUND") return NextResponse.json({ ok: false, error: result }, { status: 404 });
    if (result === "INTERNAL_RESERVATION_NOT_FOUND") return NextResponse.json({ ok: false, error: result }, { status: 404 });
    if (result === "ROOM_INACTIVE") return NextResponse.json({ ok: false, error: result }, { status: 409 });
    if (result === "RESERVATION_EXISTS" || result === "DATE_ALREADY_BLOCKED" || result === "ALREADY_INTERNAL_RESERVED") {
      return NextResponse.json({ ok: false, error: result }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "INVALID_BRAZIL_DATETIME") {
      return NextResponse.json({ ok: false, error: "INVALID_DATE" }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: "UNKNOWN_ERROR" }, { status: 500 });
  }
}
