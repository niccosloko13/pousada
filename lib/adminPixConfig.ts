import crypto from "node:crypto";
import { Channel, type Prisma } from "@prisma/client";
import { getAdminConfigSecretValue } from "@/lib/adminSecrets";
import { prisma } from "@/lib/prisma";
import { buildPixPayloadFromKey, customizeStaticPixCopyPaste, type ActivePixConfig, type PixMode } from "@/lib/pix";

const CONFIG_MESSAGE = "pix_config_v1";

type PersistedPixConfig = {
  mode: PixMode;
  pixKeyEncrypted: string;
  pixCopyPasteEncrypted: string;
  pixKeyMask: string;
  pixCopyPasteMask: string;
  recipientName: string;
  city: string;
  instructions: string;
  isEnabled: boolean;
  updatedAt: string;
};

function cryptoKey() {
  return crypto.createHash("sha256").update(getAdminConfigSecretValue()).digest();
}

function encrypt(value: string) {
  if (!value) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", cryptoKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(".");
}

function decrypt(value: string) {
  if (!value) return "";
  const [iv, tag, data] = value.split(".");
  if (!iv || !tag || !data) return "";
  const decipher = crypto.createDecipheriv("aes-256-gcm", cryptoKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

function mask(value: string) {
  if (!value) return "";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

async function getPersisted() {
  const record = await prisma.channelSyncLog.findFirst({
    where: { channel: Channel.OTHER, message: CONFIG_MESSAGE },
    orderBy: { createdAt: "desc" },
  });
  if (!record?.payload || typeof record.payload !== "object" || Array.isArray(record.payload)) return null;
  return record.payload as unknown as PersistedPixConfig;
}

export async function getPixConfigForAdmin() {
  const payload = await getPersisted();
  return {
    mode: payload?.mode ?? "key",
    pixKeyMask: payload?.pixKeyMask ?? "",
    pixCopyPasteMask: payload?.pixCopyPasteMask ?? "",
    hasPixKey: Boolean(payload?.pixKeyEncrypted),
    hasPixCopyPaste: Boolean(payload?.pixCopyPasteEncrypted),
    recipientName: payload?.recipientName ?? "",
    city: payload?.city ?? "",
    instructions: payload?.instructions ?? "",
    isEnabled: payload?.isEnabled ?? false,
    updatedAt: payload?.updatedAt ?? null,
  };
}

export async function getActivePixConfig(): Promise<ActivePixConfig | null> {
  const payload = await getPersisted();
  if (!payload?.isEnabled) return null;
  const config = {
    mode: payload.mode,
    pixKey: decrypt(payload.pixKeyEncrypted),
    pixCopyPaste: decrypt(payload.pixCopyPasteEncrypted),
    recipientName: payload.recipientName,
    city: payload.city,
    instructions: payload.instructions,
  };
  if (config.mode === "key" && !config.pixKey) throw new Error("PIX_KEY_NOT_CONFIGURED");
  if (config.mode === "copy_paste" && !config.pixCopyPaste) throw new Error("PIX_COPY_PASTE_NOT_CONFIGURED");
  if (config.mode === "key") {
    buildPixPayloadFromKey({ key: config.pixKey, recipientName: config.recipientName, city: config.city, amount: 1, txid: "CONFIGCHECK" });
  } else {
    customizeStaticPixCopyPaste(config.pixCopyPaste, 1, "CONFIGCHECK");
  }
  return config;
}

export async function savePixConfig(input: {
  mode: PixMode;
  pixKey: string;
  pixCopyPaste: string;
  recipientName: string;
  city: string;
  instructions: string;
  isEnabled: boolean;
}) {
  const existing = await getPersisted();
  const pixKey = input.pixKey.trim() ? input.pixKey.trim() : decrypt(existing?.pixKeyEncrypted ?? "");
  const pixCopyPaste = input.pixCopyPaste.trim() ? input.pixCopyPaste.trim() : decrypt(existing?.pixCopyPasteEncrypted ?? "");

  if (input.isEnabled && input.mode === "key" && !pixKey) throw new Error("PIX_KEY_REQUIRED");
  if (input.isEnabled && input.mode === "key" && (!input.recipientName.trim() || !input.city.trim())) throw new Error("PIX_RECIPIENT_REQUIRED");
  if (input.isEnabled && input.mode === "copy_paste" && !pixCopyPaste) throw new Error("PIX_COPY_PASTE_REQUIRED");
  if (pixKey.length > 77) throw new Error("PIX_KEY_TOO_LONG");
  if (pixCopyPaste.length > 1000) throw new Error("PIX_COPY_PASTE_TOO_LONG");
  if (input.isEnabled && input.mode === "key") {
    buildPixPayloadFromKey({ key: pixKey, recipientName: input.recipientName, city: input.city, amount: 1, txid: "CONFIGCHECK" });
  }
  if (input.isEnabled && input.mode === "copy_paste") {
    customizeStaticPixCopyPaste(pixCopyPaste, 1, "CONFIGCHECK");
  }

  const payload: PersistedPixConfig = {
    mode: input.mode,
    pixKeyEncrypted: encrypt(pixKey),
    pixCopyPasteEncrypted: encrypt(pixCopyPaste),
    pixKeyMask: mask(pixKey),
    pixCopyPasteMask: mask(pixCopyPaste),
    recipientName: input.recipientName.trim(),
    city: input.city.trim(),
    instructions: input.instructions.trim(),
    isEnabled: input.isEnabled,
    updatedAt: new Date().toISOString(),
  };

  await prisma.channelSyncLog.create({
    data: {
      channel: Channel.OTHER,
      message: CONFIG_MESSAGE,
      payload: payload as unknown as Prisma.JsonObject,
    },
  });
}
