import test from "node:test";
import assert from "node:assert/strict";
import { ensureCandidateStep, ensureQuestionSteps, questionGroupsFromMaterials } from "./analysis-normalize.ts";

const MATERIALS_SCI09 = [
  "실험 안내: 지시약 반응을 통해 우리 주변 물질의 액성을 확인할 수 있다.",
  "이론 평가 문항 1~2: 표는 다양한 물질의 지시약 반응 결과이다. 물음에 답하시오. 1. 표의 빈칸을 채우시오.",
  "이론 평가 문항 2: 다음은 X를 녹인 수용액의 성질을 알아보기 위한 실험 내용이다. 2-1) A~C 중 X에 해당되는 물질은 무엇인가?",
  "이론 평가 문항 3~5: 그림은 묽은 염산에 수산화 나트륨 수용액을 넣은 것이다. 물음에 답하시오. 3. 어떤 이온을 나타낸 것인가?",
];

test("문항 그룹 이름에서 '1~3' 같은 범위 번호를 뗀다(과학-09: '이론 평가 문항 1~'로 잘려 단계가 둘 더 붙었다)", () => {
  assert.deepEqual(questionGroupsFromMaterials(MATERIALS_SCI09), ["이론 평가 문항"]);
});

test("이미 문항에 답하는 '이론 평가 답안' 단계가 있으면 낱말이 겹쳐 덮인 것으로 본다(과학-09, 생성 통째 실패 사례)", () => {
  const els = [
    { type: "text_submission", label: "실험1 결과 및 분석", description: "표를 채운다" },
    { type: "text_submission", label: "이론 평가 답안", description: "문항 1~5에 답한다" },
  ];
  const r = ensureQuestionSteps(els, MATERIALS_SCI09);
  assert.equal(r.added.length, 0);
  assert.equal(r.steps.length, 2);
});

test("이름이 겹치지 않으면 설명에 적혀 있어도 단계를 붙인다(사회-05)", () => {
  const mats = ["탐구 확인 문제 1: 옳은 것은 ○, 옳지 않은 것은 X로 표시하시오. (1) …"];
  const els = [{ type: "text_submission", label: "탐구(논증) 활동지", description: "활동지의 탐구 확인 문제에도 답한다." }];
  assert.deepEqual(ensureQuestionSteps(els, mats).added, ["탐구 확인 문제"]);
});

test("문항 자료 이름이 '… 1~2 자료'로 끝나도 번호를 떼고, 이미 있는 답안 단계를 알아본다 (과학-09, 같은 문항 단계가 둘로 쪼개짐)", () => {
  const mats = [
    "이론 평가 문항 1~2 자료: 표는 지시약 반응 결과이다. 물음에 답하시오. 표의 빈칸을 채우시오. 보기",
    "이론 평가 문항 2 자료: 다음은 실험 내용이다. 2-1) 옳은 것을 고르시오.",
    "이론 평가 문항 3~5 자료: 그림은 이온 모형이다. 물음에 답하시오. 3. (○, △, □)는 어떤 이온인가?",
  ];
  assert.deepEqual(questionGroupsFromMaterials(mats), ["이론 평가 문항"]);
  const els = [{ type: "text_submission", label: "이론 평가 답안", description: "문항에 답한다" }];
  assert.equal(ensureQuestionSteps(els, mats).added.length, 0);
  // 답할 단계가 아예 없으면 예전처럼 하나 붙인다(번호 붙은 셋이 아니라 하나)
  assert.deepEqual(ensureQuestionSteps([{ type: "text_submission", label: "실험 보고서", description: "" }], mats).added, ["이론 평가 문항"]);
});

test("문항 자료 이름에 괄호가 있어도 같은 묶음으로 읽는다 (과학-09, 분석 3회 중 2회 '이론 평가 [문항 1~2]')", () => {
  const mats = ["이론 평가 [문항 1~2]: 물음에 답하시오. 보기", "이론 평가 [문항 3~5]: 옳은 것을 고르시오."];
  assert.deepEqual(questionGroupsFromMaterials(mats), ["이론 평가 문항"]);
  assert.equal(ensureQuestionSteps([{ type: "text_submission", label: "이론 평가 답안", description: "" }], mats).added.length, 0);
});

test("후보 선정 요구만 남고 단계가 빠진 분석에는 단계를 붙인다 (과학-06)", () => {
  const req = ["국가지질공원 대국민 서비스에서 조사하고 싶은 지질명소 후보 3개를 선정한다."];
  const els = [{ type: "text_submission", label: "1차시: 지질학적 특징 조사", description: "특징을 조사한다" }];
  const r = ensureCandidateStep(els, req);
  assert.equal(r.added, "후보 선정");
  assert.equal(r.steps[0].label, "후보 선정");
  assert.equal(r.steps.length, 2);
  // 이미 후보를 맡은 단계가 있으면 그대로
  assert.equal(ensureCandidateStep([{ type: "text_submission", label: "사전 활동: 지질명소 후보 선정", description: "" }, ...els], req).added, null);
  // 후보 요구가 없으면 그대로
  assert.equal(ensureCandidateStep(els, ["지질명소의 특징을 조사한다."]).added, null);
});

test("문항 번호가 이미 단계 이름에 있으면 덧붙이지 않는다 (수학 지뢰 찾기, 세 번째 중복)", () => {
  const mats = ["탐구 확인 문제 1: 명제의 참, 거짓을 판별하시오.", "탐구 확인 문제 2-1: 지뢰가 있으면 O로 표시하시오.", "탐구 확인 문제 2-2: 지뢰를 표시하고 이유를 쓰시오. 보기"];
  const els = ["1번 명제의 참·거짓 판별", "2-1번 지뢰 표시", "2-2번 지뢰 표시 및 이유 설명"].map((label) => ({ type: "text_submission", label, description: "" }));
  assert.deepEqual(ensureQuestionSteps(els, mats).added, []);
  assert.deepEqual(ensureQuestionSteps([els[0]], mats).added, ["탐구 확인 문제"]);
});

