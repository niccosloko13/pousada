"use client";

/* eslint-disable @next/next/no-img-element -- QR payload is rendered as an already-generated external image. */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";

export function PixCheckoutClient({ payload, amount, instructions }: { payload: string; amount: number; instructions: string }) {
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const interval = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(interval);
  }, [router]);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&ecc=H&data=${encodeURIComponent(payload)}`;
  const formatted = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);

  async function copy() {
    await navigator.clipboard.writeText(payload);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr]">
      <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4">
        <div className="rounded-2xl bg-white p-2 shadow-sm"><img src={qrUrl} alt="QR Code Pix da reserva" width={320} height={320} referrerPolicy="no-referrer" className="h-auto w-full max-w-[320px]"/></div>
        <p className="mt-3 text-xs text-slate-500">QR Code Pix · valor da reserva</p>
        <p className="text-2xl font-black text-slate-950">{formatted}</p>
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Pagamento pendente</p><p className="mt-1 text-sm text-emerald-950">{instructions || "Faça o Pix e aguarde a conferência da recepção."}</p></div>
        <div className="space-y-2"><h2 className="font-bold text-slate-900">Pix Copia e Cola</h2><textarea readOnly value={payload} rows={5} className="w-full break-all rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-700"/></div>
        <button type="button" onClick={copy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-extrabold text-white hover:bg-slate-800"><Copy className="h-4 w-4"/>{copied ? "Código copiado" : "Copiar código Pix"}</button>
        <p className="text-xs leading-5 text-slate-600">A página atualiza automaticamente após a confirmação. A reserva permanece aguardando a recepção verificar o crédito na conta. O envio de comprovante não substitui a confirmação bancária.</p>
      </div>
    </div>
  );
}
