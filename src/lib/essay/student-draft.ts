// 학생이 안내문 사진의 칸에 **이미 써 둔 초안**. alias import 없음 — node:test에서 바로 불러옴.
//
// 왜(2026-12-04 사용자 피드백, 음악 헨델 포스터): 사진은 학생이 네 칸을 손으로 써 두고 "나의 생각"만 비운 포스터였는데, 분석은 칸 이름만 읽고
// 써 둔 글을 어디에도 담지 않았다(3회 모두 실린 자료 0). 생성은 초안이 있는지 몰라 네 칸을 새로 썼고, 학생이 대표 작품으로 고른 "할렐루야"는
// 사용자 결과와 다시 만든 5회 어디에도 없었다. 분석 본 프롬프트는 건드리지 않고(공용 자료라 문장 하나가 무관한 안내문을 깬다) 전용 질문 하나를 분석과 동시에 묻는다.
// STUDENT_DRAFT=off로 끈다.

export interface DraftEntry {
  box: string;
  text: string;
}

export const studentDraftOn = (): boolean => process.env.STUDENT_DRAFT !== "off";

export const STUDENT_DRAFT_QUESTION =
  "이 사진에서 **학생이 직접 만들고 있는 결과물의 초안**을 찾는다. 학생이 빈 양식·활동지·포스터의 칸에 손으로 쓰거나 타자로 채워 넣은 자기 답만 해당한다. " +
  "다음은 초안이 아니다: 인쇄된 문제·설명·지시문·채점 기준표, 선생님이 쓴 안내·강조·메모(분량·기한·주의사항), '예시'·'보기'·'견본' 표시가 있거나 보여 주려고 채워 둔 예시 답안, 교과서·참고 자료의 글, 이름·학번·반, 제목 한 줄뿐인 것. " +
  "kind는 학생 초안이면 'student_draft', 예시 답안이면 'teacher_example', 그런 글이 없으면 'none'이다. 확실하지 않으면 'none'. " +
  "'student_draft'일 때만 entries에 칸 이름(box)과 그 칸에 학생이 쓴 글(text)을 **보이는 그대로, 처음부터 끝까지 모두** 옮긴다(고치거나 보태거나 '…'로 줄이지 않는다. 읽기 어려운 글자만 '?'로 둔다).";

const IDENTITY_BOX = /^\s*(?:이름|성명|학번|학년|반|번호|발행인|작성자|제출자|모둠원|name)(?:\s|[:：·,/]|$)/i;
const MIN_TOTAL = 80;
const MAX_EACH = 800;
const MAX_TOTAL = 2000;
const letters = (s: string) => s.replace(/\s/g, "").length;

/** 모델 답을 검사해 쓸 수 있는 초안만 남긴다. 학생 초안이 아니라고 했거나 글이 너무 적으면 빈 목록(기존 경로). */
export function sanitizeDraft(raw: unknown): DraftEntry[] {
  const r = raw as { kind?: unknown; entries?: unknown } | null;
  if (!r || r.kind !== "student_draft" || !Array.isArray(r.entries)) return [];
  const out: DraftEntry[] = [];
  let total = 0;
  for (const e of r.entries as { box?: unknown; text?: unknown }[]) {
    if (typeof e?.text !== "string") continue;
    const box = typeof e.box === "string" ? e.box.trim().slice(0, 40) : "";
    const text = e.text.trim().slice(0, MAX_EACH);
    if (IDENTITY_BOX.test(box) || letters(text) < 15) continue;
    if (total + text.length > MAX_TOTAL) break;
    total += text.length;
    out.push({ box, text });
  }
  return out.reduce((a, e) => a + letters(e.text), 0) >= MIN_TOTAL ? out : [];
}

const list = (draft: DraftEntry[]) => draft.map((e) => `(${e.box || "칸 이름 없음"}) ${e.text.replace(/\s*\n\s*/g, " / ")}`).join("\n");

/** 글쓰기 프롬프트에 넣을 블록. 초안이 없으면 빈 문자열. */
export function studentDraftBlock(draft: DraftEntry[] | undefined): string {
  if (!studentDraftOn() || !draft?.length) return "";
  return (
    `\n【학생이 이미 써 둔 초안 — 이 글을 살려서 완성한다】 학생이 안내문 사진의 칸에 직접 써 놓은 글이다.\n` +
    list(draft) +
    `\n- 초안이 있는 칸은 새로 지어 쓰지 말고 **초안의 문장을 살려** 맞춤법·어색한 표현을 고치고 설명을 보탠다. 초안에 적힌 대상(작품·사례·인물)·이름·연도·장소는 **빠뜨리지 말 것** — 사실 노트에 없는 것도 학생이 쓴 것이므로 남긴다(번호 없이). 다른 칸·발표 원고도 같은 대상을 다룬다.\n` +
    `- 초안의 사실이 [사실 노트]와 **어긋날 때만** 노트에 맞게 바로잡는다. 초안의 '?'는 사진에서 못 읽은 부분이다 — 무엇이었는지 지어내지 말 것.\n` +
    `- 초안이 없는 칸은 초안의 내용과 이어지게 쓴다.\n`
  );
}

/** 조사(검색)에 넘길 줄 — 학생이 고른 대상을 확인할 수 있게. */
export function draftResearchLine(draft: DraftEntry[] | undefined): string {
  if (!studentDraftOn() || !draft?.length) return "";
  return `\n**학생이 이미 써 둔 초안이 있다**: ${list(draft).replace(/\n/g, " ").slice(0, 600)}\n초안이 고른 대상(작품·사례·인물)에 대한 사실을 **반드시 포함해** 조사하고, 초안의 연도·수치를 확인할 것.\n`;
}
