// 단계(task element)가 "조사 자료"인지 "실제로 제출할 산출물(신문 등)"인지 구분하고, 산출물 형식에 맞는 작성 지시를 만든다.
// 모델이 무엇을 쓸지는 안내문에서 오지만, "어떤 형식으로 쓸지"는 지금까지 모든 단계에 같은 조사 자료 규칙이 적용돼 신문 과제에서도 불릿 사실 나열이 나왔다.
// alias import 없음 — node:test에서 바로 불러올 수 있게.

import { mapOutsideCodeFences } from "./code-fence.ts";

export type DeliverableForm = "newspaper";

// "기사"만으로는 안 된다 — "기사·소설 문제 비교 분석"(기사를 **읽는** 단계)이 제호·머리기사 지면으로 나왔다(2026-12-05 영어 프로젝트). 쓰는 기사 꼴만.
const NEWSPAPER_LABEL = /신문|뉴스레터|(?:머리|탑|특집|속보)\s*기사|기사문|기사\s*(?:작성|쓰기|만들)/;
// 라벨이 "자료 수집·조사·계획"처럼 재료 단계를 뜻하면, 설명에 "신문 제작에 쓸 자료"라고 적혀 있어도 신문 자체가 아니다.
const MATERIAL_LABEL = /자료\s*(?:수집|조사|정리)|조사|탐구\s*계획|구상|개요|계획|준비/;
const NEWSPAPER_DESC = /신문(?:을|\s*형식으로)?\s*(?:제작|작성|만들)|신문\s*형식/;

/** 단계 설명이 "신문을 만든다·제작한다"고 직접 말하는가 — 칸(필수 항목) 목록이 없는 한 단계짜리 신문 과제를 가린다. */
export function describesMakingNewspaper(description: string): boolean {
  return NEWSPAPER_DESC.test(description ?? "");
}

export function inferDeliverableForm(el: { label: string; description: string }): DeliverableForm | null {
  if (NEWSPAPER_LABEL.test(el.label) && !MATERIAL_LABEL.test(el.label)) return "newspaper";
  if (!MATERIAL_LABEL.test(el.label) && NEWSPAPER_DESC.test(el.description)) return "newspaper";
  return null;
}

/**
 * 이 과제가 **신문 한 부를 만드는 것**이고 단계가 여럿이면, 그 단계들은 전부 그 신문의 영역이다.
 *
 * 실측(2026-11-01): `inferDeliverableForm`은 단계 이름으로만 판정해서 "머리기사"만 신문으로 보고
 * "인터뷰"·"사설/칼럼"·"만평/광고"는 놓쳤다. 그래서 영역이 1개로 세어져 영역 블록(sectionOfMany)과
 * 역할 분담이 **한 번도 돌지 않았다.** 과제 주제를 함께 보면 네 영역이 모두 잡힌다.
 * "신문 기사를 바탕으로 …"처럼 신문을 **자료로 쓰는** 과제는 걸리지 않는다(NEWSPAPER_DESC가 제작만 본다).
 */
export function newspaperSectionLabels(topic: string, els: { label: string; description: string }[]): string[] {
  // "신문" 옆에 바로 제작 동사가 와야 한다. 느슨하게 보면 "관련 신문 기사를 바탕으로 … 작성"(사회 평가지)까지 걸려
  // 엉뚱한 과제가 영역 분담으로 묶인다(실측 2026-11-01 회귀 검사에서 잡음).
  const makesNewspaper = NEWSPAPER_DESC.test(topic ?? "");
  // 재료 단계("자료 수집"·"조사"·"계획")는 지면의 영역이 아니다 — 다른 시간에 따로 쓰는 단계다. 영역으로 묶으면 신문이 "칸 하나"(300~900자, 40분이면 600자)로 줄어든다
  // (2026-11-22 사용자 개선 요청3 사회 인권저널: 자료 수집 + 신문 두 단계라 신문이 629자로 나왔다. 만점 실측은 약 1,350자).
  const pageEls = els.filter((e) => !MATERIAL_LABEL.test(e.label));
  if (makesNewspaper && pageEls.length > 1) return pageEls.map((e) => e.label);
  const byLabel = els.filter((e) => inferDeliverableForm(e) === "newspaper");
  return byLabel.length > 1 ? byLabel.map((e) => e.label) : [];
}

export type RequiredItemKind = "content" | "visual" | "reflection";

const VISUAL_ITEM = /시각\s*자료|그림|도표|사진|삽화|이미지|그래프|인포그래픽|도식/;
const REFLECTION_ITEM = /인상\s*깊|느낀|소감|교훈|배운|깨달|성찰|후기|생각/;

export function classifyRequiredItem(item: string): RequiredItemKind {
  if (VISUAL_ITEM.test(item)) return "visual";
  if (REFLECTION_ITEM.test(item)) return "reflection";
  return "content";
}

/** 제출 글 안에 섞이면 안 되는 "제작 참고" 소제목(모델에게 이 이름으로 쓰게 한다). */
export const PRODUCTION_NOTES_HEADING = "제작 참고";

/**
 * "### 제작 참고 …" 블록(학생이 직접 구해 넣을 사진·그림 안내처럼 제출 내용이 아닌 부분)을 본문에서 떼어낸다.
 * 소제목부터 다음 같은 단계 이하 소제목 전까지가 블록이다.
 */
export function splitProductionNotes(content: string): { body: string; notes: string | null } {
  const lines = content.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^#{3,4}[ \\t]*${PRODUCTION_NOTES_HEADING}`).test(l.trim()));
  if (start < 0) return { body: content, notes: null };
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{2,4}[ \t]+\S/.test(lines[i].trim())) {
      end = i;
      break;
    }
  }
  const notes = lines
    .slice(start + 1, end)
    .join("\n")
    .trim();
  const body = [...lines.slice(0, start), ...lines.slice(end)].join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // 떼어 내면 **칸이 비어 버리는 경우**에는 떼지 않는다 — 모델이 그 칸의 내용을 "제작 참고" 안에 써 버린 것이다.
  //
  // 실측(2026-11-10, 역사 신문 기준선 3회 중 2회): "만평/광고" 칸이 제목 한 줄만 남고 **0자**가 됐다.
  // 그릴 그림과 비판 대상이 제작 참고로 옮겨졌는데, 제작 참고는 화면에 "제출하는 글이 아니에요"로 표시된다.
  // 만평은 안내문 양식의 한 칸(내용 3점 + 양식 2점)이라, 학생에게는 빈 칸이 남는다.
  // 기준은 "짧다"가 아니라 **소제목밖에 안 남았다**로 잡는다 — 짧아도 글이 남아 있으면 예전대로 떼어 낸다
  // (문턱을 40자로 두었더니 "### 머리기사 / 내용이다." 같은 짧은 글까지 안 떼어 냈다).
  const bodyChars = body
    .split("\n")
    .filter((l) => !/^\s*#{1,6}\s/.test(l))
    .join("")
    .replace(/\s/g, "").length;
  if (bodyChars < 10) return { body: content, notes: null };
  return { body, notes: notes || null };
}

