// 안내문에 분량이 없을 때 단계별로 "필요한 내용을 다 담는 데 알맞은" 분량 범위를 정한다.
// 모든 단계에 같은 글자 수를 주지 않는다: 단계의 역할(조사 자료·신문·소감·발표문 …)과 다뤄야 할 항목 수로 정하고,
// 이 값은 생성 지시용 가이드일 뿐 강제 기준이 아니다(강제는 안내문이 명시한 분량만 — 부족 여부는 필수 항목 충족으로 본다).
// alias import 없음 — node:test에서 바로 불러올 수 있게.
import { inferDeliverableForm, isResearchMaterialStep } from "./deliverable.ts";
import { qualityFixesOn, formRequirementsOn, lineLengthOn, lengthTargetOn, boxLengthOn, tableFormOn } from "./quality-flags.ts";
import { pageLengthForElement } from "./page-length.ts";
import { pageLengthOn } from "./quality-flags.ts";
import { hasSizeLimit, isSceneLikeElement, isSceneListElement, requirementsForElement } from "./form-requirements.ts";
import { boxLengths, isDrawingBox } from "./box-lines.ts";
import { axisColumnCount, isTableForm, tableColumns, tableRowLabels, PER_CELL_MIN, PER_CELL_MAX, DEFAULT_ROWS } from "./table-form.ts";
import { handwriteBudget, clampToHandwrite, stepHandwriteBudget } from "./handwrite-budget.ts";
import { lengthFromAnalyzeOn, type LengthEstimate } from "./length-estimate.ts";
import { newspaperSectionLabels } from "./deliverable.ts";
import { itemBoxPlan, type FormBox } from "./box-pct.ts";

export type LengthRole =
  | "material" // 항목별 조사 자료(소제목 구조)
  | "qa_list" // 문항(질문)마다 답을 쓰는 단계 — 문항당 2~3문장
  | "report_sections" // 항목 소제목이 있는 제출용 보고서(항목마다 문단)
  | "newspaper"
  | "form_box" // 신문·양식의 **영역 한 칸**(머리기사·인터뷰·사설처럼 한 지면을 나눠 맡은 칸)
  | "attachment" // 자료를 붙이고 설명만 적는 칸(기사 스크랩 등)
  | "reflection" // 소감·느낀 점·후기·성찰
  | "reason" // 선정 이유·동기
  | "slogan" // 문구·슬로건·캐치프레이즈
  | "script" // 발표문·대본·연설
  | "report" // 보고서·논설문·감상문·에세이·비평
  | "short_answer" // 짧은 서술형 답변(답안 칸·한 줄 입장·옳고 그름 표시)
  | "plan" // 계획·개요·설계
  | "scenes" // 장면 번호 소제목(스토리보드·컷)으로 쓰는 단계 — 장면마다 화면·대사 한두 문장
  | "table" // 양식이 **표**인 칸(비교표·분석표·채점 기준표) — 칸 이름은 소제목이 아니라 **열**이다
  | "general";

export interface PlanElement {
  label: string;
  description: string;
  items_format?: "sections" | "flowing";
  required_items?: string[];
}

export interface LengthPlan {
  role: LengthRole;
  min: number;
  max: number;
  /** 사람이 읽는 근거(프롬프트·로그용) */
  basis: string;
}

/**
 * 역할을 정할 때 함께 봐야 하는 과제 전체 정보. 단계 이름만 보면 **같은 지면의 칸들이 서로 다른 역할**이 된다 —
 * 실측(2026-11-08, 채점된 결과물 9개 전수): 한 신문에서 머리기사→newspaper(목표 1,200자),
 * 인터뷰→report_sections(1,380자), 사설/칼럼→**report(2,025자)**로 갈렸는데 만점 결과물의 실제 분량은
 * 930·687·**362자**였다(사설은 5.6배 어긋남). 칸 세 개가 역할 세 개를 받은 것이다.
 */
export interface RoleCtx {
  topic?: string;
  siblings?: { label: string; description: string }[];
  /** 안내문 글 — 칸 수를 개수 조건에서 읽으려면 필요하다(항목 수로 세면 분석이 펼칠 때마다 흔들린다). */
  requirements?: string[];
  guide?: string;
  labels?: string[];
  /** 안내문 전사(core_task_info.notice_text) — 손글씨 예산 관문만 읽는다. */
  notice?: string;
  /** 안내문의 모든 단계 — 글 단계들의 계획 총량을 맞추려면 형제 단계의 항목·유형까지 알아야 한다(planLength). */
  elements?: (PlanElement & { type?: string; target_length?: unknown })[];
  /** 결과물을 영어로 쓴다(화면 언어 English) — 역할별 기본 글자 수는 한국어 기준이라 영어는 약 2.5배로 키운다(planLength). */
  english?: boolean;
}

/**
 * 자료를 **붙이는** 것이 본체인 단계인가(기사 스크랩 등). 글은 제목·출처와 짧은 설명뿐이다.
 * **단계 이름만 본다** — 설명에는 "사진·그림은 미리 준비하여 붙인다"처럼 붙이는 말이 딴 칸(머리기사)에도
 * 섞여 있다. 그리고 `isOwnRecordStep`(빈칸 규칙용)을 재사용하면 "자료 수집"처럼 글이 본체인 조사 단계까지
 * 걸린다(실측: 자료 수집 단계는 만점 결과물이 1,095자다).
 */
export function isAttachmentStep(el: { label: string }): boolean {
  return /스크랩|오려\s*붙|붙이기|부착/.test(el.label);
}

