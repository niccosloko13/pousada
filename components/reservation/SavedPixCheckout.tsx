"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { AlertTriangle, CheckCircle2, Clock3, Copy, ShieldCheck } from "lucide-react";

type PaymentState = "pending" | "confirmed" | "review" | "expired" | "rejected" | "unavailable";

type SavedPixCheckoutProps = {
  payload: string;
  amount: number;
  reservationCode: string;
  accessToken: string;
  expiresAt: string | null;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatExpiry(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

export function SavedPixCheckout({
  payload,
  amount,
  reservationCode,
  accessToken,
  expiresAt,
}: SavedPixCheckoutProps) {
  const [qrImage, setQrImage] = useState("");
  const [qrError, setQrError] = useState("");
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<PaymentState>("pending");
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      width: 400,
      margin: 4,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((value) => {
        if (active) setQrImage(value);
      })
      .catch(() => {
        if (active) setQrError("Não foi possível gerar a imagem do QR Code. Use o código Pix Copia e Cola.");
      });
    return () => {
      active = false;
    };
  }, [payload]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let attempts = 0;

    const checkStatus = async () => {
      try {
        const response = await fetch("/api/reservations/pix-status", {
          method: "POST",
          cache: "no-store",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: reservationCode, token: accessToken }),
        });

        if (response.status === 404) {
          if (active) setStatus("unavailable");
          return;
        }

        if (response.ok) {
          const result = (await response.json()) as {
            ok?: boolean;
            state?: PaymentState;
            paymentStatus?: string;
            reservationStatus?: string;
            expiresAt?: string | null;
          };
          if (result.ok && result.state) {
            if (active) {
              setStatus(result.state);
              setLastCheckedAt(new Date().toLocaleTimeString("pt-BR"));
            }

            const expiryTime = result.expiresAt ? new Date(result.expiresAt).getTime() : Number.NaN;
            const awaitingManualPixCheck =
              result.state === "expired" &&
              result.paymentStatus === "PENDING" &&
              ["PENDING_PAYMENT", "EXPIRED"].includes(result.reservationStatus ?? "") &&
              Number.isFinite(expiryTime) &&
              Date.now() <= expiryTime + 24 * 60 * 60 * 1000;

            if (result.state === "expired" && awaitingManualPixCheck) {
              attempts += 1;
              if (active) timer = window.setTimeout(checkStatus, 60_000);
              return;
            }
            if (result.state !== "pending") return;
          }
        }
      } catch {
        // Keep the checkout usable during brief network interruptions.
      }

      attempts += 1;
      const delay = attempts <= 12 ? 5_000 : 15_000;
      if (active) timer = window.setTimeout(checkStatus, delay);
    };

    void checkStatus();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [accessToken, reservationCode]);

  async function copyPix() {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setQrError("Não foi possível copiar automaticamente. Selecione o código e copie manualmente.");
    }
  }

  if (status === "confirmed") {
    return (
      <section aria-live="polite" className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-9 w-9" />
          </span>
          <p className="mt-5 text-xs font-black uppercase tracking-[0.2em] text-emerald-700">Pagamento confirmado</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Sua reserva está garantida</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
            O recebimento foi validado pela pousada. Guarde o código abaixo para consultar sua hospedagem.
          </p>
          <div className="mt-6 w-full rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Código da reserva</p>
            <p className="mt-1 text-2xl font-black tracking-wide text-slate-950">{reservationCode}</p>
          </div>
          {lastCheckedAt ? <p className="mt-4 text-xs text-slate-500">Status atualizado às {lastCheckedAt}</p> : null}
        </div>
      </section>
    );
  }

  if (status === "review") {
    return (
      <section aria-live="polite" className="rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <AlertTriangle className="mt-1 h-7 w-7 shrink-0 text-amber-700" />
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-800">Pagamento identificado</p>
            <h2 className="mt-2 text-xl font-black text-amber-950">Precisamos concluir uma conferência</h2>
            <p className="mt-2 text-sm leading-6 text-amber-900">
              O pagamento foi reconhecido, mas a reserva ainda precisa de uma revisão de disponibilidade. Não faça outro Pix. Entre em contato com a recepção e informe o código {reservationCode}.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (status === "expired" || status === "rejected" || status === "unavailable") {
    const title = status === "expired"
      ? "O prazo desta pré-reserva terminou"
      : status === "rejected"
        ? "O pagamento não foi confirmado"
        : "Não foi possível consultar esta reserva";
    const message = status === "expired"
      ? "O prazo terminou. Se você já realizou o Pix, aguarde a conferência da equipe e não pague novamente. A confirmação dependerá da disponibilidade da acomodação. Se ainda não pagou, fale com a recepção antes de utilizar este código."
      : status === "rejected"
        ? "A pousada ainda não identificou um pagamento válido para esta reserva. Entre em contato antes de tentar novamente."
        : "Reabra o link recebido da pousada ou entre em contato com a recepção.";
    return (
      <section aria-live="polite" className="rounded-3xl border border-rose-200 bg-rose-50 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <AlertTriangle className="mt-1 h-7 w-7 shrink-0 text-rose-700" />
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-rose-800">Atenção</p>
            <h2 className="mt-2 text-xl font-black text-rose-950">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-rose-900">{message}</p>
            <p className="mt-3 text-xs font-bold text-rose-900">Código {reservationCode}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800">
              <ShieldCheck className="h-5 w-5" />
            </span>
            Pagamento Pix
          </div>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-800">
            Aguardando
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="mx-auto flex aspect-square w-full max-w-[340px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-3">
            {qrImage ? (
              <Image
                src={qrImage}
                alt="QR Code Pix da reserva"
                width={400}
                height={400}
                unoptimized
                className="h-auto w-full rounded-xl"
              />
            ) : (
              <div className="px-6 text-center text-sm text-slate-500">
                {qrError ? "QR Code indisponível" : "Preparando seu QR Code seguro…"}
              </div>
            )}
          </div>

          <div className="mt-5 rounded-2xl bg-slate-950 p-5 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-200">Valor do sinal</p>
            <p className="mt-2 text-4xl font-black tracking-tight">{formatCurrency(amount)}</p>
            <p className="mt-2 text-xs text-slate-300">Pix destinado à Pousada Paraíso das Pedrinhas</p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-800">Reserva {reservationCode}</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950">Conclua seu pagamento</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Escaneie o QR Code pelo aplicativo do seu banco ou copie o código Pix. Esta página acompanha a confirmação da pousada automaticamente.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-cyan-800 shadow-sm">
              <Clock3 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-extrabold text-slate-900">Pré-reserva protegida</p>
              <p className="text-xs text-slate-600">
                {formatExpiry(expiresAt) ? "Pagamento até " + formatExpiry(expiresAt) : "Aguardando validação do recebimento"}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="pix-copy-paste" className="text-sm font-extrabold text-slate-900">Pix Copia e Cola</label>
          <textarea
            id="pix-copy-paste"
            readOnly
            rows={5}
            value={payload}
            className="w-full resize-none break-all rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-5 text-slate-700 outline-none"
          />
          <button
            type="button"
            onClick={copyPix}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-800 px-4 text-sm font-extrabold text-white transition hover:bg-cyan-900"
          >
            <Copy className="h-4 w-4" />
            {copied ? "Código copiado" : "Copiar código Pix"}
          </button>
          {qrError ? <p role="alert" className="text-xs text-amber-800">{qrError}</p> : null}
        </div>

        <div className="rounded-2xl border border-cyan-100 bg-cyan-50 p-4">
          <p className="text-sm font-extrabold text-cyan-950">Conferência do pagamento</p>
          <p className="mt-1 text-xs leading-5 text-cyan-900">
            Após o Pix, a equipe confere o recebimento no Nubank em até 24 horas. Assim que o crédito for validado, sua reserva será confirmada e esta página será atualizada automaticamente. Faça o pagamento dentro do prazo da pré-reserva indicado acima.
          </p>
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Se você já realizou o Pix, não pague novamente. Aguarde a atualização ou fale com a recepção informando o código da reserva.
        </p>
      </section>
    </div>
  );
}
