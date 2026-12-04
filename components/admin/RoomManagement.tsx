"use client";

import { useEffect, useMemo, useState } from "react";
import { BedDouble, Check, Loader2, Pencil, Plus, Save, X } from "lucide-react";

type Room = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  capacity: number;
  bedSummary: string;
  pricingModel: string;
  pricePerNight: number | null;
  pricePerPerson: number | null;
  breakfastIncluded: boolean;
  isActive: boolean;
};

type Draft = Omit<Room, "id">;
const emptyDraft: Draft = {
  slug: "",
  name: "",
  description: "",
  category: "casal",
  capacity: 2,
  bedSummary: "Configuração a definir",
  pricingModel: "por_pessoa",
  pricePerNight: null,
  pricePerPerson: 175,
  breakfastIncluded: true,
  isActive: true,
};

function money(value: number | null) {
  if (value === null) return "Tarifa não definida";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function toDraft(room: Room): Draft {
  const { id, ...draft } = room;
  void id;
  return { ...draft };
}

export function RoomManagement({ initialRooms }: { initialRooms: Room[] }) {
  const [rooms, setRooms] = useState(initialRooms);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/auth/csrf", { cache: "no-store" })
      .then((response) => response.json())
      .then((json: { csrfToken?: string }) => setCsrfToken(json.csrfToken ?? ""))
      .catch(() => setError("Não foi possível iniciar a proteção do formulário."));
  }, []);

  const activeCount = useMemo(() => rooms.filter((room) => room.isActive).length, [rooms]);

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function startEdit(room: Room) {
    setEditingId(room.id);
    setDraft(toDraft(room));
    setError(null);
    setSuccess(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function reset() {
    setEditingId(null);
    setDraft(emptyDraft);
    setError(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(editingId ? `/api/admin/rooms/${editingId}` : "/api/admin/rooms", {
        method: editingId ? "PATCH" : "POST",
        headers: { "content-type": "application/json", "x-admin-csrf": csrfToken },
        body: JSON.stringify({
          ...draft,
          capacity: Number(draft.capacity),
          pricePerNight: draft.pricingModel === "por_noite" ? Number(draft.pricePerNight ?? 0) : null,
          pricePerPerson: draft.pricingModel === "por_pessoa" ? Number(draft.pricePerPerson ?? 0) : null,
        }),
      });
      const json = await response.json() as { ok?: boolean; room?: Room; error?: string };
      if (!response.ok || !json.ok || !json.room) {
        const messages: Record<string, string> = {
          SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
          CSRF_INVALID: "Proteção expirada. Atualize a página.",
          SLUG_ALREADY_EXISTS: "Esse identificador já está sendo usado.",
          ROOM_CAPACITY_IN_USE: "A capacidade não pode ficar abaixo da quantidade de hóspedes de uma reserva futura.",
          ROOM_NOT_FOUND: "A acomodação não foi encontrada.",
        };
        throw new Error(messages[json.error ?? ""] ?? "Não foi possível salvar a acomodação.");
      }
      setRooms((current) => editingId
        ? current.map((room) => room.id === json.room!.id ? json.room! : room)
        : [...current, json.room!].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setSuccess(editingId ? "Acomodação atualizada." : "Acomodação cadastrada.");
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(room: Room) {
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/admin/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-admin-csrf": csrfToken },
        body: JSON.stringify({ ...toDraft(room), isActive: !room.isActive }),
      });
      const json = await response.json() as { ok?: boolean; room?: Room };
      if (!response.ok || !json.ok || !json.room) throw new Error("Não foi possível alterar a disponibilidade da acomodação.");
      setRooms((current) => current.map((item) => item.id === room.id ? json.room! : item));
      setSuccess(json.room.isActive ? "Acomodação reativada." : "Acomodação desativada. Reservas existentes foram preservadas.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de conexão.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-slate-950 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Inventário da pousada</p>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">Acomodações</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-300">Gerencie quartos, capacidade, tarifas e disponibilidade. As alterações são gravadas diretamente no banco.</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
            <p className="text-2xl font-black tabular-nums">{activeCount}<span className="text-sm font-semibold text-slate-300"> / {rooms.length}</span></p>
            <p className="text-xs text-slate-300">acomodações ativas</p>
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">{editingId ? "Editar acomodação" : "Cadastrar acomodação"}</h2>
            <p className="text-xs text-slate-500">Dados comerciais e operacionais</p>
          </div>
          {editingId ? <button type="button" onClick={reset} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-bold"><X className="h-4 w-4"/> Cancelar edição</button> : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Nome da acomodação</span><input value={draft.name} onChange={(e) => change("name", e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Apartamento Térreo 07"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Identificador (slug)</span><input value={draft.slug} onChange={(e) => change("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="apartamento-terreo-07"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Categoria</span><select value={draft.category} onChange={(e) => change("category", e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="casal">Apartamento / casal</option><option value="familia">Família</option><option value="casa">Casa para grupos</option></select></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Capacidade máxima</span><input type="number" min="1" max="30" value={draft.capacity} onChange={(e) => change("capacity", Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Camas / configuração</span><input value={draft.bedSummary} onChange={(e) => change("bedSummary", e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="1 cama de casal e 2 solteiro"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Modelo de cobrança</span><select value={draft.pricingModel} onChange={(e) => change("pricingModel", e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="por_pessoa">Por pessoa / noite</option><option value="por_noite">Por diária / noite</option></select></label>
          {draft.pricingModel === "por_pessoa" ? (
            <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Preço por pessoa / noite (R$)</span><input type="number" min="0" step="0.01" value={draft.pricePerPerson ?? ""} onChange={(e) => change("pricePerPerson", e.target.value === "" ? null : Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          ) : (
            <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Preço por diária (R$)</span><input type="number" min="0" step="0.01" value={draft.pricePerNight ?? ""} onChange={(e) => change("pricePerNight", e.target.value === "" ? null : Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          )}
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-sm sm:col-span-2"><input type="checkbox" checked={draft.breakfastIncluded} onChange={(e) => change("breakfastIncluded", e.target.checked)} className="h-4 w-4"/> Café da manhã incluso</label>
          <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">Descrição</span><textarea rows={3} value={draft.description} onChange={(e) => change("description", e.target.value)} className="w-full rounded-xl border border-slate-300 p-3" placeholder="Descreva a acomodação para a equipe e para o site"/></label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-sm sm:col-span-2"><input type="checkbox" checked={draft.isActive} onChange={(e) => change("isActive", e.target.checked)} className="h-4 w-4"/> Disponível para novas reservas</label>
        </div>

        {error ? <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}
        {success ? <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p> : null}
        <button type="button" onClick={save} disabled={saving || !csrfToken} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto">
          {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : editingId ? <Save className="h-4 w-4"/> : <Plus className="h-4 w-4"/>}
          {saving ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar acomodação"}
        </button>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-lg font-extrabold text-slate-900">Inventário cadastrado</h2><span className="text-xs text-slate-500">{rooms.length} unidades</span></div>
        {rooms.map((room) => (
          <article key={room.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="rounded-xl bg-cyan-50 p-3 text-cyan-800"><BedDouble className="h-5 w-5"/></div>
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold text-slate-900">{room.name}</h3><span className={room.isActive ? "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800" : "rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600"}>{room.isActive ? "ATIVA" : "INATIVA"}</span></div>
                  <p className="mt-1 text-xs text-slate-500">{room.category} · até {room.capacity} hóspedes · {room.bedSummary}</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">{room.pricingModel === "por_pessoa" ? money(room.pricePerPerson) + " / pessoa / noite" : money(room.pricePerNight) + " / noite"}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{room.description}</p>
                </div>
              </div>
              <div className="flex gap-2 sm:shrink-0">
                <button type="button" onClick={() => startEdit(room)} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 sm:flex-none"><Pencil className="h-4 w-4"/> Editar</button>
                <button type="button" onClick={() => toggleActive(room)} className={room.isActive ? "h-10 flex-1 rounded-xl border border-rose-200 px-3 text-xs font-bold text-rose-800 hover:bg-rose-50 sm:flex-none" : "h-10 flex-1 rounded-xl border border-emerald-200 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50 sm:flex-none"}>{room.isActive ? "Desativar" : "Reativar"}</button>
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
