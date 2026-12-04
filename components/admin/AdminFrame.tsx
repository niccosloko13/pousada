"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, LogOut, Settings, Users, Wallet, CalendarDays, CalendarRange, BedDouble } from "lucide-react";

const nav = [
  { href: "/admin", label: "Visão geral", icon: LayoutDashboard },
  { href: "/admin/reservas", label: "Reservas", icon: CalendarDays },
  { href: "/admin/calendario", label: "Calendário", icon: CalendarRange },
  { href: "/admin/acomodacoes", label: "Acomodações", icon: BedDouble },
  { href: "/admin/clientes", label: "Clientes", icon: Users },
  { href: "/admin/financeiro", label: "Financeiro", icon: Wallet },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/admin/login" || pathname === "/admin/change-password";
  const [csrfToken, setCsrfToken] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/admin/sw.js", { scope: "/admin/" }).catch(() => {});
    }
    fetch("/api/admin/auth/csrf", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.json())
      .then((json: { csrfToken?: string }) => setCsrfToken(json.csrfToken ?? ""))
      .catch(() => {});
  }, []);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST", headers: { "x-admin-csrf": csrfToken } });
    } finally {
      router.replace("/admin/login");
      router.refresh();
      setLoggingOut(false);
    }
  }

  if (isAuthPage) {
    return <div className="min-h-screen bg-slate-100 px-4 py-12 md:px-6">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-3 py-3 sm:px-5 lg:px-8">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-700">Pousada Paraíso</p>
            <p className="truncate text-sm font-extrabold text-slate-950 sm:text-base">Central de operações</p>
          </div>
          <button type="button" onClick={logout} disabled={loggingOut || !csrfToken} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <LogOut className="h-4 w-4"/><span className="hidden sm:inline">{loggingOut ? "Saindo..." : "Sair"}</span>
          </button>
        </div>
        <nav aria-label="Navegação administrativa" className="mx-auto flex max-w-[1600px] gap-1 overflow-x-auto px-2 pb-2 sm:px-4 lg:px-7">
          {nav.map((item) => {
            const active = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(`${item.href}/`));
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-xs font-bold transition sm:text-sm ${active ? "bg-slate-950 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}>
                <Icon className="h-4 w-4"/><span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[1600px] space-y-4 px-3 py-4 pb-10 sm:px-5 sm:py-6 lg:px-8">{children}</main>
    </div>
  );
}
