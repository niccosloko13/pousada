import { ManualPixSettings } from "@/components/admin/ManualPixSettings";
import { requireAdminSession } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage() {
  await requireAdminSession();
  return (
    <main className="space-y-4">
      <header className="rounded-2xl bg-slate-950 p-5 text-white">
        <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Pousada Paraíso das Pedrinhas</p>
        <h1 className="mt-1 text-2xl font-black">Configurações de pagamento</h1>
        <p className="mt-1 text-sm text-slate-200">Escolha uma forma de Pix para os hóspedes. Não há integração com Mercado Pago.</p>
      </header>
      <ManualPixSettings />
    </main>
  );
}
