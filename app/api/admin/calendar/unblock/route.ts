import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";
import { lockRoomInventory } from "@/lib/reservations/inventory";

const bodySchema = z.object({
  roomId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "INVALID_DATE"),
});

function dayBounds(dateIso: string) {
  const start = new Date(`${dateIso}T00:00:00.000Z`);
  const end = new Date(`${dateIso}T23:59:59.999Z`);
  return { start, end };
}

export async function POST(request: Request) {
  try {
    const session = await requireAdminSession();
    if (!(await validateAdminCsrf(request))) return NextResponse.json({ ok: false, error: "INVALID_CSRF" }, { status: 403 });

    const body = bodySchema.parse(await request.json());
    const { start, end } = dayBounds(body.date);

    const deleted = await prisma.$transaction(async (tx) => {
      const room = await tx.room.findUnique({ where: { id: body.roomId }, select: { id: true } });
      if (!room) throw new Error("ROOM_NOT_FOUND");
      await lockRoomInventory(tx, body.roomId);
      const result = await tx.blockedDate.deleteMany({
        where: {
          roomId: body.roomId,
          reason: "manual_block",
          startDate: { lte: end },
          endDate: { gte: start },
        },
      });
      return result.count;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5_000,
      timeout: 10_000,
    });

    await writeAdminAuditLog({
      adminUserId: session.userId,
      action: "admin.calendar.day_unblocked",
      resource: "room",
      metadata: { roomId: body.roomId, date: body.date, deleted },
    });
    return NextResponse.json({ ok: true, deleted });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
    if (error instanceof Error && error.message === "ROOM_NOT_FOUND") return NextResponse.json({ ok: false, error: "ROOM_NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ ok: false, error: "UNKNOWN_ERROR" }, { status: 500 });
  }
}
