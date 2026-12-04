import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";
import { lockRoomInventory } from "@/lib/reservations/inventory";

export const runtime = "nodejs";

const nullableMoney = z.preprocess(
  (value) => value === "" || value === undefined || value === null ? null : Number(value),
  z.number().finite().nonnegative().nullable(),
);

const roomSchema = z.object({
  slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(2000),
  category: z.enum(["casal", "familia", "casa"]),
  capacity: z.coerce.number().int().min(1).max(30),
  bedSummary: z.string().trim().min(2).max(300),
  pricingModel: z.enum(["por_noite", "por_pessoa"]),
  pricePerNight: nullableMoney,
  pricePerPerson: nullableMoney,
  breakfastIncluded: z.boolean(),
  isActive: z.boolean(),
}).superRefine((value, ctx) => {
  const amount = value.pricingModel === "por_pessoa" ? value.pricePerPerson : value.pricePerNight;
  if (amount === null || amount <= 0) {
    ctx.addIssue({ code: "custom", path: [value.pricingModel === "por_pessoa" ? "pricePerPerson" : "pricePerNight"], message: "Informe uma tarifa maior que zero." });
  }
});

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await getAdminSession();
  if (!session || session.mustChangePassword) return NextResponse.json({ ok: false, error: "SESSION_EXPIRED" }, { status: 401 });
  if (!(await validateAdminCsrf(request))) return NextResponse.json({ ok: false, error: "CSRF_INVALID" }, { status: 403 });

  const parsed = roomSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_BODY", issues: parsed.error.issues }, { status: 400 });

  const { id } = await params;
  try {
    const room = await prisma.$transaction(async (tx) => {
      const current = await tx.room.findUnique({ where: { id }, select: { id: true } });
      if (!current) throw new Error("ROOM_NOT_FOUND");
      await lockRoomInventory(tx, id);
      const futureReservations = await tx.reservation.findMany({
        where: {
          roomId: id,
          status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
          checkoutAt: { gt: new Date() },
        },
        select: { adults: true, childrenFree: true, childrenHalf: true },
      });
      const largestCurrentParty = futureReservations.reduce(
        (largest, reservation) => Math.max(largest, reservation.adults + reservation.childrenFree + reservation.childrenHalf),
        0,
      );
      if (parsed.data.capacity < largestCurrentParty) throw new Error("ROOM_CAPACITY_IN_USE");
      return tx.room.update({ where: { id }, data: parsed.data });
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5_000,
      timeout: 10_000,
    });

    await writeAdminAuditLog({
      adminUserId: session.userId,
      action: "admin.room.updated",
      resource: "room",
      metadata: { roomId: room.id, slug: room.slug, name: room.name, isActive: room.isActive },
    });
    return NextResponse.json({ ok: true, room: { ...room, pricePerNight: room.pricePerNight ? Number(room.pricePerNight) : null, pricePerPerson: room.pricePerPerson ? Number(room.pricePerPerson) : null } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "ROOM_NOT_FOUND") return NextResponse.json({ ok: false, error: message }, { status: 404 });
    if (message === "ROOM_CAPACITY_IN_USE") return NextResponse.json({ ok: false, error: message }, { status: 409 });
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ ok: false, error: "SLUG_ALREADY_EXISTS" }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: "ROOM_UPDATE_FAILED" }, { status: 500 });
  }
}
