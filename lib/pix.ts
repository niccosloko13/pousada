export type PixMode = "key" | "copy_paste";

export type ActivePixConfig = {
  mode: PixMode;
  pixKey: string;
  pixCopyPaste: string;
  recipientName: string;
  city: string;
  instructions: string;
};

type Tlv = { id: string; value: string };

function parseTlv(input: string): Tlv[] {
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

function encodeTlv(id: string, value: string) {
  if (!/^\d{2}$/.test(id) || value.length > 99) throw new Error("PIX_TLV_FIELD_TOO_LONG");
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function encodeFields(fields: Tlv[]) {
  return [...fields].sort((a, b) => Number(a.id) - Number(b.id)).map((field) => encodeTlv(field.id, field.value)).join("");
}

export function pixCrc16(payload: string) {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function withCrc(payloadWithoutCrc: string) {
  const checksumInput = `${payloadWithoutCrc}6304`;
  return `${checksumInput}${pixCrc16(checksumInput)}`;
}

function normalizeEmvText(value: string, maxLength: number) {
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return normalized.toUpperCase().replace(/[^A-Z0-9 .\-]/g, "").trim().slice(0, maxLength);
}

function normalizeTxid(value: string) {
  const normalized = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 25);
  return normalized || "RESERVA";
}

function formatAmount(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("PIX_INVALID_AMOUNT");
  return amount.toFixed(2);
}

export function buildPixPayloadFromKey(input: {
  key: string;
  recipientName: string;
  city: string;
  amount: number;
  txid: string;
}) {
  const key = input.key.trim();
  if (!key || key.length > 77 || !/^[\w@.+\-]+$/u.test(key)) throw new Error("PIX_INVALID_KEY");

  const name = normalizeEmvText(input.recipientName, 25);
  const city = normalizeEmvText(input.city, 15);
  if (!name || !city) throw new Error("PIX_RECIPIENT_REQUIRED");

  const merchantAccount = encodeFields([
    { id: "00", value: "BR.GOV.BCB.PIX" },
    { id: "01", value: key },
  ]);
  const additionalData = encodeFields([{ id: "05", value: normalizeTxid(input.txid) }]);
  const payload = encodeFields([
    { id: "00", value: "01" },
    { id: "01", value: "11" },
    { id: "26", value: merchantAccount },
    { id: "52", value: "0000" },
    { id: "53", value: "986" },
    { id: "54", value: formatAmount(input.amount) },
    { id: "58", value: "BR" },
    { id: "59", value: name },
    { id: "60", value: city },
    { id: "62", value: additionalData },
  ]);
  return withCrc(payload);
}

export function customizeStaticPixCopyPaste(payload: string, amount: number, txid: string) {
  const compact = payload.replace(/\s+/g, "");
  const fields = parseTlv(compact);
  const crcField = fields[fields.length - 1];
  if (!crcField || crcField.id !== "63" || crcField.value.length !== 4) throw new Error("PIX_INVALID_CRC");
  const crcStart = compact.length - 8;
  if (pixCrc16(compact.slice(0, crcStart + 4)) !== crcField.value.toUpperCase()) {
    throw new Error("PIX_INVALID_CRC");
  }

  const withoutCrc = fields.slice(0, -1);
  const initiation = withoutCrc.find((field) => field.id === "01")?.value;
  if (initiation !== "11") throw new Error("PIX_COPY_PASTE_MUST_BE_STATIC");

  const amountText = formatAmount(amount);
  const amountField = withoutCrc.find((field) => field.id === "54");
  if (amountField) amountField.value = amountText;
  else withoutCrc.push({ id: "54", value: amountText });

  const additionalField = withoutCrc.find((field) => field.id === "62");
  const additional = additionalField ? parseTlv(additionalField.value) : [];
  const txidField = additional.find((field) => field.id === "05");
  if (txidField) txidField.value = normalizeTxid(txid);
  else additional.push({ id: "05", value: normalizeTxid(txid) });
  const encodedAdditional = encodeFields(additional);
  if (additionalField) additionalField.value = encodedAdditional;
  else withoutCrc.push({ id: "62", value: encodedAdditional });

  return withCrc(encodeFields(withoutCrc));
}

export function buildReservationPixPayload(config: ActivePixConfig, amount: number, reservationCode: string) {
  if (config.mode === "key") {
    return buildPixPayloadFromKey({
      key: config.pixKey,
      recipientName: config.recipientName,
      city: config.city,
      amount,
      txid: reservationCode,
    });
  }
  if (!config.pixCopyPaste) throw new Error("PIX_COPY_PASTE_MISSING");
  return customizeStaticPixCopyPaste(config.pixCopyPaste, amount, reservationCode);
}
