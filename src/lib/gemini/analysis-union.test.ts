import { test } from "node:test";
import assert from "node:assert/strict";
import { isCovered, mergeAnalysisText } from "./analysis-union.ts";

const mk = (core: object) => JSON.stringify({ subject: "사회", core_task_info: { topic: "비평문", task_elements: [{ label: "비평문", description: "비평문을 쓴다.", required_items: [] }], ...core } });
const on = <T>(fn: () => T): T => {
  process.env.ANALYSIS_UNION = "on";
  try {
    return fn();
  } finally {
    delete process.env.ANALYSIS_UNION;
  }
};

test("이미 담긴 문장은 더하지 않고, 숫자가 다르거나 새 내용이면 더한다", () => {
  const base = "비평문은 서론에서 비평 대상을 소개하고 본론에서 분석한다. 분량은 800-1000 words이다.";
  assert.equal(isCovered("서론에서 비평 대상을 소개하고 본론에서 분석한다.", base), true);
  assert.equal(isCovered("분량은 1200 words이다.", base), false);
  assert.equal(isCovered("답안 작성 시 빨간색 사용 금지", base), false);
});

test("둘째 분석에만 있는 요구사항을 첫 분석에 더한다 — 작성 기준·단계 구조는 첫 분석 그대로, '안내되어 있지 않음' 군말은 거른다(2026-11-29 사회-06 쌍 4개)", () => {
  const a = mk({ requirements: ["비평문은 논리적 근거로 쓴다."], writing_guide: "서론·본론·결론으로 구성한다." });
  const b = JSON.stringify({
    subject: "사회",
    core_task_info: {
      topic: "비평문",
      task_elements: [{ label: "다른 이름", description: "x", required_items: ["a", "b"] }],
      requirements: ["비평문은 논리적 근거로 쓴다.", "답안 작성 시 빨간색 사용 금지", "분량 제한은 안내되어 있지 않음"],
      writing_guide: "전혀 다른 작성 기준 문장이 여기에 있다. 이것은 더해지지 않는다.",
    },
  });
  const r = on(() => mergeAnalysisText(a, b));
  const core = JSON.parse(r.text).core_task_info;
  assert.deepEqual(core.requirements, ["비평문은 논리적 근거로 쓴다.", "답안 작성 시 빨간색 사용 금지"]);
  assert.equal(core.writing_guide, "서론·본론·결론으로 구성한다.");
  assert.equal(core.task_elements[0].label, "비평문");
  assert.equal(r.added.requirements, 1);
});

test("기본은 꺼짐 — 같은 내용·깨진 응답이면 첫 분석 그대로", () => {
  const a = mk({ requirements: ["비평문은 논리적 근거로 쓴다."], writing_guide: "서론·본론·결론으로 구성한다." });
  const b = mk({ requirements: ["전혀 새로운 조건을 서술하는 긴 문장이다."] });
  assert.equal(mergeAnalysisText(a, b).text, a); // 스위치 없음 = 꺼짐
  assert.equal(on(() => mergeAnalysisText(a, a).text), a);
  assert.equal(on(() => mergeAnalysisText(a, "{깨짐").text), a);
  assert.equal(on(() => mergeAnalysisText(a, null).text), a);
});
