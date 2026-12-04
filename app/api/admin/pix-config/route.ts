import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/adminAuth";
import { validateAdminCsrf } from "@/lib/adminCsrf";
import { writeAdminAuditLog } from "@/lib/adminAudit";
import { getManualPixConfig, saveManualPixConfig, validatePixConfig, type ManualPixConfig } from "@/lib/pix/manualConfig";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const schema=z.object({
  mode:z.enum(["disabled","key","copy_paste"]),
  key:z.string().trim().max(77).default(""),
  keyType:z.enum(["cpf","cnpj","email","phone","random"]).default("random"),
  recipient:z.string().trim().max(25).default(""),
  city:z.string().trim().max(15).default(""),
  copyPaste:z.string().trim().max(512).default(""),
});

export async function GET(){
  const session=await getAdminSession();
  if(!session || session.mustChangePassword) return NextResponse.json({ok:false,error:"UNAUTHORIZED"},{status:401});
  const config=await getManualPixConfig();
  return NextResponse.json({ok:true,config},{headers:{"Cache-Control":"no-store"}});
}

export async function POST(request:Request){
  const session=await getAdminSession();
  if(!session || session.mustChangePassword) return NextResponse.json({ok:false,error:"UNAUTHORIZED"},{status:401});
  if(!(await validateAdminCsrf(request))) return NextResponse.json({ok:false,error:"CSRF_INVALID"},{status:403});
  let config:ManualPixConfig;
  try {
    const body=schema.parse(await request.json());
    config={...body,updatedAt:""};
  } catch {
    return NextResponse.json({ok:false,error:"INVALID_BODY"},{status:400});
  }
  if(!validatePixConfig(config)) return NextResponse.json({ok:false,error:"INVALID_PIX_CONFIGURATION"},{status:422});
  await saveManualPixConfig(config);
  await writeAdminAuditLog({
    adminUserId:session.userId,
    action:"admin.pix.manual_config_updated",
    resource:"pix-config",
    metadata:{mode:config.mode,keyType:config.keyType},
  });
  return NextResponse.json({ok:true,config:await getManualPixConfig()},{headers:{"Cache-Control":"no-store"}});
}
