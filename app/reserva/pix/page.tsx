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

  const confirmed = payment.status === "APPROVED" && reservation.status === "CONFIRMED";
  const paymentNeedsReview = payment.status === "APPROVED" && !confirmed;
  const expired = reservation.status === "EXPIRED" || reservation.status === "CANCELLED";

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-5">
        <Link href="/" className="text-sm font-bold text-cyan-800 hover:underline">Pousada Paraíso das Pedrinhas</Link>
        <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Pagamento da reserva</p>
          <h1 className="mt-2 text-2xl font-black sm:text-3xl">Seu Pix da pousada</h1>
          <p className="mt-2 text-sm text-slate-300">Reserva {reservation.code} · {reservation.room.name}</p>
        </header>

        {confirmed ? (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <h2 className="font-extrabold text-emerald-950">Pagamento conferido e reserva confirmada</h2>
            <p className="mt-1 text-sm text-emerald-900">A pousada confirmou o recebimento. Guarde o código da sua reserva.</p>
          </section>
        ) : paymentNeedsReview ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <h2 className="font-extrabold text-amber-950">Pagamento recebido — reserva em análise</h2>
            <p className="mt-1 text-sm text-amber-900">O pagamento foi identificado, mas a recepção ainda precisa concluir a conferência da disponibilidade. Entre em contato com a pousada.</p>
          </section>
        ) : expired ? (
          <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
            <h2 className="font-extrabold text-rose-950">Esta pré-reserva expirou</h2>
            <p className="mt-1 text-sm text-rose-900">Não realize o pagamento sem falar antes com a recepção e confirmar uma nova disponibilidade.</p>
          </section>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <SavedPixCheckout payload={payment.pixPayload} amount={Number(payment.amount)} />
            {reservation.expiresAt ? (
              <p className="mt-4 text-center text-xs text-slate-500">
                A pré-reserva fica retida até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(reservation.expiresAt)}.
              </p>
            ) : null}
          </section>
        )}
      </div>
    </main>
  );
}
