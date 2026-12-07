// 안내문이 표·그래프를 요구하면 글 안에 실제로 만들게 한다.
// 실측(2026-10-29, 사용자 제출 직전 결과물): "아래 그래프는 2011~2023년 노인 상대적 빈곤율 추이를 나타내며…" 라고 써 놓고
// 실제로는 "2011: 57.0% / 2023: 55.5%" 두 줄만 남았다. 신문 단계에만 "표를 직접 써라"는 지시가 있어서 다른 단계는 설명으로 대체된다.
// 특정 과제에 묶지 않는다 — 안내문(요구사항·항목·설명)이 표·그래프를 말할 때만 걸린다.
// alias import 없음 — node:test에서 바로 불러올 수 있게.

const DATA_VISUAL = /그래프|도표|차트|통계\s*표|표로|표\s*(?:를|로|에)\s*(?:만들|작성|제시|정리|나타)|막대|꺾은선|원\s*그래프/;
/** "표현·발표·대표"처럼 낱말 속 "표"에 걸리지 않게, 단독 낱말이거나 자료를 뜻할 때만 본다. */
// 조사 '는/은/도'가 빠져 있어 "그림이나 표는 필수"가 안 걸렸다(실측 2026-11-01, 통합사회2 인권 저널).
// 앞을 문장 처음·공백·구두점으로 묶어 두어 "발표는"·"대표는"의 '표'에는 걸리지 않는다.
const BARE_TABLE = /(?:^|[\s(·,])표(?:[\s)]|$|를|로|에|와|과|의|는|은|도)/;

// 쓸 수 있는 자료 종류 제한(아래 visualPolicy와 needsDataTable이 같은 기준을 쓴다).
const VISUAL_NOUNS = ["그림", "그래프", "표", "사진", "영상", "동영상", "삽화", "도표", "차트", "이미지", "인포그래픽", "만화"];
/** "A·B만 (사용할 수) 있다 / 가능하다"처럼 종류를 한정한 문장, 또는 "사진은 사용할 수 없다"처럼 금지한 문장. */
const ONLY_SENTENCE = /만\s*(?:사용|활용|가능|허용|쓸)/;
const BAN_SENTENCE =
  // "쓸 수 없다"·"넣을 수 없다"가 빠져 있었다 — "사진은 쓸 수 없다" 한 문장만 있으면 금지를 아예 못 읽었다
  // (실측 2026-11-03). 선생님들이 가장 흔히 쓰는 표현 중 하나다.
  /(?:사용할|활용할|사용|활용|쓸|넣을|붙일|실을|첨부할)\s*수\s*(?:없|불가)|(?:사용|활용)\s*(?:불가|금지|안\s*됨|안\s*된다)|금지|(?:쓰지|붙이지|넣지|싣지|올리지|첨부하지)\s*(?:말|않|마)/;

import { isActionLogLabel } from "./own-activity.ts";

export interface VisualElement {
  label: string;
  description: string;
  required_items?: string[];
}

/** 단계 이름이 긴 실제 안내문("경제 문제 분석 및 소견 평가지")은 요구사항에 통째로 나오지 않는다 — 이름의 낱말이 겹치면 그 단계를 말한 것으로 본다. */
const GENERIC_LABEL_WORD = /^(?:작성|제출|활동|내용|자료|단계|과제|결과|글|및|또는)$/;
// 형제 단계 이름 여럿에 공통으로 든 낱말("STEP"·"차시"·"단계")은 어느 단계를 가리키는지 알려 주지 못한다.
// 2026-11-30 실제 사용자 과학 보고서: 단계 이름이 전부 "STEP 1…STEP 4"라 "STEP 2는 … 표 또는 이미지로 증빙한다" 한 문장이 네 단계 전부에 "수치를 표로 써 넣어라"를 붙였고,
// 탐구 질문·가설 단계에까지 무관한 수치 표("17년·485일")가 들어갔다. TABLE_LABEL_WORDS=legacy로 끈다.
function labelMentioned(label: string, line: string, siblings: VisualElement[] = []): boolean {
  const text = line.replace(/\s/g, "");
  const whole = label.replace(/\s/g, "");
  if (whole.length >= 2 && text.includes(whole)) return true;
  const shared = (w: string) => process.env.TABLE_LABEL_WORDS !== "legacy" && siblings.filter((s) => s.label.includes(w)).length >= 2;
  return label
    .split(/[\s·/,()]+/)
    .filter((w) => w.length >= 2 && !GENERIC_LABEL_WORD.test(w) && !shared(w))
    .some((w) => text.includes(w));
}

