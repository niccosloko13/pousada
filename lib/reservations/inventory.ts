import type { Prisma } from "@prisma/client";

export type InventoryRange = {
  checkin: Date;
  checkout: Date;
};

export function dateRangesOverlap(first: InventoryRange, second: InventoryRange) {
  return first.checkin < second.checkout && first.checkout > second.checkin;
}

export async function lockRoomInventory(tx: Prisma.TransactionClient, roomId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${roomId}))`;
}

export async function expireRoomHolds(tx: Prisma.TransactionClient, roomId: string, now = new Date()) {
  await tx.reservation.updateMany({
    where: { roomId, status: "PENDING_PAYMENT", expiresAt: { lte: now } },
    data: { status: "EXPIRED", expiresAt: null },
  });
}

export async function findReservationConflict(
  tx: Prisma.TransactionClient,
  roomId: string,
  range: InventoryRange,
  excludeReservationId?: string,
  now = new Date(),
) {
  return tx.reservation.findFirst({
    where: {
      roomId,
      ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
      checkinAt: { lt: range.checkout },
      checkoutAt: { gt: range.checkin },
      OR: [
        { status: { not: "PENDING_PAYMENT" } },
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
    select: { id: true, code: true, status: true, checkinAt: true, checkoutAt: true },
  });
}

export async function findBlockedConflict(
  tx: Prisma.TransactionClient,
  roomId: string,
  range: InventoryRange,
) {
  return tx.blockedDate.findFirst({
    where: {
      roomId,
      startDate: { lt: range.checkout },
      endDate: { gt: range.checkin },
    },
    select: { id: true, startDate: true, endDate: true, reason: true },
  });
}

export async function assertRoomInventoryAvailable(
  tx: Prisma.TransactionClient,
  roomId: string,
  range: InventoryRange,
  excludeReservationId?: string,
) {
  await lockRoomInventory(tx, roomId);
  await expireRoomHolds(tx, roomId);
  const [reservation, blocked] = await Promise.all([
    findReservationConflict(tx, roomId, range, excludeReservationId),
    findBlockedConflict(tx, roomId, range),
  ]);
  if (reservation || blocked) throw new Error("ROOM_NOT_AVAILABLE");
}
