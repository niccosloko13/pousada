"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";

export function ChangePasswordClient({ minimumLength = 14 }: { minimumLength?: number }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const [csrfReady, setCsrfReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/auth/csrf", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.json())
      .then((json: { csrfToken?: string }) => {
        if (json.csrfToken) {
          setCsrfToken(json.csrfToken);
          setCsrfReady(true);
        }
      })
      .catch(() => setCsrfReady(false));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!csrfReady || !csrfToken) {
      setError("Não foi possível carregar a proteção do formulário. Atualize a página.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/admin/auth/change-password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-admin-csrf": csrfToken },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string };

      if (!response.ok || !json.ok) {
        const messages: Record<string, string> = {
          CURRENT_PASSWORD_INVALID: "A senha temporária está incorreta.",
          PASSWORD_POLICY: `Use pelo menos ${minimumLength} caracteres, com maiúscula, minúscula, número e símbolo.`,
          PASSWORD_CONFIRM_MISMATCH: "A confirmação da nova senha não confere.",
          PASSWORD_REUSE: "Escolha uma senha diferente da temporária.",
          TOO_MANY_ATTEMPTS: "Muitas tentativas. Aguarde antes de tentar novamente.",
          CSRF_INVALID: "A proteção do formulário expirou. Atualize a página e tente novamente.",
          SESSION_EXPIRED: "Sua sessão expirou. Entre novamente.",
        };
        setError(messages[json.error ?? ""] ?? "Não foi possível alterar a senha. Tente novamente.");
        setLoading(false);
        return;
      }

      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xl md:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Proteção obrigatória</p>
          <h1 className="text-2xl font-black text-slate-900">Crie sua senha pessoal</h1>
        </div>
      </div>

      <p className="mb-5 text-sm leading-relaxed text-slate-600">
        Antes de acessar reservas e dados dos hóspedes, substitua a senha temporária por uma senha forte e exclusiva.
      </p>

      <form onSubmit={onSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm font-semibold text-slate-700">
          <span>Senha temporária</span>
          <input
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            required
            maxLength={128}
            className="h-12 w-full rounded-xl border border-slate-300 px-3 outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </label>

        <label className="block space-y-1 text-sm font-semibold text-slate-700">
          <span>Nova senha</span>
          <input
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            required
            minLength={minimumLength}
            maxLength={128}
            className="h-12 w-full rounded-xl border border-slate-300 px-3 outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </label>

        <label className="block space-y-1 text-sm font-semibold text-slate-700">
          <span>Confirme a nova senha</span>
          <input
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            required
            minLength={minimumLength}
            maxLength={128}
            className="h-12 w-full rounded-xl border border-slate-300 px-3 outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </label>

        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-950">
          A senha precisa ter pelo menos {minimumLength} caracteres, incluindo letra maiúscula, minúscula, número e símbolo.
        </div>

        {error ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-900">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={loading || !csrfReady}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-extrabold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" />
          {loading ? "Atualizando senha..." : !csrfReady ? "Preparando segurança..." : "Salvar nova senha"}
        </button>
      </form>
    </div>
  );
}
