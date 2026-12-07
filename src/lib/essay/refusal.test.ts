import { test } from "node:test";
import assert from "node:assert/strict";
import { findRefusalSentences, refusalRepairText } from "./refusal.ts";

test("제출 글에 섞인 거절문을 찾는다(실측 2026-10-31, 사회 평가지)", () => {
  const real = [
    "신문 기사 원문이나 기사 링크가 제공되지 않아 제목·날짜·신문사와 기사 내용을 확인할 수 없다.",
    "확인되지 않은 기사 제목이나 출처를 만들어 스크랩처럼 제시하지는 않겠다.",
    "현재 주어진 자료에는 2026년 1월 보건복지부 보도자료의 내용만 있어, 신문 기사 스크랩 요건을 충족하지 않는다.",
  ].join("\n");
  assert.equal(findRefusalSentences(real).length, 3);
  assert.match(refusalRepairText(findRefusalSentences(real), "신문 기사 스크랩"), /거절하지 말고/);
});

test("보통 문장은 거절로 보지 않는다", () => {
  const ok = [
    "2026년 기초연금 선정기준액은 단독가구 월 247만 원으로 정해졌다.[2]",
    "이 자료만으로는 지역별 차이를 비교하기 어렵지만, 전국 평균은 확인할 수 있다.",
    "기사 제목과 날짜는 [직접 작성: 스크랩한 기사의 제목·날짜]에 적는다.",
    "노인 빈곤 문제는 소득 격차와 함께 살펴봐야 한다.",
  ].join("\n");
  assert.deepEqual(findRefusalSentences(ok), []);
});

test("각주가 달린 사실 서술은 거절문이 아니다", () => {
  assert.deepEqual(findRefusalSentences("유튜브는 2009년 한국에서 인터넷 실명제를 별도로 도입하지 않겠다고 밝혔다.[5]"), []);
  assert.deepEqual(findRefusalSentences("유선 케이블에는 마이크가 포함되지 않아 통화용 마이크를 쓸 수 없다.[3]"), []);
});

test("각주 없는 진짜 거절문은 그대로 잡는다", () => {
  const t = "신문 기사 원문이 제공되지 않아 기사 내용을 확인할 수 없다. 확인되지 않은 출처를 만들어 제시하지는 않겠다.";
  assert.ok(findRefusalSentences(t).length >= 1);
});

test("제3자의 말과 글쓰기 계획은 거절문이 아니다", () => {
  assert.deepEqual(findRefusalSentences("유튜브가 한국식 실명제를 도입하지 않겠다고 밝힌 뒤 이용자가 옮겨 갔다."), []);
  assert.deepEqual(findRefusalSentences("한쪽 주장만 나열하지 않으려 한다."), []);
});

test("지어내기를 거부하는 말은 그대로 잡는다", () => {
  assert.ok(findRefusalSentences("확인되지 않은 기사 제목을 지어내지 않겠다.").length >= 1);
});

test("자료 낱말과 '없다' 사이에 다른 말이 끼어도 거절문으로 잡는다 (사회 평가지 스크랩 칸 실측)", () => {
  assert.deepEqual(
    findRefusalSentences("현재 원고에 기사 원문과 제목·날짜·출처가 없어 원문 그대로 기재할 수 없다."),
    ["현재 원고에 기사 원문과 제목·날짜·출처가 없어 원문 그대로 기재할 수 없다."]
  );
  assert.equal(findRefusalSentences("자료가 충분하지 않아 표를 채울 수 없다.").length, 0); // 짝이 없으면(자료 낱말+없다 꼴이 아니면) 안 잡는다
  assert.equal(findRefusalSentences("기사 본문이 없으므로 제목을 기입할 수 없다.").length, 1);
});

test("넓힌 뒤에도 사실 서술은 그대로 둔다 (전수 감사에서 걸렸던 거짓 4건)", () => {
  assert.equal(findRefusalSentences("유튜브는 2009년 한국에서 인터넷 실명제를 별도로 도입하지 않겠다고 밝혔다.[5]").length, 0);
  assert.equal(findRefusalSentences("유선 케이블에는 내장 마이크가 포함되지 않아 통화용 마이크를 쓸 수 없다.[3]").length, 0);
  assert.equal(findRefusalSentences("기초연금은 소득 하위 70%에게만 지급되어 상위 30%는 받을 자격이 없다.[2]").length, 0);
  // 각주가 없어도, "못 하겠다"는 짝이 없으면 그대로 둔다
  assert.equal(findRefusalSentences("조사 과정에서 1945년 이전 통계는 자료가 없어 다루지 못한 한계가 있다.").length, 0);
});

