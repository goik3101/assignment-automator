import test from "node:test";
import assert from "node:assert/strict";
import { draftResearchLine, sanitizeDraft, studentDraftBlock } from "./student-draft.ts";

const long = "헨델은 바로크 시대에 활동한 작곡가이다. 당시 유럽에는 왕과 귀족의 문화가 중요했으며 오페라가 크게 발달했다. 헨델은 이탈리아에서 음악을 공부하고 영국에서 활동했다. 대표곡은 할렐루야 합창이며 웅장한 분위기가 특징이다.";

test("학생 초안만 받는다 — 예시 답안·없음·너무 적은 글은 버린다", () => {
  const entries = [{ box: "대표 작품", text: long }];
  assert.equal(sanitizeDraft({ kind: "student_draft", entries }).length, 1);
  assert.deepEqual(sanitizeDraft({ kind: "teacher_example", entries }), []);
  assert.deepEqual(sanitizeDraft({ kind: "none", entries }), []);
  assert.deepEqual(sanitizeDraft({ kind: "student_draft", entries: [{ box: "제목", text: "음악의 거장 헨델 그리고 대표 작품 소개" }] }), []);
  assert.deepEqual(sanitizeDraft(null), []);
});

test("이름·발행인 칸은 옮기지 않고, '반응' 같은 칸은 남긴다", () => {
  const r = sanitizeDraft({ kind: "student_draft", entries: [{ box: "발행인", text: "1학년 3반 가나다 학생이 만든 포스터" }, { box: "이름", text: "가나다라마바사아자차카타파하" }, { box: "반응 속도 설명", text: long }] });
  assert.deepEqual(r.map((e) => e.box), ["반응 속도 설명"]);
});

test("글쓰기 블록과 조사 줄에 초안이 들어가고, 없거나 STUDENT_DRAFT=off면 빈 문자열", () => {
  const d = [{ box: "대표 작품", text: "대표곡 할렐루야 합창곡은\n웅장하다." }];
  assert.match(studentDraftBlock(d), /할렐루야 합창곡은 \/ 웅장하다/);
  assert.match(draftResearchLine(d), /할렐루야/);
  assert.equal(studentDraftBlock(undefined), "");
  assert.equal(draftResearchLine([]), "");
  process.env.STUDENT_DRAFT = "off";
  try {
    assert.equal(studentDraftBlock(d), "");
    assert.equal(draftResearchLine(d), "");
  } finally {
    delete process.env.STUDENT_DRAFT;
  }
});
