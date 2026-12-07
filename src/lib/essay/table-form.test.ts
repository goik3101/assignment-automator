import { test } from "node:test";
import assert from "node:assert/strict";
import { axisColumnCount, isTableForm, labelIsTable, tableColumns, tableRowLabels, wantsTotalRow, tableSpecs, tableFormBlock, tableStepLine, tableGroups, tableGroupBlock, groupsOutsideTables } from "./table-form.ts";

// 2026-11-11 수학 안내문(실제 분석 결과 그대로)
const MATH_GUIDE =
  "1단계 양식 칸: ‘성취 기준’, ‘출제 의도 및 핵심 아이디어’. 문항 및 의도 배점은 8점이다. " +
  "4단계 표 칸: ‘문항 번호 / 평가 요소 / 세부 채점 기준 및 조건 / 배점’, 마지막에 ‘합계’. 분석적 채점표 배점은 10점이다.";
const MATH_TABLE = {
  label: "분석적 채점 기준표",
  description: "문항별 분석적 채점 기준표를 작성한다.",
  required_items: ["문항 번호", "평가 요소", "세부 채점 기준 및 조건", "배점", "합계"],
};

// 2026-11-11 사회 안내문
const SOCIAL_GUIDE =
  "사례 분석표: 사례1·사례2 각각 ‘해결해야 할 행동 / 적용된 경제적 유인(긍정·부정, 구체적으로) / 예상되는 행동의 변화 / 발생 가능한 문제점·더 나은 경제적 유인’ 칸으로 구성. " +
  "행동 변화 프로젝트 보고서: ‘관심 분야에서 해결하고 싶은 문제 행동 / 문제 행동이 유지되는 경제학적 원인’ 칸으로 구성.";
const SOCIAL_TABLE = {
  label: "사례 분석표",
  description: "두 사례를 분석해 표를 채운다.",
  required_items: ["해결해야 할 행동", "적용된 경제적 유인 ① 긍정/부정 ② 구체적으로", "예상되는 행동의 변화", "① 발생 가능한 문제점 ② 더 나은 경제적 유인"],
};

test("단계 이름이 표면 표로 본다", () => {
  assert.equal(labelIsTable("분석적 채점 기준표"), true);
  assert.equal(labelIsTable("사례 분석표"), true);
  assert.equal(labelIsTable("비교표"), true);
  // 낱말 끝의 '표'가 표가 아닌 것들
  assert.equal(labelIsTable("발표"), false);
  assert.equal(labelIsTable("주제 발표"), false);
  assert.equal(labelIsTable("학습 목표"), false);
  assert.equal(labelIsTable("머리기사"), false);
});

test("수학 채점 기준표 — 열은 required_items에서, 합계는 줄로", () => {
  assert.equal(isTableForm(MATH_TABLE, MATH_GUIDE), true);
  assert.deepEqual(tableColumns(MATH_TABLE, MATH_GUIDE), ["문항 번호", "평가 요소", "세부 채점 기준 및 조건", "배점"]);
  assert.equal(wantsTotalRow(MATH_TABLE, MATH_GUIDE), true);
});

test("사회 사례 분석표 — 줄 이름을 작성 기준에서 읽는다", () => {
  assert.equal(isTableForm(SOCIAL_TABLE, SOCIAL_GUIDE), true);
  assert.equal(tableColumns(SOCIAL_TABLE, SOCIAL_GUIDE).length, 4);
  assert.deepEqual(tableRowLabels(SOCIAL_TABLE, SOCIAL_GUIDE), ["사례1", "사례2"]);
});

test("같은 안내문의 산문 칸은 표가 아니다", () => {
  const prose = { label: "행동 변화 프로젝트 보고서", description: "보고서를 작성한다.", required_items: ["문제 행동", "경제학적 원인"] };
  assert.equal(isTableForm(prose, SOCIAL_GUIDE), false);
  // 수학의 다른 칸들도 표가 아니다 — 예전에는 표 요구가 네 칸 전부에 붙었다(실측 2026-11-11).
  assert.equal(isTableForm({ label: "문항 설계 및 출제 계획", description: "성취 기준과 출제 의도를 작성한다.", required_items: ["성취 기준", "출제 의도 및 핵심 아이디어"] }, MATH_GUIDE), false);
  assert.equal(isTableForm({ label: "단계별 모범 답안", description: "풀이를 작성한다." }, MATH_GUIDE), false);
  assert.equal(isTableForm({ label: "수리논술 문항", description: "[제시문 및 조건]에는 수식, 그래프 개형 스케치를 기술한다." }, MATH_GUIDE), false);
});

