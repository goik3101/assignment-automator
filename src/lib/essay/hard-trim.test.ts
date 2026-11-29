import test from "node:test";
import assert from "node:assert/strict";
import { trimToCeiling } from "./hard-trim.ts";
import { submittedLength } from "./submitted-length.ts";

const P = (t: string, n: number) => (t + " ").repeat(n).trim();

test("상한을 넘으면 가운데 문단을 덜어 상한 안으로 넣고 첫·끝 문단은 남긴다(역사 신문 966자 → 상한)", () => {
  const first = P("광복 뒤 정부 수립이 선포됐다.[1]", 8);
  const mid1 = P("미군정이 행정권을 행사했다.[2]", 10);
  const mid2 = P("총선거로 제헌국회가 구성됐다.", 12);
  const last = P("분단의 과제가 남았다.", 6);
  const text = [first, mid1, mid2, last].join("\n\n");
  const r = trimToCeiling(text, submittedLength(text) - 100);
  assert.ok(r.removed >= 1);
  assert.ok(r.content.startsWith(first));
  assert.ok(r.content.endsWith(last));
  assert.ok(submittedLength(r.content) <= submittedLength(text) - 100);
  assert.ok(!r.content.includes(mid2)); // 각주 없는 긴 문단부터
});

test("소제목·표는 건드리지 않고, 본문 문단이 둘 이하이면 덜지 않는다", () => {
  const two = `### 제목\n\n${P("첫 문단이다.", 40)}\n\n${P("끝 문단이다.", 40)}`;
  assert.equal(trimToCeiling(two, 50).removed, 0);
  const withTable = `${P("서론이다.", 30)}\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n${P("본론이다.", 30)}\n\n${P("결론이다.", 30)}`;
  const r = trimToCeiling(withTable, 100);
  assert.match(r.content, /\| a \| b \|/);
});

test("출처 각주가 하나도 안 남게 되는 덜기는 하지 않는다", () => {
  const text = [P("머리말이다.", 10), P("유일한 근거 문장이다.[1]", 12), P("맺음이다.", 10)].join("\n\n");
  assert.equal(trimToCeiling(text, 100).removed, 0);
});

test("상한 안이면 그대로", () => {
  const text = "짧은 글이다.\n\n둘째 문단이다.\n\n셋째 문단이다.";
  assert.equal(trimToCeiling(text, 1000).content, text);
});

test("항목 소제목이 여럿인 글도 문장 단위로 줄이고 항목은 하나도 지우지 않는다(과학 3차시 포트폴리오)", async () => {
  const { trimItemSentences } = await import("./hard-trim.ts");
  const para = (k: string) => Array.from({ length: 6 }, (_, i) => `${k}의 ${i + 1}번째 설명 문장은 이렇게 길게 이어진다.${i === 0 ? "[1]" : ""}`).join(" ");
  const c = ["### 현상", para("현상"), "", "### 이유", para("이유"), "", "### 예시", para("예시"), "", "### 사례", para("사례")].join("\n");
  const before = submittedLength(c);
  const r = trimItemSentences(c, Math.round(before * 0.6));
  assert.ok(r.removed > 0);
  assert.ok(submittedLength(r.content) <= before * 0.65);
  for (const h of ["### 현상", "### 이유", "### 예시", "### 사례"]) assert.ok(r.content.includes(h));
  // 항목마다 앞 두 문장은 남는다
  assert.ok(r.content.includes("현상의 2번째 설명 문장"));
  assert.ok(r.content.includes("[1]"));
  // 상한 이내면 그대로
  assert.equal(trimItemSentences(c, before + 10).removed, 0);
});

test("영어 머리글자·약어에서 문장을 끊지 않는다 — 'J. Arch Getty'가 'J.'로 잘리지 않는다(2026-11-29)", async () => {
  const { trimItemSentences } = await import("./hard-trim.ts");
  const body = [
    "The main works are Robert Conquest’s *The Great Terror*, J. Arch Getty’s *Origins of the Great Purges*, and Sheila Fitzpatrick’s *Everyday Stalinism*, each chosen for a different emphasis.",
    "Dr. Smith argues otherwise in a separate study of the period and its sources.",
    "A third sentence follows here with more detail about method and evidence used.",
    "A fourth sentence closes the paragraph with a short summary of the whole argument.",
  ].join(" ");
  const r = trimItemSentences(`### Resources\n${body}\n\n### Notes\nShort note here that stays as it is.`, 260);
  assert.equal(/\bJ\.\s*$/m.test(r.content), false);
  assert.equal(r.content.includes("J. Arch Getty"), true);
});
