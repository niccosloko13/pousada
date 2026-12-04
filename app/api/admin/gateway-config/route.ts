import { NextResponse } from "next/server";

function disabled() {
  const response = NextResponse.json(
    { ok: false, error: "PAYMENT_GATEWAY_DISABLED", message: "A pousada recebe somente por Pix manual configurado no painel." },
    { status: 410 },
  );
  response.headers.set("Cache-Control", "no-store, max-age=0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

// Legacy gateway endpoint intentionally disabled. The supported payment flow
// is exclusively manual Pix (CNPJ or static Pix Copia e Cola).
export async function GET() {
  return disabled();
}

export async function POST() {
  return disabled();
}
