// 안내문 양식이 **표**인 칸을 표로 쓰게 한다.
//
// 왜(2026-11-11 측정, 사회 "경제적 유인" 1번 + 수학 "분석적 채점 기준표"): 우리는 안내문의 양식을
// **한 종류(소제목 목록)로만** 다뤘다. `required_items`에 칸 이름이 들어오면 그것을 전부 "소제목"으로 읽고
// 분량도 "항목당 대여섯 문장"으로 준다. 그래서 양식이 표인 칸이 오면:
//   - 사회 "사례 분석표"(사례 2줄 × 열 4개)가 **소제목 10개 × 대여섯 문장**의 산문 3,000자가 됐고,
//   - 수학 "분석적 채점 기준표"(안내문이 열 이름까지 적어 준다)가 **표 줄 0개**인 1,104자 산문이 됐다.
// 학생은 종이 양식의 표를 채워야 하는데 산문 덩어리를 받는다 — 그 칸 점수를 통째로 잃는다.
// 표 양식은 흔하다(비교표·분석표·관찰 기록표·채점 기준표). 안내문마다 규칙을 더하지 않으려면
// "열(column)과 소제목(section)은 다르다"를 코드가 알아야 한다.
//
// alias import 없음 — node:test에서 바로 불러올 수 있게.

export interface TableElement {
  label: string;
  description?: string;
  required_items?: string[];
}

/** "발표·대표·목표"처럼 낱말 끝의 '표'가 표가 아닌 것들. */
const NOT_TABLE = /(발표|대표|목표|투표|지표|좌표|상표|우표|명함표?|시간표)$/;

/** 단계 이름 자체가 표인가 — "사례 분석표", "분석적 채점 기준표", "비교표". */
export function labelIsTable(label: string): boolean {
  const l = (label ?? "").replace(/\s/g, "").replace(/[)\]】>]+$/, "");
  if (!/표$/.test(l) || l.length < 3) return false;
  return !NOT_TABLE.test(l);
}