/**
 * 이 단계가 몇 **칸**인가(장면·컷·카드·칸). 안내문의 개수 조건에서 읽는다 — 분석이 필수 항목을
 * 펼치는 방식(칸마다 "시각 자료"+"간략한 글"로 두 줄)에 따라 항목 수가 흔들리므로 항목 수로 세면 안 된다.
 */
function sceneCount(el: PlanElement, ctx?: RoleCtx): number | null {
  const reqs = ctx?.requirements && ctx?.labels ? requirementsForElement(el as never, ctx.requirements, ctx.guide, ctx.labels) : [];
  for (const r of reqs as { word?: string; min?: number; max?: number; perItem?: boolean }[]) {
    if (r.perItem) continue;
    if (!/장면|컷|칸|카드|쪽|면/.test(r.word ?? "")) continue;
    const n = r.max && r.max >= 2 ? r.max : r.min;
    if (n && n >= 2 && n <= 30) return n;
  }
  // 필수 항목이 "장면 1…N"으로 펼쳐져 있으면 그 개수가 칸 수다.
  const numbered = (el.required_items ?? []).filter((i) => /^\s*(?:장면|컷|카드|칸)\s*\d+/.test(i)).length;
  return numbered >= 2 ? numbered : null;
}

export function lengthRoleOf(el: PlanElement, ctx?: RoleCtx): LengthRole {
  const label = el.label;
  const text = `${el.label} ${el.description}`;
  // 한 지면을 나눠 맡은 칸이면 칸 하나의 분량이다(newspaperSectionLabels는 이미 네 영역을 다 잡아 준다).
  if (ctx?.siblings && ctx.siblings.length > 1) {
    const sections = newspaperSectionLabels(ctx.topic ?? "", ctx.siblings);
    if (sections.includes(el.label)) return "form_box";
  }
  // 자료를 붙이고 설명만 적는 칸 — 본체가 글이 아니다. 만점 결과물 실측 170·202자인데 역할 표는 1,200자를 줬다(5.9배).
  if (isAttachmentStep(el)) return "attachment";
  // 양식이 표인 칸은 "소제목 N개 × 항목당 대여섯 문장"이 아니다 — 실측(2026-11-11): 사회 "사례 분석표"가
  // 그 공식으로 640~1,200자를 받아 소제목 10개 산문 3,000자가 됐고, 수학 "분석적 채점 기준표"는 800~1,500자를
  // 받아 표 줄 0개인 1,104자가 됐다. 표는 칸 수(열×줄)로 잰다.
  if (tableFormOn() && isTableForm(el, ctx?.guide)) return "table";
  if (inferDeliverableForm(el) === "newspaper") return "newspaper";
  if (formRequirementsOn() && isSceneListElement(el)) return "scenes";
  // 개요·계획은 항목이 여럿이어도 보고서가 아니다 — 항목 수로만 정하면 "개요"에 보고서 분량(항목 7개 × 250~450 = 1,750~3,150자)이 붙어
  // 실제로 2,000~2,700자짜리 개요가 나왔다(실측 2026-10-29, 26회 중앙 2,481자). 라벨이 개요·계획이면 계획 분량을 먼저 적용한다.
  if (/계획|개요|설계|구상|기획/.test(label) && !/보고서|논설|논술|에세이|소논문/.test(label)) return "plan";
  // 문항마다 답하는 단계("문항 1~8에 각각 답한다")는 항목당 2~3문장이다 — 보고서 항목(대여섯 문장)으로 재면 11문항이 4,200자가 된다(2026-11-15 정보-03).
  if (/문항[^.\n]{0,14}각각\s*(?:답|작성|설명)|각\s*문항(?:에|마다)/.test(text) && (el.required_items?.length ?? 0) >= 4) return "qa_list";
  // 항목이 전부 "문제 N"·"문항 N"이면 문제 목록이다 — 항목당 대여섯 문장(보고서)이 아니다(한문-01 문제 20개가 1,500~2,400자 기준을 받았다, 2026-11-16).
  if ((el.required_items?.length ?? 0) >= 4 && (el.required_items ?? []).every((i) => /^(?:문제|문항)\s*\d+$/.test(i.trim()))) return "qa_list";
  // 칸 하나에 짧게 답하는 단계 — 역할 표의 기본 800~1,600자는 "한 줄에 입장 쓰기"·"옳고 그름 표시"·"자기 평가표 점수"에도 그대로 붙었다.
  // 2026-11-19 34종 점검(ChatGPT식 기준선 대 우리 계획 총량): 이런 단계가 낀 안내문이 계획 총량 2~6배로 벗어난 안내문의 공통점이었다
  // (과학-02 5.9배: 답안 칸 단계 넷이 각 800~1,350자 / 사회-05 2.1배 / 과학-07 4.1배: 자기 평가표가 1,150~2,100자).
  // 소제목 항목이 있는 단계(위 sections)는 항목 수로 재므로 여기는 **항목이 없거나 표시·평가표인 단계**만 본다.
  {
    const answerBox = /답안\s*칸/.test([...(ctx?.requirements ?? []), ctx?.guide ?? ""].join(" "));
    if (/자기\s*평가|상호\s*평가|동료\s*평가|자가\s*진단/.test(label) && /평가표|점수|합계|\d\s*\/\s*\d/.test(text)) return "qa_list";
    // 2026-11-20 역효과 점검(34종): ① 역사-04 **회고록**이 300~500자로 분류됐다(글 속 "표시한다") ② 과학-09 실험 절차가 작은 답이 됐다("스포이드에 표시하고" — 실험 동작).
    // 그래서 글쓰기가 본문인 단계는 작은 답에서 빼고, "표시"는 **답을 표시한다**는 꼴(○·X·옳음·정답 근처)만 본다. 안내문 전체의 "답안 칸"(answerBox)은 그대로 둔다(과학-02 정당한 경우).
    const longForm = /회고|일기|편지|논술|논설|보고서|에세이|소논문|비평|감상문|독후감|칼럼|발표|대본|소감|성찰|글쓰기|작문/.test(label);
    const marksAnswer = /한\s*줄에|옳고\s*그름|○\s*×|O\s*\/\s*X|옳은\s*것만\s*고|(?:○|×|X|O|옳|맞|정답|답)[^.\n]{0,15}표시/.test(text);
    if (!longForm && (el.required_items?.length ?? 0) < 2 && (answerBox || marksAnswer)) return "short_answer";
  }
  if (el.items_format === "sections" && (el.required_items?.length ?? 0) >= 2) return qualityFixesOn() && !isResearchMaterialStep(el) ? "report_sections" : "material";
  if (/소감|느낀\s*점|후기|성찰|반성|다짐/.test(label)) return "reflection";
  if (/선정\s*이유|선택\s*이유|동기|이유\s*작성/.test(label)) return "reason";
  if (/문구|슬로건|캐치|표어|제목\s*짓/.test(label)) return "slogan";
  if (/발표|대본|스피치|연설|speech/i.test(text)) return "script";
  if (/보고서|논설|논술|에세이|소논문|비평|감상문|독후감|칼럼/.test(text)) return "report";
  if (/계획|개요|설계|구상|기획/.test(label)) return "plan";
  return "general";
}

