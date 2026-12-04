import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { createAdminReservation } from "@/lib/reservations/engine";

export const runtime = "nodejs";

const bodySchema = z.object({
  roomId: z.string().min(1),
  checkin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkout: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  adults: z.coerce.number().int().min(1).max(30),
  childrenFree: z.coerce.number().int().min(0).max(30),
  childrenHalf: z.coerce.number().int().min(0).max(30),
  guest: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    phone: z.string().trim().min(8).max(30),
    cpf: z.string().trim().max(20).optional(),
  }),
  amountTotal: z.coerce.number().positive().optional(),
  receivedAmount: z.coerce.number().nonnegative(),
  paymentProvider: z.enum(["MANUAL_PIX", "MANUAL_CASH", "MANUAL_TRANSFER", "MANUAL_CARD", "MANUAL_OTHER"]),
  paymentVerified: z.boolean(),
  arrivalTime: z.string().max(20).optional(),
  notes: z.string().max(2000).optional(),
});

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session || session.mustChangePassword) return NextResponse.json({ ok: false, error: "SESSION_EXPIRED" }, { status: 401 });
  if (!(await validateAdminCsrf(request))) return NextResponse.json({ ok: false, error: "CSRF_INVALID" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_BODY", issues: parsed.error.issues }, { status: 400 });

  try {
    const result = await createAdminReservation(parsed.data);
    await writeAdminAuditLog({
      adminUserId: session.userId,
      action: "admin.reservation.created_manual",
      resource: "reservation",
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
      userAgent: request.headers.get("user-agent"),
      metadata: {
        reservationId: result.reservation.id,
        reservationCode: result.reservation.code,
        roomId: result.room.id,
        amountTotal: Number(result.reservation.amountTotal),
        receivedAmount: result.receivedAmount,
        reportedReceivedAmount: result.reportedReceivedAmount,
        remainingAmount: result.remainingAmount,
      },
    });
    return NextResponse.json({ ok: true, reservationId: result.reservation.id, reservationCode: result.reservation.code }, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "RESERVATION_CREATE_FAILED";
    const messages: Record<string, string> = {
      ROOM_NOT_AVAILABLE: "Esta acomodação já está ocupada ou bloqueada nesse período.",
      ROOM_NOT_FOUND: "A acomodação não foi encontrada.",
      ROOM_INACTIVE: "Esta acomodação está desativada para novas reservas.",
      ROOM_CAPACITY_EXCEEDED: "A quantidade de hóspedes ultrapassa a capacidade da acomodação.",
      INVALID_DATE_RANGE: "Confira as datas de entrada e saída.",
      INVALID_PAYMENT_AMOUNT: "Confira o valor total e o valor já recebido.",
      HOUSE_MIN_GUESTS: "A casa para grupos exige no mínimo 10 pessoas.",
      HOUSE_MIN_NIGHTS: "A casa para grupos exige no mínimo 2 diárias.",
    };
    const status = code === "ROOM_NOT_AVAILABLE" ? 409 : 400;
    return NextResponse.json({ ok: false, error: code, message: messages[code] ?? "Não foi possível criar a reserva." }, { status });
  }
}
