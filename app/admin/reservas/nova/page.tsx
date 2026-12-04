import Link from "next/link";
import { requireAdminSession } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { createManualReservationAction } from "./actions";
import { addIsoDays, isValidIsoCalendarDate } from "@/lib/timezone";

export const dynamic="force-dynamic";

type PageProps = {
 searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function pick(value: string | string[] | undefined) {
 return Array.isArray(value) ? value[0] : value;
}

export default async function AdminNovaReservaPage({ searchParams }: PageProps){
 await requireAdminSession();
 const params = (await searchParams) ?? {};
 const rooms=await prisma.room.findMany({where:{isActive:true},orderBy:{name:"asc"},select:{id:true,name:true,capacity:true}});
 const requestedRoomId = pick(params.roomId);
 const initialRoomId = rooms.some(room => room.id === requestedRoomId) ? requestedRoomId : "";
 const requestedCheckin = pick(params.checkin);
 const initialCheckin = requestedCheckin && isValidIsoCalendarDate(requestedCheckin) ? requestedCheckin : "";
 const requestedCheckout = pick(params.checkout);
 const initialCheckout = requestedCheckout && isValidIsoCalendarDate(requestedCheckout) && requestedCheckout > initialCheckin
   ? requestedCheckout
   : initialCheckin ? addIsoDays(initialCheckin, 1) : "";
 const openedFromCalendar = Boolean(initialRoomId && initialCheckin);
 return <div className="mx-auto max-w-4xl space-y-5">
  <div className="rounded-2xl bg-slate-950 p-5 text-white">
    <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Recepção e canais externos</p>
    <h1 className="mt-1 text-2xl font-black">Nova reserva manual</h1>
    <p className="mt-2 text-sm text-slate-300">O sistema verifica a disponibilidade novamente dentro da transação. Nenhum pagamento será marcado como recebido automaticamente.</p>
  </div>
  {openedFromCalendar ? <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-950">Reserva iniciada pelo calendário. A acomodação e o check-in já foram preenchidos; confira o check-out e os dados reais do hóspede.</div> : null}
  <form action={createManualReservationAction} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
    <label className="space-y-1 text-sm sm:col-span-2"><span className="font-bold text-slate-800">Acomodação</span><select name="roomId" required defaultValue={initialRoomId} className="h-12 w-full rounded-xl border border-slate-300 px-3"><option value="">Selecione o quarto</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name} · até {r.capacity} pessoas</option>)}</select></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Check-in</span><input name="checkin" type="date" required defaultValue={initialCheckin} className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Check-out</span><input name="checkout" type="date" required defaultValue={initialCheckout} className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Nome do hóspede</span><input name="name" required minLength={2} maxLength={150} autoComplete="name" className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">E-mail</span><input name="email" type="email" required autoComplete="email" className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">WhatsApp / telefone</span><input name="phone" type="tel" required minLength={8} maxLength={30} className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Origem</span><select name="source" className="h-12 w-full rounded-xl border border-slate-300 px-3"><option value="reception">Recepção</option><option value="whatsapp">WhatsApp</option><option value="telephone">Telefone</option><option value="booking">Booking.com</option><option value="airbnb">Airbnb</option><option value="other">Outro canal</option></select></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Adultos</span><input type="number" name="adults" defaultValue={2} min={1} max={30} required className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Crianças até 7 anos</span><input type="number" name="childrenFree" defaultValue={0} min={0} max={30} required className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm"><span className="font-bold text-slate-800">Crianças 8 a 12 anos</span><input type="number" name="childrenHalf" defaultValue={0} min={0} max={30} required className="h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
    <label className="space-y-1 text-sm sm:col-span-2"><span className="font-bold text-slate-800">Observações da reserva</span><textarea name="notes" rows={3} maxLength={1500} className="w-full rounded-xl border border-slate-300 p-3" placeholder="Origem, sinal, observações do hóspede" /></label>
    <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">Reservas manuais entram como confirmadas e bloqueiam o quarto imediatamente. O financeiro continuará aguardando conferência de pagamento. Nunca cadastre uma reserva que não esteja confirmada no canal original.</div>
    <div className="flex flex-wrap gap-3 sm:col-span-2"><button className="h-12 rounded-xl bg-slate-900 px-6 text-sm font-extrabold text-white">Cadastrar e bloquear acomodação</button><Link href="/admin/reservas" className="inline-flex h-12 items-center rounded-xl px-4 text-sm font-bold text-slate-600">Voltar</Link></div>
  </form>
 </div>
}
