import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeBlankInstructions as n } from "./blank-instruction.ts";

test("빈칸 뒤 작성 안내를 빈칸이 값인 문장으로 바꾼다(2026-11-29 정보-02·수학-02)", () => {
  assert.equal(n("실제 답변의 핵심은 [직접 작성: 챗봇이 실제로 답한 내용의 핵심]에 적는다."), "실제 답변의 핵심은 [직접 작성: 챗봇이 실제로 답한 내용의 핵심]이다.");
  assert.equal(n("보고서에서 사용한 원금·이율·기간은 [직접 작성: 보고서에 사용한 조건]에 적는다. 실제 계산 결과는 [직접 작성: 결과]에 적는다."), "보고서에서 사용한 원금·이율·기간은 [직접 작성: 보고서에 사용한 조건]이다. 실제 계산 결과는 [직접 작성: 결과]이다.");
  assert.equal(n("[직접 작성: 실제로 입력한 질문과 챗봇이 실제로 한 답변]을 이곳에 기록한다."), "[직접 작성: 실제로 입력한 질문과 챗봇이 실제로 한 답변]");
  assert.equal(n("[직접 작성: 질문과 이유] 영화의 기술 발전을 연결하는 질문을 썼다. 실제 입력 문장은 사용 기록에 맞춰 여기에 적는다. 특히 책임을 정리하고자 했다."), "[직접 작성: 질문과 이유] 영화의 기술 발전을 연결하는 질문을 썼다. 특히 책임을 정리하고자 했다.");
});

test("정상 문장은 건드리지 않는다 — 수식 안의 빈칸·표 줄·값을 가리키는 문장·BLANK_INSTRUCTIONS=off", () => {
  const keep = [
    "추세선 식은 \\(T²= [직접 작성: 추세선 식]\\), 결정계수는 \\(R²=[직접 작성: 결정계수]\\)로 기록하고, 제목과 표본수도 그래프에 적는다.",
    "| 날짜 | [직접 작성: 날짜] | 여기에 적는다. |",
    "실제 값을 [직접 작성: 값]에 적는다.",
    "빈칸이 없는 문장은 여기에 적는다.",
  ];
  for (const k of keep) assert.equal(n(k), k);
  process.env.BLANK_INSTRUCTIONS = "off";
  try {
    const s = "핵심은 [직접 작성: x]에 적는다.";
    assert.equal(n(s), s);
  } finally {
    delete process.env.BLANK_INSTRUCTIONS;
  }
});
