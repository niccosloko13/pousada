"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { brazilDateTime, formatBrazilDate, isValidIsoCalendarDate } from "@/lib/timezone";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, MapPin, ShieldCheck, Star, Users } from "lucide-react";

type SearchState = {
  destino: string;
  checkin: string;
  checkout: string;
  adultos: number;
  criancasFree: number;
  criancasHalf: number;
  quartos: number;
};

const initialState: SearchState = {
  destino: "Pedrinhas, Ilha Comprida",
  checkin: "",
  checkout: "",
  adultos: 2,
  criancasFree: 0,
  criancasHalf: 0,
  quartos: 1,
};

type BookingSearchBarProps = {
  compact?: boolean;
  initialValues?: Partial<SearchState>;
  autoFocusDates?: boolean;
  formId?: string;
};

export function BookingSearchBar({ compact = false, initialValues, autoFocusDates = false, formId }: BookingSearchBarProps) {
  const router = useRouter();
  const [state, setState] = useState<SearchState>({ ...initialState, ...initialValues });
  const [guestPickerOpen, setGuestPickerOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const checkinRef = useRef<HTMLInputElement | null>(null);
  const checkoutRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!autoFocusDates) return;
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    checkinRef.current?.focus();
  }, [autoFocusDates]);

  const guestsLabel = `${state.adultos} adulto${state.adultos > 1 ? "s" : ""}, ${
    state.criancasFree + state.criancasHalf
  } criança(s), ${state.quartos} quarto${state.quartos > 1 ? "s" : ""}`;

  const dateSummary = useMemo(() => {
    if (!state.checkin || !state.checkout) return "Selecione as datas";
    const checkinDate = brazilDateTime(state.checkin, "12:00");
    const checkoutDate = brazilDateTime(state.checkout, "12:00");
    return `${formatBrazilDate(checkinDate, { day: "2-digit", month: "short" })} - ${formatBrazilDate(checkoutDate, { day: "2-digit", month: "short" })}`;
  }, [state.checkin, state.checkout]);

  function updateCount(key: "adultos" | "criancasFree" | "criancasHalf" | "quartos", delta: number) {
    setState((old) => {
      const min = key === "criancasFree" || key === "criancasHalf" ? 0 : 1;
      return { ...old, [key]: Math.max(min, old[key] + delta) };
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checkinOk = Boolean(state.checkin);
    const checkoutOk = Boolean(state.checkout);
    const rangeOk = checkinOk && checkoutOk && isValidIsoCalendarDate(state.checkin) && isValidIsoCalendarDate(state.checkout) && brazilDateTime(state.checkout, "12:00").getTime() > brazilDateTime(state.checkin, "12:00").getTime();

    if (!checkinOk || !checkoutOk || !rangeOk) {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (!checkinOk) {
        checkinRef.current?.focus();
      } else {
        checkoutRef.current?.focus();
      }
      setDateError(!checkinOk || !checkoutOk ? "Selecione check-in e check-out para continuar." : "Confira as datas: o check-out deve ser após o check-in.");
      return;
    }

    setDateError(null);
    const params = new URLSearchParams({
      destino: state.destino,
      checkin: state.checkin,
      checkout: state.checkout,
      adultos: String(state.adultos),
      criancasFree: String(state.criancasFree),
      criancasHalf: String(state.criancasHalf),
      quartos: String(state.quartos),
    });

    router.push(`/reserva?${params.toString()}`);
    setGuestPickerOpen(false);
  }

  return (
    <form
      id={formId}
      ref={formRef}
      onSubmit={onSubmit}
      className={`mx-auto w-full max-w-7xl rounded-3xl border-4 border-amber-400 bg-white shadow-[0_24px_65px_rgba(2,6,23,0.28)] ${
        compact ? "p-2 md:p-3" : "p-3 md:p-4"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <p className="text-sm font-bold text-slate-900 md:text-base">Consulte disponibilidade e reserve direto com a pousada</p>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-cyan-700 md:text-xs">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Sem taxas escondidas
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <Star className="h-3.5 w-3.5 fill-current" />
            Nota 9.0
          </span>
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-[1.5fr_1.05fr_1.05fr_1.1fr_auto]">
        <label className="group flex min-h-14 flex-col justify-center rounded-xl border border-slate-300 px-3 transition focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-200">
          <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Destino</span>
          <span className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-cyan-700" />
            <input
              value={state.destino}
              onChange={(e) => setState((old) => ({ ...old, destino: e.target.value }))}
              className="w-full text-sm font-semibold text-slate-900 outline-none"
              placeholder="Destino"
            />
          </span>
        </label>

        <label
          className={`group flex min-h-14 flex-col justify-center rounded-xl border px-3 transition focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-200 ${
            dateError ? "border-amber-300 bg-amber-50/40" : "border-slate-300"
          }`}
        >
          <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Check-in</span>
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-cyan-700" />
            <input
              ref={checkinRef}
              type="date"
              value={state.checkin}
              onChange={(e) => {
                setState((old) => ({ ...old, checkin: e.target.value }));
                if (dateError) setDateError(null);
              }}
              className="w-full text-sm font-semibold text-slate-900 outline-none"
              required
            />
          </span>
        </label>

        <label
          className={`group flex min-h-14 flex-col justify-center rounded-xl border px-3 transition focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-200 ${
            dateError ? "border-amber-300 bg-amber-50/40" : "border-slate-300"
          }`}
        >
          <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Check-out</span>
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-cyan-700" />
            <input
              ref={checkoutRef}
              type="date"
              value={state.checkout}
              onChange={(e) => {
                setState((old) => ({ ...old, checkout: e.target.value }));
                if (dateError) setDateError(null);
              }}
              className="w-full text-sm font-semibold text-slate-900 outline-none"
              required
            />
          </span>
        </label>

        <div className="relative">
          <button
            type="button"
            onClick={() => setGuestPickerOpen((old) => !old)}
            className="flex min-h-14 w-full flex-col justify-center rounded-xl border border-slate-300 px-3 text-left transition hover:border-cyan-500 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200"
          >
            <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Hóspedes e quartos</span>
            <span className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="h-4 w-4 text-cyan-700" />
                {guestsLabel}
              </span>
              <ChevronDown className={`h-4 w-4 text-slate-500 transition ${guestPickerOpen ? "rotate-180" : ""}`} />
            </span>
          </button>

          {guestPickerOpen ? (
            <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
              {[
                { key: "adultos", label: "Adultos", min: 1 },
                { key: "criancasFree", label: "Crianças 0-7 (não paga)", min: 0 },
                { key: "criancasHalf", label: "Crianças 8-12 (meia)", min: 0 },
                { key: "quartos", label: "Quartos", min: 1 },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between py-2">
                  <span className="text-sm font-medium text-slate-700">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="h-8 w-8 rounded-full border border-slate-300 text-lg font-bold text-slate-700 disabled:opacity-40"
                      onClick={() =>
                        updateCount(item.key as "adultos" | "criancasFree" | "criancasHalf" | "quartos", -1)
                      }
                      disabled={
                        state[item.key as "adultos" | "criancasFree" | "criancasHalf" | "quartos"] <= item.min
                      }
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-sm font-semibold text-slate-900">
                      {state[item.key as "adultos" | "criancasFree" | "criancasHalf" | "quartos"]}
                    </span>
                    <button
                      type="button"
                      className="h-8 w-8 rounded-full border border-slate-300 text-lg font-bold text-slate-700"
                      onClick={() =>
                        updateCount(item.key as "adultos" | "criancasFree" | "criancasHalf" | "quartos", 1)
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setGuestPickerOpen(false)}
                className="mt-2 h-10 w-full rounded-lg bg-slate-900 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Confirmar seleção
              </button>
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          className="h-14 rounded-xl bg-cyan-700 px-6 text-sm font-extrabold text-white shadow-lg shadow-cyan-900/30 transition hover:-translate-y-0.5 hover:bg-cyan-600 md:text-base"
        >
          Ver disponibilidade
        </button>
      </div>
      {dateError ? (
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900" role="status" aria-live="polite">
          {dateError}
        </p>
      ) : null}
      {!compact ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>Período selecionado: <span className="font-semibold text-slate-700">{dateSummary}</span></p>
          <p className="font-semibold text-slate-700">Reserva direta, prática e com atendimento próprio</p>
        </div>
      ) : null}
    </form>
  );
}