/** 항목 수가 많을수록 늘어나는 폭(항목당 가산). */
const PER_ITEM = 140;

// 평가 기준 개수로 상한을 줄이는 규칙은 넣지 않는다(2026-11-06 시도 후 제거): 기준 개수를 문장 매칭으로 세면 부정확해서
// 8장면 스토리보드가 "500~500자"가 됐다. 짧게 나오는 문제를 키우므로 기준 수 → 분량 규칙은 만들지 않는다.
function planOne(el: PlanElement, ctx?: RoleCtx): LengthPlan {
  const plan = rolePlanLength(el, ctx);
  // **교실에서 손으로 쓰는 평가면 쓸 수 있는 시간이 상한이다**(handwrite-budget.ts).
  // 사용자 실사용(2026-11-12): 과학 탐구보고서가 2,181자로 나왔는데 그 과제는 "2차시 개별 평가, 시험 대형"이다 —
  // 40~50분에 손으로 옮겨 적을 수 없는 양이다. 만점 실측(1,307~1,501자)이 바로 "한 차시에 쓸 수 있는 양"이었다.
  // 차시마다 쓰는 시간이 적힌 안내문은 **그 단계의 시간**이 먼저다(handwrite-budget.ts stepHandwriteBudget) — 단계마다 시간이 따로라 칸 나눔도 하지 않는다.
  const ownTime = ctx?.notice ? stepHandwriteBudget(el, ctx.notice, ctx.labels?.indexOf(el.label) ?? -1, ctx.labels?.length ?? -1) : null;
  const budget = ownTime ?? handwriteBudget([ctx?.guide, ...(ctx?.requirements ?? []), el.description, ctx?.notice]);
  // **한 지면을 나눠 맡은 칸들은 예산도 나눠 쓴다.** 실측(2026-11-12, length-standard 표): 신문은 네 칸을
  // 한 차시에 쓰는데 상한 1,350자가 칸마다 따로 걸려 총합이 2,400자가 됐다 — 한 차시에 쓸 수 없는 양이다.
  // 만점 실행의 칸이 167~300자였던 것이 "네 칸이 한 차시를 나눠 쓴 결과"다.
  // 차시가 다른 단계(과학 1차시 실험 / 2차시 보고서)는 저마다 한 차시를 쓰므로 나누지 않는다.
  const sharesPage = plan.role === "form_box" || plan.role === "attachment";
  const sharing = sharesPage && !ownTime ? Math.max(1, ctx?.siblings?.length ?? 1) : 1;
  const shared = budget && sharing > 1 ? { ...budget, chars: Math.round(budget.chars / sharing) } : budget;
  const capped = clampToHandwrite({ min: plan.min, max: plan.max }, shared);
  if (!capped.clamped || !shared) return plan;
  return {
    ...plan,
    min: capped.min,
    max: capped.max,
    basis: plan.basis + " → 손으로 쓸 시간에 맞춤(" + shared.basis + (sharing > 1 ? ", 칸 " + sharing + "개가 나눠 씀" : "") + ")",
  };
}

/** 문서형 역할(보고서 항목·일반 글·성찰·개요)의 기본 분량을 올린 값을 쓸지. 손글씨 시간·칸 줄 수·안내문이 말한 분량이 있으면 그쪽이 먼저라 영향이 없다. */
export function lengthRaiseOn(): boolean {
  return process.env.LENGTH_RAISE !== "off";
}

