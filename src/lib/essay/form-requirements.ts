// 안내문·시험지의 "개수 조건"(8장면, 5문장 이내, 3문단, 10줄)을 글에서 뽑아 생성 프롬프트에 전하고, 생성 뒤 코드로 센다.
// 실측(2026-10-27, 합성 안내문 1건): "스토리보드를 8장면으로"가 필수 항목 "화면 설명·대사"로 쪼개져 장면 구조가 사라지고,
// "발표 대본 5문장 이내·10줄"은 텍스트로만 전달돼 기본 분량(발표 900~1700자)과 부딪혔다. 개수는 모델이 아니라 코드가 센다.
// alias import 없음 — node:test에서 바로 불러올 수 있게.
import { cellSubfields, expandCells } from "./cell-subfields.ts";
import { lineLengthOn } from "./quality-flags.ts";

export type UnitKind = "scene" | "sentence" | "line" | "paragraph";

export interface CountReq {
  unit: UnitKind;
  /** 안내문에 쓰인 단위 낱말(장면·컷·칸·문장·줄·문단) */
  word: string;
  /** 0이면 하한 없음 */
  min: number;
  /** 0이면 상한 없음 */
  max: number;
  /**
   * 이 조건이 **칸(항목)마다** 걸리는가("칸마다 1~2줄", "각 칸에 2문장 이내").
   * 단계 전체에 걸리는 조건("5문장 이내")과 섞으면 안 된다 — 실측(2026-11-08, 카드뉴스 생성 1회):
   * 칸 열 개짜리 단계에서 "칸마다 1~2줄"이 **단계 상한**으로 읽혀 그 단계의 분량 목표가 통째로 사라지고
   * 871자가 나왔다(채점 7/9). 단계 전체로 세면 "40문장인데 상한 2문장"이 되어 멀쩡한 글을 고치려 든다.
   */
  perItem?: boolean;
}

// 문제·문항·연도 **번호를 붙여 반복하는 칸**이다 — 지어낸 안내문 20종 감사(2026-11-04)에서
// "수학 문제 5개를 만들고", "설문 문항 10개", "4연 이상"이 전부 안 읽혔다.
// 개수를 못 읽으면 학생이 3개짜리 글을 받고도 아무 경고가 안 뜬다.
const UNIT_KIND: Record<string, UnitKind> = { 장면: "scene", 컷: "scene", 칸: "scene", 씬: "scene", 문제: "scene", 문항: "scene", 연: "scene", 문장: "sentence", 줄: "line", 문단: "paragraph" };
const KO_NUM: Record<string, number> = { 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const UNITS = "장면|컷|칸|씬|문제|문항|연|문장|줄|문단";
const NUM = "\\d{1,2}|두|세|네|다섯|여섯|일곱|여덟|아홉|열";
// "한 문장으로 요약"처럼 일부 안의 소규모 지시를 조건으로 오인하지 않게 "한"은 뺀다.
const RANGE = new RegExp(`(\\d{1,2})\\s*[~∼–-]\\s*(\\d{1,2})\\s*(?:개\\s*(?:의\\s*)?)?(${UNITS})`, "g");
const SINGLE = new RegExp(`(?<![\\d~∼–-])(${NUM})\\s*(?:개\\s*(?:의\\s*)?)?(${UNITS})\\s*\\)?\\s*(이상|이내|이하|내외|안팎|정도|가량|안에|까지)?`, "g");

// 단위가 숫자보다 먼저 오는 말투도 받는다 — "장면은 8개가 기본이며", "문단은 3개 이상"(실측 2026-11-01 규칙 전수).
const REVERSED = new RegExp(`(${UNITS})\\s*(?:은|는|이|가)?\\s*(${NUM})\\s*개\\s*(?:가|를|이(?!상|내|하))?\\s*(이상|이내|이하|내외|안팎|정도|가량|안에|까지|기본)?`, "g");

const LOOSE_LINE = new RegExp(`(?<![\\d~∼–-])(약\\s*)?(${NUM})\\s*줄\\s*(분량|으로|로|씩|짜리)?`, "g");

const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : KO_NUM[s]);

/** "칸마다"·"각 칸에"·"장면별"처럼 **항목 하나하나**에 걸리는 조건임을 알리는 말. */
const PER_ITEM_CUE =
  /(?:칸|장면|컷|카드|항목|문항|슬라이드|코너|칸씩)\s*(?:마다|별로|별|당|씩)|각\s*(?:칸|장면|컷|카드|항목|슬라이드)|매\s*(?:칸|장면|컷)|한\s*(?:칸|장면|컷|카드)\s*(?:에|당|마다)|각각/;

/** 조건 표현 바로 앞(같은 절)에 항목 단서가 있으면 칸마다 걸리는 조건으로 본다. */
function isPerItem(text: string, at: number): boolean {
  const before = text.slice(0, at);
  const clause = before.slice(Math.max(0, Math.max(before.lastIndexOf("."), before.lastIndexOf(",")) + 1));
  return PER_ITEM_CUE.test(clause.slice(-30));
}