const REFERENCE_HEADING = /^(?:#{1,4}[ \t]*)?(?:\*\*)?(참고\s*각주|참고\s*문헌|참고\s*자료|출처\s*목록|출처|각주|References?|Sources?)(?:\*\*)?[ \t]*[:：]?[ \t]*$/i;
const REFERENCE_ENTRY = /^(?:\[\d+\]|\d+[.)]|[-*•])\s*\S/;
// 제목 없이 "[1] 설명[1]." 꼴로만 이어진 목록(실측) — 번호가 지워져 앞이 공백뿐인 줄도 같은 목록의 일부다.
const NUMBERED_ENTRY = /^\[\d+\]\s+\S.{0,160}$/;
const ORPHAN_ENTRY = /^\s+\S.{0,160}\[\d+\]\.?\s*$/;
// 글 맨 끝에 "(위 내용은 각 문장 끝의 각주 번호로 연결된 자료를 근거로 작성되었음.)" 같은 작업 설명을 덧붙이는 경우
const TRAILING_META = /^\(?\s*(?:위|이)\s*(?:내용|글|자료)[^\n]{0,120}(?:각주|출처|근거)[^\n]{0,120}\)?\.?\s*$/;

/**
 * 모델이 글 끝에 스스로 써 붙인 "참고 각주/출처" 목록과 끝맺음 설명을 지운다. 번호가 실제 출처 번호와 어긋나기 쉽고(실측: [3]을 BBC라고 써 놓았지만 실제 [3]은 위키백과),
 * 출처는 화면이 검증 결과와 함께 따로 보여 주므로 제출 글 안에 둘 이유가 없다.
 */
export function stripModelReferenceBlock(content: string): { content: string; stripped: boolean } {
  const lines = content.replace(/\s+$/, "").split("\n");
  let end = lines.length;
  const dropTrailingBlank = () => {
    while (end > 0 && lines[end - 1].trim() === "") end--;
  };
  dropTrailingBlank();
  if (end > 0 && TRAILING_META.test(lines[end - 1].trim())) {
    end--;
    dropTrailingBlank();
  }
  // 1) 제목이 있는 목록: 제목 아래가 전부 목록 항목
  let i = end - 1;
  while (i >= 0 && (lines[i].trim() === "" || REFERENCE_ENTRY.test(lines[i].trim()) || ORPHAN_ENTRY.test(lines[i]))) i--;
  if (i >= 0 && i < end - 1 && REFERENCE_HEADING.test(lines[i].trim())) {
    if (lines.slice(i + 1, end).some((l) => REFERENCE_ENTRY.test(l.trim()))) {
      return { content: lines.slice(0, i).join("\n").replace(/\s+$/, ""), stripped: true };
    }
  }
  // 2) 제목 없는 목록: "[n] …"으로 시작하는 줄이 2개 이상 연달아 끝에 있을 때만(불릿 글머리는 본문일 수 있어 세지 않는다)
  let j = end - 1;
  let numbered = 0;
  while (j >= 0 && (lines[j].trim() === "" || NUMBERED_ENTRY.test(lines[j].trim()) || ORPHAN_ENTRY.test(lines[j]))) {
    if (NUMBERED_ENTRY.test(lines[j].trim())) numbered++;
    j--;
  }
  if (numbered >= 2 && j < end - 1) {
    return { content: lines.slice(0, j + 1).join("\n").replace(/\s+$/, ""), stripped: true };
  }
  if (end < lines.length) return { content: lines.slice(0, end).join("\n").replace(/\s+$/, ""), stripped: true };
  return { content, stripped: false };
}

/**
 * 소제목에 따라붙은 작성 지시 괄호를 뗀다 — "### 해결 방안 (제출용 글 — 항목마다 문단)"(실측 2026-10-30).
 * 안내문의 항목 이름이 원래 괄호를 품은 경우("국내 또는 해외에 미치는 영향(2가지)")는 건드리지 않는다: 작성 지시 낱말이 있을 때만.
 */
