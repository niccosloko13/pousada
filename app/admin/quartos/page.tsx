import { BedDouble, Plus, ShieldCheck } from "lucide-react";
import { requireAdminSession } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { formatCurrencyBRL } from "@/lib/reservation";
import { createRoomAction, toggleRoomActiveAction, updateRoomAction } from "./actions";

export const dynamic = "force-dynamic";

function priceFor(room: { pricingModel: string; pricePerNight: unknown; pricePerPerson: unknown }) {
  const value = room.pricingModel === "por_pessoa" ? room.pricePerPerson : room.pricePerNight;
  return Number(value ?? 0);
}

export default async function AdminQuartosPage() {
  await requireAdminSession();
  const rooms = await prisma.room.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-slate-950 p-5 text-white shadow-lg">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Inventário da pousada</p>
        <h1 className="mt-1 text-2xl font-black">Gestão de acomodações</h1>
        <p className="mt-1 text-sm text-slate-300">Edite quartos, capacidade, tarifas e disponibilidade operacional em um só lugar.</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-white/10 px-3 py-1.5">{rooms.length} acomodações cadastradas</span>
          <span className="rounded-full bg-emerald-400/15 px-3 py-1.5 text-emerald-200">{rooms.filter(r => r.isActive).length} ativas</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5">{rooms.filter(r => !r.isActive).length} inativas</span>
        </div>
      </header>

      <details className="group rounded-2xl border border-cyan-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
          <span className="flex items-center gap-2 font-bold text-slate-900"><Plus className="h-5 w-5 text-cyan-700" /> Cadastrar nova acomodação</span>
          <span className="text-xs font-bold text-cyan-800 group-open:hidden">Abrir formulário</span>
          <span className="hidden text-xs font-bold text-slate-500 group-open:inline">Fechar</span>
        </summary>
        <form action={createRoomAction} className="grid gap-3 border-t border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Nome</span><input name="name" required minLength={2} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Apartamento Térreo 07" /></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Identificador (slug)</span><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="apartamento-terreo-07" /></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Categoria</span><select name="category" className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="casal">Casal</option><option value="familia">Família</option><option value="casa">Casa para grupos</option></select></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Capacidade máxima</span><input name="capacity" type="number" min="1" max="30" defaultValue="2" required className="h-11 w-full rounded-xl border border-slate-300 px-3" /></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Camas</span><input name="bedSummary" required className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="1 cama de casal" /></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Modelo de tarifa</span><select name="pricingModel" className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="por_pessoa">Por pessoa / noite</option><option value="por_noite">Por acomodação / noite</option></select></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Preço (R$)</span><input name="price" type="number" min="0" step="0.01" required className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="175.00" /></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Café da manhã</span><select name="breakfastIncluded" className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="true">Incluso</option><option value="false">Não incluso</option></select></label>
          <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-3"><span className="font-semibold text-slate-700">Descrição</span><textarea name="description" rows={2} className="w-full rounded-xl border border-slate-300 p-3" /></label>
          <div className="sm:col-span-2 lg:col-span-3"><button className="h-11 rounded-xl bg-slate-950 px-5 text-sm font-extrabold text-white hover:bg-slate-800">Salvar acomodação</button></div>
        </form>
      </details>

      <div className="grid gap-4 xl:grid-cols-2">
        {rooms.map((room) => (
          <article key={room.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white"><BedDouble className="h-5 w-5" /></span>
                <div><h2 className="font-extrabold text-slate-900">{room.name}</h2><p className="text-xs text-slate-500">{room.category} · {room.capacity} hóspedes · {room.slug}</p></div>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${room.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>{room.isActive ? "Ativa" : "Inativa"}</span>
            </div>
            <form action={updateRoomAction} className="grid gap-3 p-4 sm:grid-cols-2">
              <input type="hidden" name="roomId" value={room.id} />
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Nome</span><input name="name" required defaultValue={room.name} className="h-10 w-full rounded-lg border border-slate-300 px-3" /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Slug</span><input name="slug" required defaultValue={room.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" className="h-10 w-full rounded-lg border border-slate-300 px-3" /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Categoria</span><select name="category" defaultValue={room.category} className="h-10 w-full rounded-lg border border-slate-300 px-3"><option value="casal">Casal</option><option value="familia">Família</option><option value="casa">Casa para grupos</option></select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Capacidade</span><input name="capacity" type="number" min="1" max="30" defaultValue={room.capacity} className="h-10 w-full rounded-lg border border-slate-300 px-3" /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Camas</span><input name="bedSummary" defaultValue={room.bedSummary} className="h-10 w-full rounded-lg border border-slate-300 px-3" /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Tarifa</span><select name="pricingModel" defaultValue={room.pricingModel} className="h-10 w-full rounded-lg border border-slate-300 px-3"><option value="por_pessoa">Por pessoa / noite</option><option value="por_noite">Por acomodação / noite</option></select></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Preço (R$)</span><input name="price" type="number" min="0" step="0.01" defaultValue={priceFor(room).toFixed(2)} className="h-10 w-full rounded-lg border border-slate-300 px-3" /></label>
              <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Café da manhã</span><select name="breakfastIncluded" defaultValue={room.breakfastIncluded ? "true" : "false"} className="h-10 w-full rounded-lg border border-slate-300 px-3"><option value="true">Incluso</option><option value="false">Não incluso</option></select></label>
              <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">Descrição</span><textarea name="description" rows={2} defaultValue={room.description} className="w-full rounded-lg border border-slate-300 p-3" /></label>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                <p className="text-xs text-slate-500">{room.pricingModel === "por_pessoa" ? "Por pessoa" : "Por acomodação"} · {formatCurrencyBRL(priceFor(room))} / noite</p>
                <button className="h-10 rounded-lg bg-slate-950 px-4 text-xs font-extrabold text-white">Salvar alterações</button>
              </div>
            </form>
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
              <p className="flex items-center gap-1 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Alterações registradas no histórico administrativo</p>
              <form action={toggleRoomActiveAction}>
                <input type="hidden" name="roomId" value={room.id} />
                <input type="hidden" name="active" value={room.isActive ? "false" : "true"} />
                <button className={`rounded-lg border px-3 py-2 text-xs font-bold ${room.isActive ? "border-rose-200 text-rose-800 hover:bg-rose-50" : "border-emerald-200 text-emerald-800 hover:bg-emerald-50"}`}>{room.isActive ? "Desativar" : "Reativar"}</button>
              </form>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
