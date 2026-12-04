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
  if (payment) {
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

export async function approveManualPixAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  if (!reservationId) throw new Error("INVALID_RESERVATION");

  const result = await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new Error("NOT_FOUND");

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reservation.roomId}))`;

    if (!["PENDING_PAYMENT", "EXPIRED"].includes(reservation.status)) {
      throw new Error("PRE_RESERVATION_EXPIRED_OR_CHANGED");
    }

    const payment = await tx.payment.findFirst({
      where: { reservationId, provider: "MANUAL_PIX" },
      orderBy: { createdAt: "desc" },
    });
    if (!payment || payment.status !== "PENDING") {
      throw new Error("MANUAL_PIX_PAYMENT_NOT_PENDING");
    }

    const now = new Date();
    const conflict = await tx.reservation.findFirst({
      where: {
        id: { not: reservation.id },
        roomId: reservation.roomId,
        status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
        checkinAt: { lt: reservation.checkoutAt },
        checkoutAt: { gt: reservation.checkinAt },
        OR: [
          { status: { in: ["CONFIRMED", "CHECKED_IN"] } },
          { expiresAt: null },
          { expiresAt: { gt: now } },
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

    const inventoryConflict = Boolean(conflict || blocked);
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "APPROVED" },
    });
    await tx.reservation.update({
      where: { id: reservationId },
      data: {
        status: inventoryConflict ? "EXPIRED" : "CONFIRMED",
        expiresAt: null,
      },
    });
    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        reservationId,
        type: inventoryConflict ? "payment.approved_inventory_conflict" : "manual_pix.payment_verified_by_admin",
        payload: {
          adminUserId: session.userId,
          verifiedAt: now.toISOString(),
          inventoryConflict,
          reason: conflict ? "ROOM_ALREADY_RESERVED" : blocked ? "ROOM_BLOCKED" : null,
          manualPix: true,
        },
      },
    });

    return { payment, confirmed: !inventoryConflict };
  }, { isolationLevel: "Serializable", maxWait: 5000, timeout: 15000 });

  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.payment.manual_pix_verified",
    resource: "payment",
    metadata: { reservationId, paymentId: result.payment.id, confirmed: result.confirmed },
  });

  for (const path of ["/admin", "/admin/reservas", "/admin/calendario", "/admin/financeiro", `/admin/reservas/${reservationId}`]) {
    revalidatePath(path);
  }
}