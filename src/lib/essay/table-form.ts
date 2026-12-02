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
  if (TABLE_WORD.test(`${el.label} ${el.description ?? ""}`)) return true;
  // 행동기록·활동일지는 날짜 칸이 있는 기록표다 — 분석이 "표 형태" 단서를 흘린 실행(2026-11-19 히든 피겨스)에서 칸 이름이 소제목 넷이 되어 표가 사라졌다.
  if (/(?:행동|활동)\s*(?:기록|일지)|행동일지/.test(el.label) && (el.required_items ?? []).some((i) => /^날짜|^일시/.test(i.trim()))) return true;
  // 필수 항목의 첫 칸이 표 머리 낱말("구분"·"항목"·"단계"·"모의 상황")이고 설명이 표를 말하면, 항목은 소제목이 아니라 **열 이름**이다.
  // 왜(2026-12-03, 새 안내문 체육): 활동지 표 셋의 열 이름이 "### 단계" "### 안전 수칙" 소제목과 표로 두 번 나왔다.
  const first = (el.required_items ?? [])[0]?.trim() ?? "";
  if ((el.required_items ?? []).length >= 2 && HEAD_CELL.test(first) && /(?:^|[\s(·,])표(?:의|를|로|에|와|는|[\s,.)]|$)/.test(el.description ?? "")) return true;
  return splitSentences(guide ?? "").some((s) => TABLE_WORD.test(s) && mentionsLabel(el.label, s));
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
      const rows = (t.rows.length ? t.rows : ["(줄 1)", "(줄 2)"])
        .map((r) => `| ${t.columns.map((_, i) => (i === 0 ? r : "…")).join(" | ")} |`)
        .join("\n");
      // 사진이 붙으면 완성된 머리줄 틀을 보여 주지 않는다 — 모델이 그 틀(12열)을 그대로 복사했다. 요약에서 읽은 이름만 참고로 알린다.
      const frame = fromPhoto ? `(요약에서 읽은 이름, 참고용: ${[...t.columns, ...t.rows].join(" / ")})\n` : `${head}\n${sep}\n${rows}\n`;
      return (
        lead(t.label) +
        frame +
        (t.rows.length ? `줄은 ${t.rows.join("·")}로 하고, ` : "") +
        (t.total ? `마지막 줄에 "합계"를 넣고, ` : "") +
        `한 칸에는 한두 문장만 적는다(열 이름을 "### 소제목"으로 만들어 문단으로 풀어 쓰지 말 것). 조사로 확인한 사실을 쓴 칸에는 각주 번호를 칸 안에 그대로 붙인다.`
      );
    })
    .join("\n\n");
  return `\n【표 양식 칸 — 반드시 지킬 것】\n${body}\n표 바깥에 같은 내용을 다시 산문으로 적지 말 것. 학생은 이 표를 종이 양식에 그대로 옮겨 적는다.\n`;
}

/**
 * 한 단계(활동지) **안의** 표 — 줄글 칸과 표가 섞인 양식. 분석이 writing_guide에 "표 칸: <단계> — <표 이름>: 열 A / B / C"로 적고 표 이름만 필수 항목에 둔다.
 * 왜(2026-11-29 경기도교육청 공개 수행평가 활동지 2종): 활동지의 "자료 정리표(번호·자료 제목·자료 유형·핵심 요약)"가 열 이름 소제목들의 산문으로 나왔다
 * ("자료 번호"가 소제목이 되고 3~5문장 요약 칸이 사라짐). 단계 전체가 표일 때만 읽던 table-form이 섞인 단계를 못 봤다. TABLE_GROUP=off로 끈다.
 */
export interface TableGroup {
  name: string;
  columns: string[];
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
    const seg = guide.slice(start, end).split(/(?<=[.。])\s/)[0].replace(/[.。]\s*$/, "").trim();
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
    const columns = cols
      .split(/\s\/\s/)
      .map((c) => c.replace(/[‘’'"“”]/g, "").trim())
      .filter((c) => c.length >= 1);
    if (name.length >= 2 && columns.length >= 2 && columns.length <= 10) out.push({ name, columns });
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
    .map((g) => `- "${g.name}" 항목은 **표**다: "### ${g.name}" 소제목 아래에 머리줄이 ${g.columns.join(" | ")}인 마크다운 표 한 개로 쓴다(열 이름을 소제목으로 쪼개지 말 것). 줄 수는 안내문 양식의 줄 수(안 보이면 3줄), 한 칸은 한두 문장이고 "핵심 요약(3~5문장)"처럼 문장 수가 적힌 열은 그 수를 지킨다.`)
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