const HEADING_DIRECTIVE = /[ \t]*[(（][^)）\n]*(?:제출용|조사\s*자료|항목마다|소제목|문단으로|사실\s*정리|단계다)[^)）\n]*[)）][ \t]*$/;
export function stripHeadingDirectives(content: string): { content: string; removed: number } {
  let removed = 0;
  const out = content
    .split("\n")
    .map((line) => {
      if (!/^#{2,4}[ \t]/.test(line.trim())) return line;
      const next = line.replace(HEADING_DIRECTIVE, "");
      if (next !== line) removed++;
      return next;
    })
    .join("\n");
  return { content: removed ? out : content, removed };
}

/**
 * 탭으로 줄 맞춘 표를 마크다운 표로 바꾼다 — 모델이 "연도\t값" 꼴로 쓰면 화면에서 표로 보이지 않는다(실측 2026-10-30).
 * 2열 이상·2줄 이상 이어질 때만 바꾸고, 첫 줄을 머리줄로 쓴다.
 */
export function tabTableToMarkdown(content: string): { content: string; converted: number } {
  const lines = content.split("\n");
  const out: string[] = [];
  let converted = 0;
  for (let i = 0; i < lines.length; ) {
    const block: string[][] = [];
    let j = i;
    while (j < lines.length) {
      const cells = lines[j].split(/\t+|(?<=\S) {3,}(?=\S)/).map((c) => c.trim());
      if (cells.length < 2 || cells.some((c) => !c) || /^\s*\|/.test(lines[j])) break;
      block.push(cells);
      j++;
    }
    if (block.length >= 2 && block.every((r) => r.length === block[0].length)) {
      out.push(`| ${block[0].join(" | ")} |`, `| ${block[0].map(() => "---").join(" | ")} |`, ...block.slice(1).map((r) => `| ${r.join(" | ")} |`));
      converted++;
      i = j;
      continue;
    }
    out.push(lines[i]);
    i++;
  }
  return { content: converted ? out.join("\n") : content, converted };
}

const WORK_MARKERS = /^\s*\(해석\)\s*/;
/** 신문 기사 본문에 남은 작업용 표기("(해석)" 등)를 지운다. */
export function stripWorkMarkers(content: string): string {
  return content
    .split("\n")
    .map((l) => l.replace(/^(\s*(?:[-*•]\s+)?)\(해석\)\s*/, "$1"))
    .join("\n")
    .replace(WORK_MARKERS, "");
}

export interface NewspaperBlockInput {
  label: string;
  requiredItems: string[];
  /** 이 과제의 조사 자료 단계 이름들(뒤에서 문장을 그대로 반복하지 않아야 하는 대상). */
  materialLabels: string[];
  /** 신문의 영역들이 각각 별개 단계로 나뉜 과제인가(그러면 이 단계는 신문 전체가 아니라 칸 하나다). */
  sectionOfMany?: boolean;
  /** 이 영역이 배경 설명을 맡는가(신문에서 한 영역만 맡는다 — 보통 머리기사). */
  isBackgroundOwner?: boolean;
  /** 안내문이 "학생이 준비한다"고 말한 시각 자료 이름들(사진·그림·지도 등). 비어 있으면 안내하지 않는다. */
  studentVisuals?: string[];
}

/** 신문 단계에 줄 형식·역할 지시. 항목 이름은 안내문에서 온 것을 그대로 쓰고, 여기서는 "어떻게 쓸지"만 정한다. */
// 신문의 네 영역이 **각자 배경부터 다시 설명**해 같은 사실이 세 번 나오는 일이 잦다(실측 2026-11-01:
// "치안과 공공 행정, 교육과 통신"이 머리기사·인터뷰·사설에 모두 나왔다). 영역들은 동시에 쓰여서 서로의 글을
// 볼 수 없으므로 **역할을 미리 나눠 주는 수밖에 없다.** 배경 서술은 한 영역(보통 머리기사)만 맡는다.
export function newspaperSectionRole(label: string, isBackgroundOwner: boolean): string {
  const l = (label ?? "").replace(/\s/g, "");
  if (/인터뷰|대담/.test(l))
    return "이 영역의 역할은 **그 일을 겪은 사람의 말**이다. 사건의 배경을 설명하지 말고(다른 영역이 한다), 그 사람이 직접 보고 겪은 일·그때의 판단·바라는 것을 말하게 할 것. 연표나 제도 설명을 답변에 넣지 말 것. 인터뷰 대상은 \"○○ 사건 때 …를 겪은 김 모씨\"처럼 **성+모씨와 그 일에서의 처지**를 한 줄로 쓰고(\"가상 인물이다\"라는 설명은 쓰지 말 것), 답변은 그 사람이 \"저는 …\"처럼 1인칭으로 말하게 쓸 것. 질문과 답변은 \"### 질문1\"·\"### 답변1\" 소제목으로 나눌 것.";
  if (/사설|칼럼|논설/.test(l))
    return "이 영역의 역할은 **주장**이다. 사실을 다시 늘어놓지 말고(다른 영역이 한다), 그 일이 왜 문제인지·무엇을 해야 하는지를 근거를 들어 밝힐 것. 배경 설명은 한 문장을 넘기지 말 것.";
  if (/만평|광고|만화|풍자/.test(l))
    return (
      "이 영역은 **그림 칸**이다(글 칸이 아니다). 다음 세 줄로만 쓸 것: " +
      '(1) 한 줄짜리 제목, (2) "그릴 그림:"으로 시작해 학생이 손으로 그릴 수 있을 만큼 간단한 장면 한두 문장(인물 한둘·배경 하나·그림 속 글귀 하나), ' +
      '(3) "무엇을 비판하는가:"(광고면 "무엇을 알리는가:")로 시작해 비판 대상과 쟁점 한두 문장. ' +
      "사건의 배경을 설명하는 문단을 쓰지 말고(다른 영역이 한다), 각주도 달지 말 것 — 그림에는 출처를 붙일 수 없다."
    );
  if (isBackgroundOwner)
    return "이 영역의 역할은 **사실 보도**다. 언제·어디서·누가·무엇을 했는지를 객관적으로 쓴다. **이 신문에서 배경 설명은 이 영역만 맡는다** — 다른 영역은 그 사실을 전제로 쓰므로 여기서 충분히 설명할 것.";
  return "이 영역이 맡은 역할만 하고, 다른 영역이 설명할 배경을 여기서 처음부터 다시 설명하지 말 것.";
}

export function buildNewspaperBlock({ label, requiredItems, materialLabels, sectionOfMany, isBackgroundOwner = false, studentVisuals = [] }: NewspaperBlockInput): string {
  // 안내문이 신문의 영역(머리기사·인터뷰·사설·만평)을 **각각 별개 단계**로 두는 경우가 있다. 그때 이 블록이
  // "이 단계는 신문 그 자체다"라고 말하면 한 단계가 신문 전체를 쓰고 나머지 단계가 또 쓴다 — 통째로 중복된다.
  // 실측(2026-11-01, 사용자 결과물.10): 머리기사 단계 안에 인터뷰 질문·답변, 사설, 만평이 모두 들어갔고
  // 그 뒤에 인터뷰·사설·만평 단계가 같은 내용을 다시 썼다.
  if (sectionOfMany) {
    const lines = [
      `【산출물 형식: 신문의 "${label}" 영역 — 반드시 지킬 것】`,
      `이 단계는 신문 전체가 아니라 신문의 "${label}" 칸 하나다. 그 칸에 들어갈 글만 쓸 것.`,
      `- 다른 영역(머리기사·인터뷰·사설/칼럼·만평/광고)의 내용을 여기에 쓰지 말 것 — 각 영역은 따로 만든다.`,
      `- 신문 이름(제호)·날짜·호수·기자 이름을 쓰지 말 것.`,
      `- ${newspaperSectionRole(label, isBackgroundOwner)}`,
    ];
    if (requiredItems.length > 0)
      lines.push(
        `- 이 칸은 ${requiredItems.map((i) => `"${i}"`).join(" / ")} 순서로 쓴다. 칸 이름을 글에 옮겨 적지 말 것("${requiredItems[0]}:" 같은 머리말 금지) — 그 칸의 내용만 쓴다.`
      );
    // 안내문이 "사진·그림·지도는 준비한다"고 한 과제에서, 학생이 **무엇을** 준비하면 되는지 아무도 알려주지 않았다
    // (실측 2026-11-03, 역사 신문: 정답 채점에서 매번 이 한 줄이 비었다). 영역이 따로 나뉜 과제는 이 가지로 빠져나가
    // 아래 시각 자료 안내를 못 받는다.
    if (studentVisuals.length > 0)
      lines.push(
        `- 이 칸에 넣을 ${studentVisuals.join("·")}는 학생이 직접 준비한다. 글 맨 끝에 "### ${PRODUCTION_NOTES_HEADING}" 소제목을 달고 **무엇을 준비하면 되는지 한 줄로만** 적을 것(제출하는 글이 아니다). 이미지 주소나 있지도 않은 사진 설명을 지어내지 말 것.`
      );
    return lines.join("\n");
  }
  const content = requiredItems.filter((i) => classifyRequiredItem(i) === "content");
  const visual = requiredItems.filter((i) => classifyRequiredItem(i) === "visual");
  const reflection = requiredItems.filter((i) => classifyRequiredItem(i) === "reflection");
  const lines: string[] = [];
  lines.push(
    `【산출물 형식: 신문 — "${label}" 단계에서 반드시 지킬 것】`,
    `이 단계는 조사 자료를 다시 정리하는 곳이 아니라 학생이 제출할 "신문" 그 자체다. 독자가 신문을 읽는 것처럼 읽히게 쓸 것.`,
    `- 맨 위 첫 줄: 신문 이름(제호)을 "**〈이름〉**" 한 줄로(주제를 드러내는 가칭). 날짜·호수·기자 이름·기관 이름은 지어내지 말 것.`,
    `- 머리기사: 실제 헤드라인 문구를 "### "소제목 한 줄로 쓰고("헤드라인"이라는 단어를 소제목으로 쓰지 말 것), 그 아래에 굵은 부제 한 줄, 이어서 핵심을 2~3문장으로 요약한 첫 문단과 본문을 쓸 것. "리드:", "본문:" 같은 구조 이름표는 글에 쓰지 말 것.`
  );
  if (content.length > 0) {
    lines.push(
      `- 분야별 기사: 다음 내용을 각각 독립된 기사 하나로 쓰되, 항목 이름을 그대로 소제목으로 쓰지 말고 기사다운 헤드라인("### ...")을 붙일 것 — ${content.join(" / ")}. ` +
        `한 사실을 여러 기사에 되풀이하지 말고 항목마다 그 항목만의 내용을 쓸 것.`
    );
  }
  if (visual.length > 0) {
    lines.push(
      `- 시각 자료(${visual.join(" / ")}): 연표·표처럼 글로 만들 수 있는 것은 "연표" 같은 소제목 아래 마크다운 표(| 연도 | 사건 |)로 신문 안에 반드시 직접 써 넣을 것(연도는 조사로 확인된 것만 — 표를 "넣을 것"이라고 안내만 하지 말고 표 자체를 쓸 것).` +
        `사진·그림·인포그래픽처럼 학생이 직접 구해 넣어야 하는 것은 맨 끝에 "### ${PRODUCTION_NOTES_HEADING}" 소제목을 달고 "어느 기사 옆에 어떤 이미지를 넣을지"만 3줄 이내로 적을 것(제출 내용이 아니다). 이미지 주소·사진 설명을 지어내지 말 것.`
    );
  }
  if (reflection.length > 0) {
    lines.push(
      `- 제작 후기(${reflection.join(" / ")}): 신문 맨 아래에 "### 제작 후기"를 두고 그 바로 아래 첫 줄에 "(학생 감상 초안 — 본인 생각에 맞게 고쳐 쓰세요)"라고 쓴 뒤 초안을 쓸 것. ` +
        `학생이 밝히지 않은 경험·감정(직접 만났다, 울었다 등)은 지어내지 말고, 조사로 확인한 사실과 학생이 입력한 내용에서만 초안을 만들 것.`
    );
  }
  lines.push(
    `- 문체: 사실 보도 문체("~했다")로 쓰고 "(해석)", "[자료]" 같은 작업용 표기는 쓰지 말 것. 출처로 확인되지 않은 인터뷰·발언·통계를 따옴표나 수치로 만들지 말 것.`
  );
  if (materialLabels.length > 0) {
    lines.push(
      `- ${materialLabels.map((l) => `"${l}"`).join(", ")} 단계에 쓴 문장을 그대로 다시 쓰지 말 것. 같은 사실(연도·이름·수치는 일치시킬 것)을 신문 기사에 맞는 새 문장으로 풀어 쓸 것.`
    );
  }
  return lines.join("\n");
}

// 글 중간이나 끝에 모델이 덧붙인 "(연도와 사건은 공개된 출처로 확인된 사실만 기재했다.)" 같은 작업 설명 — 학생이 제출할 글에 섞이면 안 된다.
// 줄 전체가 괄호이고 작업 설명 표현이 있을 때만 지운다(대본의 "(박수)" 같은 지문은 건드리지 않는다).
const META_NOTE_LINE = new RegExp(
  "^\\s*\\((?!학생 감상 초안)(?:" +
    // 작업 설명 표현이 들어간 줄
    "[^()\\n]{0,160}(?:기재했|작성했|작성되었|표기했|반영해 표기|근거로 작성|확인된 사실만|출처로 확인된|참고하여 작성|각주 번호로 연결)[^()\\n]{0,80}" +
    // 또는 "(참고: …)", "(책 관련 각주 — …)" 처럼 모델이 스스로 붙인 주석 머리말로 시작하는 줄
    "|(?:참고|비고|각주|책 관련 각주|책 속 인상 깊은 구절)\\s*[:：—-][^()\\n]{0,160}" +
    ")\\)[\\[\\]\\d.\\s]*$"
);
// 괄호 없이 쓴 같은 종류의 작업 설명(실측 2026-10-21: "참고 근거: 위 문장들에 사용된 사실 근거는 본문에 괄호로 붙인 번호를 통해 확인할 수 있다.").
// 실측(2026-10-30, 실제 제출 결과물): "(근거 표시) 위의 연도별 수치와 국가 수준의 농도 변화는 … 확인한 값이다[1],." —
// 줄 전체가 괄호가 아니라 머리말만 괄호라 기존 두 패턴에 다 걸리지 않았다.
const BARE_META_LINE = /^\s*(?:참고\s*근거|근거\s*안내|출처\s*안내|작성\s*참고)\s*[:：].{0,200}$|^\s*(?:위|이)\s*(?:문장|내용|글)[^\n]{0,80}(?:번호|각주|출처)[^\n]{0,80}확인할\s*수\s*있다\.?\s*$|^\s*\(\s*(?:근거|출처)\s*(?:표시|표기|안내)\s*\)[^\n]{0,200}$/;
// 프롬프트가 알려 준 칸 이름이 글머리에 그대로 붙어 나온다 — "활동지 양식에 인터뷰 대상: …", "신문 양식에 질문과 답변: …"
// (실측 2026-11-01, 역사 신문 인터뷰). 칸 이름은 소제목이 맡고 본문은 내용만 써야 한다. 줄 전체를 지우지 않고 머리말만 뗀다.
const FORM_LEAD = /^(?:\s*[-*•]\s*)?(?:활동지|신문|시험지|평가지|답안지|양식지)?\s*양식에\s*(?:있는|적힌)?\s*[^:：\n]{1,24}\s*[:：]\s*/;

export function stripFormLead(content: string): { content: string; removed: number } {
  let removed = 0;
  const kept = content.split("\n").map((l) => {
    if (!FORM_LEAD.test(l)) return l;
    removed++;
    return l.replace(FORM_LEAD, "");
  });
  return { content: removed ? kept.join("\n") : content, removed };
}

export function stripMetaNoteLines(content: string): { content: string; removed: number } {
  let removed = 0;
  const bare = process.env.ESSAY_QUALITY_FIXES !== "off";
  const kept = content.split("\n").filter((l) => {
    const line = l.replace(/\[\d+\]/g, "");
    const strip = META_NOTE_LINE.test(line) || (bare && BARE_META_LINE.test(line));
    if (strip) removed++;
    return !strip;
  });
  return { content: removed ? kept.join("\n").replace(/\n{3,}/g, "\n\n") : content, removed };
}

// 소제목 없이 이어서 읽히는 글(논설문·감상문·편지 등)을 분석 단계가 "항목별 조사 자료"(sections)로 분류하는 변동이 실측됐다(같은 안내문이 어떤 때는 flowing, 어떤 때는 sections).
// 이런 글을 불릿 사실 나열로 쓰면 글이 아니라 메모가 된다 — 단계 이름이 줄글을 가리키면 sections를 flowing으로 바로잡는다(필수 항목은 그대로 누락 검사에 쓴다).
const PROSE_LABEL = /논설|논술|에세이|수필|감상문|독후감|칼럼|비평|편지|일기|연설문|발표문|스피치|소설|짧은\s*글|서평/;
export function isProseForm(el: { label: string }): boolean {
  return PROSE_LABEL.test(el.label);
}

// "탐구 보고서"·"조사 보고서"처럼 학생이 제출할 보고서 자체인 단계. 소제목(필수 항목) 구조는 유지하되 내용은 불릿 사실 메모가 아니라 문단으로 쓴다.
// 실측(2026-10-20, 8건 중 2건): 이런 단계가 "조사 자료" 규칙을 받아 불릿 나열 + "(해석)" 표기로 나왔다. "보고서 계획"·"자료 수집"처럼 재료 단계는 제외한다.
const REPORT_LABEL = /보고서|리포트|소논문/;
const REPORT_MATERIAL_LABEL = /자료\s*(?:수집|조사|정리)|계획|구상|개요|준비|양식/;
export function isFinalReportForm(el: { label: string }): boolean {
  return REPORT_LABEL.test(el.label) && !REPORT_MATERIAL_LABEL.test(el.label);
}

// "조사 자료" 규칙(불릿 사실 메모 + "(해석)")을 받아야 하는 재료 단계 — 뒤 단계가 가져다 쓸 자료를 모으는 단계만.
// 실측(2026-10-22): "친구의 고민 분석하기", "문제 해결 방안 쓰기", "책 처방전 쓰기"처럼 제출용 글인 단계까지 이 규칙을 받아 "- - (해석)" 메모로 나왔다.
const MATERIAL_STEP_LABEL = /자료\s*(?:수집|조사|정리)|사실\s*정리|정보\s*(?:수집|정리)|조사\s*(?:노트|활동지?|하기)?\s*$|탐구\s*(?:노트|자료)/;
export function isResearchMaterialStep(el: { label: string }): boolean {
  return MATERIAL_STEP_LABEL.test(el.label) && !REPORT_LABEL.test(el.label);
}

// 재료 단계를 한 줄 불릿 메모로 쓸지(메모형), 항목별 문단으로 쓸지(문단형, 기본).
// 안내문이 메모·키워드·개조식·한 줄씩을 **직접** 말할 때만 메모형이다 — "기록한다"·"정리한다"만으로는 메모로 보지 않는다
// (인권 저널은 "수행평가지에 기록"이라고만 했는데 메모형으로 나와 분량이 목표의 60~79%에 그쳤다. 저장된 분석 53종 중 재료 단계가 있는 것은 이 안내문과 역사-05 둘뿐).
// 이름이 "~노트"·"~메모"인 단계도 메모형이다. MATERIAL_FORM=notes면 항상 메모형(예전 방식).
const NOTE_STYLE = /개조식|메모|키워드|핵심\s*(?:어|낱말|단어)|불릿|글머리|한\s*줄씩|요점|노트/;
export function isNoteStyleMaterial(el: { label: string; description?: string }, noticeTexts: (string | undefined)[] = []): boolean {
  if (process.env.MATERIAL_FORM === "notes") return true;
  return NOTE_STYLE.test([el.label, el.description ?? "", ...noticeTexts].join("\n"));
}

// 필수 항목 중 "신뢰할 수 있는 출처 3개 이상", "참고 문헌" 같은 출처 목록 항목 — 글쓰기 모델에게 맡기면 확인 안 된 주소를 지어내거나(실측) 출처 목록 금지 규칙과 부딪혀 누락으로 잡힌다.
// 2026-11-15 정보-01: 안내문이 "참고한 기사 제목과 URL을 보고서 맨 아래에"라고 했고 분석이 "참고한 기사 제목"·"URL" 두 칸으로 냈다.
// 낱말(출처·참고문헌…)이 없어 출처 목록 항목으로 안 잡혔고, 모델이 **존재하지 않는 기사 제목 세 개**를 지어 쓰고 URL 칸은 비웠다.
const SOURCE_LIST_ITEM = /출처|참고\s*(?:문헌|자료|사이트)|참고한\s*(?:기사|자료|글|책|문헌|사이트|웹)|인용\s*자료|레퍼런스|references?/i;
/** "URL"·"링크"처럼 주소만 따로 칸이 된 항목. 제목 칸과 함께 있으면 한 목록으로 채운다. */
export function isUrlOnlyItem(item: string): boolean {
  return /^\s*(?:URL|링크|웹\s*주소|인터넷\s*주소|사이트\s*주소|출처\s*주소)\s*$/i.test(item);
}
export function isSourceListItem(item: string): boolean {
  return (SOURCE_LIST_ITEM.test(item) || isUrlOnlyItem(item)) && !/분석|비교|평가|신뢰도\s*(?:판단|비교)/.test(item);
}

/**
 * 출처 목록 항목은 시스템이 채우는데, 모델이 글 끝에 항목 이름만 덩그러니("출처", "### 출처", "**출처**:") 남기는 일이 있다(실측 2026-10-27: 시스템이 붙인 "### 출처" 바로 위에 "출처" 한 줄).
 * 글 맨 끝에 있는, 항목 이름만 적힌 줄을 지운다. 그 아래에 내용이 이어지는 소제목은 건드리지 않는다.
 */
export function stripTrailingItemHeading(content: string, item: string): string {
  const esc = item.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const bare = new RegExp(`^\\s*(?:#{1,4}\\s*)?(?:\\*\\*)?${esc}(?:\\*\\*)?\\s*[:：]?\\s*$`);
  const lines = content.replace(/\s+$/, "").split("\n");
  while (lines.length > 0 && bare.test(lines[lines.length - 1])) {
    lines.pop();
    while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  }
  return lines.join("\n");
}

/** 시스템이 실제로 확인한 출처로 출처 목록 항목을 채운다(모델이 쓰지 않는다). */
export function buildSourceListSection(item: string, sources: { title: string; url: string }[]): string {
  const lines = sources.map((s) => `- ${s.title?.trim() || hostOf(s.url)}: ${s.url}`);
  return `### ${item}\n${lines.join("\n")}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// 출처 확인 과정·면책을 적은 작업 메모(실측 2026-10-22, 외부 제작 경로): "(한국의 광복 날짜는 1945년 8월 15일임을 확인했다)",
// "(위 인터뷰는 … 재구성한 가상 대화입니다 …)", "### 인터뷰 출처·확인된 사실" 목록, "※ 위 세 출처는 …".
const WORK_NOTE_PAREN = /[ \t]*\((?:[^()\n]|\([^()\n]*\)){0,240}?(?:확인했|확인한\s*사실|확인된\s*사실|출처\s*[:：]|출처를\s*참|참고했|참조\s*[:：)]|재구성한|가상\s*(?:인터뷰|대화)|임을\s*밝힙니다)(?:[^()\n]|\([^()\n]*\)){0,240}?\)/g;
// 괄호 없는 "이 글은 … 자료를 …"는 작업 메모가 아니라 본문일 수 있다 — 실측(2026-10-27, 실제 안내문 개요): "이 글은 …을 목적으로 한다. … 자료를 만들기 위해 작성한다."가 통째로 지워져 "글의 목적" 항목이 비었다.
const WORK_NOTE_LINE = /^\s*(?:※|\*\s*참고|\(\s*(?:위|이)\s*(?:인터뷰|대화|글|기사|만평|광고|문장들?|내용|칸)(?:은|는|중|에)?)[^\n]{0,300}(?:출처|자료|링크|재구성|가상|확인|다듬)[^\n]*$/;
// 챗봇식 제안·작성 안내 줄: "(필요하면 … 다듬어 드립니다)", "(추가 안내 — 각 칸의 구성 요약)" 와 그 아래 목록, "(약 30자)" 같은 글자 수 표시.
const ASSISTANT_OFFER_LINE = /^\s*\(?[^\n]{0,120}(?:(?:다듬어|고쳐|수정해|바꿔|추가해|만들어|작성해|정리해|맞춰)\s*(?:드립니다|드릴게요|드릴\s*수\s*있습니다)|원하시면|필요하시면|요청하시면)[^\n]{0,80}\)?\s*$/;
const GUIDE_BLOCK_HEAD = /^\s*\((?:추가\s*안내|작성\s*안내|편집\s*메모|디자인[^)]{0,10}메모)[^)]*\)\s*$|^\s*(?:설명|주석|편집자\s*메모|메모)\s*\([^)]*메모[^)]*\)\s*[:：]\s*$/;
// 사실 노트·각주 표기 방식을 설명하는 줄(실측: "(문장 끝에 사실 노트 표기는 넣지 않음; 본문 문장에만 위의 각주 표기를 사용함)").
const NOTATION_NOTE_LINE = /^\s*\(?[^\n]{0,60}(?:사실\s*노트|각주\s*표기|F\d+\s*표기)[^\n]*\)?\s*$/;
const CHAR_COUNT_NOTE = /\s*\(\s*(?:(?:약\s*|총\s*)?\d{1,4}\s*(?:자|단어|words?)\s*(?:내외|안팎)?|(?:word\s*count|글자\s*수|단어\s*수|총\s*단어)\s*[:：]?\s*\d{1,5}\s*(?:자|단어|words?)?)\s*\)/gi;
const SOURCE_HEADING = /^#{2,4}\s*[^\n]{0,30}(?:출처|확인된\s*사실|참고\s*자료)[^\n]{0,30}$|^\(?\s*본문에서\s*(?:인용|사용)한[^\n]{0,40}출처[^\n]*\)?\s*$/;
export function stripWorkNotes(content: string): { content: string; removed: number } {
  let removed = 0;
  const lines = content.split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SOURCE_HEADING.test(line.trim())) {
      // 출처 소제목과 그 아래 목록(다음 소제목·빈 줄 뒤 본문 전까지)
      removed++;
      while (i + 1 < lines.length && (/^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i + 1]) || lines[i + 1].trim() === "")) i++;
      continue;
    }
    if ((WORK_NOTE_LINE.test(line) || ASSISTANT_OFFER_LINE.test(line) || NOTATION_NOTE_LINE.test(line)) && !/학생 감상 초안/.test(line)) {
      removed++;
      continue;
    }
    if (GUIDE_BLOCK_HEAD.test(line)) {
      removed++;
      while (i + 1 < lines.length && (/^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i + 1]) || lines[i + 1].trim() === "")) i++;
      continue;
    }
    // "(학생 감상 초안 …)" 표시가 바로 다음 소제목 앞에 혼자 떠 있으면(그 소제목 아래에 같은 표시가 또 있다) 지운다 — 실측: 카드뉴스에 두 번 연달아 나옴.
    if (/^\s*\(학생 감상 초안[^)]*\)\s*$/.test(line)) {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === "") j++;
      if (j < lines.length && /^#{2,4}\s/.test(lines[j].trim())) {
        removed++;
        continue;
      }
    }
    // "출처(사실 표기 문장 끝):[1]"처럼 번호만 든 출처 줄 — 번호는 바로 앞 줄 끝으로 옮긴다(실측: 카드뉴스 칸마다).
    const markerOnly = /^\s*(?:[-*•]\s*)?출처[^:：\n]{0,30}[:：]\s*((?:\[\d+\])+)\s*\.?\s*$/.exec(line);
    if (markerOnly && kept.length > 0) {
      removed++;
      kept[kept.length - 1] = kept[kept.length - 1].replace(/\s*$/, "") + markerOnly[1];
      continue;
    }
    kept.push(line);
  }
  let out = kept.join("\n");
  out = out.replace(WORK_NOTE_PAREN, () => {
    removed++;
    return "";
  });
  out = out.replace(CHAR_COUNT_NOTE, () => {
    removed++;
    return "";
  });
  // 밑줄 표시 <u>…</u>는 그대로 남긴다 — 화면이 remarkUnderline으로 실제 밑줄을 그린다(src/lib/markdown/underline.ts).
  // 예전에는 굵게로 바꿨는데, 안내문이 밑줄을 요구하는 과제(공통영어2 어법 3종)에서 그 항목이 0점이 된다.
  if (removed === 0) return { content, removed };
  return { content: out.replace(/[ \t]+([.,])/g, "$1").replace(/\.\s*\./g, ".").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

/**
 * 『책 제목』·《제목》 바로 뒤 조사를 제목 끝 글자의 받침에 맞춘다 — 실측(2026-10-22): "『사일구』은". 제목 끝이 한글이 아니면 건드리지 않는다.
 */
export function fixJosaAfterTitle(content: string): { content: string; changed: number } {
  const PAIRS: Record<string, [string, string]> = { 은: ["은", "는"], 는: ["은", "는"], 이: ["이", "가"], 가: ["이", "가"], 을: ["을", "를"], 를: ["을", "를"], 과: ["과", "와"], 와: ["과", "와"] };
  let changed = 0;
  const out = content.replace(/([『《])([^』》\n]{1,60})([』》])(은|는|이|가|을|를|과|와)(?![가-힣])/g, (m, open: string, title: string, close: string, josa: string) => {
    const last = title.trim().slice(-1);
    const code = last.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return m;
    const hasBatchim = code % 28 !== 0;
    const right = PAIRS[josa][hasBatchim ? 0 : 1];
    if (right === josa) return m;
    changed++;
    return `${open}${title}${close}${right}`;
  });
  return { content: changed ? out : content, changed };
}

/**
 * 출처 번호가 붙은 사실 문장의 전달형 꼬리("…태어났다는 기록이 있다[3]")를 단정형("…태어났다[3]")으로 바꾼다.
 * 실측(2026-10-22, 30회 테스트): 프롬프트 규칙만으로는 8건 중 4건에서 이런 꼬리가 남았다. 각주가 근거를 이미 보여 주므로 뜻은 그대로다.
 * 각주가 없는 문장은 건드리지 않는다(근거가 안 붙은 내용을 단정으로 바꾸면 안 된다).
 */
export function reduceReportedSpeech(content: string): { content: string; changed: number } {
  let changed = 0;
  const out = content.replace(/([가-힣])다는\s*(?:기록|보도|분석|평가|설명|지적|연구\s*결과)(?:이|가)\s*(?:있다|남아\s*있다)((?:\[\d+\])+)/g, (_m, last: string, markers: string) => {
    changed++;
    return `${last}다${markers}`;
  });
  return { content: changed ? out : content, changed };
}

/**
 * 본문에 남은 주소 표기를 지운다 — "(UNEP: https://…)", "[제목](https://…)", 맨 주소. 출처는 화면이 검증 결과와 함께 따로 보여 주고,
 * 본문 속 주소는 검색이 실제로 연 페이지인지 확인되지 않은 것이다(실측: 출처 0개인 글에 주소 13개가 본문에 그대로 남음).
 */
export function stripInlineUrls(content: string): { content: string; removed: number } {
  // 코드 펜스 안의 "http://"·빈 괄호 `()`는 코드의 일부다(실측 2026-11-23: 파이썬 코드의 "http" 비교와 `.lower()`가 지워짐) — 펜스 밖만 다듬는다.
  if (content.includes("```")) {
    let total = 0;
    const out = mapOutsideCodeFences(content, (prose) => {
      const r = stripInlineUrls(prose);
      total += r.removed;
      return r.content;
    });
    return total ? { content: out, removed: total } : { content, removed: 0 };
  }
  let removed = 0;
  const count = () => {
    removed++;
    return "";
  };
  let out = content.replace(/\[([^\]\n]{1,160})\]\(https?:\/\/[^)\s]+\)/g, (_m, text: string) => {
    removed++;
    return text;
  });
  out = out.replace(/[ \t]*\((?:[^()\n]*?)https?:\/\/[^\s()]+(?:[^()\n]*)\)/g, count);
  out = out.replace(/[ \t]*https?:\/\/[^\s)\]]+/g, count);
  if (removed === 0) return { content, removed };
  return { content: out.replace(/[ \t]+([.,;:])/g, "$1").replace(/\(\s*\)/g, "").replace(/[ \t]+$/gm, ""), removed };
}

