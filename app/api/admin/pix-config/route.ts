import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { getPixConfigForAdmin, savePixConfig } from "@/lib/adminPixConfig";

const bodySchema = z.object({
  mode: z.enum(["key", "copy_paste"]),
  pixKey: z.string().max(77).default(""),
  pixCopyPaste: z.string().max(1000).default(""),
  recipientName: z.string().trim().max(100).default(""),
  city: z.string().trim().max(60).default(""),
  instructions: z.string().trim().max(500).default(""),
  isEnabled: z.boolean(),
});

export async function GET() {
  const session = await getAdminSession();
  if (!session || session.mustChangePassword) return NextResponse.json({ ok: false, error: "SESSION_EXPIRED" }, { status: 401 });
  return NextResponse.json({ ok: true, config: await getPixConfigForAdmin() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session || session.mustChangePassword) return NextResponse.json({ ok: false, error: "SESSION_EXPIRED" }, { status: 401 });
  if (!(await validateAdminCsrf(request))) return NextResponse.json({ ok: false, error: "CSRF_INVALID" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: "INVALID_BODY", issues: parsed.error.issues }, { status: 400 });

  try {
    await savePixConfig(parsed.data);
    await writeAdminAuditLog({
      adminUserId: session.userId,
      action: "admin.pix_config.updated",
      resource: "pix-config",
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
      userAgent: request.headers.get("user-agent"),
      metadata: { mode: parsed.data.mode, isEnabled: parsed.data.isEnabled },
    });
    return NextResponse.json({ ok: true, config: await getPixConfigForAdmin() });
  } catch (error) {
    const code = error instanceof Error ? error.message : "PIX_CONFIG_SAVE_FAILED";
    const messages: Record<string, string> = {
      PIX_KEY_REQUIRED: "Cadastre uma chave Pix antes de ativar.",
      PIX_COPY_PASTE_REQUIRED: "Cole o código Pix Copia e Cola antes de ativar.",
      PIX_RECIPIENT_REQUIRED: "Informe o nome e a cidade do recebedor para gerar o QR Code.",
      PIX_KEY_TOO_LONG: "A chave Pix excede o tamanho permitido.",
      PIX_COPY_PASTE_TOO_LONG: "O código Pix excede o tamanho permitido.",
      PIX_INVALID_KEY: "A chave Pix não tem um formato aceito.",
      PIX_INVALID_CRC: "O código Copia e Cola tem CRC inválido. Copie novamente no aplicativo do banco.",
      PIX_INVALID_TLV: "O código Copia e Cola está incompleto ou malformado.",
      PIX_COPY_PASTE_MUST_BE_STATIC: "Use um Pix Copia e Cola estático. QR dinâmico deve ser gerado pelo banco para cada cobrança.",
      PIX_TLV_FIELD_TOO_LONG: "O código Pix contém um campo maior que o permitido.",
    };
    return NextResponse.json({ ok: false, error: code, message: messages[code] ?? "Não foi possível salvar a configuração Pix." }, { status: 400 });
  }
}