function rolePlanLength(el: PlanElement, ctx?: RoleCtx): LengthPlan {
  const role = lengthRoleOf(el, ctx);
  const items = el.required_items?.length ?? 0;
  const itemBoost = Math.max(0, items - 2) * PER_ITEM;
  switch (role) {
    case "short_answer":
      return { role, min: 300, max: 500, basis: "짧은 서술형 답변" };
    case "material": {
      const n = Math.max(items, 2);
      return { role, min: n * 160, max: n * 380, basis: `조사 항목 ${n}개 × 항목당 사실 3~5문장` };
    }
    case "qa_list": {
      const n = Math.max(items, 2);
      return { role, min: n * 50, max: n * 170, basis: `문항 ${n}개 × 문항당 2~3문장(짧게)` };
    }
    case "report_sections": {
      // 항목당 250~450자는 학교 평가지 칸(보통 기준선 5~6줄)보다 훨씬 길다 — 실측(2026-10-30): 항목 7개 평가지가 1,900~2,300자로 나와
      // "길고 반복적"이라는 지적과 글쓰기 14초(전체 29초)의 원인이 됐다. 안내문도 "칸의 기준선만큼" 쓰라고 한다.
      const n = Math.max(items, 2);
      // 장면·칸 산출물(카드뉴스·스토리보드·컷만화)은 **총 분량은 이 범위가 맞지만**, 설명이 "항목당 대여섯 문장"이면
      // 장면 블록("칸마다 짧게, 각 1~2문장")과 정면으로 부딪친다. 모델은 설명을 읽고 둘 중 하나를 고른다.
      // 실측(2026-11-10, 카드뉴스): 분량 가이드가 "항목 9개 × 항목당 대여섯 문장"이라 칸마다 137~176자가 나오고
      // 정답 채점의 "칸마다 한두 문장" 항목이 떨어졌다(7/9). 총 분량(만점 실측)은 건드리지 않고 설명만 맞춘다.
      const brief = isSceneLikeElement(el);
      if (brief) {
        // **칸 수로 잰다** — 항목 수로 재면 분석이 항목을 펼칠 때마다(9개 → 15개) 목표가 따라 커진다.
        // 실측(2026-11-10, 카드뉴스): 항목 15개로 펼쳐진 실행의 목표가 3,450자가 됐다.
        // 채점된 실제(submitted-length 기준): 1,466자 → 8/9, **1,960자 → 9/9**, 2,585자 → 7/9.
        // 칸 6개 + 머리 항목 세 개가 1,960자였으므로 "머리 약간 + 칸마다 두 칸(시각·글)"으로 잡는다.
        const cells = sceneCount(el, ctx) ?? Math.max(2, Math.round(n / 2));
        return {
          role,
          min: 150 + cells * 200,
          max: 400 + cells * 330,
          basis: `칸 ${cells}개 × 칸마다 짧게(각 1~2문장)`,
        };
      }
      // 항목이 많이 펼쳐진 한 단계(사회-02 합쳐진 제안서 3,597자, 과학-09 등)는 항목 수에 비례해 목표가 끝없이 커진다 — 학생이 제출할 한 단계의 상한을 둔다(2026-11-15).
      // 2026-11-16: 사용자가 "전체적으로 너무 짧다"고 했다. 같은 안내문을 ChatGPT식(사진 + 한 줄)으로 쓰면 우리 계획 최대의 1.5~3배가 나왔다
      // (과학-01 3,200 대 계획 800~1,500, 사회-03 1,985 대 960~1,800). 문서형 단계는 항목당 분량을 올린다. LENGTH_RAISE=off로 되돌린다.
      // 2026-11-19 분량 편차 점검: 같은 안내문을 분석할 때마다 항목 수가 4/5/10개(과학-01)·3/5/12/20개(한문-01)로 흔들려 계획 총량이 2~3배(최대 9.9배)로 갈렸다.
      // 항목 수는 분석 흔들림이 그대로 들어오는 값이라 3~6개로 묶는다(그 안에서는 예전과 똑같다). LENGTH_ITEM_CLAMP=off로 되돌린다.
      if (lengthRaiseOn()) {
        const k = process.env.LENGTH_ITEM_CLAMP === "off" ? n : Math.min(Math.max(n, 3), 6);
        return { role, min: Math.min(k * 230, 2000), max: Math.min(k * 420, process.env.LENGTH_ITEM_CLAMP === "off" ? 3200 : 2520), basis: `보고서 항목 ${n}개 × 항목당 대여섯~여덟 문장(한 단계 최대 ${process.env.LENGTH_ITEM_CLAMP === "off" ? "3,200" : "2,500"}자)` };
      }
      return { role, min: Math.min(n * 160, 1500), max: Math.min(n * 300, 2400), basis: `보고서 항목 ${n}개 × 항목당 대여섯 문장(한 단계 최대 2,400자)` };
    }
    case "table": {
      const cols = Math.max(2, tableColumns(el, ctx?.guide).length - axisColumnCount(el, ctx?.guide));
      const rows = Math.max(1, tableRowLabels(el, ctx?.guide, ctx?.requirements ?? []).length || DEFAULT_ROWS);
      const cells = cols * rows;
      return { role, min: cells * PER_CELL_MIN, max: cells * PER_CELL_MAX, basis: `표 열 ${cols}개 × 줄 ${rows}개 = 칸 ${cells}개 × 칸마다 한두 문장` };
    }
    case "scenes": {
      const n = Math.max(items, 2);
      return { role, min: n * 70, max: n * 200, basis: `장면 ${n}개 × 장면당 화면 설명·대사 한두 문장` };
    }
    case "newspaper":
      return { role, min: 900 + itemBoost / 2, max: 1500 + itemBoost, basis: "신문 한 면에 들어갈 기사·표·후기" };
    case "form_box":
      // 범위를 지어내지 않고 **채점된 만점 결과물의 칸 분량**에 맞춘다: 머리기사 930 / 인터뷰 687 / 사설 362자.
      // 목표 600자면 세 칸 모두 0.65~1.66배 안에 들어온다(예전 역할 표는 1.29·2.01·5.59배였다).
      // 안내문이 칸 줄 수를 알려 주면 그쪽(box-lines)이 먼저다 — 이건 줄 수가 없을 때의 기준이다.
      return { role, min: 300, max: 900, basis: "한 지면을 나눠 맡은 칸 하나" };
    case "attachment":
      // 만점 결과물 실측 170·202자(붙일 자료가 본체이고 글은 제목·날짜·출처와 짧은 설명이다).
      return { role, min: 100, max: 300, basis: "붙일 자료의 제목·출처와 짧은 설명" };
    case "reflection":
      if (lengthRaiseOn()) return { role, min: 400 + items * 40, max: 900 + items * 90, basis: "본인 경험·생각 중심의 글(항목이 많으면 항목마다 두세 문장)" };
      return { role, min: 250, max: 600, basis: "본인 경험·생각 중심의 짧은 글" };
    case "reason":
      return { role, min: 200, max: 500, basis: "선정 이유와 근거 한두 가지" };
    case "slogan":
      return { role, min: 60, max: 400, basis: "짧은 문구와 한 줄 설명" };
    case "script":
      return { role, min: 900 + itemBoost, max: 1700 + itemBoost, basis: "말로 전하는 발표 3분 안팎" };
    case "report":
      // 2026-11-18 사용자 비교(역사 논술, ChatGPT 2,189자 대 우리 3,256자): 항목 수에 비례한 가산이 상한을 3,050까지 올려 ChatGPT식의 1.5배가 나왔다. 항목이 많아도 이 역할은 한 편의 글이라 상한 2,400자(LENGTH_RAISE=off면 예전).
      if (lengthRaiseOn()) return { role, min: Math.min(1000 + itemBoost, 1600), max: Math.min(2000 + itemBoost * 1.5, 2400), basis: "주장·근거·해석·결론을 갖춘 글(한 편 최대 2,400자)" };
      return { role, min: 1000 + itemBoost, max: 2000 + itemBoost * 1.5, basis: "주장·근거·해석·결론을 갖춘 글" };
    case "plan": {
      // 항목이 여럿인 개요는 **항목마다 쓸 것이 있다**. 채점된 실측(2026-11-10, 국어 발표 9회,
      // submitted-length 기준): 개요가 1,157~1,835자였고 만점 실행이 1,390자인데 목표는 790자였다 —
      // 바닥 400자는 어떤 실행에도 맞지 않았다.
      // 다만 상한은 1,800자로 막는다: 2026-10-29에 개요를 보고서로 보아 항목 7개 × 250~450을 줬더니
      // 2,000~2,700자(26회 중앙 2,481자)짜리 개요가 나왔다. 그 사고를 되풀이하지 않는다.
      if (items >= 3) {
        if (lengthRaiseOn()) return { role, min: Math.min(items * 260, 1500), max: Math.min(items * 450, 2200), basis: `개요 항목 ${items}개 × 항목당 서너~다섯 문장` };
        const lo = items * 210;
        return { role, min: Math.min(lo, 1200), max: Math.min(items * 350, 1800), basis: `개요 항목 ${items}개 × 항목당 서너 문장` };
      }
      return { role, min: 400, max: 900 + itemBoost, basis: "실행 가능한 단계와 근거" };
    }
    default:
      if (lengthRaiseOn()) return { role, min: 800 + itemBoost, max: 1600 + itemBoost, basis: "요구 내용을 충분히 설명하는 글" };
      return { role, min: 500 + itemBoost, max: 1100 + itemBoost, basis: "요구 내용을 충분히 설명하는 글" };
  }
}