/**
 * 문장 앞의 "첫째,/둘째,/셋째로" 같은 서수 나열 표지를 정리한다. 문체 규칙에서 금지하는데도 실측(2026-10-24, 30회)에서 87번 나왔다 —
 * 프롬프트로는 안 지켜져 코드로 정리한다. 그냥 지우면 "중심 내용은 세 가지다. A이다. B를 지적한다."처럼 이음새 없는 문장 나열이 되어서
 * (실측 2026-10-24) 문장 앞 표지는 "먼저 / 다음으로·또한 / 마지막으로"로 바꾸고, 목록 줄("- 셋째:")의 표지만 지운다(목록 기호가 이미 나열한다).
 * "첫째 아이"처럼 쉼표 없는 낱말은 건드리지 않는다. ORDINAL_STYLE=strip이면 예전처럼 전부 지운다.
 */
const ORDINAL_RE =
  /(^|\s|\*\*)(?:(첫째|둘째|셋째|넷째|다섯째)로?\s*[,:]|(첫째|둘째|셋째|넷째|다섯째)로\s|(첫|두|세|네|다섯) 번째로\s*,?)\s*/g;
const ORDINAL_N: Record<string, number> = { 첫째: 1, 둘째: 2, 셋째: 3, 넷째: 4, 다섯째: 5, 첫: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 };

