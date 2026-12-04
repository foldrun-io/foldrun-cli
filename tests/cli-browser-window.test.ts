import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { windowSetting, setWindowSetting, callEnv } from "../src/browser.mjs";

test("the browser on this computer is shown by default and may be set to run hidden (owner, 4 Dec 2026)", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bw-"));
  const paths = { home, chrome: path.join(home, "chrome"), work: path.join(home, "work"), modules: path.join(home, "node_modules") };
  assert.equal(windowSetting(paths), "shown");
  assert.equal(callEnv(paths, {}).FOLDRUN_BROWSER_HEADLESS, "0", "a window the person sees");
  setWindowSetting(paths, "hidden");
  assert.equal(windowSetting(paths), "hidden");
  assert.equal(callEnv(paths, {}).FOLDRUN_BROWSER_HEADLESS, "1", "hidden: in the background");
  setWindowSetting(paths, "shown");
  assert.equal(callEnv(paths, {}).FOLDRUN_BROWSER_HEADLESS, "0");
  fs.writeFileSync(path.join(home, "settings.json"), "not json");
  assert.equal(windowSetting(paths), "shown", "an unreadable setting is the default");
  fs.rmSync(home, { recursive: true, force: true });
});
