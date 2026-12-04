import type { ManualPixConfig } from "@/lib/pix/manualConfig";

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

export function isValidCnpj(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const validate = (length: number) => {
    const weights = length === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const sum = weights.reduce((acc, w, i) => acc + Number(digits[i]) * w, 0);
    const digit = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    return digit === Number(digits[length]);
  };
  return validate(12) && validate(13);
}

export function createStaticPixPayload(config: ManualPixConfig, amount?: number): string {
  if (!isValidCnpj(config.key)) throw new Error("INVALID_PIX_CNPJ");
  const recipient=config.recipient.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  const city=config.city.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if (recipient.length<2 || recipient.length>25 || city.length<2 || city.length>15) throw new Error("INVALID_PIX_RECEIVER");
  const merchantAccount=emv("00","br.gov.bcb.pix")+emv("01",config.key.replace(/\D/g,""));
  if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0 || amount > 999999)) throw new Error("INVALID_PIX_AMOUNT");
  const amountField = amount === undefined ? "" : emv("54",amount.toFixed(2));
  const raw=emv("00","01")+emv("26",merchantAccount)+emv("52","0000")+emv("53","986")+amountField+
    emv("58","BR")+emv("59",recipient)+emv("60",city)+emv("62",emv("05","***"))+"6304";
  return raw+pixCrc16(raw);
}

