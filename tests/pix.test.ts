import assert from "node:assert/strict";
import testCase from "node:test";
import {
  buildPixPayloadFromKey,
  customizeStaticPixCopyPaste,
  pixCrc16,
} from "../lib/pix";

function fields(payload: string) {
  const output: Record<string, string> = {};
  let offset = 0;
  while (offset < payload.length) {
    const id = payload.slice(offset, offset + 2);
    const length = Number(payload.slice(offset + 2, offset + 4));
    const start = offset + 4;
    output[id] = payload.slice(start, start + length);
    offset = start + length;
  }
  return output;
}

testCase("gera BR Code Pix com valor, recebedor e CRC16 válido", () => {
  const payload = buildPixPayloadFromKey({
    key: "financeiro@example.com",
    recipientName: "Pousada Paraíso",
    city: "Ilha Comprida",
    amount: 175.5,
    txid: "PP-ABC123",
  });

  assert.ok(payload.startsWith("000201"));
  assert.equal(fields(payload)["54"], "175.50");
  assert.equal(fields(payload)["58"], "BR");
  assert.equal(fields(payload)["59"], "POUSADA PARAISO");
  assert.equal(pixCrc16(payload.slice(0, -4)), payload.slice(-4));
});

testCase("personaliza Pix Copia e Cola estático sem quebrar o CRC", () => {
  const original = buildPixPayloadFromKey({
    key: "financeiro@example.com",
    recipientName: "Pousada",
    city: "Pedrinhas",
    amount: 1,
    txid: "OLD",
  });
  const updated = customizeStaticPixCopyPaste(original, 350, "PP-2026-XYZ");

  assert.equal(fields(updated)["54"], "350.00");
  assert.equal(pixCrc16(updated.slice(0, -4)), updated.slice(-4));
  assert.equal(fields(fields(updated)["62"])["05"], "PP2026XYZ");
});

testCase("rejeita Pix Copia e Cola com CRC inválido", () => {
  const original = buildPixPayloadFromKey({
    key: "financeiro@example.com",
    recipientName: "Pousada",
    city: "Pedrinhas",
    amount: 1,
    txid: "OLD",
  });
  const corrupted = original.slice(0, -1) + (original.endsWith("0") ? "1" : "0");
  assert.throws(() => customizeStaticPixCopyPaste(corrupted, 10, "PPTEST"), /PIX_INVALID_CRC/);
});

testCase("não reutiliza QR Pix dinâmico como se fosse chave estática", () => {
  const original = buildPixPayloadFromKey({
    key: "financeiro@example.com",
    recipientName: "Pousada",
    city: "Pedrinhas",
    amount: 1,
    txid: "OLD",
  });
  const base = original.slice(0, -8).replace("010211", "010212");
  const dynamicPayload = `${base}6304${pixCrc16(`${base}6304`)}`;
  assert.throws(() => customizeStaticPixCopyPaste(dynamicPayload, 10, "PPTEST"), /PIX_COPY_PASTE_MUST_BE_STATIC/);
});


testCase("rejeita chave Pix malformada", () => {
  assert.throws(
    () => buildPixPayloadFromKey({
      key: "chave inválida com espaços",
      recipientName: "Pousada",
      city: "Pedrinhas",
      amount: 10,
      txid: "PPTEST",
    }),
    /PIX_INVALID_KEY/,
  );
});

testCase("rejeita valor Pix zero", () => {
  assert.throws(
    () => buildPixPayloadFromKey({
      key: "financeiro@example.com",
      recipientName: "Pousada",
      city: "Pedrinhas",
      amount: 0,
      txid: "PPTEST",
    }),
    /PIX_INVALID_AMOUNT/,
  );
});