export function stripOrdinalEnumerators(content: string): { content: string; changed: number } {
  const matches = [...content.matchAll(ORDINAL_RE)];
  if (matches.length === 0) return { content, changed: 0 };
  const nums = matches.map((m) => ORDINAL_N[m[2] ?? m[3] ?? m[4]] ?? 1);
  // 1부터 다시 시작하면 새 나열이다 — 나열마다 마지막 번호를 구한다.
  const seriesMax: number[] = [];
  for (let i = 0; i < nums.length; ) {
    let j = i + 1;
    while (j < nums.length && nums[j] > nums[j - 1]) j++;
    const max = nums[j - 1];
    for (let k = i; k < j; k++) seriesMax.push(max);
    i = j;
  }
  const strip = process.env.ORDINAL_STYLE === "strip";
  let idx = 0;
  const out = content.replace(ORDINAL_RE, (_m, lead: string, _a, _b, _c, offset: number, whole: string) => {
    const i = idx++;
    const lineStart = whole.lastIndexOf("\n", offset - 1) + 1;
    const onListLine = /^\s*(?:[-*•]|\d+[.)])\s*$/.test(whole.slice(lineStart, offset + lead.length));
    if (strip || onListLine) return lead;
    const n = nums[i];
    const max = seriesMax[i];
    const word = n === 1 ? "먼저" : n === max ? (max === 2 ? "또한" : "마지막으로") : "다음으로";
    return `${lead}${word} `;
  });
  return { content: out, changed: matches.length };
}

