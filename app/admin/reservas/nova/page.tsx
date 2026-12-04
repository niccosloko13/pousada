import { requireAdminSession } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { AdminReservationCreate } from "@/components/admin/AdminReservationCreate";

export const dynamic = "force-dynamic";

export default async function NovaReservaPage() {
  await requireAdminSession();
  const rooms = await prisma.room.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, capacity: true, pricingModel: true, pricePerNight: true, pricePerPerson: true, category: true },
  });
  return <AdminReservationCreate rooms={rooms.map((room) => ({
    ...room,
    pricePerNight: room.pricePerNight === null ? null : Number(room.pricePerNight),
    pricePerPerson: room.pricePerPerson === null ? null : Number(room.pricePerPerson),
  }))} />;
}
