import { Prisma, ReservationStatus } from "@prisma/client";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { validateHouseRules } from "@/lib/reservations/businessRules";
import { computeStayPricing } from "@/lib/reservations/pricing";
import { assertRoomInventoryAvailable, expireRoomHolds, findReservationConflict, lockRoomInventory } from "@/lib/reservations/inventory";

function parseStayDate(date: string, time: "13:00:00" | "15:00:00") {
  const parsed = new Date(`${date}T${time}`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("INVALID_DATE_RANGE");
  }
  return parsed;
}

type DateRange = {
  checkin: Date;
  checkout: Date;
};

export async function checkAvailability(roomId: string, range: DateRange) {
  const blockingStatuses: ReservationStatus[] = ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"];

  const now = new Date();
  const conflictingReservation = await prisma.reservation.findFirst({
    where: {
      roomId,
      status: { in: blockingStatuses },
      checkinAt: { lt: range.checkout },
      checkoutAt: { gt: range.checkin },
      OR: [
        { status: { not: "PENDING_PAYMENT" } },
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
  });

  const blocked = await prisma.blockedDate.findFirst({
    where: {
      roomId,
      AND: [{ startDate: { lt: range.checkout } }, { endDate: { gt: range.checkin } }],
    },
  });

  return {
    available: !conflictingReservation && !blocked,
    conflictingReservation,
    blocked,
  };
}

export async function holdInventory(roomId: string, range: DateRange) {
  // Today "hold" is modeled as creating a PENDING_PAYMENT reservation row (see createPendingReservation).
  // This helper keeps the API explicit for future channel managers / external inventory locks.
  return checkAvailability(roomId, range);
}

export async function releaseExpiredReservations() {
  const now = new Date();

  await prisma.reservation.updateMany({
    where: {
      status: "PENDING_PAYMENT",
      expiresAt: { lt: now },
    },
    data: {
      status: "EXPIRED",
      expiresAt: null,
    },
  });
}

export async function releaseExpiredReservation(reservationId: string) {
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) return { ok: false as const, reason: "NOT_FOUND" as const };
    await lockRoomInventory(tx, reservation.roomId);
    if (reservation.status !== "PENDING_PAYMENT" || !reservation.expiresAt || reservation.expiresAt > new Date()) {
      return { ok: true as const, noop: true as const };
    }
    await tx.reservation.updateMany({
      where: { id: reservationId, status: "PENDING_PAYMENT", expiresAt: { lte: new Date() } },
      data: { status: "EXPIRED", expiresAt: null },
    });
    return { ok: true as const };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5_000,
    timeout: 10_000,
  });
}