export interface PositionedReq extends CountReq {
  /** 글 안에서 조건 표현이 시작하는 위치 */
  index: number;
}

/** 글(요구사항·설명·작성 기준)에서 개수 조건을 위치와 함께 뽑는다. 문장·줄·문단은 "이내/이상/내외" 같은 한정어가 있을 때만(소규모 지시 오인 방지). */
export function extractPositionedRequirements(text: string): PositionedReq[] {
  const out: PositionedReq[] = [];
  const push = (r: PositionedReq) => {
    if (r.min > 50 || r.max > 50) return;
    // perItem이 거짓이면 키를 아예 두지 않는다 — 조건 모양을 비교하는 기존 코드·테스트가 그대로 돌게.
    if (!r.perItem) delete r.perItem;
    if (!out.some((o) => o.unit === r.unit && o.min === r.min && o.max === r.max)) out.push(r);
  };
  const rangeSpans: [number, number][] = [];
  for (const m of text.matchAll(RANGE)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    rangeSpans.push([m.index!, m.index! + m[0].length]);
    push({ unit: UNIT_KIND[m[3]], word: m[3], min: Math.min(a, b), max: Math.max(a, b), index: m.index!, perItem: isPerItem(text, m.index!) });
  }
  for (const m of text.matchAll(REVERSED)) {
    if (rangeSpans.some(([s, e]) => m.index! >= s && m.index! < e)) continue;
    const n = toNum(m[2]);
    if (!n || n < 1) continue;
    const tail = m[3];
    const max = tail === "이내" || tail === "이하" || tail === "까지" ? n : tail === "이상" ? 0 : n;
    push({ unit: UNIT_KIND[m[1]], word: m[1], min: tail === "이내" || tail === "이하" ? 0 : n, max, index: m.index!, perItem: isPerItem(text, m.index!) });
  }
  for (const m of text.matchAll(SINGLE)) {
    if (rangeSpans.some(([s, e]) => m.index! >= s && m.index! < e)) continue;
    const n = toNum(m[1]);
    if (!n || n < 1) continue;
    const unit = UNIT_KIND[m[2]];
    const suffix = m[3];
    // "5문장으로 구체적으로 설명할 것"은 정확한 개수다(2026-12-03 새 안내문 영어: 안 읽혀 10문장씩 나갔다). "한 문장으로 요약" 같은 작은 지시를 피하려 3문장 이상, 쓰라는 동사가 뒤따를 때만.
    const exactSentences = !suffix && unit === "sentence" && n >= 3 && /^\s*(?:으로|로)[^.\n]{0,30}(?:설명|작성|제안|기술|서술|쓸|쓰시오|쓰기|답)/.test(text.slice(m.index! + m[0].length));
    if (!suffix && unit !== "scene" && !exactSentences) continue;
    const at = m.index!;
    const per = isPerItem(text, at);
    if (suffix === "이상") push({ unit, word: m[2], min: n, max: 0, index: at, perItem: per });
    else if (suffix === "이내" || suffix === "이하" || suffix === "안에" || suffix === "까지") push({ unit, word: m[2], min: 0, max: n, index: at, perItem: per });
    else if (suffix) push({ unit, word: m[2], min: Math.max(1, n - 1), max: n + 1, index: at, perItem: per });
    else push({ unit, word: m[2], min: n, max: n, index: at, perItem: per });
  }
  // 양식 칸에 가장 흔한 줄 수 표현 — "약 5줄", "3줄 분량", "5줄로 작성". 위 규칙은 이런 말을 안 읽어서(한정어가 없다고 보고) 5줄 칸이 조건 없는 단계가 됐다.
  // "약"이나 분량·으로 같은 말이 붙은 줄 수만 받는다("한 줄로 요약" 같은 소규모 지시는 NUM에 "한"이 없어 그대로 제외).
  if (lineLengthOn()) {
    for (const m of text.matchAll(LOOSE_LINE)) {
      if (rangeSpans.some(([s, e]) => m.index! >= s && m.index! < e)) continue;
      if (!m[1] && !m[3]) continue;
      const n = toNum(m[2]);
      if (!n || n < 1) continue;
      push({ unit: "line", word: "줄", min: Math.max(1, n - 1), max: n + 1, index: m.index! });
    }
  }
  return out;
}

const withoutIndex = ({ index: _index, ...r }: PositionedReq): CountReq => {
  void _index;
  return r;
};

export function extractCountRequirements(texts: string[]): CountReq[] {
  const out: CountReq[] = [];
  for (const raw of texts) {
    for (const r of extractPositionedRequirements(raw ?? "").map(withoutIndex)) {
      if (!out.some((o) => o.unit === r.unit && o.min === r.min && o.max === r.max)) out.push(r);
    }
  }
  return out;
}