/**
 * 안내문이 "학생이 미리 준비한다"고 말한 시각 자료 이름을 읽는다.
 * 실측(2026-11-03, 역사 신문): "사진·그림·지도는 미리 준비할 수 있으며, 직접 그린 그림도 가능하다",
 * "사진·그림·지도는 양식에 맞춰 준비한다". 이런 말이 있을 때만 "무엇을 준비하라"는 한 줄을 붙인다.
 * 금지 문장("사진 출력 ×")에는 걸리지 않게 준비·활용을 말하는 문장만 본다.
 */
const VISUAL_NAME = /사진|그림|지도|삽화|도표|그래프|인포그래픽/g;
const PREPARE = /준비|마련|구해|가져오|붙일|활용할\s*수\s*있/;
const FORBID = /없|불가|금지|말\s*것|×|x\b/i;

/**
 * 안내문이 **어느 칸에** 사진·그림을 준비하라고 했는지까지 가려 읽는다.
 *
 * 왜(2026-11-16, 사용자가 쓴 한국사 신문 결과물34): "머리기사에 사진·그림·지도는 미리 준비할 것"이라는 **전체 요구사항**
 * 한 문장이 모든 단계에 똑같이 적용돼 인터뷰·사설·만평 칸마다 "이 칸 옆에 넣을 사진·그림·지도를 준비하세요"가
 * 붙었다. 양식지에 사진 자리가 있는 칸은 머리기사 하나뿐이다.
 *
 * 규칙: ① 그 칸 자신의 설명(ownText)은 그대로 읽는다 ② 전체 문장은 **칸 이름을 하나라도 말하면** 그 칸들에만,
 * 칸 이름을 아무것도 말하지 않으면(칸이 하나뿐인 과제의 "사진은 미리 준비") 예전처럼 모든 칸에 적용한다.
 */
