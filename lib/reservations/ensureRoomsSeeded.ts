import pousada from "@/data/pousada.json";
import { prisma } from "@/lib/prisma";

let seedInFlight: Promise<void> | null = null;
let syncChecked = false;

function parseCapacity(capacity: string) {
  const match = capacity.match(/(\d+)/g);
  if (!match) return 2;
  const nums = match.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  return nums.length ? Math.max(...nums) : 2;
}

function isUniqueConstraintError(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

async function seedMissingRoomsFromCatalog() {
  const existing = await prisma.room.findMany({ select: { slug: true } });
  const existingSlugs = new Set(existing.map((room) => room.slug));

  for (const room of pousada.quartos) {
    if (existingSlugs.has(room.slug)) continue;

    const category = room.tipo === "casa" ? "casa" : room.tipo === "familia" ? "familia" : "casal";
    const pricingModel = room.preco_modelo === "por_pessoa" ? "por_pessoa" : "por_noite";

    try {
      await prisma.room.create({
        data: {
          slug: room.slug,
          name: room.nome,
          description: room.descricao,
          category,
          capacity: parseCapacity(room.capacidade),
          bedSummary: room.tipo_de_cama,
          isActive: true,
          pricingModel,
          pricePerNight: pricingModel === "por_pessoa" ? null : room.preco_por_noite,
          pricePerPerson: pricingModel === "por_pessoa" ? (room.preco_por_pessoa ?? 140) : null,
          breakfastIncluded: room.cafe_da_manha_incluso,
          metadata: {
            comodidades: room.comodidades,
            destaque: room.destaque,
            imagem_capa: room.imagem_capa,
            imagens: room.imagens,
            quantidade_quartos: room.quantidade_quartos,
            quantidade_banheiros: room.quantidade_banheiros,
            sala: room.sala,
            cozinha_completa: room.cozinha_completa,
            varanda: room.varanda,
          },
        },
      });
      existingSlugs.add(room.slug);
    } catch (error) {
      // A second serverless instance may have created the same catalog row.
      if (!isUniqueConstraintError(error)) throw error;
    }
  }
}

export async function ensureRoomsSeeded() {
  const count = await prisma.room.count();
  if (syncChecked) return { seeded: false, count };

  if (!seedInFlight) seedInFlight = seedMissingRoomsFromCatalog();

  await seedInFlight;
  seedInFlight = null;
  syncChecked = true;

  const finalCount = await prisma.room.count();
  console.warn(`[reservations] Missing catalog rooms checked without overwriting admin changes. Total rooms: ${finalCount}`);
  return { seeded: finalCount !== count, count: finalCount };
}