// ── 안내문 전체 분량 총량 ─────────────────────────────────────────────────────────────────────────
// 2026-11-19 구조 점검(안내문 34종, ChatGPT식 기준선 대 우리 계획 총량): 단계마다 역할 표의 기본값을 **더하는** 구조라 총량이 단계 수에 비례했다
// (우리 계획 총량 1,600~6,400자, 같은 안내문을 사진+한 줄로 쓴 기준선은 단계 수와 무관하게 중앙 2,460자·4분위 상한 3,300자). 단계가 4~5개인 안내문이
// 기준선의 2~4배로 벗어났다(과학-07 4.1배, 수학-02 2.1배 …) — 학생은 그 단계들을 한 묶음 과제로 읽고 "너무 길다"고 느낀다.
// 그래서 **물리적 한계가 없는 단계들의 합**이 TOTAL_CAP을 넘으면 같은 비율로 줄인다(단계 사이 비율은 그대로). 손으로 쓸 시간·안내문이 말한 글자 수가 있는 단계는
// 이미 한계가 정해져 있어 줄이지 않는다. LENGTH_TOTAL_CAP=off로 끈다.
const TOTAL_CAP = 3500;

/**
 * 역할별 기본 분량(글자 수)은 한국어 기준이다. 영어로 쓰면 같은 내용이 약 2.5배 글자라(output-lang.ts ENGLISH_CHAR_RATIO) 그대로 두면 영어 에세이가 한국어 상한에 갇힌다.
 * 2026-11-27 웹 안내문 4종(영어 UI): 논증 에세이 "서론 10~12줄·본문 3×15줄·결론 8줄"(약 650단어)이 426단어로, 대학 보고서가 270단어로 잘렸다. ENGLISH_PLAN_SCALE=off로 끈다.
 */
