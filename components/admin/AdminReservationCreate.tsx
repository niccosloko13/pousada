"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";

type RoomOption = {
  id: string;
  name: string;
  capacity: number;
  pricingModel: string;
  pricePerNight: number | null;
  pricePerPerson: number | null;
  category: string;
};

type Props = { rooms: RoomOption[] };

function daysBetween(start: string, end: string) {
  if (!start || !end) return 0;
  const a = new Date(`${start}T00:00:00Z`).getTime();
  const b = new Date(`${end}T00:00:00Z`).getTime();
  const days = Math.round((b - a) / 86_400_000);
  return Number.isFinite(days) && days > 0 ? days : 0;
}

export function AdminReservationCreate({ rooms }: Props) {
  const router = useRouter();
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? "");
  const [checkin, setCheckin] = useState("");
  const [checkout, setCheckout] = useState("");
  const [adults, setAdults] = useState(2);
  const [childrenFree, setChildrenFree] = useState(0);
  const [childrenHalf, setChildrenHalf] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [amountTotal, setAmountTotal] = useState("");
  const [receivedAmount, setReceivedAmount] = useState("0");
  const [paymentProvider, setPaymentProvider] = useState("MANUAL_PIX");
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [arrivalTime, setArrivalTime] = useState("");
  const [notes, setNotes] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/auth/csrf", { cache: "no-store" })
      .then((r) => r.json())
      .then((json: { csrfToken?: string }) => setCsrfToken(json.csrfToken ?? ""))
      .catch(() => setError("Não foi possível iniciar a proteção do formulário."));
  }, []);

  const room = rooms.find((item) => item.id === roomId);
  const nights = daysBetween(checkin, checkout);
  const estimatedTotal = useMemo(() => {
    if (!room || !nights) return 0;
    if (room.category === "casa") return 100 * (adults + childrenFree + childrenHalf) * nights;
    if (room.pricingModel === "por_pessoa") return Number(room.pricePerPerson ?? 0) * (adults + childrenHalf * 0.5) * nights;
    return Number(room.pricePerNight ?? 0) * Math.max(1, adults / 2) * nights + Number(room.pricePerNight ?? 0) * 0.5 * childrenHalf * nights;
  }, [room, nights, adults, childrenFree, childrenHalf]);


  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/reservations", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-csrf": csrfToken },
        body: JSON.stringify({
          roomId, checkin, checkout, adults, childrenFree, childrenHalf,
          guest: { name, email, phone, cpf: cpf || undefined },
          amountTotal: amountTotal.trim() ? Number(amountTotal) : undefined,
          receivedAmount: Number(receivedAmount),
          paymentProvider,
          paymentVerified,
          arrivalTime: arrivalTime || undefined,
          notes: notes || undefined,
        }),
      });
      const json = await response.json() as { ok?: boolean; reservationId?: string; message?: string; error?: string };
      if (!response.ok || !json.ok || !json.reservationId) {
        if (json.error === "SESSION_EXPIRED") throw new Error("Sessão expirada. Entre novamente.");
        if (json.error === "CSRF_INVALID") throw new Error("Proteção expirada. Atualize a página.");
        throw new Error(json.message ?? "Não foi possível criar a reserva.");
      }
      router.push(`/admin/reservas/${json.reservationId}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/admin/reservas" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-950"><ArrowLeft className="h-4 w-4"/> Voltar às reservas</Link>
      <div className="rounded-3xl bg-slate-950 p-5 text-white sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Recepção</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">Nova reserva manual</h1><p className="mt-1 text-sm text-slate-300">A unidade será bloqueada atomicamente antes de salvar a reserva.</p></div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 font-extrabold text-slate-900">Acomodação e período</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">Acomodação</span><select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3">{rooms.map((item) => <option key={item.id} value={item.id}>{item.name} · até {item.capacity} pessoas</option>)}</select></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Check-in</span><input type="date" value={checkin} onChange={(e) => {setCheckin(e.target.value); setAmountTotal("");}} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Check-out</span><input type="date" value={checkout} min={checkin || undefined} onChange={(e) => {setCheckout(e.target.value); setAmountTotal("");}} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Adultos</span><input type="number" min="1" max="30" value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Crianças até 7 anos</span><input type="number" min="0" max="30" value={childrenFree} onChange={(e) => setChildrenFree(Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Crianças de 8 a 12 anos</span><input type="number" min="0" max="30" value={childrenHalf} onChange={(e) => setChildrenHalf(Number(e.target.value))} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <div className="rounded-xl bg-cyan-50 p-3 text-sm sm:col-span-2"><p className="font-bold text-cyan-950">{nights || 0} diária(s) · {adults + childrenFree + childrenHalf} hóspede(s)</p><p className="mt-1 text-xs text-cyan-800">Estimativa calculada conforme a tarifa cadastrada. Você pode ajustar o valor total abaixo.</p></div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 font-extrabold text-slate-900">Dados do responsável</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">Nome completo</span><input value={name} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Telefone / WhatsApp</span><input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">CPF (opcional)</span><input value={cpf} onChange={(e) => setCpf(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 font-extrabold text-slate-900">Valores e recebimento</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Valor total (R$)</span><input type="number" min="0.01" step="0.01" value={amountTotal} onChange={(e) => setAmountTotal(e.target.value)} placeholder={estimatedTotal > 0 ? estimatedTotal.toFixed(2) : "Calculado pela tarifa"} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Valor recebido (R$)</span><input type="number" min="0" step="0.01" value={receivedAmount} onChange={(e) => setReceivedAmount(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span className="font-semibold text-slate-700">Forma de pagamento</span><select value={paymentProvider} onChange={(e) => setPaymentProvider(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"><option value="MANUAL_PIX">Pix</option><option value="MANUAL_CASH">Dinheiro</option><option value="MANUAL_TRANSFER">Transferência</option><option value="MANUAL_CARD">Cartão</option><option value="MANUAL_OTHER">Outro</option></select></label>
          <label className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm sm:col-span-2"><input type="checkbox" checked={paymentVerified} onChange={(e) => setPaymentVerified(e.target.checked)} className="mt-1 h-4 w-4"/><span><span className="font-bold text-slate-900">Já conferi o recebimento no banco ou caixa</span><span className="block text-xs text-slate-500">Só marque se o dinheiro realmente entrou. Caso contrário, o valor ficará pendente.</span></span></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Horário previsto de chegada</span><input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
          <label className="space-y-1 text-sm"><span className="font-semibold text-slate-700">Observações</span><input value={notes} onChange={(e) => setNotes(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
        </div>
        <div className="mt-4 rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-950"><p className="font-extrabold">Saldo previsto</p><p className="mt-1 text-xl font-black">{new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"}).format(Math.max(0, Number(amountTotal || estimatedTotal || 0) - (paymentVerified ? Number(receivedAmount || 0) : 0)))}</p><p className="mt-1 text-xs">A reserva manual ficará confirmada e bloqueará a acomodação. O pagamento pode permanecer pendente.</p></div>
        {error ? <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}
        <button type="button" onClick={submit} disabled={saving || !csrfToken || !roomId || !checkin || !checkout || !name || !email || !phone || Number(receivedAmount) < 0 || Number(receivedAmount) > Number(amountTotal || estimatedTotal || 0)} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"><CheckCircle2 className="h-4 w-4"/>{saving ? "Salvando reserva..." : "Criar e bloquear acomodação"}</button>
      </section>
    </div>
  );
}
