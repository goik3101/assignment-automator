import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLengthConstraint, distributeSharedLength } from "./length-parse.ts";

const p = (t: string, english = false) => parseLengthConstraint(t, { english });

test("글자 수: 이상/이하/이내/내외/범위/허용오차", () => {
  assert.deepEqual(p("공백 포함 1200자 이상"), { min: 1200, max: 0 });
  assert.deepEqual(p("700자 이내"), { min: 0, max: 700 });
  assert.deepEqual(p("800~1000자"), { min: 800, max: 1000 });
  assert.deepEqual(p("1500자 내외"), { min: 1350, max: 1650 });
  assert.deepEqual(p("800자 내외 (±50자 허용)"), { min: 750, max: 850 });
});
test("영어 단어 수", () => {
  assert.deepEqual(p("120~150 words"), { min: 120, max: 150, unit: "words" });
  assert.deepEqual(p("100 words 이상"), { min: 100, max: 0, unit: "words" });
  assert.deepEqual(p("150단어 이내"), { min: 0, max: 150, unit: "words" });
});
test("발표 시간은 분량으로 환산한다(한국어 글자수 / 영어 단어수)", () => {
  assert.deepEqual(p("약 3분 분량"), { min: 810, max: 990, unit: undefined });
  assert.deepEqual(p("약 3분", true), { min: 300, max: 390, unit: "words" });
  assert.equal(p("분위기를 살려서"), null);
});
test("전체 분량이 여러 단계에 복사돼 있으면 단계 수로 나눈다", () => {
  const tl = { min: 1350, max: 1650, counts_spaces: true };
  const els = ["a", "b", "c"].map((label) => ({ label, target_length: { ...tl }, _lengthText: "공백 포함 1500자 내외" }));
  const out = distributeSharedLength(els);
  assert.deepEqual(out.map((e) => e.target_length), [
    { min: 450, max: 550, counts_spaces: true },
    { min: 450, max: 550, counts_spaces: true },
    { min: 450, max: 550, counts_spaces: true },
  ]);
  assert.ok(!("_lengthText" in out[0]));
});
test("단계마다 다른 분량, '각각' 분량, 단일 단계는 그대로", () => {
  const a = { label: "1차시", target_length: { min: 180, max: 220, counts_spaces: true }, _lengthText: "200자 내외" };
  const b = { label: "2차시", target_length: { min: 750, max: 850, counts_spaces: true }, _lengthText: "800자 내외(±50자)" };
  assert.deepEqual(distributeSharedLength([a, b]).map((e) => e.target_length?.max), [220, 850]);
  const c = [{ ...a, _lengthText: "각각 200자 이상" }, { ...b, _lengthText: "각각 200자 이상" }];
  assert.deepEqual(distributeSharedLength(c).map((e) => e.target_length?.max), [220, 850]);
  assert.deepEqual(distributeSharedLength([a]).map((e) => e.target_length?.max), [220]);
});
test("하한과 상한이 함께 적힌 경우", () => {
  assert.deepEqual(p("3분 분량(공백 포함 800자 이상 1000자 이하)"), { min: 800, max: 1000 });
  assert.deepEqual(p("800자 이상, 1000자 이내"), { min: 800, max: 1000 });
});
test("'각 기사 200자 이상'처럼 하한만 복사된 값은 나누지 않는다", () => {
  const els = ["a", "b", "c", "d", "e"].map((label) => ({ label, target_length: { min: 200, max: 0, counts_spaces: true }, _lengthText: "200자 이상" }));
  assert.deepEqual(distributeSharedLength(els).map((e) => e.target_length?.min), [200, 200, 200, 200, 200]);
});

test("발표 시간 범위(\"2분30초~3분\")는 양 끝을 모두 쓴다", () => {
  assert.deepEqual(p("발표시간: 2분30초~3분"), { min: 675, max: 990, unit: undefined });
  assert.deepEqual(p("2분~3분"), { min: 540, max: 990, unit: undefined });
  assert.deepEqual(p("2분30초~3분", true), { min: 250, max: 390, unit: "words" });
});

test("요구사항이 '각 에세이는 800-1000 words'라 하면 전체 분량으로 나누지 않는다 — 글마다 800~1000(2026-11-27 UCSD 에세이 2편이 400~500으로 줄었다)", () => {
  const els = [
    { label: "첫 번째 에세이", target_length: { min: 800, max: 1000, unit: "words" as const, counts_spaces: true }, _lengthText: "800-1000 words" },
    { label: "두 번째 에세이", target_length: { min: 800, max: 1000, unit: "words" as const, counts_spaces: true }, _lengthText: "800-1000 words" },
  ];
  // 요구사항에 '각'이 없으면 예전처럼 나눈다
  assert.deepEqual(distributeSharedLength(els, ["분량은 800-1000 words이다."]).map((e) => e.target_length?.max), [500, 500]);
  assert.deepEqual(distributeSharedLength(els).map((e) => e.target_length?.max), [500, 500]);
  // 글마다 적용이면 그대로
  assert.deepEqual(distributeSharedLength(els, ["각 에세이는 800-1000 words로 작성한다."]).map((e) => e.target_length?.max), [1000, 1000]);
  assert.deepEqual(distributeSharedLength(els, ["Each paper is 800-1000 words."]).map((e) => e.target_length?.max), [1000, 1000]);
  process.env.LENGTH_EACH = "off";
  try {
    assert.deepEqual(distributeSharedLength(els, ["각 에세이는 800-1000 words로 작성한다."]).map((e) => e.target_length?.max), [500, 500]);
  } finally {
    delete process.env.LENGTH_EACH;
  }
});

test("'각 단계를 합해 전체 1500자'는 글마다가 아니라 합계다 — 계속 나눈다", () => {
  const tl = { min: 1350, max: 1650, counts_spaces: true };
  const els = ["a", "b", "c"].map((label) => ({ label, target_length: { ...tl }, _lengthText: "공백 포함 1500자 내외" }));
  const out = distributeSharedLength(els, ["각 단계의 글을 합쳐 전체 공백 포함 1500자 내외로 작성한다."]);
  assert.deepEqual(out.map((e) => e.target_length?.max), [550, 550, 550]);
});

test("천 단위 쉼표 숫자는 한 수로 읽고, 0~0 범위는 분량 지시가 아니다(2026-11-29 IB EE '최대 4,000 words'가 0~0이 됐다)", () => {
  assert.deepEqual(parseLengthConstraint("최대 4,000 words"), { min: 0, max: 4000, unit: "words" });
  assert.deepEqual(parseLengthConstraint("1,500자 이내"), { min: 0, max: 1500 });
  assert.deepEqual(parseLengthConstraint("2,000~3,000자")?.max, 3000);
  assert.deepEqual(parseLengthConstraint("1500자 이내"), { min: 0, max: 1500 });
  assert.equal(parseLengthConstraint("0 words"), null);
});

test("발표 시간의 초도 더한다(2분 30초가 2분 분량이 되지 않게)", () => {
  assert.deepEqual(p("2분 30초 이내"), { min: 675, max: 825, unit: undefined });
});