test("학생에게 말을 거는 문장은 그 자체로 거절문으로 본다 (제출 글에 있을 수 없다)", () => {
  assert.equal(findRefusalSentences("기사 링크나 원문을 보내 주시면 제목·날짜·출처를 포함해 정리해 드릴 수 있습니다.").length, 1);
  assert.equal(findRefusalSentences("이데일리 기사 원문이 제공되지 않아 기사 본문을 붙일 수 없습니다.").length, 1);
  assert.equal(findRefusalSentences("자료를 알려 주시면 표로 정리해 드리겠습니다.").length, 1);
  // 글 속의 평범한 서술은 건드리지 않는다
  assert.equal(findRefusalSentences("정부는 기초연금을 소득 하위 70%에게 지급한다.").length, 0);
  assert.equal(findRefusalSentences("학생은 선정한 기사를 출력해 붙인다.").length, 0);
});

test("영어로 사용자에게 말을 거는 문장은 거절문이다 — 1인칭 에세이 문장은 건드리지 않는다(2026-11-29 IB EE)", () => {
  assert.equal(findRefusalSentences("The requirements conflict: this stage must contain a complete essay and a table, but its word limit is zero. Please provide a positive word limit so I can prepare the essay.").length >= 1, true);
  assert.equal(findRefusalSentences("Please provide the requested information.").length, 1);
  assert.equal(findRefusalSentences("I can't imagine a world where Atticus would give up on justice.").length, 0);
  assert.equal(findRefusalSentences("The author asks readers to please consider the cost of silence.").length, 0);
});

test("안내문·제공된 정보에는 없어 ~할 수 없다는 시스템 시점 문장을 잡는다(2026-12-01, 사진 직접 읽는 경로 과학 단계)", () => {
  const leaked = [
    "안내문에는 A·B·C의 당일 지시약 반응 결과가 제시되어 있지 않아 색, 액성, pH를 확정할 수 없다.",
    "현재 보고서 작성에 제공된 정보에는 해당 기간의 실제 관측값이 포함되어 있지 않아, 수치를 임의로 채우지 않았다.",
  ].join("\n");
  assert.equal(findRefusalSentences(leaked).length, 2);
});

test("학생이 안내문·자료를 말하는 정상 문장은 유출로 보지 않는다", () => {
  const ok = [
    "안내문에서 영화 메시지 분석은 기술 발전이 주는 메시지에 초점을 맞추라는 조건을 확인했다.",
    "제공된 자료에는 유연근무제와 육아휴직이 모두 실려 있다.",
    "과제 안내문에는 제출 기한이 적혀 있어 일정을 먼저 정리했다.",
    "AI의 답변만으로는 사실 여부를 단정할 수 없어 다른 자료와 대조했다.",
    "사실 확인을 거친 뒤에 글을 고쳤다.",
  ].join("\n");
  assert.deepEqual(findRefusalSentences(ok), []);
});

test("LEAK_CHECK=off면 예전처럼 유출 검사를 하지 않는다", () => {
  process.env.LEAK_CHECK = "off";
  try {
    assert.deepEqual(findRefusalSentences("안내문에는 결과가 제시되어 있지 않아 색을 확정할 수 없다."), []);
  } finally {
    delete process.env.LEAK_CHECK;
  }
});

test("표 칸 안의 AI 변명도 잡고, 학생의 정상 문장은 두다(사회-01, 2026-12-08)", () => {
  const t = ["| 노령화지수 |", "| --- |", "| 대한민국의 중위연령은 주어진 수치만으로 확인되지 않아 수치를 임의로 채우지 않았다. |"].join(String.fromCharCode(10));
  assert.equal(findRefusalSentences(t).length, 1);
  for (const ok of ["가입 조건을 충족하지 못하는 청년은 혜택에서 제외될 수 있다.", "활동 순서를 미리 나누면 마지막에 기록을 급히 꾸미지 않을 것 같다.", "측정값을 임의로 정하지 않고 기기의 표시를 기록해 용액별 결과를 비교한다."])
    assert.deepEqual(findRefusalSentences(ok), [], ok);
});
