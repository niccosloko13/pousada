"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";

type PixConfig = {
  mode: "key" | "copy_paste";
  pixKeyMask: string;
  pixCopyPasteMask: string;
  hasPixKey: boolean;
  hasPixCopyPaste: boolean;
  recipientName: string;
  city: string;
  instructions: string;
  isEnabled: boolean;
  updatedAt: string | null;
};

export function AdminPixSettings() {
  const [config, setConfig] = useState<PixConfig | null>(null);
  const [mode, setMode] = useState<"key" | "copy_paste">("key");
  const [pixKey, setPixKey] = useState("");
  const [pixCopyPaste, setPixCopyPaste] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [city, setCity] = useState("");
  const [instructions, setInstructions] = useState("O pagamento será conferido pela recepção antes da confirmação definitiva.");
  const [isEnabled, setIsEnabled] = useState(false);
  const [csrfToken, setCsrfToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/auth/csrf", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/admin/pix-config", { cache: "no-store" }).then((r) => r.json()),
    ]).then(([csrf, result]) => {
      setCsrfToken(csrf.csrfToken ?? "");
      if (!result.ok || !result.config) throw new Error("Não foi possível carregar a configuração Pix.");
      const value = result.config as PixConfig;
      setConfig(value);
      setMode(value.mode);
      setRecipientName(value.recipientName);
      setCity(value.city);
      setInstructions(value.instructions || "O pagamento será conferido pela recepção antes da confirmação definitiva.");
      setIsEnabled(value.isEnabled);
    }).catch((e) => setError(e instanceof Error ? e.message : "Falha ao carregar.")).finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/admin/pix-config", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-csrf": csrfToken },
        body: JSON.stringify({ mode, pixKey, pixCopyPaste, recipientName, city, instructions, isEnabled }),
      });
      const result = await response.json() as { ok?: boolean; config?: PixConfig; message?: string; error?: string };
      if (!response.ok || !result.ok || !result.config) {
        if (result.error === "SESSION_EXPIRED") throw new Error("Sua sessão expirou. Entre novamente.");
        if (result.error === "CSRF_INVALID") throw new Error("Proteção expirada. Atualize a página.");
        throw new Error(result.message ?? "Não foi possível salvar.");
      }
      setConfig(result.config);
      setPixKey("");
      setPixCopyPaste("");
      setSuccess("Configuração Pix salva. Os dados sensíveis permanecem protegidos no servidor.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Recebimento por Pix</h2>
          <p className="mt-1 text-sm text-slate-600">Escolha entre cadastrar uma chave Pix ou um código Copia e Cola. O QR Code será montado com o valor de cada reserva.</p>
        </div>
        <span className={isEnabled ? "rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900" : "rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600"}>{isEnabled ? "Pix manual ativo" : "Pix manual desativado"}</span>
      </div>

      {loading ? <p className="mt-5 inline-flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin"/> Carregando...</p> : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className={`rounded-xl border p-3 ${mode === "key" ? "border-cyan-500 bg-cyan-50" : "border-slate-200"}`}>
              <input type="radio" name="pix-mode" checked={mode === "key"} onChange={() => setMode("key")} className="mr-2"/> <span className="text-sm font-bold">Chave Pix</span>
              <p className="mt-1 text-xs text-slate-600">Gera um código novo com valor e identificador para cada reserva.</p>
            </label>
            <label className={`rounded-xl border p-3 ${mode === "copy_paste" ? "border-cyan-500 bg-cyan-50" : "border-slate-200"}`}>
              <input type="radio" name="pix-mode" checked={mode === "copy_paste"} onChange={() => setMode("copy_paste")} className="mr-2"/> <span className="text-sm font-bold">Pix Copia e Cola</span>
              <p className="mt-1 text-xs text-slate-600">Usa seu BR Code estático, atualizando valor e identificador da reserva.</p>
            </label>
          </div>

          {mode === "key" ? (
            <div className="mt-4 space-y-3">
              <label className="block space-y-1 text-sm"><span className="font-semibold text-slate-700">Chave Pix</span><input value={pixKey} onChange={(e) => setPixKey(e.target.value)} type="text" autoComplete="off" placeholder={config?.hasPixKey ? config.pixKeyMask + " (cadastrada — deixe vazio para manter)" : "CPF, CNPJ, e-mail, telefone ou chave aleatória"} className="h-11 w-full rounded-xl border border-slate-300 px-3"/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-sm"><span className="font-semibold text-slate-700">Nome do recebedor</span><input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Nome cadastrado no banco"/></label>
                <label className="block space-y-1 text-sm"><span className="font-semibold text-slate-700">Cidade do recebedor</span><input value={city} onChange={(e) => setCity(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Ilha Comprida"/></label>
              </div>
              {config?.hasPixKey ? <p className="text-xs text-emerald-700">Chave cadastrada: {config.pixKeyMask}. Digite outra somente se quiser substituí-la.</p> : null}
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              <label className="block space-y-1 text-sm"><span className="font-semibold text-slate-700">Pix Copia e Cola (BR Code)</span><textarea value={pixCopyPaste} onChange={(e) => setPixCopyPaste(e.target.value)} rows={4} spellCheck={false} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs" placeholder={config?.hasPixCopyPaste ? config.pixCopyPasteMask + " (cadastrado — deixe vazio para manter)" : "Cole aqui o código Pix Copia e Cola completo"}/></label>
              {config?.hasPixCopyPaste ? <p className="text-xs text-emerald-700">Código cadastrado: {config.pixCopyPasteMask}. Digite outro somente se quiser substituí-lo.</p> : null}
            </div>
          )}

          <label className="mt-4 block space-y-1 text-sm"><span className="font-semibold text-slate-700">Instruções para o hóspede</span><textarea rows={2} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full rounded-xl border border-slate-300 p-3"/></label>
          <label className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 p-3"><input type="checkbox" checked={isEnabled} onChange={(e) => setIsEnabled(e.target.checked)} className="mt-1 h-4 w-4"/><span><span className="block text-sm font-bold text-slate-900">Ativar Pix manual no checkout</span><span className="block text-xs text-slate-600">Quando ativo, novas reservas usarão este Pix em vez do checkout Mercado Pago. A recepção deverá conferir o crédito no banco e aprovar o pagamento no administrativo.</span></span></label>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0"/><span>O sistema não confirma Pix por comprovante enviado pelo hóspede. A aprovação só acontece após conferência do crédito na conta bancária. A chave e o código ficam criptografados no banco.</span></div>
          {error ? <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}
          {success ? <p className="mt-3 inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4"/>{success}</p> : null}
          <button type="button" onClick={save} disabled={saving || !csrfToken} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <CheckCircle2 className="h-4 w-4"/>}{saving ? "Salvando..." : "Salvar configuração Pix"}</button>
        </>
      )}
    </section>
  );
}