export async function createPendingReservation(input: {
  roomSlug: string;
  checkin: string;
  checkout: string;
  adults: number;
  childrenFree: number;
  childrenHalf: number;
  guest: { name: string; email: string; phone: string; cpf?: string };
  arrivalTime?: string;
  notes?: string;
  holdMinutes?: number;
}) {
  await releaseExpiredReservations();

  const room = await prisma.room.findUnique({ where: { slug: input.roomSlug } });
  if (!room) throw new Error("ROOM_NOT_FOUND");
  if (!room.isActive) throw new Error("ROOM_INACTIVE");

  const checkinAt = parseStayDate(input.checkin, "13:00:00");
  const checkoutAt = parseStayDate(input.checkout, "15:00:00");
  if (Number.isNaN(checkinAt.getTime()) || Number.isNaN(checkoutAt.getTime()) || checkoutAt <= checkinAt || input.checkout <= input.checkin) {
    throw new Error("INVALID_DATE_RANGE");
  }

  const totalGuests = input.adults + input.childrenFree + input.childrenHalf;
  if (totalGuests > room.capacity) {
    throw new Error("ROOM_CAPACITY_EXCEEDED");
  }

  const availability = await checkAvailability(room.id, { checkin: checkinAt, checkout: checkoutAt });
  if (!availability.available) {
    throw new Error("ROOM_NOT_AVAILABLE");
  }

  const pricing = computeStayPricing(room, input.checkin, input.checkout, input.adults, input.childrenFree, input.childrenHalf);
  if (!Number.isFinite(pricing.total) || pricing.total <= 0) throw new Error("PRICE_NOT_CONFIGURED");
  const total = Number(pricing.total.toFixed(2));
  const signalAmount = Number((total * 0.5).toFixed(2));
  const remainingAtCheckin = Number((total - signalAmount).toFixed(2));
  const houseRules = validateHouseRules({
    category: room.category,
    totalGuests,
    nights: pricing.nights,
  });
  if (!houseRules.ok) {
    if (houseRules.reason === "HOUSE_MIN_GUESTS") throw new Error("HOUSE_MIN_GUESTS");
    if (houseRules.reason === "HOUSE_MIN_NIGHTS") throw new Error("HOUSE_MIN_NIGHTS");
  }

  const expiresAt = new Date(Date.now() + (input.holdMinutes ?? 20) * 60 * 1000);

  const code = createSecureReservationCode();
  const publicAccessToken = crypto.randomBytes(24).toString("hex");

  return prisma.$transaction(
    async (tx) => {
    await assertRoomInventoryAvailable(tx, room.id, { checkin: checkinAt, checkout: checkoutAt });
    const currentRoom = await tx.room.findUnique({ where: { id: room.id }, select: { id: true, isActive: true, capacity: true } });
    if (!currentRoom || !currentRoom.isActive) throw new Error("ROOM_INACTIVE");
    if (totalGuests > currentRoom.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");

    const customer = await tx.customer.upsert({
      where: { email: input.guest.email },
      create: {
        email: input.guest.email,
        name: input.guest.name,
        phone: input.guest.phone,
        cpf: input.guest.cpf,
      },
      update: {
        name: input.guest.name,
        phone: input.guest.phone,
        cpf: input.guest.cpf,
      },
    });

    const reservation = await tx.reservation.create({
      data: {
        code,
        publicAccessToken,
        channel: "DIRECT_WEB",
        externalId: null,
        roomId: room.id,
        customerId: customer.id,
        checkinAt,
        checkoutAt,
        nights: pricing.nights,
        adults: input.adults,
        childrenFree: input.childrenFree,
        childrenHalf: input.childrenHalf,
        amountTotal: new Prisma.Decimal(total.toFixed(2)),
        breakdown: {
          ...pricing,
          paymentPlan: {
            model: "fifty_fifty_pre_reserva",
            signalPercent: 50,
            signalAmount,
            remainingAtCheckin,
          },
        } as unknown as Prisma.JsonObject,
        status: "PENDING_PAYMENT",
        expiresAt,
        arrivalTime: input.arrivalTime,
        notes: input.notes,
      },
    });

    await tx.reservationGuest.create({
      data: {
        reservationId: reservation.id,
        name: input.guest.name,
        email: input.guest.email,
        phone: input.guest.phone,
      },
    });

    const payment = await tx.payment.create({
      data: {
        reservationId: reservation.id,
        amount: new Prisma.Decimal(signalAmount.toFixed(2)),
        status: "PENDING",
        provider: "MERCADOPAGO",
      },
    });

    return { reservation, payment, pricing, room, customer };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5_000,
      timeout: 15_000,
    },
  );
}

export async function createExternalBookingReservation(input: {
  roomId: string;
  externalId: string;
  checkinAt: Date;
  checkoutAt: Date;
  guest: { name: string; email: string; phone: string };
  adults: number;
  childrenFree: number;
  childrenHalf: number;
  amountTotal: number;
  notes?: string;
}) {
  const checkin = input.checkinAt;
  const checkout = input.checkoutAt;
  if (Number.isNaN(checkin.getTime()) || Number.isNaN(checkout.getTime()) || checkout <= checkin) {
    throw new Error("INVALID_DATE_RANGE");
  }
  const room = await prisma.room.findUnique({
    where: { id: input.roomId },
    select: { id: true, isActive: true, capacity: true, category: true },
  });
  if (!room) throw new Error("ROOM_NOT_FOUND");
  if (!room.isActive) throw new Error("ROOM_INACTIVE");
  const totalGuests = input.adults + input.childrenFree + input.childrenHalf;
  if (totalGuests > room.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");
  const nights = Math.max(1, Math.ceil((checkout.getTime() - checkin.getTime()) / (24 * 60 * 60 * 1000)));
  const houseRules = validateHouseRules({ category: room.category, totalGuests, nights });
  if (!houseRules.ok) throw new Error(houseRules.reason);

  return prisma.$transaction(
    async (tx) => {
      await assertRoomInventoryAvailable(tx, input.roomId, { checkin, checkout });
      const currentRoom = await tx.room.findUnique({ where: { id: input.roomId }, select: { id: true, isActive: true, capacity: true } });
      if (!currentRoom || !currentRoom.isActive) throw new Error("ROOM_INACTIVE");
      if (totalGuests > currentRoom.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");

      const customer = await tx.customer.upsert({
        where: { email: input.guest.email },
        create: {
          email: input.guest.email,
          name: input.guest.name,
          phone: input.guest.phone,
        },
        update: {
          name: input.guest.name,
          phone: input.guest.phone,
        },
      });

      const reservation = await tx.reservation.create({
        data: {
          code: createSecureReservationCode(),
          publicAccessToken: crypto.randomBytes(24).toString("hex"),
          channel: "BOOKING_COM",
          externalId: input.externalId,
          externalSource: "booking",
          roomId: input.roomId,
          customerId: customer.id,
          checkinAt: checkin,
          checkoutAt: checkout,
          nights,
          adults: input.adults,
          childrenFree: input.childrenFree,
          childrenHalf: input.childrenHalf,
          amountTotal: new Prisma.Decimal(input.amountTotal.toFixed(2)),
          breakdown: {
            source: "booking_import",
            syncedAt: new Date().toISOString(),
          } as Prisma.JsonObject,
          status: "CONFIRMED",
          notes: input.notes,
        },
      });

      await tx.reservationGuest.create({
        data: {
          reservationId: reservation.id,
          name: input.guest.name,
          email: input.guest.email,
          phone: input.guest.phone,
        },
      });

      return reservation;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5_000,
      timeout: 15_000,
    },
  );
}

function createSecureReservationCode() {
  return `PP-${crypto.randomBytes(5).toString("base64url").toUpperCase()}`;
}

export async function createFreeTestReservation(input: {
  roomSlug: string;
  checkin: string;
  checkout: string;
  adults: number;
  childrenFree: number;
  childrenHalf: number;
  guest: { name: string; email: string; phone: string; cpf?: string };
  arrivalTime?: string;
  notes?: string;
}) {
  const testNotes = [input.notes, "[TESTE_GRATIS]"].filter(Boolean).join(" ");
  const base = await createPendingReservation({
    ...input,
    notes: testNotes,
    holdMinutes: 5,
  });

  const patchedBreakdown = {
    ...(base.reservation.breakdown as Record<string, unknown>),
    subtotal: Number(base.reservation.amountTotal),
    discount: Number(base.reservation.amountTotal),
    total: 0,
    voucherCode: "GRATIS",
    testReservation: true,
  };

  const updated = await prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.update({
      where: { id: base.reservation.id },
      data: {
        amountTotal: new Prisma.Decimal("0.00"),
        breakdown: patchedBreakdown as Prisma.JsonObject,
        status: "CONFIRMED",
        expiresAt: null,
      },
    });

    const payment = await tx.payment.update({
      where: { id: base.payment.id },
      data: {
        amount: new Prisma.Decimal("0.00"),
        status: "APPROVED",
        mpPaymentId: `TEST-GRATIS-${reservation.code}`,
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        type: "payment.waived_test",
        payload: { voucherCode: "GRATIS", mode: "test" },
        reservationId: reservation.id,
      },
    });

    return { reservation, payment };
  });

  return {
    reservation: updated.reservation,
    payment: updated.payment,
    room: base.room,
    customer: base.customer,
    pricing: base.pricing,
  };
}

export async function confirmReservation(reservationId: string) {
  await confirmReservationFromAdmin(reservationId);
}

export async function confirmReservationFromPayment(reservationId: string, mpPaymentId: string) {
  return prisma.$transaction(async (tx) => {
    const initialReservation = await tx.reservation.findUnique({ where: { id: reservationId }, select: { roomId: true } });
    if (!initialReservation) throw new Error("RESERVATION_NOT_FOUND");

    await lockRoomInventory(tx, initialReservation.roomId);
    await expireRoomHolds(tx, initialReservation.roomId);

    const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new Error("RESERVATION_NOT_FOUND");

    const payment = await tx.payment.findFirst({
      where: { reservationId },
      orderBy: { createdAt: "desc" },
    });
    if (!payment) throw new Error("PAYMENT_NOT_FOUND");

    if (payment.status === "APPROVED" && payment.mpPaymentId === mpPaymentId && reservation.status === "CONFIRMED") {
      return { payment, reservationConfirmed: true, idempotent: true, inventoryConflict: false };
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "APPROVED", mpPaymentId },
    });

    if (reservation.status === "CANCELLED" || reservation.status === "CHECKED_OUT" || reservation.status === "CHECKED_IN") {
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          type: "payment.approved_after_reservation_closed",
          payload: { mpPaymentId, reservationStatus: reservation.status, requiresManualReview: true },
          reservationId,
        },
      });
      return { payment, reservationConfirmed: false, idempotent: false, inventoryConflict: false };
    }

    const conflict = await findReservationConflict(
      tx,
      reservation.roomId,
      { checkin: reservation.checkinAt, checkout: reservation.checkoutAt },
      reservation.id,
    );
    const blocked = await tx.blockedDate.findFirst({
      where: {
        roomId: reservation.roomId,
        startDate: { lt: reservation.checkoutAt },
        endDate: { gt: reservation.checkinAt },
      },
      select: { id: true },
    });

    if (conflict || blocked) {
      await tx.reservation.update({
        where: { id: reservationId },
        data: { status: "EXPIRED", expiresAt: null },
      });
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          type: "payment.approved_inventory_conflict",
          payload: {
            mpPaymentId,
            conflictingReservationCode: conflict?.code ?? null,
            blockedDateId: blocked?.id ?? null,
            requiresManualRefundOrRelocation: true,
          },
          reservationId,
        },
      });
      return { payment, reservationConfirmed: false, idempotent: false, inventoryConflict: true };
    }

    await tx.reservation.update({
      where: { id: reservationId },
      data: { status: "CONFIRMED", expiresAt: null },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        type: "payment.approved",
        payload: { mpPaymentId },
        reservationId,
      },
    });

    return { payment, reservationConfirmed: true, idempotent: false, inventoryConflict: false };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5_000,
    timeout: 15_000,
  });
}


