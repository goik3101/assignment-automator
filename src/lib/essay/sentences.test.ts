import { test } from "node:test";
import assert from "node:assert/strict";
import { splitSentences, sentenceEnds } from "./sentences.ts";

test("약자·이니셜·소수점에서 문장을 자르지 않는다", () => {
  const t = "킹은 워싱턴 D.C. 링컨 기념관에서 연설했다.[1] 재활용률은 85.49%이다. Dr. Kim이 확인했다!";
  assert.equal(splitSentences(t).length, 3);
  const ends = [...t.matchAll(sentenceEnds())].map((m) => m[1]);
  assert.ok(ends.every((s) => !s.endsWith("D.") && !s.endsWith("Dr.") && !s.endsWith("85.")), JSON.stringify(ends));
});