const EN_RATIO = 2.5;
/** 영어 더블스페이스 한 쪽 ≈ 290단어 ≈ 1,700자(한국어 쪽당 1,000자 기준의 1.7배). */
const EN_PAGE_RATIO = 1.7;

/**
 * 안내문이 "2쪽 이상"·"8-12 pages"처럼 **쪽**으로 분량을 정했고 교실에서 손으로 쓰는 평가가 아니면 그 환산 범위가 분량이다(page-length.ts).
 * 왜(2026-11-29 웹에서 찾은 고교 수행평가 안내문 2종 모두 쪽 분량): 생활과과학 "보고서 2쪽(10포인트) 이상"인데 결과가 1,055자(약 0.5쪽)로 나와 채점 항목 하나를 놓친다.
 * 예전에는 LINE_LENGTH=on(줄 수 읽기와 한 묶음, 기본 꺼짐)에서만 읽었다. PAGE_LENGTH=off로 끈다.
 */
export function pageLengthPlan(el: PlanElement, ctx?: RoleCtx): { min: number; max: number; text: string; unit: "page" | "manuscript" } | null {
  if (!ctx || !pageLengthOn()) return null;
  if (handwriteBudget([ctx.guide, ...(ctx.requirements ?? []), el.description, ctx.notice])) return null; // 손으로 쓰는 시간이 상한이다
  const pg = pageLengthForElement(el, ctx.requirements ?? [], ctx.guide, ctx.labels ?? []);
  if (!pg) return null;
  const k = ctx.english && pg.unit === "page" ? EN_PAGE_RATIO : 1;
  return { min: Math.round(pg.min * k), max: Math.round(pg.max * k), text: pg.text, unit: pg.unit };
}

export function planLength(el: PlanElement, ctx?: RoleCtx): LengthPlan {
  const pgPlan = pageLengthPlan(el, ctx);
  if (pgPlan) return { role: planLengthKo(el, ctx).role, min: pgPlan.min, max: pgPlan.max, basis: `안내문이 정한 분량 "${pgPlan.text}"` };
  const p = planLengthKo(el, ctx);
  if (!ctx?.english || process.env.ENGLISH_PLAN_SCALE === "off") return p;
  return { ...p, min: Math.round(p.min * EN_RATIO), max: Math.round(p.max * EN_RATIO), basis: p.basis + " → 영어는 글자 수가 약 2.5배" };
}

function planLengthKo(el: PlanElement, ctx?: RoleCtx): LengthPlan {
  const own = planOne(el, ctx);
  const all = (ctx?.elements ?? []).filter((e) => !e.type || e.type === "text_submission");
  if (process.env.LENGTH_TOTAL_CAP === "off" || all.length < 2) return own;
  const mid = (p: LengthPlan) => (p.min + p.max) / 2;
  let fixed = 0;
  let pool = 0;
  let ownInPool = false;
  for (const e of all) {
    const p = e.label === el.label ? own : planOne(e, ctx);
    if (p.basis.includes("손으로 쓸 시간") || e.target_length) fixed += mid(p);
    else {
      pool += mid(p);
      if (e.label === el.label) ownInPool = true;
    }
  }
  const room = Math.max(TOTAL_CAP - fixed, TOTAL_CAP * 0.4);
  if (!ownInPool || pool <= room) return own;
  const k = room / pool;
  return { ...own, min: Math.max(60, Math.round(own.min * k)), max: Math.max(100, Math.round(own.max * k)), basis: own.basis + ` → 안내문 전체 총량 상한 ${TOTAL_CAP}자에 맞춰 ${Math.round(k * 100)}%로` };
}

const round50 = (n: number) => Math.round(n / 50) * 50;

/** 목표 하나에 허용할 오차. */
const TOLERANCE = 0.2;

/**
 * 역할별 범위를 **목표 하나 + ±20%**로 좁힌다.
 *
 * 왜(실측 2026-11-08, 비용 0): 저장된 결과물 26편을 단계별로 세어 보니 **우리가 준 범위가 넓은 단계일수록 결과도 더
 * 퍼졌다.** 항목 목록이 구조를 묶어 주는 단계(보고서·개요, 범위 1.9배)는 실행 간 1.3배로 안정적인데,
 * 범위가 2.2배인 general 단계(카드뉴스·스토리보드)는 588~2302자로 갈렸다. "500자도 맞고 1100자도 맞다"고
 * 말해 놓고 적당한 길이를 기대한 것이 원인이다 — 범위를 주면 모델은 그 안에서 아무 데나 쓴다.
 *
 * 새 숫자를 지어내지 않고 **기존 역할 범위의 중앙값**을 목표로 쓴다. 항목 수로 커지는 역할은 중앙값도 항목 수에
 * 따라 커진다(보고서 항목당 230자 — 정답 채점 만점을 받은 결과물의 실측 180~237자/항목과 맞는다).
 * 하한은 여전히 강제하지 않는다(짧은지는 글자 수가 아니라 필수 항목 충족으로 본다).
 *
 * 다만 중앙값만 쓰면 **항목이 많은 단계**가 너무 얇아진다 — `plan` 역할은 하한이 400자라 항목 7개짜리 개요의
 * 중앙값이 790자(항목당 113자)가 되는데, 정답 채점 12/12를 받은 실제 개요는 1,282~1,649자였다.
 * 그래서 항목이 3개 이상이면 **항목당 150자를 바닥으로** 둔다.
 *
 * 그 바닥을 **역할 상한으로 깎지 않는다**(2026-11-08 실측에서 고침): 카드뉴스는 한 단계에 칸이 열 개가 넘는데
 * 역할이 `general`(상한 1,100자)로 잡혀 목표가 800자로 깎였고, 그 실행이 안내문 채점 **7/9**로 내려갔다.
 * 같은 안내문·같은 체크리스트로 분량만 다른 세 실행을 비교하면 1,775자 → **9/9**, 990자 → 7/9, 686자 → 6/9로
 * **점수가 분량을 따라갔다**(떨어진 항목은 "책 내용을 다룬다"·"그림 묘사" — 둘 다 자리가 필요한 것이다).
 * 항목이 많다는 것은 쓸 것이 많다는 뜻이므로, 항목이 정한 바닥이 역할 상한보다 크면 바닥을 따른다.
 */
