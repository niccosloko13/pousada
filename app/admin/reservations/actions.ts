"use server";

import { Prisma } from "@prisma/client";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAuth";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";
import { approveManualPayment, confirmReservationFromAdmin } from "@/lib/reservations/engine";
import { lockRoomInventory } from "@/lib/reservations/inventory";

async function getLatestPayment(reservationId: string) {
  return prisma.payment.findFirst({
    where: { reservationId },
    orderBy: { createdAt: "desc" },
  });
}

export async function confirmReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
  if (!reservation) throw new Error("NOT_FOUND");

  const payment = await getLatestPayment(reservation.id);
  if (!payment || payment.status !== "APPROVED") {
    throw new Error("PAYMENT_NOT_APPROVED");
  }

  await confirmReservationFromAdmin(reservation.id);
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.reservation.confirmed",
    resource: "reservation",
    metadata: { reservationId },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath(`/admin/reservas/${reservation.id}`);
}

export async function cancelReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
  if (!reservation) throw new Error("NOT_FOUND");

  await prisma.$transaction(async (tx) => {
    await lockRoomInventory(tx, reservation.roomId);
    const current = await tx.reservation.findUnique({ where: { id: reservation.id }, select: { status: true } });
    if (!current || current.status === "CANCELLED" || current.status === "CHECKED_OUT") throw new Error("INVALID_STATUS");
    const approvedPayment = await tx.payment.findFirst({
      where: { reservationId: reservation.id, status: "APPROVED" },
      select: { id: true },
    });
    if (approvedPayment) throw new Error("CANCEL_NOT_ALLOWED_WITH_APPROVED_PAYMENT");

    await tx.reservation.update({
      where: { id: reservation.id },
      data: { status: "CANCELLED", expiresAt: null },
    });
    await tx.payment.updateMany({
      where: { reservationId: reservation.id, status: { not: "APPROVED" } },
      data: { status: "REJECTED" },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.reservation.cancelled",
    resource: "reservation",
    metadata: { reservationId },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath(`/admin/reservas/${reservation.id}`);
  revalidatePath("/admin/financeiro");
}

export async function checkInReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
  if (!reservation) throw new Error("NOT_FOUND");
  if (reservation.status !== "CONFIRMED") throw new Error("INVALID_STATUS");

  await prisma.$transaction(async (tx) => {
    await lockRoomInventory(tx, reservation.roomId);
    const current = await tx.reservation.findUnique({ where: { id: reservation.id }, select: { status: true } });
    if (!current || current.status !== "CONFIRMED") throw new Error("INVALID_STATUS");
    await tx.reservation.update({ where: { id: reservation.id }, data: { status: "CHECKED_IN" } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.reservation.checkin",
    resource: "reservation",
    metadata: { reservationId },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath(`/admin/reservas/${reservation.id}`);
}

export async function checkOutReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const reservationId = String(formData.get("reservationId") ?? "");
  const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
  if (!reservation) throw new Error("NOT_FOUND");
  if (reservation.status !== "CHECKED_IN") throw new Error("INVALID_STATUS");

  await prisma.$transaction(async (tx) => {
    await lockRoomInventory(tx, reservation.roomId);
    const current = await tx.reservation.findUnique({ where: { id: reservation.id }, select: { status: true } });
    if (!current || current.status !== "CHECKED_IN") throw new Error("INVALID_STATUS");
    await tx.reservation.update({ where: { id: reservation.id }, data: { status: "CHECKED_OUT" } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.reservation.checkout",
    resource: "reservation",
    metadata: { reservationId },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath(`/admin/reservas/${reservation.id}`);
}


export async function approveManualPaymentAction(formData: FormData) {
  const session = await requireAdminSession();
  const paymentId = String(formData.get("paymentId") ?? "");
  if (!paymentId) throw new Error("PAYMENT_ID_REQUIRED");

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, reservationId: true },
  });
  if (!payment) throw new Error("PAYMENT_NOT_FOUND");

  const result = await approveManualPayment(paymentId);
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: result.inventoryConflict ? "admin.manual_payment.approved_inventory_conflict" : "admin.manual_payment.approved",
    resource: "payment",
    metadata: { paymentId, reservationConfirmed: result.reservationConfirmed, inventoryConflict: result.inventoryConflict },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/reservas");
  revalidatePath("/admin/financeiro");
  revalidatePath(`/admin/reservas/${payment.reservationId}`);
}
