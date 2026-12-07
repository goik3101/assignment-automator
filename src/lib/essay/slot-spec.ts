// 칸의 주인(누가 채우는가). alias import 없음 — node:test에서 바로 불러옴.
//
// 왜(2026-12-04, 결함 기록 230건 분해): "칸의 주인 모름" 29건(자기 점검·행동 기록·붙임 칸을 AI가 지어내거나 지시문을 씀)과 "칸의 모양 오판" 36건이
// 한 곳에서 나온다 — 분석의 칸은 `required_items: string[]`, 이름 글자뿐이라 주인을 뒤의 낱말 규칙(own-activity·paste-slot·reference-slot…)이 추측하고 새 말투마다 틀렸다.
// 실험: 사진만 보는 질문에 **분석 항목을 번호로** 주고 주인을 물으니(8항목~26항목, 6종×2) 쓸 수 있는 칸을 비우게 하는 오판 0, 같은 표 안에서도 열마다 가려냈다.
// 이름으로 짝짓는 첫 설계는 "…사진 1장" 칸이 "주요 암석"에 붙는 등 해가 돼 버렸다(번호로 물으면 짝짓기가 없다).
// SLOT_SPEC=on일 때만(기본 꺼짐 — 분석에 호출 1건이 늘고 결과를 바꾸는 구조 변경이라 켜기 전 승인).

export type SlotOwner = "ai" | "student_view" | "student_fact" | "student_choice" | "attach" | "exam_day";
export interface SlotOwnerEntry {
  step: string;
  item?: string;
  who: SlotOwner;
}
export interface SlotElement {
  label: string;
  required_items?: string[];
}

/** 기본 켜짐(2026-12-05, 저장 39종 전수 검토 뒤 사용자 승인). SLOT_SPEC=off로 끈다. */
export const slotSpecOn = (): boolean => process.env.SLOT_SPEC !== "off";

const BLANKING = (w: SlotOwner) => w === "student_fact" || w === "attach";
/** 두 번 물은 답을 합친다: **둘 다 비워야 한다고 할 때만** 비우는 판정을 남긴다 — 비우는 쪽이 해로운 방향이고 같은 입력도 실행마다 흔들렸다(과학 결과표 2회 중 1회). */
export function agreedOwners(a: SlotOwnerEntry[], b: SlotOwnerEntry[]): SlotOwnerEntry[] {
  const key = (o: SlotOwnerEntry) => `${o.step}\u0000${o.item ?? ""}`;
  const other = new Map(b.map((o) => [key(o), o.who]));
  return a.map((o) => {
    const w = other.get(key(o));
    if (!BLANKING(o.who)) return o;
    return w && BLANKING(w) ? o : { ...o, who: w ?? "ai" };
  });
}

const OWNERS: SlotOwner[] = ["ai", "student_view", "student_fact", "student_choice", "attach", "exam_day"];

/** 묻는 칸 목록 — 항목이 있으면 항목마다, 없으면 단계 하나. 순서가 곧 번호다. */
export function slotKeys(elements: SlotElement[]): { step: string; item?: string }[] {
  return elements.flatMap((e) => (e.required_items?.length ? e.required_items.map((item) => ({ step: e.label, item })) : [{ step: e.label }]));
}

export function slotOwnerQuestion(keys: { step: string; item?: string }[]): string {
  const list = keys.map((k, i) => `${i + 1}. ${k.item ? `${k.step} · ${k.item}` : k.step}`).join("\n");
  return (
    "위 사진은 수행평가 안내문이다. 아래 번호 목록은 이 안내문에서 학생이 채울 칸이다. 번호마다 who를 하나 고르라:\n" +
    "'ai' = 교과 지식·조사로 대신 초안을 쓸 수 있는 설명·분석·풀이·제안\n" +
    "'student_view' = 학생의 감상·의견·다짐·이유·성찰(초안은 쓸 수 있고 학생이 고쳐 쓴다)\n" +
    "'student_fact' = 학생이 실제로 한 일·직접 관찰·측정값·자기 점검 표시·몸 상태·챗봇 대화처럼 지어내면 거짓 기록이 되는 사실" +
    "(단, 시험 문항이 \"다음은 ~ 실험이다\"처럼 **이미 정해진 실험·자료를 보여 주고** 결과·이유를 묻는 것은 학생이 측정하는 것이 아니라 지식으로 답하는 'ai'다. 학생이 **직접 실험·관찰·활동을 하고** 적는 칸만 student_fact)\n" +
    "'student_choice' = 학생의 교과서·읽은 책에서 골라야 하는 것\n" +
    "'attach' = 사진·화면 캡처·스크랩·그림을 붙이는 칸\n" +
    "'exam_day' = 시험 당일 제시되는 자료가 있어야 답하는 칸\n\n" +
    list
  );
}