export async function approveManualPayment(paymentId: string) {
  return prisma.$transaction(async (tx) => {
    const initialPayment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, reservationId: true },
    });
    if (!initialPayment) throw new Error("PAYMENT_NOT_FOUND");
    const initialReservation = await tx.reservation.findUnique({
      where: { id: initialPayment.reservationId },
      select: { roomId: true },
    });
    if (!initialReservation) throw new Error("RESERVATION_NOT_FOUND");

    await lockRoomInventory(tx, initialReservation.roomId);
    await expireRoomHolds(tx, initialReservation.roomId);

    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { reservation: true },
    });
    if (!payment) throw new Error("PAYMENT_NOT_FOUND");
    if (!String(payment.provider).startsWith("MANUAL_")) throw new Error("PAYMENT_NOT_MANUAL");

    const reservation = payment.reservation;
    if (payment.status === "APPROVED" && reservation.status === "CONFIRMED") {
      return { reservationConfirmed: true, inventoryConflict: false, idempotent: true };
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "APPROVED" },
    });

    if (reservation.status === "CANCELLED" || reservation.status === "CHECKED_OUT" || reservation.status === "CHECKED_IN") {
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          type: "payment.manual_payment.approved_after_reservation_closed",
          payload: { reservationStatus: reservation.status, requiresManualReview: true },
          reservationId: reservation.id,
        },
      });
      return { reservationConfirmed: false, inventoryConflict: false, idempotent: false };
    }

    const conflict = await findReservationConflict(
      tx,
      reservation.roomId,
      { checkin: reservation.checkinAt, checkout: reservation.checkoutAt },
      reservation.id,
    );
    const blocked = await tx.blockedDate.findFirst({
      where: {
        roomId: reservation.roomId,
        startDate: { lt: reservation.checkoutAt },
        endDate: { gt: reservation.checkinAt },
      },
      select: { id: true },
    });

    if (conflict || blocked) {
      await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: "EXPIRED", expiresAt: null },
      });
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          type: "payment.manual_payment.approved_inventory_conflict",
          payload: {
            conflictingReservationCode: conflict?.code ?? null,
            blockedDateId: blocked?.id ?? null,
            requiresManualRefundOrRelocation: true,
          },
          reservationId: reservation.id,
        },
      });
      return { reservationConfirmed: false, inventoryConflict: true, idempotent: false };
    }

    await tx.reservation.update({
      where: { id: reservation.id },
      data: { status: "CONFIRMED", expiresAt: null },
    });
    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        type: "payment.manual_payment.approved",
        payload: { verifiedByAdmin: true },
        reservationId: reservation.id,
      },
    });
    return { reservationConfirmed: true, inventoryConflict: false, idempotent: false };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5_000,
    timeout: 15_000,
  });
}


