import type { ManualPixConfig } from "@/lib/pix/manualConfig";

type Tlv = { id: string; value: string };

function parseTlv(input: string): Tlv[] {
  if (!input || !/^[\x20-\x7E]+$/.test(input)) throw new Error("PIX_INVALID_TLV");
  const fields: Tlv[] = [];
  let offset = 0;
  while (offset < input.length) {
    if (offset + 4 > input.length) throw new Error("PIX_INVALID_TLV");
    const id = input.slice(offset, offset + 2);
    const lengthText = input.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lengthText)) throw new Error("PIX_INVALID_TLV");
    const length = Number(lengthText);
    const valueStart = offset + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > input.length) throw new Error("PIX_INVALID_TLV");
    fields.push({ id, value: input.slice(valueStart, valueEnd) });
    offset = valueEnd;
  }
  return fields;
}

function uniqueField(fields: Tlv[], id: string): Tlv | undefined {
  const matches = fields.filter((field) => field.id === id);
  if (matches.length > 1) throw new Error("PIX_DUPLICATE_TLV");
  return matches[0];
}

function encodeTlv(id: string, value: string): string {
  const length = Buffer.byteLength(value, "utf8");
  if (!/^\d{2}$/.test(id) || length > 99 || length !== value.length) {
    throw new Error("PIX_TLV_FIELD_TOO_LONG");
  }
  return id + String(length).padStart(2, "0") + value;
}

function encodeFields(fields: Tlv[]): string {
  return [...fields]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((field) => encodeTlv(field.id, field.value))
    .join("");
}

export function pixCrc16(text: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, "utf8")) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function withCrc(payloadWithoutCrc: string): string {
  const checksumInput = payloadWithoutCrc + "6304";
  return checksumInput + pixCrc16(checksumInput);
}

function parseValidPixCode(value: string): { code: string; fields: Tlv[] } {
  const code = value.trim().replace(/[\r\n\t]/g, "");
  if (code.length < 50 || code.length > 512 || !code.startsWith("000201")) {
    throw new Error("PIX_INVALID_CODE");
  }

  const fields = parseTlv(code);
  const crcField = fields[fields.length - 1];
  if (!crcField || crcField.id !== "63" || crcField.value.length !== 4 || !/^[0-9A-Fa-f]{4}$/.test(crcField.value)) {
    throw new Error("PIX_INVALID_CRC");
  }
  const crcInput = code.slice(0, -4);
  if (!crcInput.endsWith("6304") || pixCrc16(crcInput) !== crcField.value.toUpperCase()) {
    throw new Error("PIX_INVALID_CRC");
  }

  const payloadFields = fields.slice(0, -1);
  const ids = new Set<string>();
  for (const field of payloadFields) {
    if (ids.has(field.id)) throw new Error("PIX_DUPLICATE_TLV");
    ids.add(field.id);
  }

  if (uniqueField(payloadFields, "00")?.value !== "01") throw new Error("PIX_INVALID_FORMAT");
  if (uniqueField(payloadFields, "53")?.value !== "986") throw new Error("PIX_INVALID_CURRENCY");
  if (uniqueField(payloadFields, "58")?.value !== "BR") throw new Error("PIX_INVALID_COUNTRY");

  const merchantAccount = payloadFields.find((field) => {
    const id = Number(field.id);
    return id >= 26 && id <= 51;
  });
  if (!merchantAccount) throw new Error("PIX_MERCHANT_ACCOUNT_MISSING");

  const amount = uniqueField(payloadFields, "54")?.value;
  if (amount !== undefined && !/^\d{1,6}(\.\d{2})$/.test(amount)) {
    throw new Error("PIX_INVALID_AMOUNT");
  }

  return { code, fields: payloadFields };
}

function isPixMerchantAccount(field: Tlv): boolean {
  try {
    const nested = parseTlv(field.value);
    const gui = uniqueField(nested, "00")?.value.toLowerCase();
    return gui === "br.gov.bcb.pix" && Boolean(uniqueField(nested, "01")?.value || uniqueField(nested, "25")?.value);
  } catch {
    return false;
  }
}

export function isValidPixCode(value: string): boolean {
  try {
    parseValidPixCode(value);
    return true;
  } catch {
    return false;
  }
}

