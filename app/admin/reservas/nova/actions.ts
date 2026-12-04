"use server";

import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";
import { computeStayPricing } from "@/lib/reservations/pricing";
import { validateHouseRules } from "@/lib/reservations/businessRules";

const schema = z.object({
  roomId: z.string().min(1),
  checkin: z.iso.date(),
  checkout: z.iso.date(),
  name: z.string().trim().min(2).max(150),
  email: z.email().max(254).transform(x => x.toLowerCase()),
  phone: z.string().trim().min(8).max(30),
  adults: z.coerce.number().int().min(1).max(30),
  childrenFree: z.coerce.number().int().min(0).max(30),
  childrenHalf: z.coerce.number().int().min(0).max(30),
  source: z.enum(["reception", "whatsapp", "telephone", "booking", "airbnb", "other"]),
  notes: z.string().trim().max(1500).default(""),
});

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export async function createManualReservationAction(formData: FormData) {
  const session = await requireAdminSession();
  const input = schema.parse(Object.fromEntries(formData.entries()));
  if (!validDate(input.checkin) || !validDate(input.checkout)) throw new Error("INVALID_DATES");
  const [ci, co] = [new Date(input.checkin + "T13:00:00-03:00"), new Date(input.checkout + "T15:00:00-03:00")];
  const nights = Math.round((new Date(input.checkout + "T12:00:00-03:00").getTime() - new Date(input.checkin + "T12:00:00-03:00").getTime()) / 86400000);
  if (nights < 1 || nights > 120 || co <= ci) throw new Error("INVALID_DATE_RANGE");
  if (ci < new Date(Date.now() - 24 * 3600000)) throw new Error("CHECKIN_IN_PAST");

  const result = await prisma.$transaction(async tx => {
    const room = await tx.room.findUnique({ where: { id: input.roomId } });
    if (!room || !room.isActive) throw new Error("ROOM_UNAVAILABLE");
    const guests = input.adults + input.childrenFree + input.childrenHalf;
    if (guests > room.capacity) throw new Error("ROOM_CAPACITY_EXCEEDED");
    const rules = validateHouseRules({ category: room.category, totalGuests: guests, nights });
    if (!rules.ok) throw new Error(rules.reason);

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${room.id}))`;
    const existing = await tx.reservation.findFirst({
      where: {
        roomId: room.id,
        checkinAt: { lt: co },
        checkoutAt: { gt: ci },
        status: { in: ["PENDING_PAYMENT","CONFIRMED","CHECKED_IN"] },
        OR: [
          {status: {in:["CONFIRMED","CHECKED_IN"]}},
          {expiresAt: null},
          {expiresAt: {gt:new Date()}},
        ],
      },
      select: { id: true },
    });
    const blocked = await tx.blockedDate.findFirst({
      where: { roomId:room.id, startDate:{lt:co}, endDate:{gt:ci} },
      select:{id:true},
    });
    if(existing || blocked) throw new Error("ROOM_NOT_AVAILABLE");

    const pricing = computeStayPricing(room,input.checkin,input.checkout,input.adults,input.childrenFree,input.childrenHalf);
    if (!Number.isFinite(pricing.total) || pricing.total <= 0) throw new Error("INVALID_ROOM_RATE");
    const customer = await tx.customer.upsert({
      where:{email:input.email},
      create:{email:input.email,name:input.name,phone:input.phone},
      update:{name:input.name,phone:input.phone},
    });
    const channel = input.source === "booking" ? "BOOKING_COM" : input.source === "airbnb" ? "AIRBNB" : "OTHER";
    const booking = await tx.reservation.create({
      data:{
        code:"PP-M-"+crypto.randomBytes(6).toString("hex").toUpperCase(),
        channel,
        externalSource:input.source,
        publicAccessToken:crypto.randomBytes(24).toString("hex"),
        roomId:room.id,
        customerId:customer.id,
        checkinAt:ci,
        checkoutAt:co,
        nights,
        adults:input.adults,childrenFree:input.childrenFree,childrenHalf:input.childrenHalf,
        amountTotal:new Prisma.Decimal(pricing.total.toFixed(2)),
        breakdown:{...pricing,source:"manual_admin",paymentReviewRequired:true} as unknown as Prisma.JsonObject,
        status:"CONFIRMED",
        notes:input.notes || null,
      },
    });
    await tx.reservationGuest.create({
      data:{reservationId:booking.id,name:customer.name,email:customer.email,phone:customer.phone},
    });
    return booking;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:5000,timeout:15000});

  await writeAdminAuditLog({
    adminUserId:session.userId,
    action:"admin.reservation.manually_created",
    resource:"reservation",
    metadata:{reservationId:result.id,source:input.source,roomId:input.roomId,paymentReviewRequired:true},
  });
  for(const path of ["/admin","/admin/reservas","/admin/calendario","/admin/financeiro"]) revalidatePath(path);
  redirect("/admin/reservas/"+result.id);
}