export async function confirmReservationFromAdmin(reservationId: string) {
  return prisma.$transaction(async (tx) => {
    const initialReservation = await tx.reservation.findUnique({ where: { id: reservationId }, select: { roomId: true } });
    if (!initialReservation) throw new Error("RESERVATION_NOT_FOUND");

    await lockRoomInventory(tx, initialReservation.roomId);
    await expireRoomHolds(tx, initialReservation.roomId);

    const reservation = await tx.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new Error("RESERVATION_NOT_FOUND");
    if (reservation.status === "CONFIRMED") return { reservation, alreadyConfirmed: true };
    if (reservation.status !== "PENDING_PAYMENT" && reservation.status !== "EXPIRED") {
      throw new Error("RESERVATION_NOT_CONFIRMABLE");
    }
    const latestPayment = await tx.payment.findFirst({
      where: { reservationId },
      orderBy: { createdAt: "desc" },
      select: { status: true },
    });
    if (!latestPayment || latestPayment.status !== "APPROVED") throw new Error("PAYMENT_NOT_APPROVED");

    const conflict = await findReservationConflict(
      tx,
      reservation.roomId,
      { checkin: reservation.checkinAt, checkout: reservation.checkoutAt },
      reservation.id,
    );
    const blocked = await tx.blockedDate.findFirst({
      where: {
        roomId: reservation.roomId,
        startDate: { lt: reservation.checkoutAt },
        endDate: { gt: reservation.checkinAt },
      },
      select: { id: true },
    });
    if (conflict || blocked) throw new Error("ROOM_NOT_AVAILABLE");

    const updated = await tx.reservation.update({
      where: { id: reservationId },
      data: { status: "CONFIRMED", expiresAt: null },
    });
    return { reservation: updated, alreadyConfirmed: false };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5_000,
    timeout: 15_000,
  });
}