const norm = (s: string) => s.replace(/[\s()\[\]{}<>"'`·・,.:;!?~\-–—/]/g, "").toLowerCase();

// 2026-11-16 국어-01 3회 중 1회: 작성 기준의 "예시 분량: 각 예시는 대체로 1~2문장"이 이 단계의 문장 수 조건으로 읽혀 "문장 조건 1~2개, 실제 41개" 거짓 경고가 찍혔다.
const EXAMPLE_SENTENCE = /예시|예문|예\)|샘플/;
function withoutExampleSentences(text: string | undefined): string {
  return (text ?? "")
    .split(/(?<=[.。!?])\s+|\n+/)
    .filter((x) => !EXAMPLE_SENTENCE.test(x))
    .join(" ");
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.。!?])\s+|\n+|;/).map((s) => s.trim()).filter(Boolean);
}

export interface FormElement {
  label: string;
  description: string;
  required_items?: string[];
  items_format?: "sections" | "flowing";
}

// 장면·컷·칸 조건은 그 모양의 산출물(스토리보드·카드뉴스·만화·영상 …)에만 걸린다. 실측(2026-10-27, 실제 안내문): "스토리보드는 개요의 내용을 바탕으로 8개의 장면을 구성"에서
// 이름이 더 가까운 "개요" 단계가 8장면 조건을 가져가 개요가 장면 1~8로 쓰였다. 단계 이름이 가까운 것만으로는 부족해서 산출물의 모양도 본다.
const SCENE_OWNER = /스토리보드|콘티|카드\s*뉴스|카드|만화|웹툰|영상|시나리오|그림|컷|장면|슬라이드|PPT|포스터|인포그래픽/;

/** 글 text 안에서 needle(정규화된 이름)이 나오는 위치들과 at 사이의 가장 짧은 거리. */
function nearest(text: string, needle: string, at: number): number {
  let best = Infinity;
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + 1)) best = Math.min(best, Math.abs(i - at));
  return best;
}

/**
 * 이 단계에 걸리는 개수 조건. 요구사항·작성 기준의 문장은 그 단계 이름을 언급할 때만 이 단계의 조건이다(단계가 하나뿐이면 전체가 이 단계의 조건).
 * 한 문장이 여러 단계 이름을 함께 언급하면("개요에서 생성한 내용을 바탕으로 8개의 장면으로 스토리보드를 작성") 조건 표현에 가장 가까운 이름의 단계 것이다.
 * 단계 설명에 적힌 조건은 항상 이 단계 것이다. labels는 이 과제의 모든 단계 이름.
 */
// "네 칸을 모두 작성할 것"의 "네 칸"은 **신문 전체의 네 영역**(= 우리가 만드는 네 단계)이지 한 단계 안의 칸이 아니다.
// 실측(2026-11-01, 사용자 결과물.10): 이 조건이 머리기사 단계에 붙어 머리기사 글에서 "칸"을 세려다 0개가 나왔고,
// "안내문의 형식 조건을 완전히 맞추지 못했어요 — 칸 조건 4개, 실제 0개"라는 **틀린 경고**가 결과물 맨 앞에 찍혔다.
// 구획을 가리키는 단위이면서 그 수가 이번에 만드는 단계 수와 같으면, 단계 전체에 대한 조건으로 보고 어느 단계에도 주지 않는다.
const SECTION_UNIT = /^(?:칸|영역|부분|꼭지|면|코너)$/;

function isStepCountRequirement(r: CountReq, stepCount: number): boolean {
  return stepCount >= 2 && SECTION_UNIT.test(r.word ?? "") && r.min === stepCount && (r.max ?? r.min) === stepCount;
}

