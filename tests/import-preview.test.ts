import test from "node:test";
import assert from "node:assert/strict";
import { parseReservationImport, normalizedRoom } from "../lib/reservations/importPreview";

test("reads Brazilian stay dates and incoming WhatsApp reservations",()=>{
 const parsed=parseReservationImport("Apartamento 01 | 28/12/2026 | 02/01/2027 | Pessoa Teste | 11999999999 | WhatsApp");
 assert.equal(parsed.errors.length,0);
 assert.equal(parsed.rows[0].checkin,"2026-12-28");
 assert.equal(parsed.rows[0].checkout,"2027-01-02");
});

test("rejects invalid dates and reversed stays",()=>{
 const parsed=parseReservationImport([
  "Apartamento 01 | 31/02/2027 | 03/03/2027 | Pessoa Teste | 11999999999 | WhatsApp",
  "Apartamento 02 | 02/01/2027 | 01/01/2027 | Pessoa Teste | 11999999999 | Recepção",
 ].join("\n"));
 assert.equal(parsed.rows.length,0);
 assert.equal(parsed.errors.length,2);
});

test("accepts semicolon delimiter and ignores comments",()=>{
 const parsed=parseReservationImport("# comentário\nCasa;2027-01-01;2027-01-03;Teste;11999999999;Outro");
 assert.equal(parsed.rows.length,1);
 assert.equal(parsed.errors.length,0);
});

test("normalizes diacritics for unique room mapping",()=>{
 assert.equal(normalizedRoom("Apto Térreo 01"),normalizedRoom("Apto Terreo-01"));
});