export async function createAdminReservation(input: {
  roomId: string;
  checkin: string;
  checkout: string;
  adults: number;
  childrenFree: number;
  childrenHalf: number;
  guest: { name: string; email: string; phone: string; cpf?: string };
  amountTotal?: number;
  receivedAmount: number;
  paymentProvider: "MANUAL_PIX" | "MANUAL_CASH" | "MANUAL_TRANSFER" | "MANUAL_CARD" | "MANUAL_OTHER";
  paymentVerified: boolean;
  arrivalTime?: string;
  notes?: string;
}) {
  const room = await prisma.room.findUnique({ where: { id: input.roomId } });
  if (!room) throw new Error("ROOM_NOT_FOUND");
  if (!room.isActive) throw new Error("ROOM_INACTIVE");

  const checkinAt = parseStayDate(input.checkin, "13:00:00");
  const checkoutAt = parseStayDate(input.checkout, "15:00:00");
  if (Number.isNaN(checkinAt.getTime()) || Number.isNaN(checkoutAt.getTime()) || checkoutAt <= checkinAt || input.checkout <= input.checkin) {
    throw new Error("INVALID_DATE_RANGE");
  }

  const totalGuests = input.adults + input.childrenFree + input.childrenHalf;
  if (totalGuests > room.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");

  const pricing = computeStayPricing(room, input.checkin, input.checkout, input.adults, input.childrenFree, input.childrenHalf);
  const total = Number((input.amountTotal ?? pricing.total).toFixed(2));
  const received = Number(input.receivedAmount.toFixed(2));
  if (!Number.isFinite(total) || total <= 0 || received < 0 || received > total) {
    throw new Error("INVALID_PAYMENT_AMOUNT");
  }

  const houseRules = validateHouseRules({ category: room.category, totalGuests, nights: pricing.nights });
  if (!houseRules.ok) throw new Error(houseRules.reason);

  const code = createSecureReservationCode();
  const publicAccessToken = crypto.randomBytes(24).toString("hex");

  return prisma.$transaction(async (tx) => {
    await assertRoomInventoryAvailable(tx, room.id, { checkin: checkinAt, checkout: checkoutAt });
    const currentRoom = await tx.room.findUnique({ where: { id: room.id }, select: { id: true, isActive: true, capacity: true } });
    if (!currentRoom || !currentRoom.isActive) throw new Error("ROOM_INACTIVE");
    if (totalGuests > currentRoom.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");

    const customer = await tx.customer.upsert({
      where: { email: input.guest.email },
      create: {
        email: input.guest.email,
        name: input.guest.name,
        phone: input.guest.phone,
        cpf: input.guest.cpf,
      },
      update: {
        name: input.guest.name,
        phone: input.guest.phone,
        cpf: input.guest.cpf,
      },
    });

    const reservation = await tx.reservation.create({
      data: {
        code,
        publicAccessToken,
        channel: "OTHER",
        externalSource: "admin_manual",
        roomId: room.id,
        customerId: customer.id,
        checkinAt,
        checkoutAt,
        nights: pricing.nights,
        adults: input.adults,
        childrenFree: input.childrenFree,
        childrenHalf: input.childrenHalf,
        amountTotal: new Prisma.Decimal(total.toFixed(2)),
        breakdown: {
          ...pricing,
          paymentPlan: {
            model: "admin_manual",
            reportedReceivedAmount: received,
            receivedAmount: input.paymentVerified ? received : 0,
            remainingAmount: Number((total - (input.paymentVerified ? received : 0)).toFixed(2)),
          },
        } as unknown as Prisma.JsonObject,
        status: "CONFIRMED",
        expiresAt: null,
        arrivalTime: input.arrivalTime,
        notes: input.notes,
      },
    });

    await tx.reservationGuest.create({
      data: {
        reservationId: reservation.id,
        name: input.guest.name,
        email: input.guest.email,
        phone: input.guest.phone,
      },
    });

    if (received > 0 && input.paymentVerified) {
      const receivedPayment = await tx.payment.create({
        data: {
          reservationId: reservation.id,
          provider: input.paymentProvider,
          amount: new Prisma.Decimal(received.toFixed(2)),
          status: "APPROVED",
        },
      });
      await tx.paymentEvent.create({
        data: {
          paymentId: receivedPayment.id,
          type: "payment.admin_received_verified",
          payload: { verifiedByAdmin: true, source: "admin_manual" },
          reservationId: reservation.id,
        },
      });
    }

    const verifiedReceived = input.paymentVerified ? received : 0;
    const remaining = Number((total - verifiedReceived).toFixed(2));
    const pendingAmount = remaining;
    if (pendingAmount > 0) {
      const pendingPayment = await tx.payment.create({
        data: {
          reservationId: reservation.id,
          provider: input.paymentProvider,
          amount: new Prisma.Decimal(pendingAmount.toFixed(2)),
          status: "PENDING",
        },
      });
      if (received > 0 && !input.paymentVerified) {
        await tx.paymentEvent.create({
          data: {
            paymentId: pendingPayment.id,
            type: "payment.admin_amount_reported_unverified",
            payload: { reportedAmount: received, verifiedByAdmin: false, source: "admin_manual" },
            reservationId: reservation.id,
          },
        });
      }
    }

    return { reservation, customer, room, pricing, receivedAmount: verifiedReceived, reportedReceivedAmount: received, remainingAmount: remaining };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: 5_000,
    timeout: 15_000,
  });
}