export function requirementsForElement(el: FormElement, requirements: string[], guide: string | undefined, labels: string[]): CountReq[] {
  const mine = norm(el.label);
  const others = labels.map(norm).filter((l) => l.length >= 2 && l !== mine);
  const out: CountReq[] = [];
  const add = (r: CountReq) => {
    if (!out.some((o) => o.unit === r.unit && o.min === r.min && o.max === r.max)) out.push(r);
  };
  extractCountRequirements([withoutExampleSentences(el.description)]).forEach(add);
  const sceneOwner = labels.length <= 1 || SCENE_OWNER.test(`${el.label} ${el.description}`);
  const addFromSentence = (r: CountReq) => {
    if (r.unit === "scene" && !sceneOwner) return;
    add(r);
  };
  for (const sentence of [...requirements, ...splitSentences(guide ?? "")]) {
    // 안내문에 실린 **예시 문장의 분량**("각 예시는 대체로 1~2문장")은 학생 글의 조건이 아니다.
    if (EXAMPLE_SENTENCE.test(sentence)) continue;
    if (labels.length <= 1) {
      extractPositionedRequirements(sentence).map(withoutIndex).forEach(addFromSentence);
      continue;
    }
    const text = norm(sentence);
    if (mine.length < 2 || !text.includes(mine)) continue;
    for (const pr of extractPositionedRequirements(sentence)) {
      // norm()으로 공백·기호가 빠진 글에서의 위치(앞쪽 글자 수 기준)
      const at = norm(sentence.slice(0, pr.index)).length;
      const dMine = nearest(text, mine, at);
      // 장면 조건은 그 모양의 산출물끼리만 겨룬다("스토리보드는 개요의 내용을 바탕으로 8개의 장면" — 개요는 장면 산출물이 아니다).
      const rivals = pr.unit === "scene" ? others.filter((o) => SCENE_OWNER.test(o)) : others;
      if (rivals.every((o) => nearest(text, o, at) >= dMine)) addFromSentence(withoutIndex(pr));
    }
  }
  // 요구사항이 "1-1: …5문장으로", "1-2: …5문장으로"처럼 단계 이름 없이 번호로만 가리키면 위에서 어느 단계에도 못 붙는다.
  // 같은 정확한 문장 수가 단계 수만큼 나오면 각 단계의 조건이다(2026-12-03 영어 새 안내문).
  if (labels.length > 1 && !out.some((r) => r.unit === "sentence")) {
    const uniform = requirements.flatMap((s) => extractPositionedRequirements(s)).filter((r) => r.unit === "sentence" && r.min === r.max && !r.perItem);
    if (uniform.length >= labels.length && uniform.every((r) => r.min === uniform[0].min)) add(withoutIndex(uniform[0]));
  }
  // 같은 단위의 개수 조건이 여럿이면 가장 큰 것만 단계 전체 개수다("하나의 문장에서 2문제" 같은 비율은 전체가 아니다 — 한문-01 "문제 조건 2개, 실제 20개").
  const biggest = (r: CountReq) => out.some((o) => o !== r && o.unit === "scene" && o.word === r.word && o.min > r.min && !o.perItem);
  return out.filter((r) => !isStepCountRequirement(r, labels.length) && !isOwnFormBoxCount(r, el) && !(r.unit === "scene" && biggest(r)));
}

// "제목·내용 2칸"의 "2칸"은 **양식지의 칸 수**(= 이 단계의 필수 항목 수)이지 번호를 붙여 반복할 장면이 아니다.
// 실측(2026-11-16, 사용자 결과물34 한국사 신문): 분석이 머리기사에 "2칸"을 적자 expandSceneUnits가 "칸 1·칸 2" 소제목을 만들어
// 머리기사에 빈 "칸 2"가 생겼고 "칸 조건 2개, 실제 0개" 경고가 찍혔다. 단계가 장면 산출물(카드뉴스·스토리보드)이면 그대로 둔다.
function isOwnFormBoxCount(r: CountReq, el: FormElement): boolean {
  if (r.word !== "칸" || r.min !== r.max) return false;
  const items = (el.required_items ?? []).filter((i) => i.trim());
  return items.length === r.min && !isSceneListElement(el) && !SCENE_LABEL.test(el.label);
}

/** 문장·줄·문단에 상한이 있는가(있으면 기본 분량 가이드를 주지 않는다 — 충돌). */
/**
 * 이 단계에 **단계 전체의** 분량 상한이 걸렸는가(걸렸으면 기본 분량 가이드를 빼고 안내문 조건을 따른다).
 * "칸마다 1~2줄"처럼 항목마다 걸리는 조건은 **포함하지 않는다** — 칸이 열 개면 단계 전체는 그 열 배다.
 */
export function hasSizeLimit(reqs: CountReq[]): boolean {
  return reqs.some((r) => r.unit !== "scene" && r.max > 0 && !r.perItem);
}

export function describeReq(r: CountReq): string {
  const w = r.word;
  // 칸마다 걸리는 조건은 그 말을 남겨야 모델이 단계 전체에 적용하지 않는다.
  const per = r.perItem ? "칸마다 " : "";
  if (r.min > 0 && r.max > 0) return r.min === r.max ? `${per}${r.min}${w}` : `${per}${r.min}~${r.max}${w}`;
  if (r.min > 0) return `${per}${r.min}${w} 이상`;
  return `${per}${r.max}${w} 이내`;
}

// ── 장면(스토리보드·카드뉴스·만화) 목록 ─────────────────────────────

const SCENE_ITEM = /^(?:장면|컷|칸|씬)\s*\d+$/;
export function isSceneListElement(el: { required_items?: string[] }): boolean {
  const items = el.required_items ?? [];
  return items.length >= 2 && items.every((i) => SCENE_ITEM.test(i.trim()));
}

const SCENE_LABEL = /스토리보드|콘티|카드\s*뉴스|컷\s*만화|웹툰/;

