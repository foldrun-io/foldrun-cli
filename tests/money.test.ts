// The one dollar format the CLI writes: $1,234.56 and −$1.20.
import test from "node:test";
import assert from "node:assert/strict";
import { usd } from "../src/money.mjs";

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
