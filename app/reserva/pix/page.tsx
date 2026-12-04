import { timingSafeEqual } from "node:crypto";
import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { SavedPixCheckout } from "@/components/reservation/SavedPixCheckout";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ code?: string; t?: string }>;
};

function matchesAccessToken(expected: string, received: string) {
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

function formatDate(value: Date, time: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(value) + " · " + time;
}

export default async function ReservaPixPage({ searchParams }: Props) {
  const params = await searchParams;
  const code = params.code?.trim() ?? "";
  const token = params.t?.trim() ?? "";
  if (!code || !token || code.length > 40 || token.length > 128) notFound();

  const reservation = await prisma.reservation.findUnique({
    where: { code },
    include: {
      room: { select: { name: true } },
      payments: {
        where: { provider: "MANUAL_PIX" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, amount: true, pixPayload: true },
      },
    },
  });

  if (!reservation?.publicAccessToken || !matchesAccessToken(reservation.publicAccessToken, token)) notFound();
  const payment = reservation.payments[0];
  if (!payment?.pixPayload) notFound();

  const confirmed =
    payment.status === "APPROVED" &&
    ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(reservation.status);
  const paymentNeedsReview = payment.status === "APPROVED" && !confirmed;
  const expired =
    reservation.status === "EXPIRED" ||
    reservation.status === "CANCELLED" ||
    (reservation.status === "PENDING_PAYMENT" && reservation.expiresAt !== null && reservation.expiresAt <= new Date());

  const guests = reservation.adults + reservation.childrenFree + reservation.childrenHalf;
  const total = Number(reservation.amountTotal);
  const signal = Number(payment.amount);
  const remaining = Math.max(0, total - signal);

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-50 via-slate-50 to-slate-100 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link href="/" className="inline-flex items-center text-sm font-bold text-cyan-900 hover:underline">
          Pousada Paraíso das Pedrinhas
        </Link>

        <header className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-xl sm:p-8">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Área segura de pagamento</p>
          <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Finalize sua reserva</h1>
              <p className="mt-2 text-sm text-slate-300">Reserva {reservation.code} · {reservation.room.name}</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">Total da hospedagem</p>
              <p className="mt-1 text-2xl font-black">{formatCurrency(total)}</p>
            </div>
          </div>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Acomodação</p>
            <p className="mt-1 font-extrabold text-slate-950">{reservation.room.name}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Check-in</p>
            <p className="mt-1 font-extrabold text-slate-950">{formatDate(reservation.checkinAt, "13h")}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Check-out</p>
            <p className="mt-1 font-extrabold text-slate-950">{formatDate(reservation.checkoutAt, "15h")}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Hóspedes</p>
            <p className="mt-1 font-extrabold text-slate-950">{guests} {guests === 1 ? "pessoa" : "pessoas"} · {reservation.nights} {reservation.nights === 1 ? "diária" : "diárias"}</p>
          </div>
        </section>

        {confirmed ? (
          <section aria-live="polite" className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 sm:p-8">
            <h2 className="text-xl font-black text-emerald-950">Pagamento conferido e reserva confirmada</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-900">A pousada confirmou o recebimento. Guarde o código {reservation.code} para sua hospedagem.</p>
          </section>
        ) : paymentNeedsReview ? (
          <section className="rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
            <h2 className="text-xl font-black text-amber-950">Pagamento identificado — reserva em análise</h2>
            <p className="mt-2 text-sm leading-6 text-amber-900">O recebimento foi identificado, mas a recepção ainda precisa concluir a conferência da disponibilidade. Não realize outro Pix. Informe o código {reservation.code} ao entrar em contato com a pousada.</p>
          </section>
        ) : expired && (payment.status !== "PENDING" || reservation.status === "CANCELLED") ? (
          <section className="rounded-3xl border border-rose-200 bg-rose-50 p-6 sm:p-8">
            <h2 className="text-xl font-black text-rose-950">Esta pré-reserva expirou</h2>
            <p className="mt-2 text-sm leading-6 text-rose-900">Não realize o pagamento por este código. Fale com a recepção para consultar novamente a disponibilidade.</p>
          </section>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-slate-950">Pagamento do sinal</h2>
                <p className="mt-1 text-sm text-slate-600">Você paga agora 50% e o restante no check-in</p>
              </div>
              <div className="rounded-xl bg-slate-100 px-3 py-2 text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Restante no check-in</p>
                <p className="text-lg font-black text-slate-900">{formatCurrency(remaining)}</p>
              </div>
            </div>
            <SavedPixCheckout
              payload={payment.pixPayload}
              amount={signal}
              reservationCode={reservation.code}
              accessToken={token}
              expiresAt={reservation.expiresAt?.toISOString() ?? null}
            />
          </section>
        )}

        <footer className="text-center text-xs leading-5 text-slate-500">
          Atendimento da Pousada Paraíso das Pedrinhas · Guarde o código da reserva para consultar seu atendimento
        </footer>
      </div>
    </main>
  );
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}
