// 2026-12-03 새 안내문 5종(영어·수학·사회·과학·체육)에서 본 결함의 회귀 테스트.
import { test } from "node:test";
import assert from "node:assert/strict";
import { factSearchReason } from "../llm/search-policy.ts";
import { dropSensitiveFacts } from "./research-notes.ts";
import { ensureQuestionSteps } from "../gemini/analysis-normalize.ts";

import { blankCaptureCells } from "./paste-slot.ts";
import { blankSelfCheckMarks } from "./own-activity.ts";
import { extractPositionedRequirements, requirementsForElement } from "./form-requirements.ts";
import { foldTableColumnItems } from "../gemini/analysis-normalize.ts";
import { inferDeliverableForm } from "./deliverable.ts";
import { isTableForm, tableGroups } from "./table-form.ts";

test("자기 경험을 쓰는 과제는 검색하지 않는다 (남의 사건이 '내 간접 경험'이 되던 것)", () => {
  const d = factSearchReason("학교생활에서 겪은 갈등 상황을 설명하고 해결 방안 제안", "직접적인 상황이 없다면 간접 경험을 설명할 것.");
  assert.equal(d.search, false);
  assert.equal(d.tool, false);
  // 조사·근거를 말하면 그대로 검색
  assert.equal(factSearchReason("자신의 경험과 연결해 관련 통계를 조사하여 설명").search, true);
});

test("극단적 사건 사실은 안내문이 그 말을 다루지 않으면 글쓰기에 넘기지 않고 번호를 다시 매긴다", () => {
  const facts = [
    { id: "F1", fact: "갈등 대화모임은 서로의 말을 듣는 절차를 둔다.", url: "a", title: "a" },
    { id: "F2", fact: "교사와 갈등 끝에 극단적 시도를 한 중학생이 있었다.", url: "b", title: "b" },
    { id: "F3", fact: "또래 조정은 규칙을 함께 정한다.", url: "c", title: "c" },
  ] as never[];
  const r = dropSensitiveFacts(facts, ["학교 갈등 해결"]);
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.facts.map((f) => (f as { id: string }).id), ["F1", "F2"]);
  assert.equal(dropSensitiveFacts(facts, ["청소년 자살 예방 캠페인"]).dropped, 0);
});

test("이름이 '문항'·'평가 과제 1, 문항'처럼 일반 낱말뿐이면 단계를 덧붙이지 않는다 (새 안내문 사회·과학의 중복 답)", () => {
  const els = [{ type: "text_submission", label: "문화 변동 유형 질문 답변", description: "" }];
  assert.deepEqual(ensureQuestionSteps(els, ["문항 1: 물음에 답하시오. 옳은 것을 고르시오."]).added, []);
  assert.deepEqual(ensureQuestionSteps(els, ["평가 과제 1, 문항 1: 빈칸에 알맞은 말을 고르시오."]).added, []);
  assert.deepEqual(ensureQuestionSteps(els, ["탐구 확인 문제 1: 옳은 것은 ○로 표시하시오."]).added, ["탐구 확인 문제"]);
});

test("첫 항목이 표 머리 낱말이고 설명이 표를 말하면 항목은 열 이름이다", () => {
  assert.equal(isTableForm({ label: "운동 전·중·후 안전 수칙과 구체 행동", description: "표의 안전 수칙은 운동 전·중·후로 제시되어 있다.", required_items: ["단계", "안전 수칙", "구체 행동 예시"] }), true);
  assert.equal(isTableForm({ label: "실천 계획", description: "다음 3가지를 작성한다.", required_items: ["단계", "방법"] }), false);
  assert.equal(isTableForm({ label: "발표 준비", description: "발표를 준비한다.", required_items: ["항목", "이유"] }), false);
});

