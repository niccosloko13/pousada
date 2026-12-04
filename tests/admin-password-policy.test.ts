import test from "node:test";
import assert from "node:assert/strict";
import { canUseTemporaryAdminBootstrap, shouldForceAdminPasswordChange } from "../lib/adminPasswordPolicy";

const expiry = new Date("2026-12-05T12:00:00.000Z");

test("permanent admin without forced rotation can enter normally", () => {
  assert.equal(shouldForceAdminPasswordChange({
    mustChangePassword: false,
    expiresAt: null,
    passwordChangedAt: null,
  }), false);
});

test("temporary admin must rotate its bootstrap password on first login", () => {
  assert.equal(shouldForceAdminPasswordChange({
    mustChangePassword: false,
    expiresAt: expiry,
    passwordChangedAt: null,
  }), true);
});

test("temporary admin stops being forced after successful password rotation", () => {
  assert.equal(shouldForceAdminPasswordChange({
    mustChangePassword: false,
    expiresAt: expiry,
    passwordChangedAt: new Date("2026-12-04T16:00:00.000Z"),
  }), false);
});

test("explicit password rotation requirement always wins", () => {
  assert.equal(shouldForceAdminPasswordChange({
    mustChangePassword: true,
    expiresAt: null,
    passwordChangedAt: new Date("2026-12-04T16:00:00.000Z"),
  }), true);
});

test("temporary bootstrap credential is accepted only before expiry and first rotation", () => {
  assert.equal(canUseTemporaryAdminBootstrap({
    mustChangePassword: false,
    expiresAt: expiry,
    passwordChangedAt: null,
  }, new Date("2026-12-04T16:00:00.000Z")), true);
  assert.equal(canUseTemporaryAdminBootstrap({
    mustChangePassword: false,
    expiresAt: expiry,
    passwordChangedAt: new Date("2026-12-04T16:00:00.000Z"),
  }, new Date("2026-12-04T16:00:00.000Z")), false);
  assert.equal(canUseTemporaryAdminBootstrap({
    mustChangePassword: false,
    expiresAt: expiry,
    passwordChangedAt: null,
  }, new Date("2026-12-06T00:00:00.000Z")), false);
  assert.equal(canUseTemporaryAdminBootstrap({
    mustChangePassword: false,
    expiresAt: null,
    passwordChangedAt: null,
  }, new Date("2026-12-04T16:00:00.000Z")), false);
});