/** 안내문이 "표 칸"·"표로 정리"·"표 형태로"라고 말했는가. 낱말 속 '표'(이름표 칸·발표 형식)에 걸리지 않게 앞을 묶는다. */
const TABLE_WORD = /(?:^|[\s(·,:：'"‘“])표\s*(?:칸|형태|형식|양식)|(?:^|[\s(·,:：'"‘“])표\s*(?:로|에|안에)\s*(?:정리|작성|기록|채[우워]|만들|나타|제시|적어|옮겨)/;

const GENERIC_WORD = /^(?:작성|제출|활동|내용|자료|단계|과제|결과|글|및|또는|양식|칸)$/;
function mentionsLabel(label: string, text: string): boolean {
  const flat = text.replace(/\s/g, "");
  const whole = label.replace(/\s/g, "");
  if (whole.length >= 2 && flat.includes(whole)) return true;
  const words = label.split(/[\s·/,()]+/).filter((w) => w.length >= 2 && !GENERIC_WORD.test(w));
  return words.length > 0 && words.every((w) => flat.includes(w));
}

const splitSentences = (text: string) => (text ?? "").split(/(?<=[.。!?])\s+|\n+/);

/** 이 단계의 양식이 표인가. 단계 이름 + 그 단계를 가리키는 작성 기준 문장만 본다. */
export function isTableForm(el: TableElement, guide?: string): boolean {
  if (labelIsTable(el.label)) return true;
  if (TABLE_WORD.test(`${el.label} ${el.description ?? ""}`) && !isCompositeSheet(el, guide)) return true;
  // 행동기록·활동일지는 날짜 칸이 있는 기록표다 — 분석이 "표 형태" 단서를 흘린 실행(2026-11-19 히든 피겨스)에서 칸 이름이 소제목 넷이 되어 표가 사라졌다.
  if (/(?:행동|활동)\s*(?:기록|일지)|행동일지/.test(el.label) && (el.required_items ?? []).some((i) => /^날짜|^일시/.test(i.trim()))) return true;
  // 필수 항목의 첫 칸이 표 머리 낱말("구분"·"항목"·"단계"·"모의 상황")이고 설명이 표를 말하면, 항목은 소제목이 아니라 **열 이름**이다.
  // 왜(2026-12-03, 새 안내문 체육): 활동지 표 셋의 열 이름이 "### 단계" "### 안전 수칙" 소제목과 표로 두 번 나왔다.
  const first = (el.required_items ?? [])[0]?.trim() ?? "";
  if ((el.required_items ?? []).length >= 2 && HEAD_CELL.test(first) && /(?:^|[\s(·,])표(?:의|를|로|에|와|는|[\s,.)]|$)/.test(el.description ?? "")) return true;
  return splitSentences(guide ?? "").some((s) => TABLE_WORD.test(s) && mentionsLabel(el.label, s) && !isInnerGroupLine(s, el));
}
/**
 * 표 둘 이상 + 서술 칸이 한 단계에 든 **활동지**인가 — 필수 항목에 "…표"로 끝나는 이름이 둘 이상이거나, 작성 기준의 "표 칸" 줄이 모두 단계 안의 다른 이름 표일 때.
 * 설명의 "결과를 표에 기록하고…"는 그 표 하나를 말한 것이지 단계 전체가 표라는 뜻이 아니다(2026-12-07 과학-07, 분석 6회 중 3회: 열 11~13개짜리 표 하나로 합쳐짐). TABLE_INNER=off로 끈다.
 */
function isCompositeSheet(el: TableElement, guide?: string): boolean {
  if (process.env.TABLE_INNER === "off") return false;
  if ((el.required_items ?? []).filter((i) => labelIsTable(i.trim())).length >= 2) return true;
  return splitSentences(guide ?? "").some((s) => GROUP_MARK_TEST.test(s) && isInnerGroupLine(s, el));
}
const GROUP_MARK_TEST = /표\s*칸\s*[:：]/;
/**
 * "표 칸: <단계> — <표 이름>: 열 …"은 그 **단계 안의** 표 한 개다(분석 프롬프트의 약속·foldTableColumnItems가 같은 꼴로 적는다). 표 이름이 단계 이름과 다르면 단계 전체를 표로 보지 않는다.
 * 왜(2026-12-07 과학-07, 같은 사진 분석 4회 중 3회): 단계가 표 둘 + 서술 칸 + 자기 평가인데 위 줄이 단계 이름을 말한다는 이유로 단계 전체가 표가 되어 열 11~13개짜리 표 하나로 합쳐졌다. TABLE_INNER=off로 끈다.
 */
function isInnerGroupLine(s: string, el: TableElement): boolean {
  const label = el.label;
  const items = (el.required_items ?? []).map((i) => i.trim()).filter(Boolean);
  if (process.env.TABLE_INNER === "off") return false;
  const groups = tableGroups(s);
  const flat = (t: string) => t.replace(/\s/g, "");
  // 필수 항목이 그 표의 열이면(80% 이상) 단계가 곧 그 표다 — 체육 활동지 "단계 / 안전 수칙 / 구체 행동 예시".
  const isColumns = (g: TableGroup) => items.length >= 2 && items.filter((i) => g.columns.includes(i)).length >= items.length * 0.8;
  return groups.length > 0 && !groups.some((g) => isColumns(g) || flat(g.name).length >= 3 && (flat(label).includes(flat(g.name)) || flat(g.name).includes(flat(label))));
}
/** 항목 중 표 이름(작성 기준의 "표 칸" 줄에 있는 이름)이 있고 그 표의 열이 번호뿐이면, 그 항목들은 열이 아니라 줄 이름이다. */
function namedGroup(el: TableElement, guide?: string): { group: TableGroup; rows: string[] } | null {
  if (process.env.TABLE_INNER === "off") return null;
  const items = (el.required_items ?? []).map((s) => s.trim()).filter(Boolean);
  for (const g of tableGroups(guide)) {
    const nums = g.columns.slice(1).filter((c) => /^\d{1,2}$/.test(c));
    if (nums.length < 2 || !items.includes(g.name)) continue;
    return { group: g, rows: g.rows?.length ? g.rows : items.filter((i) => i !== g.name) };
  }
  return null;
}
const HEAD_CELL = /^(?:구분|항목|단계|모의\s*상황)$/;

/**
 * 분석이 표를 **1차원으로 펼친** 경우를 되접는다: "사례1-해결해야 할 행동", "사례1-예상되는 변화",
 * "사례2-해결해야 할 행동" … 처럼 `<줄>-<열>` 꼴로 들어온다(실측 2026-11-11 사회: 항목 10개).
 * 되접지 않으면 **열이 10개인 표**가 나온다 — 안내문 양식은 열 5개 × 줄 2개다.
 */
function foldFlattened(items: string[]): { rows: string[]; columns: string[] } | null {
  const parts = items.map((raw) => {
    const m = /^([가-힣A-Za-z]{1,6}\s*[0-9①-⑩])\s*[-–—:：.)]\s*(.+)$/.exec(raw.trim());
    return m ? { row: m[1].replace(/\s/g, ""), col: m[2].trim() } : null;
  });
  if (parts.some((p) => !p)) return null;
  const rows = [...new Set(parts.map((p) => p!.row))];
  const columns = [...new Set(parts.map((p) => p!.col))];
  if (rows.length < 2 || columns.length < 2) return null;
  return { rows, columns };
}

/** 마지막 줄로 들어가는 합계 칸(열이 아니다). */
const TOTAL_ROW = /^(?:합계|총점|총\s*계|계)$/;

/**
 * 작성 기준이 **열 이름을 직접 밝힌** 교차표("A·B·C 열에 지시약별 색, 액성, pH를 표로 기록") — 이때 required_items(BTB·페놀프탈레인·액성…)는 열이 아니라 **줄 이름**이다.
 * 왜(2026-12-01 과학-09): 분석은 안내문대로 "A·B·C 열"이라고 맞게 적었는데 표 모양은 항상 항목=열이라 가로세로가 뒤집혀 나왔다. 사진을 함께 줘도, "방향은 사진을 따르라"는 한 줄을 더해도
 * 2/2 그대로였다(프롬프트의 "아래 열을 머리줄로" 블록이 이긴다) — 원인은 모델이 아니라 이 블록의 열 이름이다. 항목은 방향 없는 1차원 목록이라 코드가 방향을 알 수 없고, 안내문이 말해 준 것만 읽는다.
 * 열 이름이 항목과 겹치면(같은 축) 읽지 않는다. 그런 문장이 없으면 아무것도 바뀌지 않는다. TABLE_AXIS=legacy로 끈다.
 */
const NAMED_COLUMNS = /((?:[A-Za-z0-9가-힣]{1,8})(?:\s*[·,/]\s*[A-Za-z0-9가-힣]{1,8}){1,7})(?:\s+|(?<=[A-Za-z0-9]))열(?:에|로|은|이)/;
function labelWords(label: string): string[] {
  return label.split(/[\s·/,()]+/).filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC_WORD.test(w));
}
function namedColumns(el: TableElement, guide?: string): string[] | null {
  if (process.env.TABLE_AXIS === "legacy") return null;
  const items = (el.required_items ?? []).map((s) => s.trim()).filter(Boolean);
  if (items.length < 2) return null;
  const words = labelWords(el.label);
  if (words.length === 0) return null;
  for (const s of splitSentences(guide ?? "")) {
    const flat = s.replace(/\s/g, "");
    if (!words.some((w) => flat.includes(w))) continue;
    const m = NAMED_COLUMNS.exec(s);
    if (!m) continue;
    const names = m[1].split(/\s*[·,/]\s*/).map((t) => t.trim()).filter(Boolean);
    if (names.length < 2 || names.some((n) => items.includes(n))) continue;
    return names;
  }
  return null;
}
/** 교차표의 왼쪽 첫 열(줄 이름이 놓이는 칸)의 머리글. */
const AXIS_HEAD = "구분";
/** 줄 이름만 놓이는 열의 개수(교차표면 1) — 글이 들어가는 칸을 셀 때 뺀다. */
export function axisColumnCount(el: TableElement, guide?: string): number {
  return namedColumns(el, guide) ? 1 : 0;
}

/**
 * 표의 **열 이름**. 분석이 뽑은 칸 이름이 1순위다(안내문에 인쇄된 그대로 들어온다).
 * 없으면 작성 기준의 `‘A / B / C’` 꼴 목록에서 읽는다.
 */
export function tableColumns(el: TableElement, guide?: string): string[] {
  const items = (el.required_items ?? []).map((s) => s.trim()).filter(Boolean);
  const inner = namedGroup(el, guide);
  if (inner) return inner.group.columns;
  const named = namedColumns(el, guide);
  if (named) return [AXIS_HEAD, ...named];
  const folded = foldFlattened(items);
  if (folded) return folded.columns;
  const cols = items.filter((i) => !TOTAL_ROW.test(i.replace(/\s/g, "")));
  if (cols.length >= 2) return cols;
  // 항목이 비었는데 작성 기준에 "표 칸: <표 이름> — 열 A / B / C"가 있으면 그 열(분석이 열을 항목 대신 이 문장에 적은 경우, 2026-11-29 정보-02 8회 중 3회).
  const grp = tableGroups(guide).find((g) => mentionsLabel(el.label, g.name) || mentionsLabel(g.name, el.label));
  if (grp) return grp.columns;
  for (const s of splitSentences(guide ?? "")) {
    if (!mentionsLabel(el.label, s)) continue;
    const quoted = s.match(/[‘'"“]([^’'"”]{2,60})[’'"”]/g) ?? [];
    for (const q of quoted) {
      const inner = q.slice(1, -1);
      if (!inner.includes("/")) continue;
      const parts = inner.split("/").map((p) => p.trim()).filter((p) => p.length >= 2);
      if (parts.length >= 2) return parts.filter((p) => !TOTAL_ROW.test(p.replace(/\s/g, "")));
    }
  }
  return cols;
}

/** 합계 줄을 요구하는가. */
export function wantsTotalRow(el: TableElement, guide?: string): boolean {
  if ((el.required_items ?? []).some((i) => TOTAL_ROW.test(i.replace(/\s/g, "")))) return true;
  return splitSentences(guide ?? "").some((s) => mentionsLabel(el.label, s) && /마지막에\s*[‘'"“]?(?:합계|총점)/.test(s));
}

/**
 * 표의 **줄 이름**. "사례1·사례2 각각 … 칸으로 구성"처럼 안내문이 줄을 못 박은 경우만 읽는다.
 * (못 박지 않았으면 몇 줄인지는 글쓰기가 소재에 맞춰 정한다.)
 */
export function tableRowLabels(el: TableElement, guide?: string, requirements: string[] = []): string[] {
  const inner = namedGroup(el, guide);
  if (inner) return inner.rows;
  // 단계가 곧 그 표인데 "표 칸" 줄이 줄 이름까지 적었으면 그 줄을 쓴다(분석이 구조로 낸 표).
  const own = tableGroups(guide).find((g) => g.rows?.length && g.name.replace(/\s|표$/g, "") === el.label.replace(/\s|표$/g, ""));
  if (own) return own.rows!;
  if (namedColumns(el, guide)) return (el.required_items ?? []).map((s) => s.trim()).filter((s) => s && !TOTAL_ROW.test(s.replace(/\s/g, "")));
  const folded = foldFlattened((el.required_items ?? []).map((s) => s.trim()).filter(Boolean));
  if (folded) return folded.rows;
  for (const s of [...splitSentences(guide ?? ""), ...requirements]) {
    if (guide && !requirements.includes(s) && !mentionsLabel(el.label, s)) continue;
    const m = s.match(/([가-힣A-Za-z]{1,6}\s*[①-⑩\d])\s*[·,]\s*([가-힣A-Za-z]{1,6}\s*[①-⑩\d])\s*(?:각각|모두|둘\s*다)/);
    if (m) return [m[1].replace(/\s/g, ""), m[2].replace(/\s/g, "")];
  }
  return [];
}

export interface TableSpec {
  label: string;
  columns: string[];
  rows: string[];
  total: boolean;
}

export function tableSpecs(elements: TableElement[], guide?: string, requirements: string[] = []): TableSpec[] {
  return elements
    .filter((el) => isTableForm(el, guide))
    .map((el) => ({
      label: el.label,
      columns: tableColumns(el, guide),
      rows: tableRowLabels(el, guide, requirements),
      total: wantsTotalRow(el, guide),
    }))
    .filter((t) => t.columns.length >= 2);
}

/** 표 한 칸에 들어갈 글자 수(한두 문장). 분량 역할 `table`이 이 값을 쓴다. */
export const PER_CELL_MIN = 55;
export const PER_CELL_MAX = 150;
/** 안내문이 줄 수를 안 밝혔을 때 가정하는 줄 수. */
export const DEFAULT_ROWS = 3;

export function tableCellCount(spec: TableSpec): number {
  const rows = spec.rows.length >= 1 ? spec.rows.length : DEFAULT_ROWS;
  return Math.max(2, spec.columns.length) * rows;
}

/** 생성 프롬프트에 넣을 지시. 표 칸이 없으면 빈 문자열. */
export function tableFormBlock(specs: TableSpec[], fromPhoto = false): string {
  if (specs.length === 0) return "";
  // 안내문 사진이 함께 가면(VISUAL_PHOTO) 열 이름은 요약이 만든 것이라 사진과 다를 수 있다 — 사진을 이기게 한다.
  // 왜(2026-12-02 과학-09 실험2): 안내문 표는 열 1ml~8ml·줄 색/액성인데 요약이 납작한 항목 12개로 줘서 12열 표가 나왔고, 사진을 줘도 "아래 열을 머리줄로" 문장이 이겼다(문장을 더해도 2/2 그대로였다).
  const lead = (label: string) =>
    fromPhoto
      ? `"${label}" 칸은 안내문 양식이 **표**다. 표의 열·줄은 **첨부 사진의 표 그대로**(가로 머리줄과 왼쪽 줄 이름의 방향까지) 쓸 것. 아래는 요약에서 읽은 이름이라 사진과 다르면 사진이 맞다. 마크다운 표 **한 개**로만 쓸 것:\n`
      : `"${label}" 칸은 안내문 양식이 **표**다. 아래 열을 머리줄로 하는 마크다운 표 **한 개**로만 쓸 것:\n`;
  const body = specs
    .map((t) => {
      const head = `| ${t.columns.join(" | ")} |`;
      const sep = `| ${t.columns.map(() => "---").join(" | ")} |`;
      // 줄 이름을 모르면 가짜 줄 이름을 보여 주지 않는다 — "(줄 1)(줄 2)" 틀 때문에 나란한 칸 3개짜리 양식(사회-01)이 두 줄에 뒤섞여 나왔다.
      const rows = t.rows.length
        ? t.rows.map((r) => `| ${t.columns.map((_, i) => (i === 0 ? r : "…")).join(" | ")} |`).join("\n")
        : `| ${t.columns.map(() => "…").join(" | ")} |\n(줄 수는 양식대로 — 칸마다 내용을 한 번씩 적는 양식이면 한 줄)`;
      // 사진이 붙으면 완성된 머리줄 틀을 보여 주지 않는다 — 모델이 그 틀(12열)을 그대로 복사했다. 요약에서 읽은 이름만 참고로 알린다.
      const frame = fromPhoto ? `(요약에서 읽은 이름, 참고용: ${[...t.columns, ...t.rows].join(" / ")})\n` : `${head}\n${sep}\n${rows}\n`;
      return (
        lead(t.label) +
        frame +
        (t.rows.length ? `줄은 ${t.rows.join("·")}로 하고, ` : "") +
        (t.total ? `마지막 줄에 "합계"를 넣고, ` : "") +
        `한 칸에는 한두 문장만 적는다.`
      );
    })
    .join("\n\n");
  return `\n【표 양식 칸 — 반드시 지킬 것】\n${body}\n열 이름을 "### 소제목"으로 만들어 문단으로 풀어 쓰지 말 것. 조사로 확인한 사실을 쓴 칸에는 각주 번호를 칸 안에 그대로 붙인다. 표 바깥에 같은 내용을 다시 산문으로 적지 말 것. 학생은 이 표를 종이 양식에 그대로 옮겨 적는다.\n`;
}

/**
 * 한 단계(활동지) **안의** 표 — 줄글 칸과 표가 섞인 양식. 분석이 writing_guide에 "표 칸: <단계> — <표 이름>: 열 A / B / C"로 적고 표 이름만 필수 항목에 둔다.
 * 왜(2026-11-29 경기도교육청 공개 수행평가 활동지 2종): 활동지의 "자료 정리표(번호·자료 제목·자료 유형·핵심 요약)"가 열 이름 소제목들의 산문으로 나왔다
 * ("자료 번호"가 소제목이 되고 3~5문장 요약 칸이 사라짐). 단계 전체가 표일 때만 읽던 table-form이 섞인 단계를 못 봤다. TABLE_GROUP=off로 끈다.
 */
export interface TableGroup {
  name: string;
  columns: string[];
  /** 왼쪽 첫 열에 놓이는 줄 이름 — 분석이 "열 …; 행은 A / B"로 적은 교차표(과학-07 실험 결과표)만. */
  rows?: string[];
}

const GROUP_MARK = /표\s*칸\s*[:：]/g;

export function tableGroups(guide?: string): TableGroup[] {
  if (process.env.TABLE_GROUP === "off" || !guide) return [];
  const out: TableGroup[] = [];
  const marks = [...guide.matchAll(GROUP_MARK)];
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = marks[i + 1]?.index ?? guide.length;
    // 문장 끝(마침표 뒤 공백)에서 끊는다. "(기사/영상/문헌/통계 등)"처럼 괄호 안의 점·슬래시는 열을 가르지 않는다.
    const seg = guide.slice(start, end).split(/(?<=[.。])\s|\n/)[0].replace(/[.。]\s*$/, "").trim();
    const colon = seg.search(/[:：]/);
    let head: string;
    let cols: string;
    if (colon >= 0) {
      head = seg.slice(0, colon);
      cols = seg.slice(colon + 1);
    } else {
      const dash = seg.search(/\s[—–-]\s/);
      if (dash < 0) return;
      head = seg.slice(0, dash);
      cols = seg.slice(dash).replace(/^\s*[—–-]\s*/, "");
    }
    const name = head.split(/\s[—–-]\s/).at(-1)!.replace(/[‘’'"“”]/g, "").trim();
    // "실험 / 1 / 2 / 3; 행은 A / B"처럼 줄 이름이 같은 문장에 붙으면 열에 섞지 않고 떼어 둔다(2026-12-07 과학-07: 줄 이름이 열 5개로 읽혀 표가 뒤집힘). TABLE_ROWS=off로 끈다.
    const rowCut = process.env.TABLE_ROWS === "off" ? null : /\s*[;；]\s*(?:(?:줄|행)\s*(?:항목|이름)?\s*(?:은|:)\s*)?|\s*[,，]\s*(?:줄|행)\s*(?:항목|이름)?\s*(?:은|:)\s*/.exec(cols);
    const rows = rowCut ? cols.slice(rowCut.index + rowCut[0].length).split(/\s\/\s|,\s+(?=[가-힣])/).map((c) => c.replace(/[‘’'"“”]/g, "").trim()).filter(Boolean) : [];
    if (rowCut) cols = cols.slice(0, rowCut.index);
    cols = cols.replace(/^\s*열\s+/, "");
    const columns = cols
      .split(/\s\/\s/)
      .map((c) => c.replace(/[‘’'"“”]/g, "").trim())
      .filter((c) => c.length >= 1);
    if (name.length >= 2 && columns.length >= 2 && columns.length <= 10) out.push(rows.length >= 1 ? { name, columns, rows } : { name, columns });
  });
  return out;
}

/** 단계 전체가 표인 칸(whole-step)과 같은 표는 그쪽 블록이 이미 말하므로 뺀다. */
export function groupsOutsideTables(groups: TableGroup[], tables: { label: string }[]): TableGroup[] {
  return groups.filter((g) => !tables.some((t) => mentionsLabel(t.label, g.name) || mentionsLabel(g.name, t.label)));
}

export function tableGroupBlock(groups: TableGroup[]): string {
  if (groups.length === 0) return "";
  const body = groups
    .map((g) => `- "${g.name}" 항목은 **표**다: "### ${g.name}" 소제목 아래에 머리줄이 ${g.columns.join(" | ")}인 마크다운 표 한 개로 쓴다(열 이름을 소제목으로 쪼개지 말 것). ${g.rows?.length ? `줄은 ${g.rows.join("·")} ${g.rows.length}줄이고 각 줄의 첫 칸에 그 줄 이름을 적는다(머리줄이 열, 줄 이름이 왼쪽 — 뒤집지 말 것).` : "줄 수는 안내문 양식의 줄 수(안 보이면 3줄)"}, 한 칸은 한두 문장이고 "핵심 요약(3~5문장)"처럼 문장 수가 적힌 열은 그 수를 지킨다.`)
    .join("\n");
  return `\n【활동지 안의 표 — 반드시 지킬 것】\n${body}\n표 바깥에 같은 내용을 산문으로 되풀이하지 말 것.\n`;
}

/** 단계별 호출에 붙일 한 줄(그 단계가 표일 때만). */
export function tableStepLine(label: string, specs: TableSpec[], fromPhoto = false): string {
  const t = specs.find((s) => s.label === label);
  if (!t) return "";
  // 사진이 붙으면 열을 못 박지 않고 사진의 표를 따르게 한다(tableFormBlock과 같은 이유).
  if (fromPhoto) return `표: **이 칸은 표다** — 열·줄은 첨부 사진의 표 그대로 마크다운 표 한 개로만 쓴다(소제목·문단 금지). 요약에서 읽은 이름(참고용, 사진과 다르면 사진이 맞다): ${[...t.columns, ...t.rows].map((c) => `"${c}"`).join(" | ")}\n`;
  return `표: **이 칸은 표다** — 열 ${t.columns.map((c) => `"${c}"`).join(" | ")}를 머리줄로 하는 마크다운 표 한 개로만 쓴다(소제목·문단 금지).\n`;
}

export function tableFormRepairText(label: string, spec: TableSpec | undefined): string {
  const cols = spec?.columns ?? [];
  return (
    `"${label}" 칸은 안내문 양식이 표인데 표로 쓰지 않았다(지금은 소제목과 문단으로 풀어 썼다). ` +
    `이미 쓴 내용을 그대로 써서 ${cols.length ? `열이 ${cols.map((c) => `"${c}"`).join(" | ")}인 ` : ""}마크다운 표 한 개로 바꿀 것 — ` +
    `머리줄, "| --- |" 구분줄, 줄마다 값. 한 칸은 한두 문장으로 줄이고, 표 바깥의 같은 설명은 지운다. ` +
    `새 사실을 만들지 말고 각주 번호는 그대로 둔다.`
  );
}