function labelTokens(label: string): string[] {
  return label
    .split(/[\s/·,()]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/** 작성 기준 글("머리기사: …. 인터뷰: …")에서 이 칸 이름으로 시작하는 토막만 잘라 낸다. 없으면 빈 글. */
function guideSegmentFor(guide: string | undefined, ownLabel: string, allLabels: string[]): string {
  if (!guide) return "";
  const names = [ownLabel, ...allLabels.filter((l) => l !== ownLabel)].map((l) => l.replace(/\s+/g, "\\s*").replace(/[/·]/g, "[/·]?"));
  const start = new RegExp(`(?:^|[.\\s])${names[0]}\\s*[:：]`).exec(guide);
  if (!start) return "";
  const from = start.index + start[0].length;
  const rest = guide.slice(from);
  const next = names.slice(1).map((n) => new RegExp(`(?:^|[.\\s])${n}\\s*[:：]`).exec(rest)?.index ?? Infinity);
  return rest.slice(0, Math.min(...next, rest.length));
}

export function studentPreparedVisualsForStep(
  ownLabel: string,
  allLabels: string[],
  sharedTexts: (string | undefined)[],
  ownText?: string,
  guide?: string
): string[] {
  const found = new Set(studentPreparedVisuals([ownText]));
  const tokensByLabel = allLabels.map((l) => ({ label: l, tokens: labelTokens(l) }));
  // 칸 이름을 말하지 않는 문장("사진·그림·지도는 미리 준비할 것")은, 칸이 여럿이면 **자기 칸 설명이 시각 자료를 말하는 칸**에만 건다.
  // (분석 실행마다 안내문 문장에 칸 이름이 있기도 없기도 했다 — 2026-11-16 신문 두 번째 재현에서 인터뷰·사설에 다시 붙었다.)
  const ownMentionsVisual = new RegExp(VISUAL_NAME.source).test(`${ownText ?? ""} ${guideSegmentFor(guide, ownLabel, allLabels)}`);
  for (const t of sharedTexts) {
    if (!t) continue;
    for (const sentence of t.split(/(?<=[.。!?])\s*|\n+/)) {
      const named = tokensByLabel.filter((x) => x.tokens.some((tok) => sentence.includes(tok)));
      if (named.length > 0 && !named.some((x) => x.label === ownLabel)) continue;
      if (named.length === 0 && allLabels.length >= 2 && !ownMentionsVisual) continue;
      for (const v of studentPreparedVisuals([sentence])) found.add(v);
    }
  }
  return [...found];
}

export function studentPreparedVisuals(texts: (string | undefined)[]): string[] {
  const found = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const sentence of t.split(/(?<=[.。!?])\s*|\n+/)) {
      if (!PREPARE.test(sentence) || FORBID.test(sentence)) continue;
      for (const m of sentence.matchAll(VISUAL_NAME)) found.add(m[0]);
    }
  }
  return [...found];
}

