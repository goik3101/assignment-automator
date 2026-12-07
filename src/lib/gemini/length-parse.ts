// 안내문의 분량 표현(글자수·단어수·발표 시간)을 숫자 범위로 바꾸는 순수 함수들. 숫자 계산을 모델에 맡기지 않는다.
export interface ParsedLength {
  min: number;
  max: number;
  unit?: "chars" | "words";
}

// 발표 시간 → 분량 환산(공백 포함 글자 수 / 영어 단어 수). 한국어 발표는 분당 약 270~330자, 중학생 수준 영어는 분당 약 100~130 words.
const CHARS_PER_MINUTE = { min: 270, max: 330 };
const WORDS_PER_MINUTE = { min: 100, max: 130 };

/**
 * 천 단위 쉼표 숫자("4,000 words"·"1,500자 이내")를 한 수로 읽는다. 읽지 못하면 "000 words"(=0)·"500자"로 갈라졌다
 * (2026-11-29 IB Extended Essay "최대 4,000 words" → 분량 0~0이라 모델이 "분량이 0이라 쓸 수 없다"는 말을 결과물로 냈다). 0~0 범위는 분량 지시가 아니다.
 */
export function parseLengthConstraint(text: string, opts?: { english?: boolean; minutesAllowed?: boolean }): ParsedLength | null {
  // "최대 4,000 words"·"at most 4,000 words"는 상한만, "최소 N"·"at least N"은 하한만이다(±10% 범위로 읽으면 상한을 넘겨 쓴다).
  const norm = (text ?? "")
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(?:최대|up to|at most|maximum(?: of)?|no more than|not (?:to )?exceed(?:ing)?)\s*(\d+)\s*(words?|단어|자)/gi, "$1 $2 이내")
    .replace(/(?:최소|at least|minimum(?: of)?)\s*(\d+)\s*(words?|단어|자)/gi, "$1 $2 이상");
  const r = parseLengthRaw(norm, opts);
  return r && r.min <= 0 && r.max <= 0 ? null : r;
}

function parseLengthRaw(text: string, opts?: { english?: boolean; minutesAllowed?: boolean }): ParsedLength | null {
  const t = text.trim();
  if (!t) return null;

  // 단어 수: "120~150 words" / "120-150단어" / "100 words 이상" / "150 words 내외" — 글자수 규칙보다 먼저 본다
  let w = t.match(/(\d{1,5})\s*[~\-∼–]\s*(\d{1,5})\s*(?:words?|단어)/i);
  if (w) {
    const a = Number(w[1]);
    const b = Number(w[2]);
    return { min: Math.min(a, b), max: Math.max(a, b), unit: "words" };
  }
  w = t.match(/(\d{1,5})\s*(?:words?|단어)\s*(이내|이하|이상|내외|정도|안팎)?/i);
  if (w) {
    const n = Number(w[1]);
    if (w[2] === "이내" || w[2] === "이하") return { min: 0, max: n, unit: "words" };
    if (w[2] === "이상") return { min: n, max: 0, unit: "words" };
    const tol = Math.round(n * 0.1);
    return { min: Math.max(0, n - tol), max: n + tol, unit: "words" };
  }

  const chars = parseCharLength(t);
  if (chars) return chars;

  // 발표 시간만 적힌 경우("약 3분 분량"): 분당 분량으로 환산한다
  // "2분30초~3분"·"2분~3분" 같은 범위는 양 끝을 모두 쓴다(첫 숫자만 읽으면 하한만 잡혀 목표가 어긋난다 — 실측: 540~660자).
  const range = t.match(/(\d{1,2})\s*분\s*(?:(\d{1,2})\s*초)?\s*[~∼–-]\s*(\d{1,2})\s*분\s*(?:(\d{1,2})\s*초)?/);
  if (range && opts?.minutesAllowed !== false) {
    const lo = Number(range[1]) + Number(range[2] ?? 0) / 60;
    const hi = Number(range[3]) + Number(range[4] ?? 0) / 60;
    if (lo > 0 && hi >= lo && hi <= 30) {
      const r = opts?.english ? WORDS_PER_MINUTE : CHARS_PER_MINUTE;
      return { min: Math.round(lo * r.min), max: Math.round(hi * r.max), unit: opts?.english ? "words" : undefined };
    }
  }
  // "2분 30초"의 초도 더한다 — 분만 읽으면 2분 30초 발표가 2분 분량(540~660자)이 됐다(2026-12-04).
  const mm = t.match(/(\d{1,3}(?:\.\d+)?)\s*분(?:\s*(\d{1,2})\s*초)?/);
  if (mm && opts?.minutesAllowed !== false) {
    const minutes = Number(mm[1]) + Number(mm[2] ?? 0) / 60;
    if (minutes > 0 && minutes <= 30) {
      const r = opts?.english ? WORDS_PER_MINUTE : CHARS_PER_MINUTE;
      return { min: Math.round(minutes * r.min), max: Math.round(minutes * r.max), unit: opts?.english ? "words" : undefined };
    }
  }
  return null;
}