/** 문장을 자른다(자료 종류 제한 문장을 한 문장씩 가려내려고). */
const splitSentences = (text: string) => (text ?? "").split(/(?<=[.。!?])\s+|\n+|(?=\s*(?:※|■))/);

/**
 * "그림·그래프·표만 가능하다", "사진은 쓸 수 없다"처럼 **쓸 수 있는 자료 종류를 한정·금지한 문장**인가.
 * 실측(2026-10-31, 국어 매체 활용 주제발표): 안내문의 "그림, 그래프, 표만 가능하며"를 needsDataTable이
 * "이 단계는 표를 만들어라"로 읽어, 표를 요구한 적 없는 개요·스토리보드에 억지 표가 들어갔다.
 * 같은 문장을 visualPolicy는 허용 목록으로 읽는다 — 한 문장을 두 규칙이 반대로 읽으면 안 된다.
 */
function isVisualPolicySentence(sentence: string): boolean {
  if (!VISUAL_NOUNS.some((n) => sentence.includes(n))) return false;
  return ONLY_SENTENCE.test(sentence) || BAN_SENTENCE.test(sentence);
}

/** 자료 종류 제한 문장을 뺀 나머지에서만 표·그래프 요구를 찾는다. */
function wantsTable(text: string): boolean {
  return splitSentences(text).some((s) => !isVisualPolicySentence(s) && (DATA_VISUAL.test(s) || BARE_TABLE.test(s)));
}

/**
 * 이 단계가 글 안에 표·그래프를 직접 만들어야 하는가.
 * soleStep(이번에 만드는 단계가 하나뿐)이면 안내문의 조건이 모두 그 단계의 것이다.
 */
/**
 * 이 문장이 **어느 단계 이야기인가**를 가린다.
 *
 * 왜(2026-11-11 실측, 수학 수리논술 출제): 작성 기준 한 문단이 네 단계를 차례로 설명하는데
 * labelMentioned가 낱말 하나만 겹쳐도 참이라 **네 단계 전부**에 "표를 만들라"가 붙었다
 * ("문항 설계 및 출제 계획", "단계별 모범 답안"까지 — 그 칸들은 표가 아니다).
 * 지시가 네 갈래로 흩어져 정작 표여야 하는 "분석적 채점 기준표"는 표 줄 0개인 산문으로 나왔다.
 *
 * 주인을 가리는 신호는 둘이다: 이름을 **통째로** 부르거나, 그 단계의 **필수 항목 두 개 이상**을
 * 나열한다("4단계 표 칸: 문항 번호 / 평가 요소 / 세부 채점 기준 및 조건 / 배점").
 * 주인이 가려지지 않는 문장("그림이나 표는 필수")은 예전처럼 느슨하게 본다 — 과제 전체에 걸린 조건이다.
 */
function sentenceOwners(sentence: string, siblings: VisualElement[]): VisualElement[] {
  const strip = (t: string) => t.replace(/\s/g, "");
  const flat = strip(sentence);
  return siblings.filter((sib) => {
    if (strip(sib.label).length >= 3 && flat.includes(strip(sib.label))) return true;
    const items = (sib.required_items ?? []).filter((i) => strip(i).length >= 3);
    return items.filter((i) => flat.includes(strip(i))).length >= 2;
  });
}

export function needsDataTable(
  el: VisualElement,
  requirements: string[] = [],
  guide?: string,
  soleStep = false,
  siblings: VisualElement[] = []
): boolean {
  // 행동기록·활동일지는 양식 표(날짜·활동·느낀 점)라 수치 표가 아니다 — 수치 표 지시(| 연도 | 값 |)가 붙으면 행동기록에 엉뚱한 연도 표가 끼고
  // "표를 안 만들었다" 보완이 돈다(2026-11-19 정보-02). 양식 표 자체는 table-form이 맡는다. 채점 기준표 등 다른 양식 표는 예전대로 둔다.
  if (isActionLogLabel(el.label)) return false;
  if (wantsTable([el.label, el.description, (el.required_items ?? []).join(" ")].join(" "))) return true;
  const sentences = [...requirements, guide ?? ""].flatMap((line) => (line ? splitSentences(line) : []));
  return sentences.some((sentence) => {
    if (!wantsTable(sentence)) return false;
    const owners = sentenceOwners(sentence, siblings);
    if (owners.length > 0) return owners.some((o) => o.label === el.label);
    return soleStep || labelMentioned(el.label, sentence, siblings);
  });
}

