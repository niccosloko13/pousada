import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { prisma } from "@/lib/prisma";
import { brazilDayBounds } from "@/lib/timezone";

const bodySchema = z.object({
  roomId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});


export async function POST(request: Request) {
  try {
    await requireAdminSession();
    if (!(await validateAdminCsrf(request))) {
      return NextResponse.json({ ok: false, error: "INVALID_CSRF" }, { status: 403 });
    }

    const body = bodySchema.parse(await request.json());
    let bounds: { start: Date; end: Date };
    try {
      bounds = brazilDayBounds(body.date);
    } catch {
      return NextResponse.json({ ok: false, error: "INVALID_DATE" }, { status: 400 });
    }
    const { start, end } = bounds;
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${body.roomId}))`;
      const room = await tx.room.findUnique({ where: { id: body.roomId }, select: { id: true } });
      if (!room) return "ROOM_NOT_FOUND" as const;
      await tx.blockedDate.deleteMany({
        where: {
          roomId: body.roomId,
          reason: "manual_block",
          startDate: { lt: end },
          endDate: { gt: start },
        },
      });
      return "OK" as const;
    }, { isolationLevel: "Serializable", maxWait: 5000, timeout: 10000 });

    if (result === "ROOM_NOT_FOUND") return NextResponse.json({ ok: false, error: result }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
    if (error instanceof Error && error.message === "INVALID_DATE") return NextResponse.json({ ok: false, error: "INVALID_DATE" }, { status: 400 });
    return NextResponse.json({ ok: false, error: "UNKNOWN_ERROR" }, { status: 500 });
  }
}
