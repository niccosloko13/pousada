"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import Image from "next/image";

export function SavedPixCheckout({ payload, amount }: { payload: string; amount: number }) {
  const [qrImage, setQrImage] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      width: 360,
      margin: 3,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((value) => {
        if (active) setQrImage(value);
      })
      .catch(() => {
        if (active) setError("Não foi possível gerar a imagem do QR Code. Use o código Pix Copia e Cola.");
      });
    return () => {
      active = false;
    };
  }, [payload]);

  async function copyPix() {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o código manualmente.");
    }
  }

  const formattedAmount = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_1fr]">
      <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4">
        {qrImage ? (
          <Image src={qrImage} alt="QR Code Pix da reserva" width={360} height={360} unoptimized className="h-auto w-full max-w-[340px] rounded-xl border border-slate-100 bg-white p-2" />
        ) : (
          <div className="flex aspect-square w-full max-w-[340px] items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">
            {error ? "QR Code indisponível" : "Gerando QR Code..."}
          </div>
        )}
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Sinal da reserva</p>
        <p className="text-3xl font-black text-slate-950">{formattedAmount}</p>
      </div>

      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Pagamento pendente</p>
          <p className="mt-1 text-sm leading-6 text-emerald-950">
            Escaneie o QR Code pelo aplicativo do seu banco ou copie o código abaixo. A recepção confirmará o crédito na conta da pousada.
          </p>
        </div>
        <label className="block space-y-2 text-sm font-bold text-slate-800">
          Pix Copia e Cola
          <textarea readOnly rows={5} value={payload} className="w-full break-all rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs font-normal text-slate-700" />
        </label>
        <button type="button" onClick={copyPix} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-slate-950 px-4 text-sm font-extrabold text-white hover:bg-slate-800">
          {copied ? "Código copiado" : "Copiar código Pix"}
        </button>
        {error ? <p role="alert" className="text-sm text-amber-900">{error}</p> : null}
        <p className="text-xs leading-5 text-slate-600">
          O envio do comprovante não confirma automaticamente a reserva. A confirmação acontece depois da conferência do recebimento pela pousada.
        </p>
      </div>
    </div>
  );
}