/** 생성 프롬프트에 넣을 지시. 해당 단계가 없으면 빈 문자열. */
export function dataTableInstruction(labels: string[]): string {
  if (labels.length === 0) return "";
  return (
    `\n【표·그래프 — 반드시 지킬 것】 ${labels.map((l) => `"${l}"`).join(", ")} 단계는 안내문이 말한 표·그래프 자료를 마크다운 표로 직접 써 넣을 것:\n` +
    `| 구분 | 내용 |\n| --- | --- |\n처럼 머리줄과 구분줄을 갖춘 표로 쓰되 열 이름은 안내문과 내용에 맞게 정한다. 수치와 연도는 조사로 확인된 것만 넣고, 수치가 없는 연표 줄에 값을 지어 넣지 않는다. 학생이 직접 내려받거나 재서 채울 값(날짜별·지역별 일별 자료, 직접 측정한 값)은 열·행(날짜·지역·변인)만 틀로 만들고 값 칸을 [직접 작성: 무엇]으로 둔다 — 그 자리를 관련 없는 수치로 채우지 말 것.\n` +
    `"아래 그래프는 ~를 나타낸다", "그래프 삽입"처럼 설명이나 자리 표시로 대신하지 말 것. 그림으로 그려야 하는 그래프는 이 표를 보고 학생이 직접 그린다.\n`
  );
}

/**
 * 글에 실제 표가 있는가 — 머리줄·구분줄·숫자가 든 줄을 갖춘 마크다운 표.
 * 학생이 직접 재서 채울 값 칸은 "[직접 작성: 색]"처럼 **숫자 없는 빈칸**으로 두라고 정했는데(2026-11-30), 이 검사가 숫자를 요구해
 * 올바른 실험 결과표(과학-09)를 "표를 글에 만들지 않음"·"표 양식 칸이 표가 아님"으로 오판했다 — 오판된 단계는 보완이 돌아 호출이 5→7~9건으로 늘고, 보완 지시가 요약의 12열을 다시 못 박았다(2026-12-02).
 * 빈칸 표시가 든 줄도 표 내용으로 센다. TABLE_BLANK_OK=off로 되돌린다.
 */
