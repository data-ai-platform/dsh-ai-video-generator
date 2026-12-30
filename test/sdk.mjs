import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { videoActivity } from "../src/activity.ts";
import { handlers } from "../src/service.ts";
import {
  maintenance,
  guardUpdates,
} from "@data-ai-platform/dsh-plugin-sdk/host";
import { locales } from "@data-ai-platform/dsh-plugin-sdk/i18n";
test("task stays protected across unmounts; other plugins observe packaging and completion", async () => {
  let time = 0;
  const jobs = videoActivity(() => time);
  const off = guardUpdates(jobs.busy);
  try {
    const other = maintenance("stock", "/nonexistent-test-home");
    jobs.observe("a", "x", "pending");
    jobs.observe("b", "x", "pending");
    jobs.observe("a", "x", "located");
    assert.ok((await other({})).busy);
    jobs.observe("b", "x", "unresolved");
    time = 59000;
    assert.ok(jobs.busy());
    jobs.observe("b", "x", "pending");
    time += 3599999;
    assert.ok(jobs.busy());
    time++;
    assert.ok(!jobs.busy());
    for (const state of [
      "failed",
      "stopped",
      "located",
      "needs-input",
      "no-video-reported",
    ]) {
      jobs.observe("c", "d", "pending");
      jobs.observe("c", "d", state);
      assert.ok(!jobs.busy());
    }
  } finally {
    off();
  }
});
test("maintenance is local and independent of login", async () => {
  const f = handlers({}, videoActivity(), async () => ({
    prefs: { check: true },
    busy: false,
  }));
  const r = await f(
    new Request("http://localhost", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "maintenance" }),
    }),
  );
  assert.deepEqual(await r.json(), { prefs: { check: true }, busy: false });
});
test("all 12 video translations include the account disclosure and controls", () => {
  const read = (f) => JSON.parse(readFileSync(f));
  const translations = {
    ...read("src/languages.json"),
    en: read("locale/en.json").messages,
    zh: read("locale/zh.json").messages,
  };
  for (const k of Object.keys(locales)) {
    const m = translations[k];
    assert.equal(m.language, k);
    assert.match(m.accountHint, /Domery/);
    assert.deepEqual(
      Object.keys(m).sort(),
      Object.keys(translations.en).sort(),
    );
    assert.ok(Object.values(m).every((v) => v.trim()));
  }
});
