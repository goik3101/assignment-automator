import { test } from "node:test";
import assert from "node:assert/strict";
import { agreedOwners, applySlotOwners, dropEchoBlankHeadings, slotKeys, slotOwnersFrom } from "./slot-spec.ts";

const ELS = [{ label: "실천 계획", required_items: ["내가 가장 부족한 안전 습관은?", "오늘 운동 후 나의 컨디션 상태 기록:"] }, { label: "행동 기록" }];

test("번호 순서가 곧 칸이고, 모르는 번호·값은 버린다", () => {
  const keys = slotKeys(ELS);
  assert.equal(keys.length, 3);
  const o = slotOwnersFrom(keys, [{ n: 2, who: "student_fact" }, { n: 9, who: "ai" }, { n: 1, who: "엉뚱" }]);
  assert.deepEqual(o, [{ step: "실천 계획", item: "오늘 운동 후 나의 컨디션 상태 기록:", who: "student_fact" }]);
});

test("학생 사실 칸의 본문만 직접 작성 빈칸으로, 다른 칸은 그대로", () => {
  const text = "### 내가 가장 부족한 안전 습관은?\n정리 운동이다.\n\n### 오늘 운동 후 나의 컨디션 상태 기록:\n왼쪽 허벅지가 뻐근했다.";
  const r = applySlotOwners(text, "실천 계획", [{ step: "실천 계획", item: "오늘 운동 후 나의 컨디션 상태 기록:", who: "student_fact" }, { step: "실천 계획", item: "내가 가장 부족한 안전 습관은?", who: "student_view" }]);
  assert.doesNotMatch(r.content, /뻐근/);
});

test("항목이 표의 열이면 그 열의 값만 비운다", () => {
  const t = "| 항목 | ○ / △ / X |\n|---|---|\n| 준비 운동 | ○ |\n| 자세 | △ |";
  const r = applySlotOwners(t, "체크리스트", [{ step: "체크리스트", item: "○ / △ / X", who: "student_fact" }, { step: "체크리스트", item: "항목", who: "ai" }]);
  assert.equal(r.content, "| 항목 | ○ / △ / X |\n|---|---|\n| 준비 운동 | □ |\n| 자세 | □ |");
});

test("붙임 칸은 붙일 자료 자리, 감상·선택·당일 칸은 건드리지 않는다", () => {
  const r = applySlotOwners("### 그래프 화면\n입력하고 캡처한다.", "탐구", [{ step: "탐구", item: "그래프 화면", who: "attach" }]);
  const keep = applySlotOwners("### 이유\n의미 있었다.", "일기", [{ step: "일기", item: "이유", who: "student_view" }]);
  assert.equal(keep.blanked.length, 0);
});

test("단계 전체·출처 칸은 비우지 않고, 교차표는 줄 이름으로도 찾는다 (저장 39종 전수에서 해로웠던 판정)", () => {
  assert.equal(applySlotOwners("긴 갈등 경험 글이다.", "갈등 상황 설명", [{ step: "갈등 상황 설명", who: "student_fact" }]).blanked.length, 0);
  assert.equal(applySlotOwners("### 참고문헌\n[1] 자료", "보고서", [{ step: "보고서", item: "참고문헌", who: "student_fact" }]).blanked.length, 0);
  const t = "| 구분 | A | B |\n|---|---|---|\n| BTB | 노랑 | 파랑 |\n| 액성 | 산성 | 염기성 |";
  const r = applySlotOwners(t, "실험1", [{ step: "실험1", item: "BTB", who: "student_fact" }]);
});

test("두 번 물어 둘 다 비워야 한다고 할 때만 비운다", () => {
  const a = [{ step: "s", item: "표", who: "student_fact" as const }, { step: "s", item: "점검", who: "student_fact" as const }, { step: "s", item: "글", who: "ai" as const }];
  const b = [{ step: "s", item: "표", who: "ai" as const }, { step: "s", item: "점검", who: "attach" as const }];
  assert.deepEqual(agreedOwners(a, b).map((o) => o.who), ["ai", "student_fact", "ai"]);
});

test("표가 있는 칸은 틀과 기준 글을 남기고 값만 비운다", () => {
  const t = ["### 자기 평가표", "", "| 평가 항목 | 평가 기준 | 평정 |", "| --- | --- | --- |", "| 지식 | 반응식의 계수비로 양적 관계를 설명할 수 있는가 | 3 |"].join("\n");
  const r = applySlotOwners(t, "활동지", [{ step: "활동지", item: "자기 평가표", who: "student_fact" }]);
  assert.ok(r.content.includes("| 지식 | 반응식의 계수비로 양적 관계를 설명할 수 있는가 | [직접 작성] |"));
  assert.equal(r.content.split("\n").filter((l) => l.startsWith("|")).length, 3);
});

test("계산식 칸은 비우지 않고 측정값만 비운다", () => {
  const t = ["### 양(mol)", "", "| 실험 | 계산 과정 | 값 |", "| --- | --- | --- |", "| 1 | m g ÷ 100 g/mol | 0.01 |"].join(String.fromCharCode(10));
  const r = applySlotOwners(t, "활동지", [{ step: "활동지", item: "양(mol)", who: "student_fact" }]);
  assert.ok(r.content.includes("| 1 | m g ÷ 100 g/mol | [직접 작성] |"), r.content);
});

test("줄 이름 열(항목·지시약)은 비우지 않는다", () => {
  const t = ["| 구분 | 항목 | A |", "| --- | --- | --- |", "| 색 | BTB | 노란색 |"].join(String.fromCharCode(10));
  const r = applySlotOwners(t, "결과", [{ step: "결과", item: "색", who: "student_fact" }]);
  assert.ok(r.content.includes("| 색 | BTB | [직접 작성] |"), r.content);
});

test("표 줄 이름을 소제목으로 또 만든 빈칸은 지운다", () => {
  const t = ["| 실험 | 1 |", "| --- | --- |", "| 발생한 CO2 질량 | [직접 작성] |", "", "### 발생한 CO2 질량", "", "[직접 작성: 발생한 CO2 질량]", "", "### 느낀 점", "배웠다."].join(String.fromCharCode(10));
  const r = dropEchoBlankHeadings(t);
  assert.deepEqual(r.dropped, ["발생한 CO2 질량"]);
  assert.ok(r.content.includes("### 느낀 점") && !r.content.includes("### 발생한"));
});