/** 장면 번호로 쓰는 단계인가 — 장면 번호 항목이 펼쳐졌거나, 이름이 스토리보드·카드뉴스처럼 장면 산출물인 단계. */
export function isSceneLikeElement(el: { label: string; description?: string; required_items?: string[] }): boolean {
  return isSceneListElement(el) || SCENE_LABEL.test(el.label);
}

/**
 * "8장면으로 구성"처럼 개수가 정해진 반복 단위가 있는데 필수 항목이 그 개수만큼 없으면, 항목을 "장면 1…장면 N"으로 바꾼다.
 * 원래 항목(화면 설명·대사 같은 장면마다 쓸 칸 이름)은 단계 설명으로 옮겨 장면마다 쓰게 한다. 개수 N은 2~20일 때만, 하한이 있는 조건("N 이상" 포함)만 다룬다.
 */
export function expandSceneUnits<T extends FormElement>(el: T, reqs: CountReq[]): T {
  // 같은 글에 장면·문제 개수 조건이 여럿이면 **가장 큰 것**이 전체 개수다("하나의 문장에서 2문제"는 문장당 비율이고 "총 20문제"가 전체 — 한문-01에서 2를 집어 항목이 2개가 됐다, 2026-11-16).
  const scene = reqs
    .filter((r) => r.unit === "scene" && r.min >= 2 && r.min <= 20 && (r.max === 0 || r.max === r.min))
    .sort((a, b) => b.min - a.min)[0];
  if (!scene) return el;
  const existing = el.required_items ?? [];
  if (isSceneListElement(el) || existing.length >= scene.min) return el;
  const n = scene.min;
  const items = Array.from({ length: n }, (_, i) => `${scene.word} ${i + 1}`);
  const fields = existing.filter((i) => i.trim());
  const description = fields.length > 0 ? `${el.description} (${scene.word}마다 ${fields.join("·")}를 쓴다)` : el.description;
  return { ...el, required_items: items, items_format: "sections", description };
}

/**
 * 번호 단위("문항 4개")가 있는데 이 단계의 **이름 있는 필수 항목이 이미 그 개수 이상**이면, 항목이 곧 그 단위다 —
 * expandSceneUnits가 그래서 항목을 "문항 1…N"으로 바꾸지 않는다. 그런데 생성 뒤 검사는 "### 문항 N" 번호만 세어 항목 이름으로 쓴 글을 0개로 읽고
 * "문항 조건 4개, 실제 0개"라는 거짓 경고(와 보완 호출)를 냈다(가정-03 실측 2026-11-21; 같은 뿌리의 가정-02 6장면 경고는 11-19). 이 경우 번호 세기는 건너뛴다(content를 주면 번호 표지가 하나도 없을 때만).
 */
export function itemsAreCountedUnits(el: FormElement, reqs: CountReq[], content?: string): boolean {
  const scene = reqs.filter((r) => r.unit === "scene" && r.min >= 2 && r.min <= 20 && (r.max === 0 || r.max === r.min)).sort((a, b) => b.min - a.min)[0];
  const items = (el.required_items ?? []).filter((i) => i.trim());
  // 항목이 이미 "문제 1…N"·"장면 1…N"처럼 번호 항목이면 번호로 세는 것이 맞다(한문-01 문제 20개).
  if (!scene || isSceneListElement(el) || (items.length > 0 && items.every((i) => /^(?:문제|문항)\s*\d+$/.test(i.trim())))) return false;
  if (items.length < scene.min) return false;
  // 글에 번호 표지가 하나라도 있으면 번호로 세는 것이 맞다(모자라면 진짜 위반) — 번호가 **전혀 없을 때만** 항목 이름으로 쓴 글로 본다.
  return content === undefined || countScenes(content, scene.word) === 0;
}

// ── 세기 ────────────────────────────────────────────────────

const stripMarks = (s: string) => s.replace(/\[(?:\d+|F\d+)\]/g, "");

/** 본문에서 장면 번호 표지("### 장면 3", "컷 2:", "③", 표의 "| 4 |")를 찾아 서로 다른 번호의 개수를 센다. */
/** word를 주면 그 단위를 센다("문제 1"…). 안 주면 예전대로 장면·컷·칸·씬만 —
 * 단위를 늘리고 세는 쪽을 그대로 두면 0개로 세어 **거짓 보완**을 부른다. */
