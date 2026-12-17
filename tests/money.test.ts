// The one dollar format the CLI writes: $1,234.56 and −$1.20.
import test from "node:test";
import assert from "node:assert/strict";
import { usd, moneyAt, welcomeCreditLines } from "../src/money.mjs";

test("an amount has two decimals and thousands commas", () => {
  assert.equal(usd(0), "$0.00");
  assert.equal(usd(123.4), "$123.40");
  assert.equal(usd(1234.56), "$1,234.56");
  assert.equal(usd(1234567.891), "$1,234,567.89");
  assert.equal(usd("12"), "$12.00");
});

test("below zero is a minus sign before the dollar sign, never $-", () => {
  assert.equal(usd(-1.2), "−$1.20");
  assert.equal(usd(-1234.5), "−$1,234.50");
  assert.ok(!usd(-376.89).includes("$-"));
});

test("a negative that rounds to zero carries no sign", () => {
  assert.equal(usd(-0.001), "$0.00");
  assert.equal(usd(-0), "$0.00");
  assert.equal(usd(-0.00004, 4), "$0.0000");
});

test("the caller picks the decimals (what one run cost has four)", () => {
  assert.equal(usd(0.0123, 4), "$0.0123");
  assert.equal(usd(1234.5, 4), "$1,234.5000");
  assert.equal(usd(5, 0), "$5");
  assert.equal(usd(-5, 0), "−$5");
});

test("what is not a number is a dash, not $NaN", () => {
  assert.equal(usd(undefined), "—");
  assert.equal(usd("abc"), "—");
  assert.equal(usd(Infinity), "—");
});

test("moneyAt with { dp, tenths }: a step's small share keeps a tenth of a credit, or four places in dollars (FOL-660)", () => {
  assert.equal(moneyAt(0.004, 100, { dp: 4, tenths: true }), "0.4 credits");
  assert.equal(moneyAt(11.56, 100, { dp: 4, tenths: true }), "1,156 credits");
  assert.equal(moneyAt(8.76, null, { dp: 4, tenths: true }), "$8.7600");
  assert.equal(moneyAt(0.004, 100), "0 credits", "callers without opts unchanged");
});

test("billing names the welcome gift, remaining amount and expiry only when returned", () => {
  const grants = [{ leftUsd: 3.75, expiresAt: "2027-01-15T05:00:00.000Z" }];
  assert.deepEqual(welcomeCreditLines(grants, 100), ["welcome gift · 375 credits left · expires 2027-01-15 UTC"]);
  assert.deepEqual(welcomeCreditLines(grants, null), ["welcome gift · $3.75 left · expires 2027-01-15 UTC"]);
  assert.deepEqual(welcomeCreditLines(undefined, 100), []);
  assert.deepEqual(welcomeCreditLines([], 100), []);
});
