"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminSession } from "@/lib/adminAuth";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { prisma } from "@/lib/prisma";

const roomSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: z.enum(["casal", "familia", "casa"]),
  capacity: z.coerce.number().int().min(1).max(30),
  bedSummary: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  pricingModel: z.enum(["por_noite", "por_pessoa"]),
  price: z.coerce.number().finite().min(0).max(100000),
  breakfastIncluded: z.enum(["true", "false"]),
});

function parseRoom(formData: FormData) {
  return roomSchema.parse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    category: formData.get("category"),
    capacity: formData.get("capacity"),
    bedSummary: formData.get("bedSummary"),
    description: formData.get("description") ?? "",
    pricingModel: formData.get("pricingModel"),
    price: formData.get("price"),
    breakfastIncluded: formData.get("breakfastIncluded") ?? "false",
  });
}

export async function createRoomAction(formData: FormData) {
  const session = await requireAdminSession();
  const input = parseRoom(formData);
  const room = await prisma.room.create({
    data: {
      name: input.name,
      slug: input.slug,
      category: input.category,
      capacity: input.capacity,
      bedSummary: input.bedSummary,
      description: input.description,
      isActive: true,
      pricingModel: input.pricingModel,
      pricePerNight: input.pricingModel === "por_noite" ? input.price : null,
      pricePerPerson: input.pricingModel === "por_pessoa" ? input.price : null,
      breakfastIncluded: input.breakfastIncluded === "true",
    },
  });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.room.created",
    resource: "room",
    metadata: { roomId: room.id, slug: room.slug },
  });
  revalidatePath("/admin/quartos");
  revalidatePath("/admin/calendario");
}

export async function updateRoomAction(formData: FormData) {
  const session = await requireAdminSession();
  const roomId = String(formData.get("roomId") ?? "");
  if (!roomId) throw new Error("ROOM_ID_REQUIRED");
  const input = parseRoom(formData);

  const room = await prisma.room.update({
    where: { id: roomId },
    data: {
      name: input.name,
      slug: input.slug,
      category: input.category,
      capacity: input.capacity,
      bedSummary: input.bedSummary,
      description: input.description,
      pricingModel: input.pricingModel,
      pricePerNight: input.pricingModel === "por_noite" ? input.price : null,
      pricePerPerson: input.pricingModel === "por_pessoa" ? input.price : null,
      breakfastIncluded: input.breakfastIncluded === "true",
    },
  });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: "admin.room.updated",
    resource: "room",
    metadata: { roomId: room.id, slug: room.slug },
  });
  revalidatePath("/admin/quartos");
  revalidatePath("/quartos");
  revalidatePath("/admin/calendario");
}

export async function toggleRoomActiveAction(formData: FormData) {
  const session = await requireAdminSession();
  const roomId = String(formData.get("roomId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!roomId) throw new Error("ROOM_ID_REQUIRED");

  if (!active) {
    const occupied = await prisma.reservation.count({
      where: {
        roomId,
        status: { in: ["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN"] },
        checkoutAt: { gt: new Date() },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }, { status: { in: ["CONFIRMED", "CHECKED_IN"] } }],
      },
    });
    if (occupied > 0) throw new Error("ROOM_HAS_ACTIVE_RESERVATIONS");
  }

  const room = await prisma.room.update({
    where: { id: roomId },
    data: { isActive: active },
  });
  await writeAdminAuditLog({
    adminUserId: session.userId,
    action: active ? "admin.room.activated" : "admin.room.deactivated",
    resource: "room",
    metadata: { roomId: room.id, slug: room.slug },
  });
  revalidatePath("/admin/quartos");
  revalidatePath("/quartos");
  revalidatePath("/admin/calendario");
}
