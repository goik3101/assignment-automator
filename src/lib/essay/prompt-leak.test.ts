import test from "node:test";
import assert from "node:assert/strict";
import { stripPromptLeaks } from "./prompt-leak.ts";

test("겹낫표와 괄호 저자 표기를 지운다(사회-06)", () => {
  const r = stripPromptLeaks("리처드 탈러와 캐스 선스타인이 공동으로 쓴 『『넛지』』 (저자: 캐스 선스타인)는 선택 환경을 다룬다.");
  assert.equal(r.content, "리처드 탈러와 캐스 선스타인이 공동으로 쓴 『넛지』는 선택 환경을 다룬다.");
  assert.equal(r.fixed, 2);
});

test("정상 표기와 칸 이름표는 그대로 둔다", () => {
  const t = "책 제목: 『넛지』\n저자: 리처드 탈러\n『넛지』는 좋은 책이다.";
  const r = stripPromptLeaks(t);
  assert.equal(r.content, t);
  assert.equal(r.fixed, 0);
});

test("프롬프트 지시문이 샌 문장을 지운다 — 문단·목록·표 칸(정보-02 AI 협업 기록, 2026-12-01)", () => {
  const md = [
    "1. **활용 목적**",
    "이번 과제의 글을 구성하기 위해 ChatGPT를 활용했다.",
    "학생이 하지 않은 활동을 했다고 쓰지 말고, 안내문에 맞는 형식으로 작성하도록 했다.",
    "AI를 초안을 돕는 도구로 활용하고자 했다. 사실 노트에 있는 정보만 근거로 쓰고 표시를 붙이게 했다. 결과는 직접 검토했다.",
    "",
    "| 날짜 | 활동 | 구체적 실행 | 느낀 점 |",
    "|---|---|---|---|",
    "| 5/2 | 영화 정리 | 요청했다. 사실 노트에 있는 정보만 쓰도록 했다. 장면을 비교했다. | 도움이 되었다. |",
  ].join("\n");
  const r = stripPromptLeaks(md);
  assert.equal(r.fixed, 3);
  assert.doesNotMatch(r.content, /사실 노트|하지 않은 활동/);
  assert.match(r.content, /ChatGPT를 활용했다\./);
  assert.match(r.content, /AI를 초안을 돕는 도구로 활용하고자 했다\. 결과는 직접 검토했다\./);
  // 표는 칸 수가 그대로이고 다른 문장은 남는다
  const row = r.content.split("\n").find((l) => l.includes("영화 정리"))!;
  assert.equal(row.split("|").length, "| 5/2 | 영화 정리 | x | y |".split("|").length);
  assert.match(row, /요청했다\. 장면을 비교했다\./);
  // 통째로 지워진 줄은 빈 줄로 남지 않는다
  assert.doesNotMatch(r.content, /ChatGPT를 활용했다\.\n\n/);
});

test("일반 문장은 그대로, LEAK_CHECK=off면 지우지 않는다", () => {
  const ok = "사실 확인을 거쳐 글을 고쳤다. 안내문에서 조건을 확인했다.";
  assert.equal(stripPromptLeaks(ok).fixed, 0);
  process.env.LEAK_CHECK = "off";
  try {
    assert.equal(stripPromptLeaks("사실 노트에 있는 정보만 쓰도록 했다.").fixed, 0);
  } finally {
    delete process.env.LEAK_CHECK;
  }
});