test("표 칸이 둘 이상이어도 각각의 열로 지시를 만든다", () => {
  const specs = tableSpecs([SOCIAL_TABLE, { label: "행동 변화 프로젝트 보고서", description: "", required_items: ["문제 행동"] }], SOCIAL_GUIDE);
  assert.equal(specs.length, 1);
  const block = tableFormBlock(specs);
  assert.match(block, /사례 분석표/);
  assert.match(block, /\| 해결해야 할 행동 \|/);
  assert.match(block, /사례1·사례2/);
  // 단계별 호출에는 자기 칸만
  assert.match(tableStepLine("사례 분석표", specs), /이 칸은 표다/);
  assert.equal(tableStepLine("행동 변화 프로젝트 보고서", specs), "");
});

test("열이 하나뿐이면 표로 만들지 않는다(소제목 한 줄짜리 칸)", () => {
  assert.deepEqual(tableSpecs([{ label: "요약표", description: "", required_items: ["내용"] }], ""), []);
});

test("작성 기준이 '표로 정리'라고만 해도 그 칸은 표다", () => {
  const el = { label: "조사 내용", description: "", required_items: ["구분", "내용", "출처"] };
  assert.equal(isTableForm(el, "조사 내용은 표로 정리한다."), true);
  assert.equal(isTableForm(el, "조사 내용은 문단으로 서술한다."), false);
});

test("분석이 표를 1차원으로 펼쳐 놓으면 되접는다 (2026-11-11 사회 실측)", () => {
  const el = {
    label: "사례 분석 표",
    description: "두 사례를 분석해 표를 채운다.",
    required_items: [
      "사례1-해결해야 할 행동", "사례1-적용된 경제적 유인", "사례1-예상되는 행동의 변화",
      "사례2-해결해야 할 행동", "사례2-적용된 경제적 유인", "사례2-예상되는 행동의 변화",
    ],
  };
  assert.deepEqual(tableColumns(el), ["해결해야 할 행동", "적용된 경제적 유인", "예상되는 행동의 변화"]);
  assert.deepEqual(tableRowLabels(el), ["사례1", "사례2"]);
});

test("줄 이름이 하나뿐이면 되접지 않는다", () => {
  const el = { label: "비교표", description: "", required_items: ["사례1-행동", "사례1-원인"] };
  assert.deepEqual(tableColumns(el), ["사례1-행동", "사례1-원인"]);
});

// 2026-11-19 히든 피겨스: 분석이 "표 형태"를 흘려도 날짜 칸이 있는 행동기록은 표다.
test("날짜 칸이 있는 행동기록은 표 양식이다", () => {
  const el = { label: "행동기록", description: "과제 공지 확인부터 최종 제출까지 모든 활동을 행동일지처럼 기록한다.", required_items: ["날짜(또는 시간)", "활동 내용", "구체적 실행(질문/탐색/활용)", "느낀 점/깨달음"] };
  assert.equal(isTableForm(el as never, "행동기록은 항목으로 시간 흐름에 맞춰 적는다."), true);
  assert.equal(isTableForm({ ...el, required_items: ["활동 내용", "느낀 점"] } as never, ""), false);
});

