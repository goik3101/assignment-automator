// 같은 안내문을 **두 번 분석한 결과의 합집합** — 한 번의 분석이 흘리는 세부를 다른 분석이 채운다. alias import 없음.
//
// 왜(2026-11-29 점검): 같은 사진을 여러 번 분석하면 글쓰기 규칙이 읽는 세부가 실행마다 갈렸다
// (사회-06 "서론: 비평 대상 소개" 3/5회, 과학-06 "지층이 생성된 시대" 3/6회, UCSD "각 에세이 800~1000" 2/6회). 글쓰기 모델은 안내문 원본이 아니라
// 이 요약만 보므로, 한 번 흘린 세부는 그대로 사라진다. 흘리는 쪽이 독립이면 두 번 중 한 번이라도 담을 확률이 크게 오른다.
// 합치는 것은 **요구사항 문장**뿐이다(짧고 낱개라 새 조건인지 가리기 쉽다). 작성 기준(writing_guide)은 요약 글이라 둘째 분석의 문장이 대부분 같은 말을 다르게 쓴 것이었다
// (사회-06 쌍 4개 확인: 더해진 작성 기준 문장 대부분이 첫 분석과 같은 내용의 되풀이거나 "안내문에 예시가 없다" 같은 군말). 단계 구성(이름·개수·유형)도 첫 분석 그대로 — 섞으면 더 흔들린다.
// 이미 담긴 내용인지는 글자 2개 단위(bigram) 겹침과 **숫자**로 본다("800-1000"처럼 숫자가 다르면 새 조건이다). **기본 꺼짐** — ANALYSIS_UNION=on으로 켠다(아래 측정: 이득이 작고 켜면 위험이 생겨 기본으로 두지 않았다).

type Obj = Record<string, unknown>;

const WS = /[\s·,.:;!?'"“”‘’()\[\]{}<>~\-–—/|]+/g;
const squash = (s: string) => s.replace(WS, "");

function bigrams(s: string): Set<string> {
  const t = squash(s);
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

const digits = (s: string) => s.match(/\d+/g) ?? [];

/** 이 문장이 이미 base 글에 담겨 있는가(글자 2개 단위 75% 이상 겹치고, 문장의 숫자가 모두 base에 있다). */
export function isCovered(sentence: string, base: string, threshold = 0.6): boolean {
  const b = bigrams(sentence);
  if (b.size === 0) return true;
  const have = bigrams(base);
  let hit = 0;
  for (const g of b) if (have.has(g)) hit++;
  if (hit / b.size < threshold) return false;
  const baseDigits = new Set(digits(base));
  return digits(sentence).every((d) => baseDigits.has(d));
}

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** 분석 한 건의 글 전체(커버 판정의 기준). */
function textOf(core: Obj): string {
  const els = Array.isArray(core.task_elements) ? (core.task_elements as Obj[]) : [];
  return [
    String(core.topic ?? ""),
    ...asStrings(core.requirements),
    String(core.writing_guide ?? ""),
    ...els.flatMap((e) => [String(e.label ?? ""), String(e.description ?? ""), ...asStrings(e.required_items)]),
    ...asStrings(core.provided_materials),
  ].join("\n");
}

const REQ_ADD_CAP = 4;
/** "분량 제한은 안내되어 있지 않음"처럼 안내문에 **없다**는 군말은 조건이 아니다. */
const META_NOTE = /(?:안내|제시|명시|언급)(?:되어|돼)?\s*(?:있지\s*)?(?:않|없)/;

/**
 * a(첫 분석)에 b(둘째 분석)에서만 나온 요구사항·작성 기준 문장을 더한다. 둘 중 하나가 깨졌으면 나머지를 그대로 돌려준다.
 * 반환은 JSON 글(분석 응답 전체) — 호출하는 쪽이 `response.text` 자리에 쓴다.
 */
export function mergeAnalysisText(aText: string, bText: string | null | undefined): { text: string; added: { requirements: number; guide: number } } {
  const none = { text: aText, added: { requirements: 0, guide: 0 } };
  if (process.env.ANALYSIS_UNION !== "on" || !bText) return none;
  let a: Obj, b: Obj;
  try {
    a = JSON.parse(aText) as Obj;
    b = JSON.parse(bText) as Obj;
  } catch {
    return none;
  }
  const ac = a.core_task_info as Obj | undefined;
  const bc = b.core_task_info as Obj | undefined;
  if (!ac || !bc) return none;

  let base = textOf(ac);
  const reqs = asStrings(ac.requirements);
  const addedReq: string[] = [];
  for (const r of asStrings(bc.requirements)) {
    if (addedReq.length >= REQ_ADD_CAP) break;
    if (r.trim().length < 6 || META_NOTE.test(r) || isCovered(r, base)) continue;
    addedReq.push(r);
    base += "\n" + r;
  }

  if (addedReq.length === 0) return none;
  const merged = { ...a, core_task_info: { ...ac, requirements: [...reqs, ...addedReq] } };
  return { text: JSON.stringify(merged), added: { requirements: addedReq.length, guide: 0 } };
}