export function slotOwnersFrom(keys: { step: string; item?: string }[], raw: unknown): SlotOwnerEntry[] {
  if (!Array.isArray(raw)) return [];
  const byN = new Map<number, SlotOwner>();
  for (const x of raw as { n?: unknown; who?: unknown }[]) if (Number.isInteger(x?.n) && OWNERS.includes(x.who as SlotOwner)) byN.set(x.n as number, x.who as SlotOwner);
  return keys.flatMap((k, i) => (byN.has(i + 1) ? [{ ...k, who: byN.get(i + 1)! }] : []));
}

const norm = (s: string) => s.replace(/[\s*_`"'‘’“”:：?？()\[\]·,.~∼\-/]/g, "");
const same = (a: string, b: string) => norm(a) === norm(b);
const SEPARATOR = /^\s*\|[\s:|-]+\|\s*$/;
const SOURCE_ITEM = /출처|참고\s*(?:문헌|자료|도서\s*목록)|reference/i;
/** 체크 표시 칸(○△×)은 □, 붙임은 [붙임], 글을 쓰는 칸은 직접 작성 빈칸. */
const cellMark = (who: SlotOwner, name: string): string => (who === "attach" ? " [붙임] " : /[○◯△▲×✕]/.test(name) ? " □ " : " [직접 작성] ");

/** 학생이 재거나 표시하는 값인가(숫자·○△×·짧은 관찰). 긴 글 칸(평가 기준·설명)은 값이 아니라 틀이라 남긴다. */
const isRecordedValue = (cell: string): boolean => {
  const t = cell.replace(/\[\d+\]/g, "").trim();
  // 나눗셈·등식이 든 칸은 계산 방법(틀)이다 — "m₁ g ÷ 100.09 g/mol"까지 비우면 학생이 받을 풀이가 사라진다(과학-07 실행 2026-12-08).
  if (!t || /^\[(?:직접|붙임|붙일)|^□$/.test(t) || /[÷=]/.test(t)) return false;
  return /[○◯△▲×✕✓✔]/.test(t) || t.length <= 15 || (/\d/.test(t) && t.length <= 30);
};

/** 줄 이름을 담는 열(머리글이 "구분·항목·지시약…")은 표의 틀이다 — 지우면 학생이 무엇을 재야 하는지 사라진다(과학-09의 BTB·페놀프탈레인). */
const LABEL_HEAD = /^\s*(?:구분|항목|평가\s*항목|분류|지시약|내용|이름|순서|번호|실험)\s*$/;
const labelColumns = (lines: string[], row: number): Set<number> => {
  for (let i = row; i > 0; i--)
    if (SEPARATOR.test(lines[i])) return new Set(lines[i - 1].split("|").flatMap((c, k) => (LABEL_HEAD.test(c) ? [k] : [])));
  return new Set();
};

/**
 * 학생만 아는 사실(student_fact)과 붙임(attach) 칸을 글에서 자리 표시로 바꾼다. 나머지(ai·감상·선택·당일)는 건드리지 않는다
 * — 감상·선택은 초안이 쓸모가 있다("지어내지도 비우지도 말고", 2026-10-29). 항목이 표의 열이면 그 열의 값 칸만, 소제목이면 본문만 바꾼다.
 */
export function applySlotOwners(content: string, step: string, owners: SlotOwnerEntry[]): { content: string; blanked: string[] } {
  // **항목 단위로만** 비운다 — 단계 전체를 비우면 갈등 경험 글·실험 보고서가 통째로 사라진다(저장 39종 전수, 2026-12-04). 출처·참고문헌 칸은 우리가 실제 링크로 채우므로 둔다.
  const mine = owners.filter((o) => same(o.step, step) && o.item && !SOURCE_ITEM.test(o.item) && (o.who === "student_fact" || o.who === "attach"));
  if (!mine.length) return { content, blanked: [] };
  const lines = content.split("\n");
  const blanked: string[] = [];
  const mark = (o: SlotOwnerEntry, name: string) => (o.who === "attach" ? `[붙일 자료: ${name} — 직접 준비해 붙일 것]` : `[직접 작성: ${name}]`);
  for (const o of mine) {
    const name = o.item!;
    let hit = false;
    // 표의 **줄 이름**이 이 항목이면(교차표 "BTB" 줄) 그 줄의 값만 비운다
    for (let j = 0; j < lines.length; j++) {
      if (!/^\s*\|/.test(lines[j]) || SEPARATOR.test(lines[j]) || SEPARATOR.test(lines[j + 1] ?? "")) continue;
      const cells = lines[j].split("|");
      if (cells.length < 3 || !same(cells[1], name)) continue;
      const frame = labelColumns(lines, j);
      for (let c = 2; c < cells.length - 1; c++)
        if (!frame.has(c) && isRecordedValue(cells[c])) {
          cells[c] = cellMark(o.who, name);
          hit = true;
        }
      lines[j] = cells.join("|");
    }
    // 표의 열 이름이 이 항목이면 그 열의 값만 비운다
    for (let i = 1; i < lines.length; i++) {
      if (!SEPARATOR.test(lines[i])) continue;
      const col = lines[i - 1].split("|").findIndex((c) => c.trim() && same(c, name));
      if (col < 0 || LABEL_HEAD.test(lines[i - 1].split("|")[col])) continue; // 줄 이름 열은 틀이다
      for (let j = i + 1; j < lines.length && /^\s*\|/.test(lines[j]); j++) {
        const cells = lines[j].split("|");
        if (col < cells.length - 1) cells[col] = cellMark(o.who, name);
        lines[j] = cells.join("|");
        hit = true;
      }
    }
    // 소제목이 이 항목이면 본문을 자리 표시로
    if (!hit) {
      for (let i = 0; i < lines.length; i++) {
        const m = /^\s*#{2,4}\s+(.*)$/.exec(lines[i]);
        if (!m || !same(m[1], name)) continue;
        let end = i + 1;
        while (end < lines.length && !/^\s*#{1,4}\s/.test(lines[end])) end++;
        const body = lines.slice(i + 1, end).join("\n").trim();
        // **표가 있는 칸은 틀을 남기고 값만 비운다** — 통째로 "[직접 작성: 자기 평가표]" 한 줄로 바꾸면 학생이 채울 표 자체가 사라진다(과학-07, 2026-12-08).
        const sep = lines.findIndex((l, k) => k > i && k < end && SEPARATOR.test(l));
        if (sep > 0) {
          for (let j = sep + 1; j < end && /^\s*\|/.test(lines[j]); j++) {
            const cells = lines[j].split("|");
            const frame = labelColumns(lines, j);
            for (let c = 2; c < cells.length - 1; c++)
              if (!frame.has(c) && isRecordedValue(cells[c])) {
                cells[c] = cellMark(o.who, name);
                hit = true;
              }
            lines[j] = cells.join("|");
          }
          // 표 밖에서 숫자로 결과를 말하는 줄은 지어낸 기록이다.
          for (let j = end - 1; j > i; j--)
            if (!/^\s*\|/.test(lines[j]) && /\d/.test(lines[j]) && !/\[(?:직접|붙일)/.test(lines[j])) {
              lines.splice(j, 1);
              hit = true;
            }
        } else if (body && !/^\[(?:붙일\s*자료|직접\s*작성)[^\]]*\]$/.test(body)) {
          lines.splice(i + 1, end - i - 1, "", mark(o, name), "");
          hit = true;
        }
        break;
      }
    }
    if (hit) blanked.push(name);
  }
  return { content: lines.join("\n"), blanked };
}

/**
 * 표의 줄·열 이름을 소제목으로 또 만들고 본문은 빈칸뿐인 것은 지운다 — 같은 칸이 두 번 보인다
 * (과학-07: 실험 기록표 아래 "### 발생한 CO₂의 질량(g)" + "[직접 작성: …]").
 */
export function dropEchoBlankHeadings(content: string): { content: string; dropped: string[] } {
  const lines = content.split("\n");
  const names = new Set(lines.filter((l) => /^\s*\|/.test(l) && !SEPARATOR.test(l)).flatMap((l) => l.split("|").map((c) => norm(c)).filter(Boolean)));
  const out: string[] = [];
  const dropped: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*#{2,4}\s+(.*)$/.exec(lines[i]);
    if (m && names.has(norm(m[1]))) {
      let end = i + 1;
      while (end < lines.length && !/^\s*(?:#{1,4}\s|\|)/.test(lines[end])) end++;
      const body = lines.slice(i + 1, end).join(" ").trim();
      if (/^\[직접\s*작성[^\]]*\]$/.test(body)) {
        dropped.push(m[1]);
        i = end - 1;
        continue;
      }
    }
    out.push(lines[i]);
  }
  return { content: out.join("\n"), dropped };
}
