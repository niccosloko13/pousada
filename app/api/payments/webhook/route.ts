import { NextResponse } from "next/server";

// Automated gateways are disabled: Pousada uses manual Pix and admin review only.
export async function POST() {
  return NextResponse.json({ok:false,error:"EXTERNAL_PAYMENT_GATEWAY_DISABLED"},{status:410});
}
export async function GET() {
  return NextResponse.json({ok:false,error:"EXTERNAL_PAYMENT_GATEWAY_DISABLED"},{status:410});
}
