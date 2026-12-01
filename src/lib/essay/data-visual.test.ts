import { test } from "node:test";
import assert from "node:assert/strict";
import { dataTableInstruction, findBannedVisuals, hasDataTable, needsDataTable, visualPolicy } from "./data-visual.ts";

test("안내문이 표·그래프를 말할 때만 걸린다", () => {
  assert.equal(needsDataTable({ label: "정책 제안서", description: "문제의 현황을 그래프로 제시한다." }), true);
  assert.equal(needsDataTable({ label: "보고서", description: "조사 결과를 표로 정리한다." }), true);
  assert.equal(needsDataTable({ label: "탐구", description: "결과", required_items: ["실험 결과 도표"] }), true);
  // 단계 이름을 말한 요구사항에서도 읽는다
  assert.equal(
    needsDataTable({ label: "정책 제안서", description: "해결 방안을 제안한다." }, ["정책 제안서에는 통계 그래프를 넣을 것"]),
    true
  );
  // 다른 단계의 조건은 가져오지 않는다
  assert.equal(needsDataTable({ label: "개요", description: "개요를 쓴다." }, ["스토리보드에는 그래프를 넣을 것"]), false);
  // 단계가 하나뿐이면 안내문 조건이 전부 그 단계의 것이다(실제 안내문은 긴 단계 이름을 요구사항에 그대로 적지 않는다)
  assert.equal(needsDataTable({ label: "경제 문제 분석 및 소견 평가지", description: "분석한다." }, ["평가지에 관련 통계를 그래프로 제시할 것"], undefined, true), true);
  assert.equal(needsDataTable({ label: "경제 문제 분석 및 소견 평가지", description: "분석한다." }, ["평가지에 관련 통계를 그래프로 제시할 것"]), true);
  // "발표·표현·대표"처럼 낱말 속 글자에 걸리지 않는다
  assert.equal(needsDataTable({ label: "발표 대본", description: "자신의 의견을 표현하는 대본을 쓴다." }), false);
  assert.equal(needsDataTable({ label: "독서 감상문", description: "책을 읽고 느낀 점을 쓴다." }, ["800자 내외"]), false);
});

test("마크다운 표가 실제로 있는지 본다", () => {
  const withTable = `설명 문장\n\n| 연도 | 빈곤율 |\n| --- | --- |\n| 2011 | 57.0% |\n| 2023 | 55.5% |\n\n이어지는 문장`;
  assert.equal(hasDataTable(withTable), true);
  // 실측에서 나온 "설명으로 대체" 형태
  const fake = `(그래프) 2011년~2023년 65세 이상 노인 상대적 빈곤율\n\n2011: 57.0%\n2023: 55.5%`;
  assert.equal(hasDataTable(fake), false);
  assert.equal(hasDataTable("| 머리 |\n| --- |\n| 숫자 없음 |"), false);
});

test("해당 단계가 없으면 프롬프트에 아무것도 넣지 않는다", () => {
  assert.equal(dataTableInstruction([]), "");
  assert.match(dataTableInstruction(["정책 제안서"]), /마크다운 표로 직접/);
});

test("안내문이 허용한 자료 종류를 읽고 금지된 자료를 찾는다", () => {
  const p = visualPolicy(["시각 자료는 그림·그래프·표만 사용할 수 있음.", "8개의 장면으로 작성할 것."]);
  assert.deepEqual(p.allowed.sort(), ["그래프", "그림", "표"]);
  assert.ok(p.banned.includes("사진") && p.banned.includes("영상"));
  assert.ok(!p.banned.includes("그림"));
  // 제한이 없으면 아무것도 금지하지 않는다
  assert.deepEqual(visualPolicy(["자료를 활용해 발표할 것"]), { allowed: [], banned: [] });
  // 실제 결과물에서 나온 위반 문장
  const hits = findBannedVisuals("### 장면 3\n화면 설명: 헌법재판소 건물 사진과 함께 자막이 나타난다.\n대사: 안녕하세요.", p);
  assert.equal(hits.length, 1);
  // "사진 대신 도표로"는 위반이 아니다
  assert.equal(findBannedVisuals("화면 설명: 건물 사진 대신 도표로 보여 준다.", p).length, 0);
});