test("화면 캡처 칸의 지시문은 붙임 자리 표시로", () => {
  const r = blankCaptureCells("### a=-1 함수 그래프 화면\n알지오매스에 y=x²-2x-1을 입력한다. 화면을 캡처해 붙인다.[1]\n\n### x²−2x−1≥0의 해\nx≤1-√2 또는 x≥1+√2");
  assert.equal(r.blanked.length, 1);
  assert.match(r.content, /\[붙일 자료: a=-1 함수 그래프 화면 캡처/);
  assert.match(r.content, /x≤1-√2/);
});

test("자기 점검 체크리스트의 표시는 학생이 채울 □로, '표시했다'는 말은 지운다", () => {
  const step = "안전 준비 체크리스트 아래 표를 참고하여 체크리스트에 체크한다 항목 ○ / △ / X";
  const r = blankSelfCheckMarks("| 항목 | ○ / △ / X |\n|---|---|\n| 준비 운동 | ○ |\n| 자세 | △ |\n\n○는 항상 지키는 항목으로 표시했다. 자세를 살피겠다.", step);
  assert.equal(r.blanked, 2);
  assert.match(r.content, /\| 준비 운동 \| □ \|/);
  assert.doesNotMatch(r.content, /표시했다/);
  // 체크 과제가 아니면 그대로
  assert.equal(blankSelfCheckMarks("| 판정 |\n|---|\n| ○ |", "○ × 문제에 답한다").blanked, 0);
});

test("'5W1H에 근거하여'의 근거는 조사 요청이 아니다 — 경험 과제는 검색하지 않는다", () => {
  assert.equal(factSearchReason("겪은 갈등 상황을 5W1H에 근거하여 설명할 것", "간접 경험을 설명").search, false);
  assert.equal(factSearchReason("자신의 경험을 쓰고 근거 자료를 제시할 것").search, true);
});

test("'5문장으로 …설명·제안'은 정확한 개수이고, 번호로만 가리킨 두 단계에 각각 붙는다", () => {
  const req = ["1-1: 갈등 상황을 5W1H에 근거하여 5문장으로 구체적으로 설명할 것.", "1-2: 해결할 수 있는 방법을 구체적으로 5문장으로 제안할 것."];
  const labels = ["갈등 상황 설명", "갈등 해결 방안 제안"];
  for (const l of labels) {
    const r = requirementsForElement({ label: l, description: "" }, req, "", labels);
    assert.deepEqual(r.map((x) => [x.unit, x.min, x.max]), [["sentence", 5, 5]]);
  }
  assert.equal(extractPositionedRequirements("한 문장으로 요약해 설명할 것.").length, 0);
  assert.equal(extractPositionedRequirements("2문장으로 답할 것.").length, 0);
});

test("캡처 칸은 말투와 무관하게 붙임 자리, 자기 점검 머리줄은 건드리지 않는다", () => {
  const r = blankCaptureCells("### a=0 그래프 화면\na를 0으로 두고 화면을 아래에 붙이시오: 직접 삽입: 화면");
  assert.equal(r.blanked.length, 1);
  const c = blankSelfCheckMarks("| 항목 | ○ | △ | X |\n|---|---|---|---|\n| 자세 | ○ | | |", "체크리스트에 체크한다 ○ / △ / X");
  assert.match(c.content, /\| 항목 \| ○ \| △ \| X \|/);
  assert.equal(c.blanked, 1);
});

test("'○○ 표: 열'로 펼친 항목은 표 이름 하나와 '표 칸' 줄로 되접는다 (새 안내문 체육)", () => {
  const el = { label: "운동 가이드 활동지", required_items: ["다짐: 하나", "안전 수칙 표: 단계", "안전 수칙 표: 안전 수칙", "안전 수칙 표: 구체 행동 예시", "실천 계획"] };
  const r = foldTableColumnItems(el);
  assert.deepEqual(r.el.required_items, ["다짐: 하나", "안전 수칙 표", "실천 계획"]);
  assert.deepEqual(r.lines, ["표 칸: 운동 가이드 활동지 — 안전 수칙 표: 열 단계 / 안전 수칙 / 구체 행동 예시"]);
  assert.equal(tableGroups(r.lines[0]).length, 1);
  // 표가 아닌 "이름: 값" 항목은 그대로
  assert.equal(foldTableColumnItems({ label: "x", required_items: ["사례 1: 문제", "사례 2: 해결"] }).lines.length, 0);
});

test("기사를 읽는 단계는 신문 지면이 아니다, 머리기사는 신문이다 (영어 프로젝트)", () => {
  assert.equal(inferDeliverableForm({ label: "기사·소설 문제 비교 분석", description: "기사를 읽고 비교한다" }), null);
  assert.equal(inferDeliverableForm({ label: "머리기사", description: "" }), "newspaper");
});

test("표 머리 칸(실험·1·2·3)이 항목으로 흘러오면 표 하나와 '표 칸' 줄로 되접는다 (과학-07)", () => {
  const items = ["실험", "1", "2", "3", "반응한 CaCO₃의 질량(g)", "발생한 CO₂의 질량(g)", "실험별 양(mol) 계산표", "느낀 점"];
  const r = foldTableColumnItems({ label: "활동지", required_items: items });
  assert.deepEqual(r.el.required_items, ["실험 기록표", "실험별 양(mol) 계산표", "느낀 점"]);
  const g = tableGroups(r.lines[0]);
  assert.deepEqual(g, [{ name: "실험 기록표", columns: ["실험", "1", "2", "3"], rows: ["반응한 CaCO₃의 질량(g)", "발생한 CO₂의 질량(g)"] }]);
  // 숫자 항목이 하나뿐이거나 스위치를 끄면 그대로
  assert.equal(foldTableColumnItems({ label: "x", required_items: ["가", "1", "나"] }).lines.length, 0);
  process.env.TABLE_HEAD_FOLD = "off";
  try {
    assert.equal(foldTableColumnItems({ label: "활동지", required_items: items }).lines.length, 0);
  } finally {
    delete process.env.TABLE_HEAD_FOLD;
  }
});
