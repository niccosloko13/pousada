import { requireAdminSession } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { RoomManagement } from "@/components/admin/RoomManagement";

export const dynamic = "force-dynamic";

export default async function AdminAcomodacoesPage() {
  await requireAdminSession();
  const rooms = await prisma.room.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });
  const initialRooms = rooms.map((room) => ({
    id: room.id,
    slug: room.slug,
    name: room.name,
    description: room.description,
    category: room.category,
    capacity: room.capacity,
    bedSummary: room.bedSummary,
    pricingModel: room.pricingModel,
    pricePerNight: room.pricePerNight === null ? null : Number(room.pricePerNight),
    pricePerPerson: room.pricePerPerson === null ? null : Number(room.pricePerPerson),
    breakfastIncluded: room.breakfastIncluded,
    isActive: room.isActive,
  }));
  return <RoomManagement initialRooms={initialRooms} />;
}