export function countScenes(content: string, word?: string): number {
  const unit = word && !/^(?:장면|컷|칸|씬)$/.test(word) ? word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "장면|컷|칸|씬|Scene|scene|S#|#";
  const nums = new Set<number>();
  for (const line of stripMarks(content).split("\n")) {
    const t = line.trim().replace(/^[#>*\-\s]+/, "").replace(/^\*\*/, "");
    let m = new RegExp(`^(?:${unit})\\s*(\\d{1,2})\\b`).exec(t);
    if (m) nums.add(Number(m[1]));
    // 단위 낱말 뒤의 \b는 한글과 공백 사이를 경계로 보지 않아 "1장면 내용"을 못 셌다(2026-11-19 가정-02: 6장면인데 "실제 0개" 거짓 경고).
    m = new RegExp(`^(\\d{1,2})\\s*(?:번\\s*)?(?:${unit})(?=$|[\\s:.)\\]·\\-–—])`).exec(t);
    if (m) nums.add(Number(m[1]));
    // 문제 목록은 "### 문제 1" 아래에 "1. …" "2. …"로 번호만 매겨 이어 쓰기도 한다(한문-01에서 20문제가 2개로 세어졌다).
    if (word && /^(?:문제|문항)$/.test(word)) {
      m = /^(\d{1,2})[.)]\s/.exec(t);
      if (m) nums.add(Number(m[1]));
    }
    m = /^([①-⑳])/.exec(t);
    if (m) nums.add(m[1].charCodeAt(0) - 0x2460 + 1);
    m = /^\|\s*(\d{1,2})\s*\|/.exec(line.trim());
    if (m) nums.add(Number(m[1]));
  }
  return nums.size;
}

/** 소제목·표·목록 기호·"(학생 감상 초안…)" 표시를 뺀 본문을 문장으로 센다(소수점·약어는 공백이 뒤따를 때만 문장 끝으로 본다). */
export function countSentences(content: string): number {
  const body = stripMarks(content)
    .split("\n")
    .filter((l) => !/^\s*#{1,6}\s/.test(l) && !/^\s*\|/.test(l) && !/^\s*\(학생 감상 초안/.test(l))
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
    .join("\n");
  return body
    .split(/(?<=[.。!?…])["”'’)\]]*\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => /[가-힣A-Za-z0-9]/.test(s)).length;
}

export function countParagraphs(content: string): number {
  return stripMarks(content)
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b && !/^#{1,6}\s/.test(b) && !/^\|/.test(b) && !/^\(학생 감상 초안/.test(b) && /[가-힣A-Za-z0-9]/.test(b)).length;
}

export interface FormIssue {
  req: CountReq;
  actual: number;
  problem: "below" | "above";
}

/**
 * 개수 조건을 어긴 것을 모은다. 줄 수는 손글씨 줄이라 마크다운으로 셀 수 없어 검사하지 않는다(프롬프트로만 전한다).
 * skipScene: 장면 목록 단계는 필수 항목 검사가 이미 장면 번호별로 보므로 중복 검사하지 않는다.
 */
export function checkFormRequirements(content: string, reqs: CountReq[], opts: { skipScene?: boolean } = {}): FormIssue[] {
  const issues: FormIssue[] = [];
  for (const req of reqs) {
    if (req.unit === "line") continue;
    // 칸마다 걸리는 조건을 단계 전체로 세면 "40문장인데 상한 2문장"이 되어 멀쩡한 글을 고치려 든다.
    if (req.perItem) continue;
    if (req.unit === "scene" && opts.skipScene) continue;
    const actual = req.unit === "scene" ? countScenes(content, req.word) : req.unit === "sentence" ? countSentences(content) : countParagraphs(content);
    if (req.min > 0 && actual < req.min) issues.push({ req, actual, problem: "below" });
    else if (req.max > 0 && actual > req.max) issues.push({ req, actual, problem: "above" });
  }
  return issues;
}

export function describeFormIssue(i: FormIssue): string {
  const want = describeReq(i.req);
  if (i.req.unit === "scene") return `${i.req.word}이(가) ${want}으로 구성되어야 하는데 번호가 붙은 ${i.req.word}은 ${i.actual}개뿐이다 — "### ${i.req.word} 1"부터 "### ${i.req.word} ${Math.max(i.req.min, 1)}"까지 번호가 붙은 소제목으로 빠짐없이 쓸 것`;
  const noun = i.req.unit === "sentence" ? "문장" : "문단";
  return i.problem === "above"
    ? `안내문의 조건은 ${want}인데 현재 ${i.actual}${noun}이다 — 핵심만 남기고 합쳐서 ${i.req.max}${noun} 이하로 줄일 것`
    : `안내문의 조건은 ${want}인데 현재 ${i.actual}${noun}뿐이다 — ${i.req.min}${noun} 이상이 되게 내용을 보충할 것`;
}

// 제목·이름을 적는 기입란은 안내문에 줄 수가 없어도 한 줄 칸이다 — 양식의 상식. 실측(2026-11-06, 카드뉴스): "책 제목" 칸에 네 문장짜리 소개가 들어갔다.
const TITLE_FIELD = /(?:^|\s)(?:제목|표제|이름|저자|작가)\s*[:：]?$/;

/** 제목 칸 항목 이름들 — 단계마다. LINE_LENGTH가 켜졌을 때만 쓴다. */
export function titleFieldItems(el: { required_items?: string[] }): string[] {
  return (el.required_items ?? []).map((i) => i.trim()).filter((i) => TITLE_FIELD.test(i));
}

/** 제목 칸을 한 줄로 쓰게 하는 블록. 해당 단계가 없거나 스위치가 꺼져 있으면 빈 문자열. */
export function buildTitleFieldBlock(elements: { label: string; required_items?: string[] }[]): string {
  if (!lineLengthOn()) return "";
  const lines = elements.flatMap((el) => {
    const t = titleFieldItems(el);
    return t.length ? [`- "${el.label}" 단계: ${t.map((x) => `"${x}"`).join(", ")}`] : [];
  });
  if (lines.length === 0) return "";
  return `\n【제목 칸 — 한 줄로】 아래 항목은 제목·이름을 적는 한 줄짜리 기입란이다. 설명 문장·배경·디자인 안내를 붙이지 말고, 이름 자체를 공백 포함 30자 안팎의 한 줄로만 쓸 것(출처가 필요하면 각주만 붙인다).\n${lines.join("\n")}\n`;
}

/** 생성 프롬프트에 넣을 형식 조건 블록(문장·줄·문단 조건이 있는 단계만). 없으면 빈 문자열. */
export function buildFormLimitBlock(items: { label: string; reqs: CountReq[] }[]): string {
  const lines = items
    .map(({ label, reqs }) => {
      const parts = reqs.filter((r) => r.unit !== "scene").map(describeReq);
      return parts.length ? `- "${label}" 단계: ${parts.join(", ")}` : "";
    })
    .filter(Boolean);
  if (lines.length === 0) return "";
  // 모델은 "줄"을 세지 못해 5줄 칸에 열 줄 넘게 쓴다 — 글자 수로 바꿔 줘야 지킨다. 칸마다 다르니 한 줄의 기준만 주고 곱셈은 모델이 한다.
  const lineHint =
    lineLengthOn() && items.some((i) => i.reqs.some((r) => r.unit === "line"))
      ? " 줄 수는 한 줄을 공백 포함 약 30자(25~35자)로 보고 환산해, 칸 하나가 'N줄'이면 약 N×30자를 넘지 않게 쓸 것(제목 칸과 내용 칸이 따로 있으면 칸마다 따로)."
      : "";
  return `\n【형식 조건 — 반드시 지킬 것】 시험지·안내문이 정한 조건이다. 아래 단계는 이 조건이 다른 모든 분량 지시보다 우선한다. 조건 안에서 필요한 내용만 짧게 쓰고, 줄 수 조건은 한 문장을 한 줄 안에 읽히게 짧게 써서 지킬 것.${lineHint}\n${lines.join("\n")}\n`;
}

/**
 * 장면 목록 단계의 작성 지시(장면 번호 소제목, 장면마다 짧게).
 * 장면 단계에는 글 종류 규칙(form-rules)이 하나도 붙지 않아 말투·화면 자료가 실행마다 달라졌다 —
 * 실측(2026-10-31, 같은 안내문 3회): 대사가 "~했어"(반말)·"~다"(평서문)·"~습니다"로 갈렸고,
 * 한 번은 장면 8개 중 6개가 모두 "표가 보인다"였다(안내문은 그림·그래프·표 세 가지를 허용).
 */
// 안내문이 장면 칸을 "간단히" 채우라고 했는가. 낱말만 보면 "선정 이유를 간단히 설명한다"에도 걸리므로
// ① 간단히 표시/기록이 장면 산출물(스토리보드·콘티·장면·칸)을 가리키는 문장 안에 있을 때 ② 또는 대본을 쓰지 말라고 할 때만 참이다.
// 실측(2026-10-31, 안내문 사진을 직접 읽어 만든 정답 체크리스트로 채점, 2/2 재현): 안내문에 "(스토리보드에는 간단히 표시)"와
// "대본 없이 자연스럽게 발표"가 있는데 장면 8개마다 완성된 발표 대사를 써서, 유일하게 재현되는 안내문 위반이었다.
const BRIEF_SCENE =
  /(?:스토리보드|콘티|장면|칸)[^.。\n]{0,24}(?:에는|에|은|는)[^.。\n]{0,16}간단히\s*(?:표시|기록|적|작성|쓰)|간단히\s*(?:표시|기록)[^.。\n]{0,12}(?:스토리보드|콘티|장면|칸)/;
const NO_SCRIPT =
  /(?:대본|원고|스크립트)\s*(?:은|을)?\s*(?:없이|없어야|쓰지|보지|읽지|금지)|(?:대본|원고|스크립트)\s*없는|(?:대본|원고|스크립트)(?:를|을)?\s*보지\s*않/;

export function wantsBriefScenes(texts: (string | undefined)[]): boolean {
  const joined = texts.filter(Boolean).join("\n");
  return BRIEF_SCENE.test(joined) || NO_SCRIPT.test(joined);
}

export function buildSceneBlock(items: { label: string; word: string; n: number; fields: string }[], speech = false, brief = false): string {
  if (items.length === 0) return "";
  return (
    `\n【장면 구성 — 반드시 지킬 것】\n` +
    items
      .map(({ label, word, n, fields }) => `- "${label}" 단계는 "### ${word} 1"부터 "### ${word} ${n}"까지 ${n}개를 모두 번호 소제목으로 쓴다. ${word}을 합치거나 빼지 말고, ${word}마다 ${fields || "화면과 대사"}를 짧게(각 1~2문장) 쓴다.`)
      .join("\n") +
    // 실측(2026-10-27, 실제 안내문 생성 4회 중 2회): 화면 설명에 "발표 시간 2분30초~3분을 맞추라는 안내 문구", "'청중기록지 작성' 안내 문구"처럼 과제 진행 안내가 들어갔다.
    "\n- 화면 설명에는 영상·발표 화면에 실제로 보이는 모습만 쓴다. 발표 시간·청중기록지·제출·평가 같은 과제 진행 안내를 화면 문구나 자막으로 넣지 말 것." +
    "\n- 화면 설명은 쓸 수 있는 자료 종류 안에서 내용에 맞게 고를 것 — 장면마다 같은 종류(표만·그림만)로 몰지 말 것. 수치를 견주는 장면에만 표·그래프를 쓰고 나머지는 그림으로 쓴다." +
    "\n- 화면에 제목을 넣을 수 있는 과제면 장면마다 제목을 붙이고, 제목은 명사형 낱말 한두 개로 짧게 쓴다(문장으로 쓰지 말 것)." +
    (brief
      ? // 안내문이 "스토리보드에는 간단히 표시"·"대본 없이 발표"라고 했으면 완성된 대본을 쓰는 것 자체가 안내문 위반이다.
        '\n- 안내문이 스토리보드를 간단히 표시하라고 했다. 말할 내용 칸은 완성된 발표 대본이 아니라 그 장면에서 말할 핵심을 낱말 중심으로 한 줄만 적는다(예: "실명제 뜻 + 반대 입장 밝히기"). 인사말·연결어·완성된 문장으로 된 대사를 쓰지 말 것. 꼭 말해야 하는 수치·연도는 낱말로 남기고 각주 번호를 붙인다.'
      : speech
        ? "\n- 대사는 발표자가 청중 앞에서 실제로 말할 문장 그대로 쓴다. 듣는 사람에게 하는 말이므로 높임말(~습니다/~입니다)로 쓰고, 반말이나 혼잣말로 쓰지 말 것."
        : "") +
    "\n- 대사에서 자료를 주어로 삼지 말 것(\"자료에는 ~라고 나온다\", \"출처에 따르면\"). 확인된 사실은 바로 말하고 근거는 각주 번호로만 보인다.\n"
  );
}

/** 생성 시작 시 한 번: 개수가 정해진 장면 단위를 필수 항목("장면 1…N")으로 펼친다. 화면에 보이는 분석 결과는 건드리지 않는다. */
export function applyFormRequirements<T extends { requirements: string[]; writing_guide?: string; task_elements: FormElement[] }>(info: T): T {
  const labels = info.task_elements.map((e) => e.label);
  return {
    ...info,
    // 번호 칸이 "칸마다 내용 + 들어갈 말"처럼 하위 칸으로 나뉘면 그것까지 펼친다 — 안 펼치면 한쪽(그림)이 통째로 빈다.
    task_elements: info.task_elements.map((el) => {
      const expanded = expandSceneUnits(el, requirementsForElement(el, info.requirements, info.writing_guide, labels));
      // 장면 목록 단계는 장면마다 쓸 칸을 sceneBlockInputs가 따로 전한다 — 여기서 또 펼치면 항목이 두 배가 된다(8→16).
      if (isSceneListElement(expanded)) return expanded;
      const subs = cellSubfields([...info.requirements, info.writing_guide, el.description]);
      const items = expandCells(expanded.required_items, subs);
      return items === expanded.required_items ? expanded : { ...expanded, required_items: items };
    }),
  };
}

/** 장면 목록 단계의 블록 입력 — 항목에서 단위 낱말과 개수, 단계 설명에서 장면마다 쓸 칸 이름을 읽는다. */
export function sceneBlockInputs(els: FormElement[]): { label: string; word: string; n: number; fields: string }[] {
  return els.filter(isSceneListElement).map((el) => {
    const items = el.required_items ?? [];
    const word = items[0].trim().replace(/\s*\d+$/, "");
    // expandSceneUnits가 설명 끝에 붙인 "(장면마다 …를 쓴다)"만 읽는다 — 원래 설명에도 "장면마다"가 있을 수 있다.
    const tail = `(${word}마다 `;
    const at = el.description.lastIndexOf(tail);
    const fields = at >= 0 && el.description.endsWith("를 쓴다)") ? el.description.slice(at + tail.length, -"를 쓴다)".length) : "";
    return { label: el.label, word, n: items.length, fields };
  });
}
