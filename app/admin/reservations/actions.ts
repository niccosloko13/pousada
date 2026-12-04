"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAuth";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";

async function getLatestPayment(reservationId: string) {
  return prisma.payment.findFirst({
    where: { reservationId },
    orderBy: { createdAt: "desc" },
  });
}

async function updateReservationSafely(
  reservationId: string,
  nextStatus: "CONFIRMED" | "CANCELLED" | "CHECKED_IN" | "CHECKED_OUT",
) {
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new Error("NOT_FOUND");

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reservation.roomId}))`;

    if (nextStatus === "CONFIRMED") {
      if (reservation.status !== "PENDING_PAYMENT") throw new Error("INVALID_STATUS");
      if (reservation.expiresAt && reservation.expiresAt <= new Date()) throw new Error("HOLD_EXPIRED");

      const payment = await tx.payment.findFirst({
        where: { reservationId, status: "APPROVED" },
        orderBy: { createdAt: "desc" },
      });
      if (!payment) throw new Error("PAYMENT_NOT_APPROVED");

      const conflict = await tx.reservation.findFirst({
        where: {
          roomId: reservation.roomId,
          id: { not: reservationId },
          status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
          checkinAt: { lt: reservation.checkoutAt },
          checkoutAt: { gt: reservation.checkinAt },
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: new Date() } },
            { status: { in: ["CONFIRMED", "CHECKED_IN"] } },
          ],
        },
        select: { id: true },
      });
      const blocked = await tx.blockedDate.findFirst({
        where: {
          roomId: reservation.roomId,
          startDate: { lt: reservation.checkoutAt },
          endDate: { gt: reservation.checkinAt },
        },
        select: { id: true },
      });
      if (conflict || blocked) throw new Error("ROOM_NOT_AVAILABLE");
    }

    if (nextStatus === "CHECKED_IN" && reservation.status !== "CONFIRMED") throw new Error("INVALID_STATUS");
    if (nextStatus === "CHECKED_OUT" && reservation.status !== "CHECKED_IN") throw new Error("INVALID_STATUS");
    if (nextStatus === "CANCELLED" && ["CANCELLED", "CHECKED_OUT"].includes(reservation.status)) {
      throw new Error("INVALID_STATUS");
    }

    return tx.reservation.update({
      where: { id: reservationId },
      data: {
        status: nextStatus,
        ...(nextStatus === "CONFIRMED" || nextStatus === "CANCELLED" ? { expiresAt: null } : {}),
      },
    });
  }, { isolationLevel: "Serializable", maxWait: 5000, timeout: 15000 });
}

async function recordAction(sessionUserId: string, reservationId: string, action: string) {
  await writeAdminAuditLog({
    adminUserId: sessionUserId,
    action,
    resource: "reservation",
    metadata: { reservationId },
  });
  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath(`/admin/reservas/${reservationId}`);
  revalidatePath("/admin/financeiro");
}

export async function confirmReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  await updateReservationSafely(reservationId, "CONFIRMED");
  await recordAction(session.userId, reservationId, "admin.reservation.confirmed");
}

export async function cancelReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  const payment = await getLatestPayment(reservationId);
  if (payment?.status === "APPROVED") throw new Error("CANCEL_NOT_ALLOWED_WITH_APPROVED_PAYMENT");
  await updateReservationSafely(reservationId, "CANCELLED");
  if (payment && payment.status !== "APPROVED") {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "REJECTED" } });
  }
  await recordAction(session.userId, reservationId, "admin.reservation.cancelled");
}

export async function checkInReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  await updateReservationSafely(reservationId, "CHECKED_IN");
  await recordAction(session.userId, reservationId, "admin.reservation.checkin");
}

export async function checkOutReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  await updateReservationSafely(reservationId, "CHECKED_OUT");
  await recordAction(session.userId, reservationId, "admin.reservation.checkout");
}