export function isValidStaticPixCode(value: string): boolean {
  try {
    const parsed = parseValidPixCode(value);
    if (uniqueField(parsed.fields, "01")?.value !== "11") return false;
    const merchantAccount = parsed.fields.find((field) => {
      const id = Number(field.id);
      return id >= 26 && id <= 51;
    });
    return Boolean(merchantAccount && isPixMerchantAccount(merchantAccount) && parseTlv(merchantAccount.value).some((field) => field.id === "01" && field.value.length > 0));
  } catch {
    return false;
  }
}

function emv(id: string, value: string): string {
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes > 99 || bytes !== value.length) throw new Error("PIX_FIELD_TOO_LONG");
  return id + String(bytes).padStart(2, "0") + value;
}

function normalizeEmvText(value: string, maxLength: number): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().replace(/[^A-Z0-9 .\-]/g, "").trim().slice(0, maxLength);
}

function normalizeTxid(value: string): string {
  const normalized = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 25);
  return normalized || "RESERVA";
}

function formatAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999) throw new Error("PIX_INVALID_AMOUNT");
  return amount.toFixed(2);
}

export function isValidCnpj(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const validate = (length: number) => {
    const weights = length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, weight, index) => acc + Number(digits[index]) * weight, 0);
    const digit = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    return digit === Number(digits[length]);
  };
  return validate(12) && validate(13);
}

export function createStaticPixPayload(config: ManualPixConfig, amount?: number, txid = "***"): string {
  if (!isValidCnpj(config.key)) throw new Error("INVALID_PIX_CNPJ");
  const recipient = normalizeEmvText(config.recipient, 25);
  const city = normalizeEmvText(config.city, 15);
  if (recipient.length < 2 || city.length < 2) throw new Error("INVALID_PIX_RECEIVER");

  const merchantAccount = emv("00", "br.gov.bcb.pix") + emv("01", config.key.replace(/\D/g, ""));
  if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0 || amount > 999999)) {
    throw new Error("INVALID_PIX_AMOUNT");
  }
  const amountField = amount === undefined ? "" : emv("54", formatAmount(amount));
  const additionalData = emv("05", normalizeTxid(txid));
  const raw = emv("00", "01") + emv("01", "11") + emv("26", merchantAccount) +
    emv("52", "0000") + emv("53", "986") + amountField + emv("58", "BR") +
    emv("59", recipient) + emv("60", city) + emv("62", additionalData) + "6304";
  return raw + pixCrc16(raw);
}

/**
 * Reuses a static Pix Copia e Cola template while binding the actual reservation
 * amount and a unique reservation transaction ID. Dynamic bank QR codes are
 * intentionally rejected because they are one-charge payloads, not reusable
 * templates for a booking system.
 */
export function customizeStaticPixCopyPaste(payload: string, amount: number, txid: string): string {
  const parsed = parseValidPixCode(payload);
  if (uniqueField(parsed.fields, "01")?.value !== "11") {
    throw new Error("PIX_COPY_PASTE_MUST_BE_STATIC");
  }

  const merchantAccount = parsed.fields.find((field) => {
    const id = Number(field.id);
    return id >= 26 && id <= 51;
  });
  if (!merchantAccount || !isPixMerchantAccount(merchantAccount)) {
    throw new Error("PIX_INVALID_MERCHANT_ACCOUNT");
  }
  const nestedMerchant = parseTlv(merchantAccount.value);
  if (!uniqueField(nestedMerchant, "01")?.value) throw new Error("PIX_COPY_PASTE_MUST_BE_STATIC");

  const fields = parsed.fields.map((field) => ({ ...field }));
  const amountField = uniqueField(fields, "54");
  if (amountField) amountField.value = formatAmount(amount);
  else fields.push({ id: "54", value: formatAmount(amount) });

  const additionalField = uniqueField(fields, "62");
  const additional = additionalField ? parseTlv(additionalField.value) : [];
  const txidField = uniqueField(additional, "05");
  if (txidField) txidField.value = normalizeTxid(txid);
  else additional.push({ id: "05", value: normalizeTxid(txid) });

  const encodedAdditional = encodeFields(additional);
  if (additionalField) additionalField.value = encodedAdditional;
  else fields.push({ id: "62", value: encodedAdditional });

  return withCrc(encodeFields(fields));
}
