import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHealth } from "./health.ts";

const base = { modelFor: () => "m", ping: async () => {}, embed: async () => {}, db: async () => {} };

test("모두 살아 있으면 ok, 같은 모델은 한 번만 부른다", async () => {
  let calls = 0;
  const r = await checkHealth({ ...base, ping: async () => void calls++ });
  assert.equal(r.ok, true);
  assert.equal(calls, 1);
});

test("종료된 모델 하나라도 있으면 실패하고 이유를 남긴다", async () => {
  const r = await checkHealth({ ...base, modelFor: (role) => (role === "main" ? "old" : "new"), ping: async (role) => { if (role === "main") throw new Error("model_not_found"); } });
  assert.equal(r.ok, false);
  assert.equal(r.checks.models, false);
  assert.equal(r.checks.db, true);
  assert.match(r.errors[0], /old: model_not_found/);
});