/**
 * 항목(칸) 하나당 바닥 분량. **150자로 되돌렸다**(2026-11-08, 카드뉴스 생성 3회로 재 봄).
 *
 * 200자로 올려 봤다 — 근거는 정답 채점 만점 결과물의 밀도(194~226자/항목, `scripts/measure/length-truth.ts`)였다.
 * 결과는 **역효과**였다: 카드뉴스 목표가 2,050자가 되고 글이 1,789자로 나오자 안내문의 반대쪽 조건
 * ("칸에 들어갈 말은 한두 문장")을 깨서 채점이 **7/9로 내려갔고**, 생성이 39.9초로 30초를 넘겼다.
 *
 * 그때 같이 배운 것(이전 기록을 고침): "점수가 분량을 따라간다"는 3개 표본의 과잉 해석이었다.
 * 같은 안내문 6개 표본은 660→6/9, 965→7/9, 1,064→6/9, 1,496→8/9, 1,750→9/9, 1,789→7/9로
 * **단조롭지 않다.** 채점표에는 "내용을 충분히"와 "칸마다 한두 문장"처럼 서로 반대인 조건이 함께 있어
 * 적당한 지점은 가운데(약 1,500자)이고, 길게 쓰는 쪽으로 밀면 반대쪽 조건이 깨진다.
 */
const PER_ITEM_FLOOR = 150;

export function narrowTarget(
  el: PlanElement & { length_estimate?: LengthEstimate },
  ctx?: RoleCtx
): { target: number; min: number; max: number; basis: string } {
  // 분석이 사진(칸 크기·줄 수·배점·예시 글)을 보고 정한 분량이 있으면 그것을 쓴다 — 역할 표는 사진을 못 본다.
  // 채점된 결과물 7편에서 항목당 글자 수가 72~465자로 흩어져(length-truth.ts) 역할·항목 수로는 정할 수 없음이 확인됐다.
  const est = lengthFromAnalyzeOn() ? el.length_estimate : undefined;
  if (est) {
    return {
      target: est.chars,
      min: Math.round(est.chars * (1 - TOLERANCE)),
      max: Math.round(est.chars * (1 + TOLERANCE)),
      basis: `안내문 사진 기준 ${est.basis}`,
    };
  }
  const p = planLength(el, ctx);
  const items = el.required_items?.length ?? 0;
  // 칸 하나·붙임 자료 칸은 항목이 많아도 칸 크기가 한계다 — 바닥값으로 부풀리지 않는다.
  const floor = items >= 3 && p.role !== "form_box" && p.role !== "attachment" ? items * PER_ITEM_FLOOR : 0;
  const target = Math.round(Math.max((p.min + p.max) / 2, floor));
  return { target, min: Math.round(target * (1 - TOLERANCE)), max: Math.round(target * (1 + TOLERANCE)), basis: p.basis };
}

export type GuideElement = PlanElement & { target_length?: unknown; length_estimate?: LengthEstimate };
export type GuideCtx = {
  requirements: string[];
  guide?: string;
  labels: string[];
  /** 역할 분류에 필요한 과제 전체 정보(한 지면을 나눠 맡은 칸인지 알려면 형제 단계를 봐야 한다). */
  topic?: string;
  siblings?: { label: string; description: string }[];
  notice?: string;
  elements?: RoleCtx["elements"];
  /** 양식 사진의 빈 칸 크기(analyze의 form_boxes). 있으면 항목별 칸 합계가 이 단계의 목표다(box-pct.ts). */
  formBoxes?: FormBox[];
  /** 결과물이 영어다(RoleCtx.english). roleCtx가 빠뜨리면 분량 가이드 숫자가 한국어 기준으로 남는다. */
  english?: boolean;
};

const roleCtx = (ctx?: GuideCtx): RoleCtx | undefined =>
  ctx ? { topic: ctx.topic, siblings: ctx.siblings, requirements: ctx.requirements, guide: ctx.guide, labels: ctx.labels, notice: ctx.notice, elements: ctx.elements, english: ctx.english } : undefined;

/**
 * 안내문이 이 단계의 **양식 칸 줄 수**를 알려 줬는가(box-lines.ts). 알려 줬으면 그 칸이 기준이고,
 * 프롬프트에서 그 숫자를 말하는 것은 `boxLengthBlock` 쪽이다 — 여기서 또 말하면 **두 숫자가 싸운다**.
 *
 * 왜 이 모듈이 알아야 하나(2026-11-10): 이 걸러내기가 호출하는 쪽(generate-essay)에 있어서,
 * `scripts/measure/prompt-audit.ts`가 "이 단계에 분량 가이드가 붙는가"를 물으면 **실제와 다른 답**을 받았다.
 * 감사와 실제가 어긋나면 충돌을 못 본다 — 실제로 못 봤고, 그래서 6회 내내 프롬프트 600자 ↔ 판정 234자가 지나갔다.
 * 인자는 생성 쪽과 **똑같이** 넘긴다(`requirements`를 빼면 손글씨 "분량 제한 없음"을 못 읽는다).
 */