function parseCharLength(t: string): { min: number; max: number } | null {

  // "500~600자" / "500-600자" / "500∼600자"
  let m = t.match(/(\d{1,6})\s*[~\-∼]\s*(\d{1,6})\s*자/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }

  // "800자 내외 (±50자 허용)" / "800자 내외 ±50자"
  m = t.match(/(\d{1,6})\s*자\s*내외[^0-9]{0,10}[±+\-]\s*(\d{1,6})\s*자/);
  if (m) {
    const target = Number(m[1]);
    const tolerance = Number(m[2]);
    return { min: Math.max(0, target - tolerance), max: target + tolerance };
  }

  // "800자 이상 1000자 이하" / "800자 이상, 1000자 이내" — 하한과 상한이 함께 적힌 경우는 둘 다 반영한다
  const lo = t.match(/(\d{1,6})\s*자\s*이상/);
  const hi = t.match(/(\d{1,6})\s*자\s*(?:이내|이하)/);
  if (lo && hi) return { min: Number(lo[1]), max: Number(hi[1]) };

  // "800자 이내" / "800자 이하"
  m = t.match(/(\d{1,6})\s*자\s*(이내|이하)/);
  if (m) return { min: 0, max: Number(m[1]) };

  // "800자 이상"
  m = t.match(/(\d{1,6})\s*자\s*이상/);
  if (m) return { min: Number(m[1]), max: 0 };

  // "800자 내외" / "800자 정도" / "800자 가량" (명시적 허용치 없음) → ±10%
  m = t.match(/(\d{1,6})\s*자\s*(내외|정도|가량)/);
  if (m) {
    const target = Number(m[1]);
    const tolerance = Math.round(target * 0.1);
    return { min: Math.max(0, target - tolerance), max: target + tolerance };
  }

  // 그 외 "800자"처럼 숫자+자만 있는 경우도 같은 방식으로 처리
  m = t.match(/(\d{1,6})\s*자/);
  if (m) {
    const target = Number(m[1]);
    const tolerance = Math.round(target * 0.1);
    return { min: Math.max(0, target - tolerance), max: target + tolerance };
  }

  return null;
}

/**
 * 안내문 전체에 걸리는 분량("전체 1500자 내외")을 분석기가 모든 단계에 똑같이 복사해 넣으면(프롬프트가 그렇게 시킨다), 단계마다 1500자를 쓰게 되어
 * 결과가 단계 수배로 부풀고 재시도가 폭주한다(실측: 7개 단계 × 1350~1650자 재시도). 같은 표현이 2개 이상 단계에 복사돼 있고 "각각/단계별"이 아니면
 * 전체 분량으로 보고 단계 수로 나눠 배분한다. 단계별 분량이 서로 다른 안내문(1차시 200자, 2차시 800자)은 건드리지 않는다.
 */
/**
 * 안내문 요구사항 문장이 그 분량을 **글마다** 적용한다고 말하는가("각 에세이는 800-1000 words", "Each paper 800-1000 words").
 * 왜(2026-11-27 UCSD 사회학 에세이 2편): 같은 분량이 두 단계에 복사됐다고 전체 분량으로 보고 반씩 나눠 400~500단어가 됐다(분석 6회 중 4회). 분석이 "각각"을 붙이면 나누지 않지만 6회 중 2회뿐이었다.
 * 분량의 숫자가 그 문장에 있고 "각/각각/each/per/마다"가 앞에 있으면 나누지 않는다. LENGTH_EACH=off로 끈다.
 */
export function perElementLength(lengthText: string, requirements: string[] | undefined): boolean {
  if (process.env.LENGTH_EACH === "off") return false;
  const nums = (lengthText.match(/\d{2,5}/g) ?? []).slice(0, 2);
  if (nums.length === 0) return false;
  // "각 단계를 합해 전체 1500자"처럼 합계를 말하는 문장은 글마다가 아니다.
  return (requirements ?? []).some((r) => /(?:각각?|마다|\beach\b|\bper\b)/i.test(r) && !/합|전체|총|\btotal\b|\bcombined\b|\boverall\b/i.test(r) && nums.every((n) => r.includes(n)));
}

export function distributeSharedLength<T extends { target_length?: ParsedLength & { counts_spaces: boolean }; _lengthText?: string }>(
  elements: T[],
  requirements?: string[]
): Omit<T, "_lengthText">[] {
  const groups = new Map<string, number[]>();
  elements.forEach((e, i) => {
    const key = e._lengthText?.replace(/\s+/g, "");
    if (!e.target_length || !key) return;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const out = elements.map((e) => ({ ...e }));
  for (const [key, idxs] of groups) {
    if (idxs.length < 2 || /각각|각\s?단계|단계별|항목별|마다|각\s?\d/.test(key)) continue;
    if (perElementLength(elements[idxs[0]]._lengthText ?? key, requirements)) continue;
    // 하한만/상한만 있는 값("200자 이상")은 단계별 기준일 가능성이 커서 나누지 않는다. 범위("1500자 내외")만 전체 분량으로 본다.
    if (idxs.some((i) => !(out[i].target_length!.min > 0 && out[i].target_length!.max > 0))) continue;
    for (const i of idxs) {
      const tl = out[i].target_length!;
      out[i].target_length = {
        ...tl,
        min: tl.min > 0 ? Math.max(1, Math.round(tl.min / idxs.length)) : 0,
        max: tl.max > 0 ? Math.round(tl.max / idxs.length) : 0,
      };
    }
  }
  return out.map((e) => {
    const { _lengthText, ...rest } = e;
    void _lengthText;
    return rest;
  });
}
