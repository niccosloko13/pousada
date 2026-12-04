import { ReservationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  addIsoDays,
  brazilDateKey,
  brazilDateTime,
  brazilDayBounds,
  brazilMonthBounds,
  formatBrazilDate,
  isoMonthDayCount,
} from "@/lib/timezone";

export type CalendarDay = {
  iso: string;
  label: string;
  dayNumber: number;
  isToday: boolean;
  isWeekend: boolean;
};

export type DayCellState = "available" | "reserved" | "internal_reserved" | "blocked";

export type DayCell = {
  state: DayCellState;
  reservationId?: string;
  reservationCode?: string;
  guestName?: string;
  checkinLabel?: string;
  checkoutLabel?: string;
  blockedId?: string;
  internalReservation?: boolean;
};

export type RoomCalendarRow = {
  roomId: string;
  roomName: string;
  roomCategory: string;
  isActive: boolean;
  cells: Record<string, DayCell>;
};

export type AvailabilityCalendar = {
  monthStart: Date;
  monthEnd: Date;
  monthLabel: string;
  days: CalendarDay[];
  rows: RoomCalendarRow[];
};

export function parseMonthInput(raw?: string) {
  const currentMonth = brazilDateKey(new Date()).slice(0, 7);
  const selected = raw && /^\d{4}-\d{2}$/.test(raw) ? raw : currentMonth;
  const [year, month] = selected.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return brazilDateTime(`${currentMonth}-01`, "12:00");
  }
  return brazilDateTime(`${selected}-01`, "12:00");
}

export function monthParam(date: Date) {
  return brazilDateKey(date).slice(0, 7);
}

export async function buildAvailabilityCalendar(monthDate: Date): Promise<AvailabilityCalendar> {
  const monthKey = monthParam(monthDate);
  const { start: monthStart, end: monthEndExclusive } = brazilMonthBounds(monthKey);
  const monthEnd = new Date(monthEndExclusive.getTime() - 1);
  const daysInMonth = isoMonthDayCount(monthKey);
  const firstDay = `${monthKey}-01`;
  const todayIso = brazilDateKey(new Date());

  const days: CalendarDay[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const iso = addIsoDays(firstDay, idx);
    const weekday = new Date(`${iso}T12:00:00Z`).getUTCDay();
    return {
      iso,
      label: formatBrazilDate(brazilDateTime(iso, "12:00"), { weekday: "short" }),
      dayNumber: idx + 1,
      isToday: iso === todayIso,
      isWeekend: weekday === 0 || weekday === 6,
    };
  });

  const blockingStatuses: ReservationStatus[] = ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"];
  const now = new Date();

  const [rooms, reservations, blockedDates] = await Promise.all([
    prisma.room.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, name: true, category: true, isActive: true },
    }),
    prisma.reservation.findMany({
      where: {
        status: { in: blockingStatuses },
        checkinAt: { lt: monthEndExclusive },
        checkoutAt: { gt: monthStart },
        OR: [
          { status: { in: ["CONFIRMED", "CHECKED_IN"] } },
          { expiresAt: null },
          { expiresAt: { gt: now } },
        ],
      },
      select: {
        id: true,
        code: true,
        roomId: true,
        checkinAt: true,
        checkoutAt: true,
        customer: { select: { name: true } },
      },
    }),
    prisma.blockedDate.findMany({
      where: {
        startDate: { lt: monthEndExclusive },
        endDate: { gt: monthStart },
      },
      select: {
        id: true,
        roomId: true,
        startDate: true,
        endDate: true,
        reason: true,
      },
    }),
  ]);

  const rows: RoomCalendarRow[] = rooms.map((room) => {
    const roomReservations = reservations.filter((r) => r.roomId === room.id);
    const roomBlocks = blockedDates.filter((b) => b.roomId === room.id);
    const cells: Record<string, DayCell> = {};

    days.forEach((day) => {
      const { start, end } = brazilDayBounds(day.iso);
      const reservation = roomReservations.find((r) => r.checkinAt < end && r.checkoutAt > start);
      if (reservation) {
        cells[day.iso] = {
          state: "reserved",
          reservationId: reservation.id,
          reservationCode: reservation.code,
          guestName: reservation.customer.name,
          checkinLabel: formatBrazilDate(reservation.checkinAt, { day: "2-digit", month: "2-digit" }),
          checkoutLabel: formatBrazilDate(reservation.checkoutAt, { day: "2-digit", month: "2-digit" }),
        };
        return;
      }

      const blocked = roomBlocks.find((b) => b.startDate < end && b.endDate > start);
      if (blocked) {
        if (blocked.reason === "internal_reservation") {
          cells[day.iso] = {
            state: "internal_reserved",
            blockedId: blocked.id,
            internalReservation: true,
            guestName: "Uso interno da pousada",
          };
        } else {
          cells[day.iso] = { state: "blocked", blockedId: blocked.id };
        }
        return;
      }

      cells[day.iso] = { state: "available" };
    });

    return {
      roomId: room.id,
      roomName: room.name,
      roomCategory: room.category,
      isActive: room.isActive,
      cells,
    };
  });

  const monthLabel = formatBrazilDate(monthStart, { month: "long", year: "numeric" });
  return { monthStart, monthEnd, monthLabel, days, rows };
}