test("활동지 안의 표: 분석이 적은 '표 칸:' 문장의 세 가지 꼴에서 표 이름과 열을 읽는다(2026-11-29 경기도교육청 수행평가 활동지)", () => {
  const A = "양식은 둘로 나뉜다. 표 칸: 자료 정리표 — 번호 / 자료 제목 또는 링크 / 자료 유형(기사/영상/문헌/통계 등) / 핵심 요약(3~5문장). 예시는 형식만 본다.";
  const B = "표 칸: 과제 2 — 핵심 내용 묶기 표: 자료 번호 / 묶기 / 핵심 내용 / 이 내용이 중요한 이유는? 과제 3 표 칸: ‘매체 자료 구성 표’ — 구성 단계 / 내용 예시 / 담당자";
  assert.deepEqual(tableGroups(A), [{ name: "자료 정리표", columns: ["번호", "자료 제목 또는 링크", "자료 유형(기사/영상/문헌/통계 등)", "핵심 요약(3~5문장)"] }]);
  const g = tableGroups(B);
  assert.equal(g.length, 2);
  assert.equal(g[0].name, "핵심 내용 묶기 표");
  assert.deepEqual(g[0].columns.slice(0, 3), ["자료 번호", "묶기", "핵심 내용"]);
  assert.equal(g[1].name, "매체 자료 구성 표");
  assert.deepEqual(tableGroups("표 형태로 정리한다."), []);
  assert.deepEqual(tableGroups(undefined), []);
  assert.match(tableGroupBlock(tableGroups(A)), /### 자료 정리표[\s\S]*머리줄이 번호 \| 자료 제목 또는 링크/);
  process.env.TABLE_GROUP = "off";
  try {
    assert.deepEqual(tableGroups(A), []);
  } finally {
    delete process.env.TABLE_GROUP;
  }
});

test("항목이 비어도 '표 칸:' 문장의 열로 단계 전체 표를 만든다 · 같은 표를 활동지 표 블록이 되풀이하지 않는다(2026-11-29 정보-02 8회 중 3회)", () => {
  const guide = "행동기록은 시간 순서로 적는다. 표 칸: 행동기록 — 날짜(또는 시간) / 활동 내용 / 구체적 실행 / 느낀 점.";
  const el = { label: "행동기록", description: "과제 전 과정을 시간 순으로 정리한다.", required_items: [] };
  assert.deepEqual(tableColumns(el, guide), ["날짜(또는 시간)", "활동 내용", "구체적 실행", "느낀 점"]);
  const specs = tableSpecs([el], guide, []);
  assert.equal(specs.length, 1);
  assert.equal(groupsOutsideTables(tableGroups(guide), specs).length, 0);
  assert.equal(groupsOutsideTables(tableGroups("표 칸: 자료 정리표 — 번호 / 자료 제목"), specs).length, 1);
});

// 2026-12-01 과학-09(실제 분석 결과 그대로): 작성 기준이 "A·B·C 열"을 밝혔는데 항목(BTB·페놀프탈레인…)이 열로 뒤집혀 나왔다.
const SCI_GUIDE = "실험1 결과 양식은 A·B·C 열에 지시약별 색, 액성, pH를 표로 기록하고 산성·염기성 용액을 답하는 형식이다. 실험2 결과 양식은 1ml~8ml별 혼합액의 색과 액성을 표로 기록한 뒤 중화에 필요한 부피를 서술한다.";
const SCI_TABLE1 = {
  label: "실험1 결과 및 분석",
  description: "실험1에서 관찰한 혼합 용액의 색 변화를 표에 기록하고, 각 용액의 액성과 대략의 pH를 적는다.",
  required_items: ["BTB", "페놀프탈레인", "만능지시약", "액성", "pH"],
};
const SCI_TABLE2 = {
  label: "실험2 결과 및 분석",
  description: "염기성 용액을 1ml부터 8ml까지 넣으며 혼합 용액의 색과 액성을 표에 기록한다.",
  required_items: ["1ml", "2ml", "3ml", "액성"],
};

test("작성 기준이 열 이름을 밝히고 그 이름이 항목에 없으면 항목은 줄 이름이다 (교차표)", () => {
  assert.deepEqual(tableColumns(SCI_TABLE1, SCI_GUIDE), ["구분", "A", "B", "C"]);
  assert.deepEqual(tableRowLabels(SCI_TABLE1, SCI_GUIDE), ["BTB", "페놀프탈레인", "만능지시약", "액성", "pH"]);
  const block = tableFormBlock(tableSpecs([SCI_TABLE1], SCI_GUIDE));
  assert.match(block, /\| 구분 \| A \| B \| C \|/);
  assert.match(block, /\| BTB \| … \| … \| … \|/);
});

test("열 이름이 항목과 겹치거나, 그 단계 문장이 아니거나, 낱말 속 '열'이면 예전처럼 항목이 열이다", () => {
  // 같은 축(항목과 겹침)
  assert.deepEqual(tableColumns({ ...SCI_TABLE1, required_items: ["A", "B", "C", "액성"] }, SCI_GUIDE), ["A", "B", "C", "액성"]);
  // 다른 단계의 문장은 읽지 않는다(실험2 단계는 "A·B·C 열" 문장과 상관없다)
  assert.deepEqual(tableColumns(SCI_TABLE2, SCI_GUIDE), ["1ml", "2ml", "3ml", "액성"]);
  // "나열에"의 열은 열 이름 표시가 아니다
  assert.deepEqual(tableColumns(SCI_TABLE1, "실험1 결과는 사례·항목을 나열에 맞춰 표로 기록한다."), ["BTB", "페놀프탈레인", "만능지시약", "액성", "pH"]);
  // 열 이름 문장이 아예 없으면 변화 없음
  assert.deepEqual(tableColumns(SCI_TABLE1, "표로 기록한다."), ["BTB", "페놀프탈레인", "만능지시약", "액성", "pH"]);
});

test("TABLE_AXIS=legacy면 예전처럼 항목을 열로 쓴다", () => {
  process.env.TABLE_AXIS = "legacy";
  try {
    assert.deepEqual(tableColumns(SCI_TABLE1, SCI_GUIDE), ["BTB", "페놀프탈레인", "만능지시약", "액성", "pH"]);
  } finally {
    delete process.env.TABLE_AXIS;
  }
});

test("교차표의 줄 이름 열은 글이 들어가는 칸이 아니라 칸 수에서 뺀다 (분량 목표가 부풀지 않게)", () => {
  assert.equal(axisColumnCount(SCI_TABLE1, SCI_GUIDE), 1);
  assert.equal(axisColumnCount(SCI_TABLE2, SCI_GUIDE), 0);
});

test("표 칸 문장에 '행은 A / B'가 붙으면 줄 이름을 열에서 떼어 둔다(과학-07), TABLE_ROWS=off면 예전", () => {
  const g = "표 칸: 탐구 실험 결과 — 탐구 실험 결과표: 실험 / 1 / 2 / 3; 행은 반응한 CaCO₃의 질량(g) / 발생한 CO₂의 질량(g). 결론은 두 질문에 답한다.";
  assert.deepEqual(tableGroups(g), [{ name: "탐구 실험 결과표", columns: ["실험", "1", "2", "3"], rows: ["반응한 CaCO₃의 질량(g)", "발생한 CO₂의 질량(g)"] }]);
  assert.match(tableGroupBlock(tableGroups(g)), /줄은 반응한 CaCO₃의 질량\(g\)·발생한 CO₂의 질량\(g\) 2줄/);
  process.env.TABLE_ROWS = "off";
  try {
    assert.equal(tableGroups(g)[0].columns.length, 5);
  } finally {
    delete process.env.TABLE_ROWS;
  }
});

test("단계 안의 표 줄('표 칸: <단계> — <표 이름>')은 단계 전체를 표로 만들지 않고, 번호 열 표의 항목은 줄 이름이 된다 (과학-07)", () => {
  const guide = "표 칸: 실험 수행 및 결과 분석 — 실험 결과: 실험 / 1 / 2 / 3; 행 항목은 반응한 CaCO₃의 질량(g), 발생한 CO₂의 질량(g). 표 칸: 실험 수행 및 결과 분석 — 양 계산: 실험 / 1 / 2 / 3.";
  assert.equal(isTableForm({ label: "실험 수행 및 결과 분석", required_items: ["실험 결과", "양 계산", "느낀 점"] }, guide), false);
  const own = "표 칸: 사례 분석표 — 구분 / 내용.";
  assert.equal(isTableForm({ label: "사례 분석표", required_items: ["구분", "내용"] }, own), true);
  const el = { label: "탐구 실험 결과", required_items: ["실험 기록표", "반응한 CaCO₃의 질량(g)", "발생한 CO₂의 질량(g)"] };
  const g2 = "1단계 탐구 실험 결과는 실험별 질량을 표에 기록한다. 표 칸: 탐구 실험 결과 — 실험 기록표: 실험 / 1 / 2 / 3";
  assert.deepEqual(tableColumns(el, g2), ["실험", "1", "2", "3"]);
  assert.deepEqual(tableRowLabels(el, g2), ["반응한 CaCO₃의 질량(g)", "발생한 CO₂의 질량(g)"]);
  process.env.TABLE_INNER = "off";
  try {
    assert.equal(isTableForm({ label: "실험 수행 및 결과 분석", required_items: ["실험 결과", "양 계산", "느낀 점"] }, guide), true);
  } finally {
    delete process.env.TABLE_INNER;
  }
});