test("자료 종류 제한 문장을 표 요구로 읽지 않는다(실측 2026-10-31, 국어 매체 활용 주제발표)", () => {
  const el = { label: "개요", description: "글의 목적·주제·예상 독자와 중심 내용을 쓴다." };
  const reqs = [
    "개요에는 글의 목적·주제·예상 독자를 구체적으로 설정하고, 뒷받침하는 정보를 3가지 이상 수집한다.",
    "스토리보드의 그림 자료는 그림·그래프·표만 가능하다. 제목 부분에는 명사형 키워드를 1~2개까지 기록할 수 있다.",
  ];
  const guide = "개요에는 목적·주제·예상 독자를 담는다. 그림 자료는 그림·그래프·표만 가능하며 제목에는 명사형 키워드 1~2개까지 기록할 수 있다.";
  assert.equal(needsDataTable(el, reqs, guide), false);
  assert.equal(needsDataTable({ label: "스토리보드", description: "8개 장면으로 쓴다." }, reqs, guide), false);
  // 같은 문장을 자료 제한으로는 그대로 읽는다 — 두 규칙이 어긋나지 않아야 한다.
  assert.deepEqual(visualPolicy([...reqs, guide]).allowed.sort(), ["그래프", "그림", "표"]);
  // 진짜로 표를 요구하면 여전히 참
  assert.equal(needsDataTable(el, ["개요에는 연도별 수치를 표로 정리한다."], undefined), true);
});

test("한 문장에 금지와 허용이 같이 와도 금지가 이긴다", () => {
  const p = visualPolicy(["사진은 쓸 수 없고 직접 그린 그림만 가능하다."]);
  assert.ok(!p.allowed.includes("사진"), "안내문이 금지한 사진이 허용으로 들어가면 안 된다");
  assert.ok(p.banned.includes("사진"));
  assert.ok(p.allowed.includes("그림"));
});

test("'쓸 수 없다'만으로도 금지를 읽는다", () => {
  assert.ok(visualPolicy(["사진은 쓸 수 없다."]).banned.includes("사진"));
  assert.ok(visualPolicy(["영상은 넣을 수 없습니다."]).banned.includes("영상"));
});

test("표 요구는 그 문장의 주인 단계에만 붙는다 (2026-11-11 수학)", () => {
  const guide =
    "1단계 양식 칸: ‘성취 기준’, ‘출제 의도 및 핵심 아이디어’. 문항 및 의도 배점은 8점이다. " +
    "4단계 표 칸: ‘문항 번호 / 평가 요소 / 세부 채점 기준 및 조건 / 배점’, 마지막에 ‘합계’. 분석적 채점표 배점은 10점이다.";
  const steps = [
    { label: "문항 설계 및 출제 계획", description: "성취 기준과 출제 의도를 작성한다.", required_items: ["성취 기준", "출제 의도 및 핵심 아이디어"] },
    { label: "수리논술 문항", description: "[제시문 및 조건]에는 수식을 기술한다.", required_items: ["제시문 및 조건", "문제"] },
    { label: "단계별 모범 답안", description: "풀이를 작성한다." },
    { label: "분석적 채점 기준표", description: "문항별 분석적 채점 기준표를 작성한다.", required_items: ["문항 번호", "평가 요소", "세부 채점 기준 및 조건", "배점", "합계"] },
  ];
  // 예전: 작성 기준 한 문단이 낱말 겹침으로 **네 단계 전부**에 걸렸다.
  assert.equal(needsDataTable(steps[0], [], guide, false, steps), false);
  assert.equal(needsDataTable(steps[1], [], guide, false, steps), false);
  assert.equal(needsDataTable(steps[2], [], guide, false, steps), false);
  // 표인 칸은 그대로 걸린다(자기 이름·자기 항목이 그 문장의 주인이다).
  assert.equal(needsDataTable(steps[3], [], guide, false, steps), true);
  // 단계를 아무도 가리키지 않는 조건은 예전처럼 느슨하게 본다(인권 저널의 "그림이나 표는 필수").
  const paper = [{ label: "자료 수집", description: "" }, { label: "신문", description: "" }];
  assert.equal(needsDataTable(paper[1], ["신문에는 그림이나 표는 필수로 넣는다."], undefined, false, paper), true);
  assert.equal(needsDataTable(paper[0], ["신문에는 그림이나 표는 필수로 넣는다."], undefined, false, paper), false);
});

