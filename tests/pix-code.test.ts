import test from "node:test";
import assert from "node:assert/strict";
import { createStaticPixPayload, isValidPixCode, pixCrc16 } from "../lib/pix/payload";

const config={
  mode:"key" as const,
  key:"11222333000181",
  keyType:"cnpj" as const,
  recipient:"POUSADA PARAISO",
  city:"SAO PAULO",
  copyPaste:"",
  updatedAt:"",
};

test("generates a valid PIX BR Code with CRC16",()=>{
  const code=createStaticPixPayload(config);
  assert.equal(code.startsWith("000201"),true);
  assert.equal(isValidPixCode(code),true);
  assert.equal(code.slice(-8,-4),"6304");
});

test("rejects tampered Pix copy and paste code",()=>{
  const code=createStaticPixPayload(config);
  const tampered=code.replace("11222333000181","11222333000182");
  assert.equal(isValidPixCode(tampered),false);
});

test("rejects invalid recipient data",()=>{
  assert.throws(()=>createStaticPixPayload({...config,recipient:"X"}),/INVALID_PIX_RECEIVER/);
});

test("CRC output has exactly four hexadecimal characters",()=>{
  assert.match(pixCrc16("0002016304"),/^[0-9A-F]{4}$/);
});