/**
 * 한 영역의 글 안에 **다른 영역을 소제목으로 만들어 넣은 부분**을 뗀다.
 *
 * 왜(2026-11-10, 저장 분석 신문 3회 중 3회): 정답 채점이 "한 영역의 글 안에 다른 영역의 내용이 통째로
 * 들어가 있지 않다"로 떨어졌다. 실제 모양은 머리기사 안의 `### 광고 — 신문`이었다 —
 * 만평/광고 칸은 따로 멀쩡히 썼는데 머리기사가 광고를 하나 더 만들었다.
 * 프롬프트에는 이미 "다른 영역(머리기사·인터뷰·사설/칼럼·만평/광고)의 내용을 여기에 쓰지 말 것"이 있다.
 * 지시로 안 막히니 코드가 뗀다.
 *
 * **다른 영역의 이름이 소제목 자체일 때만** 뗀다 — 기사 본문이 광고를 언급하는 것("광고 수입이 줄었다")은
 * 건드리지 않는다. 그 영역이 이 결과물에 실제로 있는 단계일 때만 본다(이름만 비슷한 과제에 걸리지 않게).
 */
export function stripOtherAreaSubsections(
  content: string,
  ownLabel: string,
  otherLabels: string[]
): { content: string; removed: string[] } {
  const words = new Set<string>();
  for (const l of otherLabels) {
    if (l === ownLabel) continue;
    for (const w of l.split(/[\/·,]/).map((x) => x.trim())) if (w.length >= 2) words.add(w.replace(/\s/g, ""));
  }
  if (words.size === 0) return { content, removed: [] };
  const lines = content.split("\n");
  const removed: string[] = [];
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const h = /^\s*###\s+(.+?)\s*$/.exec(line);
    if (h) {
      const name = h[1].replace(/[*_]/g, "").replace(/\s/g, "");
      // 소제목이 다른 영역 이름으로 **시작**할 때만("광고 — 신문", "만평: …"). 문장 속 언급은 소제목이 아니다.
      const hit = [...words].some((w) => name.startsWith(w) || name.startsWith(`${w}—`) || name.startsWith(`${w}-`));
      skipping = hit;
      if (hit) {
        removed.push(h[1].trim());
        continue;
      }
    } else if (/^\s*##\s+\S/.test(line)) {
      skipping = false;
    }
    if (!skipping) out.push(line);
  }
  if (removed.length === 0) return { content, removed: [] };
  return { content: out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

/**
 * "제작 참고" 소제목 **줄만** 떼고 그 아래 내용은 칸에 남긴다.
 *
 * 왜(2026-11-10, `postprocess-audit.ts`가 찾음): 그림 칸(만평)은 "무엇을 그릴지"가 곧 칸 내용이라
 * `splitProductionNotes`를 돌리지 않게 했는데, 그러면 모델이 쓴 `### 제작 참고`라는 **라벨이 그대로 남는다**
 * (저장된 결과물 3편에서 확인). 학생이 그 칸에 "제작 참고"라고 적게 된다.
 * 라벨은 우리 내부 약속이고 내용은 학생에게 필요한 것이므로, 줄만 뗀다.
 */
export function dropProductionNotesHeading(content: string): { content: string; dropped: boolean } {
  const re = new RegExp(`^#{2,4}[ \t]*${PRODUCTION_NOTES_HEADING}[^\n]*$`, "m");
  if (!re.test(content)) return { content, dropped: false };
  return {
    content: content
      .replace(re, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    dropped: true,
  };
}

/**
 * 출처 목록을 글에 넣는다. 모델이 이미 "참고문헌" 같은 목록 소제목을 직접 써 놓았으면 **그 자리를 시스템 목록으로 바꾸고**(안내문이 정한 순서 그대로)
 * 다른 목록 소제목은 지운다 — 예전에는 맨 끝에 하나를 더 붙여 참고문헌이 두 번, 요약 뒤에 나왔다(2026-11-15 과학-01).
 * 모델이 쓴 목록은 확인 안 된 제목·연도를 지어낸 것이라 버리고 코드가 확인한 출처로만 채운다.
 */
export function placeSourceList(content: string, item: string, sectionMd: string): string {
  const lines = content.replace(/\s+$/, "").split("\n");
  const isHead = (l: string) => /^#{2,4}\s+\S/.test(l);
  const heads = lines.map((l, i) => (isHead(l) && isSourceListItem(l.replace(/^#+\s*/, "").trim()) ? i : -1)).filter((i) => i >= 0);
  // 모델이 목록 대신 "출처: 본문 각주[1][2]" 같은 한 줄만 적어 둔 경우 그 줄을 떼고 목록을 붙인다(2026-11-15 과학-12: 이 줄과 목록이 함께 나왔다).
  const withoutNote = content.replace(/\s+$/, "").replace(/\n+\s*(?:출처|참고\s*문헌|참고\s*자료)\s*[:：][^\n]*(?:\[\d+\])+[^\n]*\s*$/, "");
  if (heads.length === 0) return `${stripTrailingItemHeading(withoutNote, item)}\n\n${sectionMd}`;
  const out: string[] = [];
  let i = 0;
  let placed = false;
  while (i < lines.length) {
    if (!heads.includes(i)) {
      out.push(lines[i++]);
      continue;
    }
    let j = i + 1;
    while (j < lines.length && !isHead(lines[j])) j++;
    if (!placed) {
      out.push(...sectionMd.split("\n"), "");
      placed = true;
    }
    i = j;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "");
}

// ── 본문 안에 소제목 없이 끼어든 "제작 참고: …" 줄 ───────────────────────────────────────────────
// 2026-11-16 역사-03: 논술 본문 한가운데에 "제작 참고: 논술 양식에 붙일 사진 1: …" 줄이 그대로 들어가 학생이 옮겨 적는 글이 됐다.
// "### 제작 참고" 소제목만 찾던 `splitProductionNotes`가 이 모양을 못 봤다. 줄이 이 말로 시작하면 본문에서 떼어 제작 참고로 보낸다.
const INLINE_NOTE_LINE = /^\s*(?:[-*•]\s*)?(?:\*\*)?제작\s*참고(?:\*\*)?\s*[:：]\s*(.+)$/;

export function splitInlineProductionNotes(content: string): { body: string; notes: string | null } {
  const kept: string[] = [];
  const notes: string[] = [];
  for (const line of content.split("\n")) {
    const m = INLINE_NOTE_LINE.exec(line);
    if (m) notes.push(m[1].trim());
    else kept.push(line);
  }
  if (notes.length === 0) return { body: content, notes: null };
  const body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // 떼면 칸이 비는 경우에는 떼지 않는다(위와 같은 이유).
  if (body.replace(/^\s*#{1,6}\s.*$/gm, "").replace(/\s/g, "").length < 10) return { body: content, notes: null };
  return { body, notes: notes.join("\n") };
}