function hasFormBox(e: GuideElement, ctx?: GuideCtx): boolean {
  if (!ctx || !boxLengthOn()) return false;
  return boxLengths(ctx.labels, ctx.guide, ctx.requirements).some((b) => b.label === e.label);
}

/** 이 단계에 분량 가이드를 줄 수 있는가(= lengthGuideLines가 이 단계를 다루는가). */
function guided(e: GuideElement, ctx?: GuideCtx): boolean {
  if (e.target_length) return false;
  if (ctx?.formBoxes && itemBoxPlan(e.required_items, ctx.formBoxes)) return false; // 항목별 칸 크기가 숫자를 말한다(effectiveTarget이 같은 숫자를 돌려준다)
  if (lengthTargetOn() && isDrawingBox(e.label)) return false;
  if (hasFormBox(e, ctx)) return false;
  if (ctx && formRequirementsOn() && hasSizeLimit(requirementsForElement(e, ctx.requirements, ctx.guide, ctx.labels))) return false;
  return true;
}

/**
 * 프롬프트가 이 단계에 말한 **목표 글자 수**(없으면 null). 가이드 줄을 만드는 데 쓰고,
 * 한 단계를 항목별로 나눠 쓸 때 **각 호출의 몫**을 계산하는 데도 쓴다(parallel-write.ts의 myShareLine).
 * 가이드 줄과 같은 사다리를 타야 한다 — 프롬프트에 적힌 숫자와 나눠 주는 숫자가 다르면 안 된다.
 */
export function effectiveTarget(el: GuideElement, ctx?: GuideCtx): number | null {
  // 양식의 칸마다 크기를 읽은 단계(사회-03·수학-02·국어-01 같은 빈 양식): 단계 총량은 칸 크기 합계다 — 항목별 문장과 같은 숫자여야 두 숫자가 안 싸운다.
  const itemBoxes = ctx?.formBoxes ? itemBoxPlan(el.required_items, ctx.formBoxes) : null;
  if (itemBoxes) return itemBoxes.total;
  // 칸을 아는 단계의 숫자는 **칸에서 나온다**. 가이드 글은 그 단계를 말하지 않지만(`guided`가 false),
  // "이 단계는 몇 자인가"에 대한 답은 한 군데여야 한다 — 호출하는 쪽이 따로 계산하면 또 갈린다.
  const box = ctx && boxLengthOn() ? boxLengths(ctx.labels, ctx.guide, ctx.requirements).find((b) => b.label === el.label) : undefined;
  if (box) return Math.round((box.min + box.max) / 2);
  if (!guided(el, ctx)) return null;
  const pg = pageLengthPlan(el, roleCtx(ctx));
  if (pg) return Math.round((pg.min + pg.max) / 2);
  if (lengthTargetOn()) return narrowTarget(el, roleCtx(ctx)).target;
  const p = planLength(el, roleCtx(ctx));
  return Math.round((p.min + p.max) / 2);
}

/**
 * 프롬프트에 넣을 분량 가이드 줄(안내문에 분량이 없는 단계만). ctx를 주면 안내문이 문장·줄·문단 상한을 정한 단계는 뺀다 —
 * 기본 범위(예: 발표 900~1700자)가 "5문장 이내"와 부딪혀 모델이 숫자 큰 쪽을 따랐다(form-requirements.ts).
 */
export function lengthGuideLines(elements: GuideElement[], ctx?: GuideCtx): string[] {
  return elements
    // 그림을 그리는 칸(만평·삽화·컷)에는 글자 수를 주지 않는다 — 실측(2026-11-08): 만평 칸이 분량 가이드를
    // 받아 483자짜리 산문이 됐고, 그림 칸의 각주를 떼는 규칙과 정반대를 말하고 있었다.
    .filter((e) => guided(e, ctx))
    .map((e) => {
      // 안내문이 "A4 1장 이내"·"원고지 5매"처럼 쪽·매로 분량을 정했으면 그 환산 범위가 역할별 기본 범위를 대신한다(page-length.ts).
      const pg = pageLengthPlan(e, roleCtx(ctx));
      if (pg) return `- "${e.label}" 단계: 공백 포함 ${round50(pg.min)}~${round50(pg.max)}자 안팎(안내문이 정한 분량 "${pg.text}"을 ${pg.unit === "page" ? "A4 한 쪽 약 1,000자" : "원고지 한 매 200자"}로 환산한 값 — 이 범위를 넘지 말고, 다만 필수 항목을 빠뜨릴 만큼 줄이지도 말 것).`;
      if (lengthTargetOn()) {
        const t = narrowTarget(e, roleCtx(ctx));
        return `- "${e.label}" 단계: 공백 포함 **약 ${round50(t.target)}자**(${round50(t.min)}~${round50(t.max)}자 안에 들어오게 — ${t.basis}).`;
      }
      const p = planLength(e, roleCtx(ctx));
      return `- "${e.label}" 단계: 공백 포함 ${round50(p.min)}~${round50(p.max)}자 안팎(${p.basis}).`;
    });
}
