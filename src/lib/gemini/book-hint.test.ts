import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOK_TASK_HINT_PATTERN as P, mentionsBookTask } from "./book-hint.ts";

test("책 과제로 판별", () => {
  for (const t of ["책 한 권을 읽고", "책을 골라", "책의 줄거리", "책처방전 작성", "독서 감상문", "도서 추천", "추천 서적"]) assert.equal(P.test(t), true, t);
});
test("정책·책임·대책 같은 낱말은 책 과제로 보지 않는다", () => {
  for (const t of ["정책 제안서", "사회적 책임", "환경 대책 마련", "해결책 제시", "인권 선구자를 선정"]) assert.equal(P.test(t), false, t);
});

test("자료를 어디서 찾을지 나열한 문장의 '책'은 과제 소재가 아니다", () => {
  const line = "인터넷 검색(백과사전, 신문기사, 인물 평전, 책 내용 등)을 통해 관련된 내용을 수집할 것";
  assert.ok(P.test(line), "낱말 자체는 여전히 걸린다");
  assert.ok(!mentionsBookTask(line), "자료 출처 나열이므로 책 과제가 아니다");
});

test("진짜 책 과제는 그대로 걸린다", () => {
  assert.ok(mentionsBookTask("친구의 문제 상황에 도움을 줄 수 있는 책을 소개함"));
  assert.ok(mentionsBookTask("읽은 책을 바탕으로 카드뉴스를 만든다"));
  assert.ok(mentionsBookTask("책 제목과 저자, 인상적인 구절을 적는다"));
  assert.ok(mentionsBookTask("독서 감상문을 쓴다"));
});

test("자료 나열 문장이 섞여 있어도 다른 문장이 책 과제면 걸린다", () => {
  const two = "인터넷 검색(백과사전, 평전 등)으로 자료를 수집한다. 그 뒤 읽은 책을 소개한다.";
  assert.ok(mentionsBookTask(two));
});

test("책과 무관한 글은 걸리지 않는다", () => {
  assert.ok(!mentionsBookTask("문제의 해결책을 제시한다"));
  assert.ok(!mentionsBookTask("사회 문제의 배경을 설명한다"));
});

test("'참고한 도서를 기록한다'는 책 과제가 아니고, 책이 소재인 문장은 그대로 책 과제다", () => {
  for (const t of ["참고한 도서를 기록한다.", "참고한 도서를 모두 기록한다", "참고한 서적을 적는다", "참고 도서를 기록한다", "참고한 책의 제목과 저자를 적는다", "참고한 도서의 제목과 저자를 기록한다", "참고한 문헌을 기록한다"]) assert.ok(!mentionsBookTask(t), t);
  for (const t of ["읽은 책을 바탕으로 글을 쓴다", "책 제목과 저자, 인상적인 구절을 적는다", "참고한 도서의 인상 깊은 구절을 소개한다", "친구에게 도움이 될 책을 추천한다"]) assert.ok(mentionsBookTask(t), t);
  // 같은 안내문에 책 소재 문장이 함께 있으면 걸린다
  assert.ok(mentionsBookTask("참고한 도서를 기록한다. 읽은 책을 소개한다."));
});

test("도서관·도서산간·독서실은 책 과제가 아니다", () => {
  for (const t of ["도서관에서 자료를 조사한다.", "인터넷이나 도서관을 활용하여 자료를 수집한다.", "도서산간 지역의 의료 문제를 분석한다.", "도서·산간 지역 주민의 이동권", "독서실 이용 시간 통계"]) assert.ok(!mentionsBookTask(t), t);
});

test("참고 목록에 적는 항목은 책 과제가 아니지만, 책이 글의 재료가 되는 문장은 그대로 책 과제다", () => {
  for (const t of ["참고문헌(도서, 논문, 기사)을 정리한다.", "출처(도서, 신문기사, 누리집)를 밝힌다.", "사용한 도서와 자료의 출처를 적는다."]) assert.ok(!mentionsBookTask(t), t);
  for (const t of ["참고한 도서를 바탕으로 보고서를 작성한다.", "읽은 도서의 출처를 밝히고 줄거리를 요약한다.", "도서 정보를 기재하고 책의 내용을 요약한다."]) assert.ok(mentionsBookTask(t), t);
});

test("'추가 독서·조사를 권장'·'독서 자료를 확인'은 책 과제가 아니다 — 독후·책 이름이 함께 있으면 그대로 책 과제(2026-11-29 영국 A Level 과제)", () => {
  assert.equal(mentionsBookTask("이해와 논거를 발전시키기 위해 추가 독서·조사를 하는 것이 권장됨"), false);
  assert.equal(mentionsBookTask("각 군주에 대해 Teams에 게시된 추가 독서 자료를 확인할 것"), false);
  assert.equal(mentionsBookTask("독서 활동을 바탕으로 독서 감상문을 쓴다"), true);
  assert.equal(mentionsBookTask("읽은 책을 소개하고 추천하는 글을 쓴다"), true);
  process.env.FURTHER_READING = "legacy";
  try {
    assert.equal(mentionsBookTask("추가 독서를 권장한다"), true);
  } finally {
    delete process.env.FURTHER_READING;
  }
});
