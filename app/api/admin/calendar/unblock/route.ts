import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  roomId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

function dayBounds(dateIso: string) {
  const [year, month, day] = dateIso.split("-").map(Number);
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const end = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day) {
    throw new Error("INVALID_DATE");
  }
  return { start, end };
}

export async function POST(request: Request) {
  try {
    await requireAdminSession();
    if (!(await validateAdminCsrf(request))) {
      return NextResponse.json({ ok: false, error: "INVALID_CSRF" }, { status: 403 });
    }

    const body = bodySchema.parse(await request.json());
    const { start, end } = dayBounds(body.date);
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
