import { Channel, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MESSAGE = "pix_manual_config_v1";

export type ManualPixMode = "disabled" | "key" | "copy_paste";
export type ManualPixConfig = {
  mode: ManualPixMode;
  key: string;
  keyType: "cpf" | "cnpj" | "email" | "phone" | "random";
  recipient: string;
  city: string;
  copyPaste: string;
  updatedAt: string;
};

export const EMPTY_PIX_CONFIG: ManualPixConfig = {
  mode: "disabled",
  key: "",
  keyType: "random",
  recipient: "",
  city: "",
  copyPaste: "",
  updatedAt: "",
};

export function pixCrc16(text: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8;
    for (let i=0;i<8;i++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function isValidPixCode(value: string): boolean {
  const code = value.trim();
  if (code.length < 50 || code.length > 512 || !code.startsWith("000201")) return false;
  const suffix=code.slice(-8);
  if (!/^6304[0-9A-Fa-f]{4}$/.test(suffix)) return false;
  return pixCrc16(code.slice(0,-4)) === suffix.slice(4).toUpperCase();
}

function emv(id:string,value:string):string {
  const bytes=Buffer.byteLength(value,"utf8");
  if (bytes>99) throw new Error("PIX_FIELD_TOO_LONG");
  return id+String(bytes).padStart(2,"0")+value;
}

export function createStaticPixPayload(config: ManualPixConfig): string {
  if (!config.key.trim() || config.key.length>77) throw new Error("INVALID_PIX_KEY");
  const recipient=config.recipient.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  const city=config.city.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if (recipient.length<2 || recipient.length>25 || city.length<2 || city.length>15) throw new Error("INVALID_PIX_RECEIVER");
  const merchantAccount=emv("00","br.gov.bcb.pix")+emv("01",config.key.trim());
  const raw=emv("00","01")+emv("26",merchantAccount)+emv("52","0000")+emv("53","986")+
    emv("58","BR")+emv("59",recipient)+emv("60",city)+emv("62",emv("05","***"))+"6304";
  return raw+pixCrc16(raw);
}

export function validatePixConfig(config:ManualPixConfig) {
  if (config.mode==="disabled") return true;
  if (config.mode==="copy_paste") return isValidPixCode(config.copyPaste);
  if (config.mode==="key") {
    try {createStaticPixPayload(config);return true;} catch {return false;}
  }
  return false;
}

export async function getManualPixConfig(): Promise<ManualPixConfig> {
  const record=await prisma.channelSyncLog.findFirst({
    where:{channel:Channel.OTHER,message:MESSAGE},
    orderBy:{createdAt:"desc"},
    select:{payload:true},
  });
  if (!record?.payload || typeof record.payload!=="object" || Array.isArray(record.payload)) return EMPTY_PIX_CONFIG;
  return {...EMPTY_PIX_CONFIG,...(record.payload as Partial<ManualPixConfig>)};
}

export async function saveManualPixConfig(config:ManualPixConfig) {
  if(!validatePixConfig(config)) throw new Error("PIX_INVALID_CONFIGURATION");
  await prisma.channelSyncLog.create({
    data:{
      channel:Channel.OTHER,
      message:MESSAGE,
      payload:{...config,updatedAt:new Date().toISOString()} as unknown as Prisma.JsonObject,
    },
  });
}
