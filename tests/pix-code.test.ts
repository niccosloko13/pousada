import test from "node:test";
import assert from "node:assert/strict";
import {
  createStaticPixPayload,
  customizeStaticPixCopyPaste,
  isValidPixCode,
  isValidStaticPixCode,
  pixCrc16,
} from "../lib/pix/payload";

const config = {
  mode: "key" as const,
  key: "11222333000181",
  keyType: "cnpj" as const,
  recipient: "POUSADA PARAISO",
  city: "SAO PAULO",
  copyPaste: "",
  updatedAt: "",
};

function parseTlv(input: string): Array<{ id: string; value: string }> {
  const fields: Array<{ id: string; value: string }> = [];
  let offset = 0;
  while (offset < input.length) {
    const id = input.slice(offset, offset + 2);
    const length = Number(input.slice(offset + 2, offset + 4));
    const start = offset + 4;
    fields.push({ id, value: input.slice(start, start + length) });
    offset = start + length;
  }
  return fields;
}

function getField(fields: Array<{ id: string; value: string }>, id: string) {
  return fields.find((field) => field.id === id)?.value;
}

test("generates a valid static Pix BR Code with CRC16", () => {
  const code = createStaticPixPayload(config);
  assert.equal(code.startsWith("000201"), true);
  assert.equal(isValidPixCode(code), true);
  assert.equal(isValidStaticPixCode(code), true);
  assert.equal(code.slice(-8, -4), "6304");
});

test("binds reservation amount and transaction ID into a static copy-and-paste template", () => {
  const template = createStaticPixPayload(config);
  const personalized = customizeStaticPixCopyPaste(template, 123.45, "RES-2026-001");
  const fields = parseTlv(personalized.slice(0, -8));
  const additionalData = parseTlv(getField(fields, "62") ?? "");

  assert.equal(isValidPixCode(personalized), true);
  assert.equal(isValidStaticPixCode(personalized), true);
  assert.equal(getField(fields, "54"), "123.45");
  assert.equal(getField(additionalData, "05"), "RES2026001");
});

test("rejects dynamic bank Pix codes as reusable templates", () => {
  const template = createStaticPixPayload(config);
  const dynamicBody = template.slice(0, -4).replace("010211", "010212");
  const dynamicCode = dynamicBody + pixCrc16(dynamicBody);

  assert.equal(isValidPixCode(dynamicCode), true);
  assert.equal(isValidStaticPixCode(dynamicCode), false);
  assert.throws(
    () => customizeStaticPixCopyPaste(dynamicCode, 123.45, "RES-001"),
    /PIX_COPY_PASTE_MUST_BE_STATIC/,
  );
});

test("rejects tampered Pix copy-and-paste codes", () => {
  const code = createStaticPixPayload(config);
  const tampered = code.replace("11222333000181", "11222333000182");
  assert.equal(isValidPixCode(tampered), false);
});

test("rejects invalid recipient data and invalid CNPJ", () => {
  assert.throws(() => createStaticPixPayload({ ...config, recipient: "X" }), /INVALID_PIX_RECEIVER/);
  assert.throws(() => createStaticPixPayload({ ...config, key: "00000000000000" }), /INVALID_PIX_CNPJ/);
});

test("CRC output has exactly four hexadecimal characters", () => {
  assert.match(pixCrc16("0002016304"), /^[0-9A-F]{4}$/);
});
