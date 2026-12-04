import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PixCheckoutClient } from "@/components/reservation/PixCheckoutClient";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ code?: string; t?: string }> };

export default async function ReservaPixPage({ searchParams }: Props) {
  const params = await searchParams;
  const code = params.code ?? "";
  const token = params.t ?? "";
  if (!code || !token) return notFound();

  const reservation = await prisma.reservation.findUnique({
    where: { code },
    include: {
      room: { select: { name: true } },
      payments: { where: { provider: "MANUAL_PIX" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!reservation || !reservation.publicAccessToken || reservation.publicAccessToken !== token) return notFound();

  const payment = reservation.payments[0];
  if (!payment?.pixPayload) return notFound();

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl space-y-5">
        <Link href="/" className="text-sm font-bold text-cyan-800 hover:underline">← Pousada Paraíso das Pedrinhas</Link>
        <section className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Pagamento da reserva</p>
          <h1 className="mt-2 text-2xl font-black sm:text-3xl">Finalize seu Pix</h1>
          <p className="mt-2 text-sm text-slate-300">Reserva {reservation.code} · {reservation.room.name}</p>
        </section>
        {payment.status === "APPROVED" && reservation.status === "CONFIRMED" ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><h2 className="font-extrabold text-emerald-950">Pagamento confirmado</h2><p className="mt-1 text-sm text-emerald-900">Sua reserva está confirmada. Obrigado!</p></div>
        ) : payment.status === "APPROVED" ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-extrabold text-amber-950">Pagamento recebido — reserva em análise</h2><p className="mt-1 text-sm text-amber-900">O pagamento foi identificado, mas a disponibilidade precisa ser confirmada pela pousada. Entre em contato antes de se deslocar.</p></div>
        ) : reservation.status === "EXPIRED" || reservation.status === "CANCELLED" ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5"><h2 className="font-extrabold text-rose-950">Esta pré-reserva expirou</h2><p className="mt-1 text-sm text-rose-900">Entre em contato com a pousada antes de realizar qualquer pagamento.</p></div>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <PixCheckoutClient payload={payment.pixPayload} amount={Number(payment.amount)} instructions="Escaneie o QR Code ou copie o código Pix. A recepção confirmará o crédito na conta bancária."/>
          </section>
        )}
      </div>
    </main>
  );
}