/** 양식이 표인 칸은 글만 있는 표도 표다(anyText) — 수치를 요구하는 것은 "수치 표를 만들라"는 조건뿐이다. */
export function hasDataTable(content: string, anyText = false): boolean {
  const filled = anyText ? /[^|\s:-]/ : process.env.TABLE_BLANK_OK === "off" ? /\d/ : /\d|\[직접 작성/;
  const lines = content.split("\n").map((l) => l.trim());
  for (let i = 0; i + 2 < lines.length + 1; i++) {
    if (!/^\|.*\|$/.test(lines[i] ?? "")) continue;
    if (!/^\|[\s:|-]+\|$/.test(lines[i + 1] ?? "")) continue;
    const body = lines.slice(i + 2).findIndex((l) => !/^\|.*\|$/.test(l));
    const rows = (body < 0 ? lines.length - (i + 2) : body);
    if (rows >= 1 && lines.slice(i + 2, i + 2 + rows).some((l) => filled.test(l))) return true;
  }
  return false;
}

// ── 쓸 수 있는 자료 종류 제한 ────────────────────────────────────
// 실측(2026-10-29~30, 저장된 생성 26회 중 9회): 안내문이 "시각 자료는 그림·그래프·표만"이라고 못 박았는데도
// 스토리보드 화면 설명에 "헌법재판소 건물 사진", "발표자가 손을 든 사진"이 들어갔다. 제한은 프롬프트로 이미 전달되는데도 어긴다.

export interface VisualPolicy {
  /** 쓸 수 있는 자료 종류(비어 있으면 제한 없음) */
  allowed: string[];
  /** 쓰면 안 되는 자료 종류 */
  banned: string[];
}

export function visualPolicy(texts: string[]): VisualPolicy {
  const allowed = new Set<string>();
  const banned = new Set<string>();
  // 금지와 허용이 **한 문장 안에** 같이 오는 일이 흔하다: "사진은 쓸 수 없고 직접 그린 그림만 가능하다."
  // 문장째로 보면 "만 가능"이 먼저 걸려 사진까지 허용으로 들어갔다(실측 2026-11-03, 지어낸 포스터 안내문).
  // 학생에게 안내문이 금지한 자료를 쓰라고 하는 것이라 해가 크다 — 절 단위로 보고, 못 박은 금지가 이긴다.
  const explicitBan = new Set<string>();
  for (const raw of texts) {
    for (const s of (raw ?? "").split(/(?<=[.。!?])\s+|\n+/)) {
      // 괄호도 절 경계다 — "그림이나 표를 반드시 넣는다(사진 출력 금지, …)"에서 금지는 괄호 안 '사진'뿐인데 괄호를 안 가르면 앞의 그림·표까지 금지로 읽어
      // 프롬프트가 "그림·표·사진은 쓸 수 없다"면서 표는 필수라고 말했다(2026-11-19 prompt-audit, 인권 저널).
      for (const clause of s.split(/,\s*|[()]|(?<=[가-힣])고\s+/)) {
        const nouns = VISUAL_NOUNS.filter((n) => clause.includes(n));
        if (nouns.length === 0) continue;
        if (BAN_SENTENCE.test(clause)) {
          for (const n of nouns) {
            banned.add(n);
            explicitBan.add(n);
          }
        } else if (ONLY_SENTENCE.test(clause)) {
          for (const n of nouns) allowed.add(n);
        }
      }
    }
  }
  // "그림·그래프·표만"이면 나머지는 자동으로 금지다.
  if (allowed.size > 0) for (const n of VISUAL_NOUNS) if (!allowed.has(n)) banned.add(n);
  for (const n of [...allowed]) {
    if (explicitBan.has(n)) allowed.delete(n); // 안내문이 못 박아 금지한 것은 허용으로 되돌리지 않는다
    else banned.delete(n);
  }
  return { allowed: [...allowed], banned: [...banned] };
}

/** 프롬프트에 넣을 한 줄. 제한이 없으면 빈 문자열. */
export function visualPolicyInstruction(policy: VisualPolicy, labels: string[]): string {
  if (policy.allowed.length === 0 && policy.banned.length === 0) return "";
  const who = labels.length ? `${labels.map((l) => `"${l}"`).join(", ")} 단계의 ` : "";
  return (
    `\n【쓸 수 있는 자료 종류 — 반드시 지킬 것】 ${who}화면·지면에 넣을 수 있는 자료는 ` +
    `${policy.allowed.length ? policy.allowed.join("·") + "뿐이다" : "안내문이 허용한 것뿐이다"}. ` +
    `${policy.banned.length ? policy.banned.join("·") + "은(는) 쓸 수 없다 — " : ""}` +
    `"건물 사진", "발표자 사진", "영상 클립"처럼 금지된 자료를 화면 설명·시각 자료 항목에 적지 말 것. ` +
    `같은 내용을 허용된 자료(${policy.allowed.join("·") || "그림·그래프·표"})로 바꿔 쓸 것.\n`
  );
}

/** 글에서 금지된 자료를 언급한 줄. */
export function findBannedVisuals(content: string, policy: VisualPolicy): string[] {
  if (policy.banned.length === 0) return [];
  const re = new RegExp(policy.banned.join("|"));
  return content
    .split("\n")
    .filter((l) => !/^\s*#/.test(l) && re.test(l))
    // "사진을 쓰지 않는다", "사진 대신 도표로"처럼 안 쓴다고 밝힌 줄은 위반이 아니다.
    .filter((l) => !/대신|쓰지\s*(?:말|않)|제외|금지/.test(l))
    .map((l) => l.trim());
}

export function bannedVisualRepairText(label: string, lines: string[], policy: VisualPolicy): string {
  return (
    `"${label}" 단계가 안내문이 허용하지 않은 자료를 썼다(${policy.banned.join("·")}): ` +
    `${lines.slice(0, 2).map((l) => `"${l.slice(0, 50)}…"`).join(" / ")}. ` +
    `그 자리를 허용된 자료(${policy.allowed.join("·") || "그림·그래프·표"})로 바꿔 쓸 것 — 예를 들어 "건물 사진" 대신 ` +
    `"연도별 수치를 담은 표"나 "제도 흐름을 그린 그림"처럼. 다른 문장과 사실·각주는 그대로 둘 것.`
  );
}

export function dataTableRepairText(label: string): string {
  return (
    `"${label}" 단계가 안내문이 요구한 표·그래프를 글 안에 만들지 않고 설명으로 대신했다. ` +
    `이미 쓴 수치(연도·값·각주 번호)를 그대로 써서 마크다운 표(머리줄 + "| --- |" 구분줄 + 값 줄)로 바꿔 넣을 것. ` +
    `새 수치를 만들지 말고, 표에 넣을 값이 글에 없으면 글에 있는 값만으로 표를 만들 것.`
  );
}