// 2026-11-19 정보-02: 행동기록은 양식 표이지 수치 표가 아니다 — "표 형태"라는 문장이 수치 표 지시를 붙여 연도 표가 끼었다.
test("행동기록 단계에는 수치 표를 시키지 않는다", () => {
  const log = { label: "행동기록", description: "행동일지처럼 기록한다.", required_items: ["날짜(또는 시간)", "활동 내용"] };
  assert.equal(needsDataTable(log, ["행동기록은 표 형태로 작성한다."], "행동기록 표는 작성 예시이다.", false, [log]), false);
});

// 2026-11-19 prompt-audit(인권 저널): "그림이나 표를 반드시 넣는다(사진 출력 금지, …)"가 괄호째 한 절로 읽혀 그림·표·사진이 전부 금지가 됐다 —
// 프롬프트가 "표는 쓸 수 없다"면서 "표는 필수"라고 말했고, 금지 자료 검사는 표를 넣은 글을 위반으로 잡아 보완을 돌렸다.
test("괄호 안의 금지는 괄호 안 자료만 금지한다", () => {
  const p = visualPolicy(["그림이나 표를 반드시 넣는다(사진 출력 금지, 그림만으로 신문칸을 크게 채우지 말 것)."]);
  assert.deepEqual(p.banned, ["사진"]);
});

test("단계 이름이 모두 'STEP N'이어도 '표 또는 이미지로 증빙' 한 문장이 네 단계 전부에 표를 요구하지 않는다(2026-11-30 실제 사용자 과학 보고서)", () => {
  const steps = [
    { label: "STEP 1. 탐구 문제 인식 및 가설 설정", description: "탐구 질문과 가설을 쓴다." },
    { label: "STEP 2. 데이터 수집 및 정리", description: "데이터를 수집해 정리한다." },
    { label: "STEP 3. 자료 분석 및 해석", description: "경향성을 해석한다." },
    { label: "STEP 4. 결론 도출 및 평가", description: "가설의 타당성을 판단한다." },
  ];
  const guide = "STEP 2는 활용한 웹사이트 및 출처, 데이터 측정 기간 및 지역, 수집 데이터 결과를 기록하고 표 또는 이미지로 증빙한다.";
  const who = steps.filter((s) => needsDataTable(s, [], guide, false, steps)).map((s) => s.label);
  assert.deepEqual(who, ["STEP 2. 데이터 수집 및 정리"]);
  process.env.TABLE_LABEL_WORDS = "legacy";
  try {
    assert.equal(steps.filter((s) => needsDataTable(s, [], guide, false, steps)).length, 4);
  } finally {
    delete process.env.TABLE_LABEL_WORDS;
  }
  assert.match(dataTableInstruction(["STEP 2. 데이터 수집 및 정리"]), /\[직접 작성: 무엇\]/);
});

test("학생이 직접 채울 빈칸만 든 실험 결과표도 표로 본다 — 숫자를 요구해 올바른 표를 오판하고 보완을 돌리던 것(2026-12-02 과학-09)", () => {
  const blanks = "| 구분 | A | B |\n| --- | --- | --- |\n| BTB | [직접 작성: A의 색] | [직접 작성: B의 색] |";
  assert.equal(hasDataTable(blanks), true);
  // 빈칸 표시도 숫자도 없는 가짜 표는 여전히 표가 아니다
  assert.equal(hasDataTable("| 머리 |\n| --- |\n| 설명만 있음 |"), false);
  process.env.TABLE_BLANK_OK = "off";
  try {
    assert.equal(hasDataTable(blanks), false);
  } finally {
    delete process.env.TABLE_BLANK_OK;
  }
});
