import { test } from "node:test";
import assert from "node:assert/strict";
import { plainMath } from "./plain-math.ts";

test("수식 구간의 LaTeX 표기를 손으로 옮길 수 있는 기호로 바꾼다 (2026-12-03 수학 새 안내문)", () => {
  const r = plainMath("알지오매스에 \\(y=x^2-2x-1\\)을 입력한다. 근은 \\(1\\pm\\sqrt2\\)이므로 \\(x\\le1-\\sqrt2\\) 또는 \\(x\\ge1+\\sqrt2\\)이다.[2]");
  assert.equal(r.content, "알지오매스에 y=x²-2x-1을 입력한다. 근은 1±√2이므로 x≤1-√2 또는 x≥1+√2이다.[2]");
  assert.equal(r.fixed, 4);
});

test("분수·근호·그리스 문자·블록 수식·구간 밖 명령", () => {
  assert.equal(plainMath("\\[T=2\\pi\\sqrt{m/k}\\]").content, "T=2π√(m/k)");
  assert.equal(plainMath("확률은 \\frac{1}{2}이다.").content, "확률은 1/2이다.");
  assert.equal(plainMath("값은 \\(\\frac{x+1}{3}\\)").content, "값은 (x+1)/3");
});

test("수식이 없는 글은 그대로, 각주 번호와 일반 괄호는 건드리지 않는다", () => {
  const t = "정부는 2024년 예산(약 3조)을 늘렸다.[1] 가격은 $5이다.";
  assert.deepEqual(plainMath(t), { content: t, fixed: 0 });
});

test("MATH_PLAIN=off면 건드리지 않는다", () => {
  process.env.MATH_PLAIN = "off";
  try {
    assert.equal(plainMath("\\(x^2\\)").fixed, 0);
  } finally {
    delete process.env.MATH_PLAIN;
  }
});
