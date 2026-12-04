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

import { createStaticPixPayload, isValidPixCode } from "@/lib/pix/payload";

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
