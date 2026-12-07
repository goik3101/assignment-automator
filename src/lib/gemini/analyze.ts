import { Type, type Schema } from "@google/genai";
import { generate, type LlmPart } from "@/lib/llm";
import { normalizeSubject } from "./normalize-subject";
import { recoverFormFields } from "@/lib/essay/notice-form";
import { recoverBeatTable, rhythmOn } from "@/lib/essay/rhythm-check";
import { noticeFormOn, visualPhotoOn } from "@/lib/essay/quality-flags";
import { agreedOwners, slotKeys, slotOwnerQuestion, slotOwnersFrom, slotSpecOn } from "@/lib/essay/slot-spec";
import { parseLengthConstraint, distributeSharedLength } from "./length-parse";
import { mergeAnalysisText } from "./analysis-union";
import { withoutOtherAreaNotes, dropInterrogativeItems, dropRepeatedSiblingItems, foldSkeletonItems, soloDefault, dropNonSubmissionActivities, dropNote, ensureCandidateStep, ensureScriptStep, ensureQuestionSteps, ensureSomeTextStep, foldTableColumnItems, applyNoticeTables, type NoticeTable, fallbackSubject, forceTextSubmissionIfNoExternalHint, textWhenBoxesToFill } from "./analysis-normalize";
import { STUDENT_DRAFT_QUESTION, sanitizeDraft, studentDraftOn, type DraftEntry } from "@/lib/essay/student-draft";
import { splitAnalysisItems } from "./analysis-items";
import { reconcileItemLabels } from "@/lib/essay/item-reconcile";
import { formRequirementsOn, qualityFixesOn } from "@/lib/essay/quality-flags";
import { lengthFromAnalyzeOn, sanitizeLengthEstimate } from "@/lib/essay/length-estimate";
import type { AnalyzeResult } from "@/types/task";
import { formBoxesOn, sanitizeFormBoxes, type FormBox } from "@/lib/essay/box-pct";

// 기획서 6-0 1단계: 안내문에서 administrative_info(제출기한 등)와
// core_task_info(주제·요구사항 등)를 "물리적으로 분리"해서 추출한다.
// 이 스키마 강제는 그라운딩 없는 이미지 분석 단계에 적용되는 것으로,
// 검색+생성 단계(5-1)의 그라운딩+JSON 이슈와는 별개다.
// 양식 칸의 빈 줄 수를 writing_guide(1)에 적게 하는 한 줄. 같은 지시가 아래 프롬프트에도 있는데 같은 사진을 3번 분석하면 1번만 따랐다(수학-02, 2026-11-26) —
// 출력 칸의 설명에도 두면 따르는 비율이 오르는지 본다. ANALYZE_LINES=off로 뺀다.
// 활동지 안의 표(열 이름을 항목으로 쪼개지 않고 표 이름 + '표 칸:' 문장) — TABLE_GROUP=off로 끈다(essay/table-form.ts tableGroups).
const TABLE_GROUP_ON = process.env.TABLE_GROUP !== "off";
const TABLES_ON = TABLE_GROUP_ON && process.env.ANALYZE_TABLES !== "off";
const LINE_COUNT_NOTE = process.env.ANALYZE_LINES === "off" ? "" : "(양식 칸에 학생이 쓸 빈 줄이 보이면 **칸마다 '칸 이름 약 N줄'**도 반드시 적을 것, 한 줄 25~35자)";
// 양식 사진의 빈 칸 크기만 묻는 전용 질문(essay/box-pct.ts의 근거). 이름표는 그대로, 높이는 사진 전체 높이 대비 %, 안내는 뜻만(예시 내용 제외).
export const FORM_BOXES_QUESTION =
  "이 사진이 학생이 **손으로 글을 쓰는 빈 칸이 있는 양식**이면, 그 빈 칸들을 위에서 아래 순서로 모두 적어라(사진이 여러 장이면 장마다 위에서 아래로 이어서). 칸마다: name(칸 이름표 그대로), " +
  "pct(그 칸의 세로 높이가 **이 사진 전체 높이의 몇 %인지** 정수, 이름표·안내 문구가 차지한 높이 포함), hint(칸 안에 인쇄된 안내 문구에서 '무엇을 쓰라는 뜻인지'만 25자 이내로 — 예시 내용은 빼라). " +
  "빈 칸 양식이 아니면(안내문·채점표·문제지만 있으면) boxes를 빈 배열로 둔다.";
const FORM_BOXES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: { boxes: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, pct: { type: Type.INTEGER }, hint: { type: Type.STRING } }, required: ["name", "pct", "hint"] } } },
  required: ["boxes"],
};
// 안내문에 **글이 아닌 풀이 재료**(그림·도표·데이터 표)가 실려 있는지 묻는 전용 질문(VISUAL_PHOTO=off로 뺀다, quality-flags.ts visualPhotoOn).
// 칸 크기 질문에 같은 줄로 얹었더니 그 질문의 본래 일이 흔들렸다(과학-02 칸 높이 17%×4가 9~11%로, 옛 질문은 3/3 17%) — 그래서 따로 묻는다. 칸 크기와 병렬이라 시간은 늘지 않는다.
// 일정표·배점표를 그림·표로 오인하는 것(과학-06·국어-02)과 학생 작품 예시 사진을 재료로 보는 것(과학-04)을 둘 다 제외로 못 박았다.
export const VISUALS_QUESTION =
  "이 사진에 학생이 **그 내용을 읽어 내서 풀거나 설명해야 하는 글이 아닌 자료**(실험 장치·과정 그림, 도형, 그래프, 실험·통계 **데이터**가 든 표, 지도)가 실려 있으면 visuals를 true, 없으면 false로 답하라. " +
  "일정표·배점표·채점 기준표·평가 요소표, 학생이 채울 빈 양식 칸, 학생 작품의 예시 사진·견본(포스터·인포그래픽 예시), 사이트·앱 사용법을 보여 주는 화면 캡처, QR 코드, 로고·도장·장식은 해당하지 않는다(false).";
export const VISUALS_SCHEMA: Schema = { type: Type.OBJECT, properties: { visuals: { type: Type.BOOLEAN } }, required: ["visuals"] };
const STUDENT_DRAFT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING, enum: ["student_draft", "teacher_example", "none"] },
    entries: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { box: { type: Type.STRING }, text: { type: Type.STRING } }, required: ["box", "text"] } },
  },
  required: ["kind", "entries"],
};
/** 이 시간이 지나 있으면 칸 주인 호출을 하지 않는다. */
const SLOT_OWNER_DEADLINE_MS = 35_000;
const SLOT_OWNER_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: { items: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { n: { type: Type.INTEGER }, who: { type: Type.STRING, enum: ["ai", "student_view", "student_fact", "student_choice", "attach", "exam_day"] } }, required: ["n", "who"] } } },
  required: ["items"],
};

export const ANALYZE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    subject: {
      type: Type.STRING,
      description:
        "과목명 (예: 국어, 과학). 안내문에 과목명이 직접 적혀 있지 않아도, 과제 내용으로 보아 " +
        "가장 그럴듯한 과목을 추론해서 채울 것(예: 신조어 만들기→국어, 앱 기획→정보, 민주화 운동 카드뉴스→역사). " +
        "머리글(〈한국사2 …〉 등)의 과목명이 있으면 그것이 최우선이고, 없으면 만드는 형식(카드뉴스·포스터·PPT)이 아니라 다루는 내용으로 정할 것. " +
        "이 필드는 뒤 단계에서 프롬프트에 그대로 쓰이므로 빈 문자열로 두면 안 된다 — " +
        "다른 필드(행정정보 등)의 '모르면 빈 문자열' 규칙과 달리 이 필드만은 예외로 항상 채울 것.",
    },
    // 규칙들이 읽을 **안내문 원문**(기본 꺼짐 — `NOTICE_TEXT=on`). core_task_info(모델의 요약)와 섞지 말 것.
    //
    // 왜 켤 수 있게 두는가(실측 2026-11-08): 전사는 충실했다 — 신문 안내문은 채점 기준까지 1,924자로 그대로,
    // 카드뉴스는 **146자가 안내문 전부**였다(빈 양식지라 글이 그것뿐이다). 요약이 흘린 조건을 원문으로 채점하는
    // 측정에 쓸 수 있다.
    // 왜 기본은 꺼 두는가: 이걸로 고치려던 흔들림("6칸" 조건이 5회 중 1회 사라짐)이 **결과를 바꾸지 않았다** —
    // 카드뉴스 결과물 11편이 전부 ①~⑥ 여섯 칸을 썼다(칸은 required_items에 들어 있고 그쪽은 5/5 고정이었다).
    // 효과가 없는 것을 켜 두면 모든 사용자의 분석 호출에 출력 토큰(최대 2,000자)만 늘어난다.
    // **생성 프롬프트에는 절대 넣지 말 것** — 원문에는 배점·일시·부정행위 안내가 그대로 들어 있고,
    // 그런 글이 프롬프트에 가면 보완이 그 안내를 글 안에 적어 버린다(CLAUDE.md).
    // 2026-11-11부터 **기본 켜짐**이다(NOTICE_TEXT=off로 되돌림). 2026-11-08에 껐던 이유는 "효과가 없는데
    // 출력 토큰만 든다"였는데, 이제 코드가 이 전사의 **표 구조에서 분석이 흘린 양식 칸을 되찾는다**
    // (notice-form.ts). 실측: 사회 "경제적 유인" 2번 양식 6칸 중 분석이 5칸만 잡았고 전사에서 1칸을 되찾았다.
    // 되찾기는 코드가 하고 전사는 **생성 프롬프트에 넣지 않는다**(배점·일시가 들어 있다 — 아래 설명 그대로).
    // 기본은 전사를 이 구조화 호출에서 빼고(NOTICE_TEXT_PARALLEL=off로 되돌림) **별도 호출을 동시에** 돌린다(아래 transcribeNotice) —
    // 전사가 출력 토큰 1,200~1,700개(≈4초)를 차지해 분석 시간을 늘렸다(2026-11-15 실측).
    ...(process.env.NOTICE_TEXT !== "off" && process.env.NOTICE_TEXT_PARALLEL === "off"
      ? {
        notice_text: {
          type: Type.STRING,
          description:
            "사진에 적힌 글을 **요약하지 말고 그대로 옮긴 것**(OCR처럼). 사진이 여러 장이면 순서대로 이어 붙이고, " +
            "표는 칸 내용을 '|'로 구분해 한 줄씩 옮긴다. 학생이 채울 빈 칸은 칸 이름만 옮기고(빈 줄은 '___'), " +
            "손글씨 예시·도장·학교 로고처럼 글이 아닌 것은 건너뛴다. 읽을 수 없는 글자는 '?'로 둔다. " +
            "네가 판단하거나 보충한 말은 한 글자도 넣지 말 것 — 사진에 없는 문장이 들어가면 규칙들이 " +
            "안내문에 없는 조건을 지키려 든다. 글이 많으면 2,000자까지만.",
        },
      }
      : {}),
    insufficient_data: {
      type: Type.BOOLEAN,
      description:
        "사진이 흐릿하거나 정보가 부족해 신뢰할 수 있는 분석이 불가능하면 true",
    },
    insufficient_reason: {
      type: Type.STRING,
      description: "insufficient_data가 true일 때 그 이유. 아니면 빈 문자열.",
    },
    administrative_info: {
      type: Type.OBJECT,
      properties: {
        due_date: { type: Type.STRING, description: "제출기한. 모르면 빈 문자열." },
        submission_method: { type: Type.STRING, description: "제출 방법. 모르면 빈 문자열." },
        grading_criteria: { type: Type.STRING, description: "감점/채점 기준. 모르면 빈 문자열." },
        other_notes: { type: Type.STRING, description: "기타 행정 안내사항. 모르면 빈 문자열." },
      },
      required: ["due_date", "submission_method", "grading_criteria", "other_notes"],
    },
    core_task_info: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING, description: "과제의 핵심 주제" },
        requirements: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "구체적으로 요구되는 조건들 (분량, 형식 등). 채점 기준표에 있는 내용·형식·개수 조건(예: '스토리보드 8장면', '5문장 이내', '10줄')도 " +
            "숫자를 바꾸지 말고 안내문 표현 그대로 옮길 것(배점·날짜는 제외).",
        },
        task_elements: {
          type: Type.ARRAY,
          description:
            "이 과제가 요구하는 산출물 요소들. 한 과제에 여러 개가 섞일 수 있음 (예: 감상문+PPT)",
          items: {
            type: Type.OBJECT,
            properties: {
              type: {
                type: Type.STRING,
                enum: ["text_submission", "external_production"],
                description:
                  "text_submission = 글로 그대로 제출 가능 (감상문/서술/대본 등). " +
                  "external_production = 캔바·감마 등 외부 툴이나 물리적 제작이 필요 (PPT/포스터/모형 등)",
              },
              label: { type: Type.STRING, description: "짧은 이름 (예: 독서감상문, 발표 PPT)" },
              description: { type: Type.STRING, description: "이 요소에 대한 구체적 설명" },
              target_length_text: {
                type: Type.STRING,
                description:
                  "이 단계에 분량(글자수·단어수·발표 시간) 제약이 안내문에 명시되어 있으면, 그 표현을 최대한 " +
                  "안내문에 적힌 그대로 옮겨 적을 것(숫자를 계산하거나 바꾸지 말고 원문 그대로) — " +
                  "예: '800자 내외 (±50자 허용)', '500자 이내', '200자 내외', '120~150 words', '약 3분 분량'. 분량 제약이 전혀 " +
                  "없으면 빈 문자열.",
              },
              target_length_counts_spaces: {
                type: Type.BOOLEAN,
                description: "분량 기준이 공백 포함인지 여부. 안내문에 명시가 없으면 true(공백 포함)로 할 것.",
              },
              // target_length_text(안내문에 **적힌** 분량)와 절대 섞지 말 것 — 이쪽은 **네 판단**이다.
              // 앞은 어기면 감점인 조건이고, 뒤는 참고용 목표다(경고·미달 판정에 쓰지 않는다).
              estimated_chars: {
                type: Type.INTEGER,
                description:
                  "분량이 안내문에 적혀 있지 않을 때, 이 단계를 **학생이 실제로 제출할 때 알맞은 분량**을 공백 포함 " +
                  "글자 수로 네가 판단해 적을 것. 판단 근거로 반드시 사진에서 보이는 것을 쓴다: ① 학생이 채울 " +
                  "양식 칸의 크기와 줄 수(칸이 보이면 **그 칸에 손글씨로 들어갈 수 있는 양**을 넘기지 말 것, " +
                  "손글씨 한 줄 ≈ 25~35자) ② 그 단계가 다뤄야 하는 항목 수와 각 항목의 무게 ③ 배점 " +
                  "④ 안내문에 실린 예시 글의 길이. 칸도 예시도 없으면 항목마다 두세 문장(항목당 150~250자)을 " +
                  "기준으로 삼는다. 글이 아니라 **그림을 그리는 칸**(만평·삽화·컷)이나 자료를 붙이는 칸이면 0. " +
                  "분량이 안내문에 명시된 단계도 0(그때는 target_length_text가 기준이다). 모르겠으면 0.",
              },
              estimated_chars_basis: {
                type: Type.STRING,
                description:
                  "estimated_chars를 그렇게 정한 근거를 한 구절로(예: '내용 칸 5줄 × 30자', '항목 6개 × 두세 문장', " +
                  "'예시 글 약 400자'). estimated_chars가 0이면 빈 문자열.",
              },
              required_items: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  "안내문이 이 요소에서 '반드시 조사/작성하라'고 명시적으로 나열한 세부 항목들을, 안내문에 " +
                  "나온 순서대로, 짧은 항목명(명사구)만 적은 배열. 예: 인권 선구자 탐구 자료 수집 → " +
                  "['인물 선정 이유','인물 배경','주요 활동','활동의 성과','인권 발달에 미친 영향'], " +
                  "과학 실험 설계 → ['탐구 주제','가설','준비물','실험 방법','예상 결과','결론']. " +
                  "안내문에 세부 항목이 2개 이상 명시적으로 나열되어 있을 때만 채울 것 — 안내문에 없는 항목을 " +
                  "추측해서 만들지 말 것. 자유 서술형 과제(신조어 만들기, 글쓰기 등)나 항목 나열이 없으면 빈 배열.",
              },
              items_format: {
                type: Type.STRING,
                enum: ["sections", "flowing"],
                description:
                  "required_items가 있을 때만 의미가 있다. 'sections' = 조사·탐구·자료수집·보고서·실험 설계·" +
                  "계획서·토론 개요·기획서처럼 항목별로 나눠 적는 산출물. 'flowing' = 편지·일기·시·소설·" +
                  "감상문·비평문·발표 대본·책처방전 카드처럼 하나의 글로 이어 쓰는 산출물(항목이 나열돼 있어도 " +
                  "소제목으로 쪼개면 어색한 글). required_items가 비어 있으면 'flowing'.",
              },
            },
            required: ["type", "label", "description"],
          },
        },
        // 표는 문장이 아니라 구조로 받는다(analysis-normalize.ts applyNoticeTables, ANALYZE_TABLES=off).
        ...(TABLES_ON
          ? {
              tables: {
                type: Type.ARRAY,
                description:
                  "안내문 양식에 그려진 **학생이 채우는 격자 표**마다 하나(채점 기준표·일정표·평가 비율표는 제외). 없으면 빈 배열.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.STRING, description: "그 표가 들어 있는 task_elements의 label 그대로" },
                    name: { type: Type.STRING, description: "표 제목(안내문에 적힌 그대로)" },
                    columns: { type: Type.ARRAY, items: { type: Type.STRING }, description: "머리줄 칸 글자를 왼쪽 위 칸부터 순서대로 그대로" },
                    rows: { type: Type.ARRAY, items: { type: Type.STRING }, description: "왼쪽 첫 열에 **인쇄되어 있는** 줄 이름. 비어 있는 칸이면 빈 배열" },
                  },
                  required: ["step", "name", "columns", "rows"],
                },
              },
            }
          : {}),
        provided_materials: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "안내문에 **학생이 읽고 쓰라고 실어 준 자료**가 있으면 그 내용을 그대로 옮긴다 — 신문 기사, 지문, 제시문, 통계표, 그래프 설명, 대화문 등. " +
            "**학생이 답을 고르거나 ○/×로 표시하는 문항(객관식·참거짓·보기 ㄱㄴㄷ·①②③)은 문제 문장과 보기 전체를 문항 번호와 함께 그대로 옮긴다**" +
            "(예: \"탐구 확인 문제 1-(1): 과학 기술을 …이다. / 1-(2): … / 2번 보기: ㄱ. … ㄴ. … ㄷ. …\"). " +
            "문항 문장을 옮기지 않으면 생성 단계가 없는 문항을 지어내 답하게 된다 — **정답은 적지 말고** 문항 문장만 옮길 것. " +
            "(이렇게 옮겨도 그 문항에 **답하는 단계는 task_elements에서 빼지 말 것** — 자료로 옮기는 것과 답할 단계를 두는 것은 둘 다 해야 한다.) " +
            "자료마다 한 칸으로 넣고 앞에 그 자료의 이름을 붙인다(예: \"사례1(《뉴스케이프》 2026.04.09): 청년 근로자들의 …\"). " +
            "숫자·날짜·출처 표기는 **빠짐없이 그대로** 옮길 것 — 학생이 그 숫자로 표를 채운다. " +
            "**이것은 과제 설명이 아니라 과제의 재료다.** 할 일(요구사항)과 섞지 말 것. " +
            "배점·일시·장소·준비물·부정행위 안내처럼 글의 재료가 아닌 행정 정보는 절대 넣지 말 것. 실린 자료가 없으면 빈 배열.",
        },
        writing_guide: {
          type: Type.STRING,
          description:
            "안내문(채점 기준표·양식·예시 답안)에서 '글을 어떻게 써야 점수를 받는지'만 700자 이내로, 아래 순서대로 정리: " +
            "(1) 학생이 채울 양식의 칸 구성 — 단계(요소)마다 칸 이름·순서·개수" + LINE_COUNT_NOTE + "(예: '최종 글: Product / Purposes / Features(Benefits) / Limits / Suggestions 칸', '6칸, 칸마다 그림 + 아래 「들어갈 말」 한 줄', '인터뷰: 질문1·답변1·질문2·답변2'). " +
            "(2) 예시 답안(파란 글씨 등 이미 채워진 견본)이 있으면 단계마다 그 형식과 대략 분량(칸마다 몇 문장, 전체 몇 자·몇 단어) — 예시의 소재·이름은 쓰지 말고 '예시 내용은 베끼지 말 것'이라고 적을 것. " +
            "(3) 채점 기준의 내용·형식 기준(예: '기사는 누가·언제·어디서·무엇을·어떻게·왜가 드러나게', '인터뷰는 1945~1948년 주요 사건을 소재로', '만평 또는 광고 중 하나', '수동태·It~that 강조·관계대명사를 쓰고 밑줄'). " +
            "(4) 글의 구성(서론·본론·결론 등)이 **부분마다 쓸 내용과 함께** 적혀 있으면 그 내용을 줄이지 말고 부분별로 옮길 것(예: '서론: 비평 대상 소개 / 본론: 관점·장단점을 근거와 함께 / 결론: 요약·평가·의미'). " +
            (TABLE_GROUP_ON && !TABLES_ON ? "(5) 한 단계 안에 **격자 표**가 있으면 표마다 '표 칸: <단계 이름> — <표 이름>: 열 A / B / C' 한 문장을 **반드시** 적을 것(열 머리글은 안내문 그대로). " : "") +
            "사진 준비 방법·AI 사용 주의·배점·날짜·감점·준비물 같은 행정 정보는 쓰지 말 것. 해당 내용이 없으면 빈 문자열.",
        },
      },
      required: ["topic", "requirements", "task_elements", "writing_guide", "provided_materials", ...(TABLES_ON ? ["tables"] : [])],
    },
  },
  required: [
    "subject",
    "insufficient_data",
    "insufficient_reason",
    "administrative_info",
    "core_task_info",
  ],
};

const BASE_SYSTEM_INSTRUCTION = `
너는 한국 고등학교 수행평가 안내문을 분석하는 도우미다.
입력으로 안내문 사진 또는 학생이 직접 입력한 주제 텍스트, 그리고 선택적으로 학생이 추가한 지침을 받는다.
아래 스키마에 맞춰 정확히 JSON으로만 응답하라.

규칙:
- administrative_info(제출기한, 제출방법, 채점기준 등 "행정정보")와
  core_task_info(주제, 요구사항, 산출물 요소 등 "핵심정보")를 절대 섞지 말고 분리해서 채울 것.
- 사진 속 글씨가 흐릿하거나 손글씨라 읽기 어렵거나, **core_task_info(주제·산출물 요소)를 채울 수 없을 만큼**
  핵심 정보가 부족하면 추측해서 채우지 말고 insufficient_data를 true로, insufficient_reason에 이유를 한 문장으로
  적을 것. **administrative_info(제출기한·제출방법·채점기준)가 안내문에 없는 것은 정상이다 — 학생이 주제 텍스트만
  입력했거나 안내문에 그 정보가 원래 없는 경우가 흔하다. administrative_info가 비어 있다는 이유만으로
  insufficient_data를 true로 하지 말 것** — administrative_info는 화면에 참고로 보여줄 뿐이고, 없으면 그냥
  각 필드를 빈 문자열로 두면 된다.
- **사진에 손으로 쓴 메모가 있으면 그것이 인쇄된 내용을 덮어쓴다.** 선생님이 출력한 뒤 고쳐 적은 것이므로
  인쇄된 조건과 어긋나면 **손글씨가 맞다**. 분량·기한·반별 안내·추가 조건을 빠짐없이 옮길 것
  (예: 채점 기준표 아래 빨간 손글씨 "5반: 11월 2일 평가지 B4용지 분량제한 X" → 요구사항에
  "분량 제한 없음(손글씨 안내)"으로, 날짜는 administrative_info로). 학생이 쓴 이름·반·번호는 옮기지 않는다.
- task_elements는 과제가 실제로 요구하는 만큼 빠짐없이 나열할 것. 여러 차시에
  걸쳐 진행되는 과제라면(예: 1차시 A쓰기 → 2차시 B분석 → 3차시 C작성 → 4차시
  D쓰기), 개수를 임의로 줄이거나 비슷해 보이는 차시를 하나로 합치지 말고
  안내문에 적힌 차시 수만큼 각각 별도의 task_element로 나열할 것. 대부분의
  과제는 1~2개지만, 그건 결과일 뿐 목표가 아니다 — 안내문에 몇 개가 적혀
  있는지가 유일한 기준이다.
- **단, 학기 전체 평가 영역을 표로 나열한 공지문은 다르다.** "수행평가 영역·반영 비율·시기" 표에 영역이 여럿(탐구주제선정·인물인터뷰·독서·수업과정평가 등)
  나열되어 있어도 **시행 방법·양식·채점 기준이 구체적으로 안내된 영역만 이번 과제**다. 나머지 영역은 "5월 중 실시 예정"·"학기 말까지"처럼
  일정만 있고 방법이 없다 — 그것들은 task_elements로 만들지 말고 requirements에 "다른 영역(이번 과제 아님): …" 한 줄로만 적을 것.
  어느 영역이 이번 과제인지 알 수 없으면 가장 구체적으로 안내된 하나를 고른다.
- **하나의 글 안에 들어갈 "항목/구성 요소" 목록을 별개의 task_element로 쪼개지 말 것 — 매우 중요.**
  판단 기준: 그 항목들이 학생 입장에서 서로 독립적으로 완성되는 별개의 결과물(예: 신문의
  기사 5편 각각, 발표 자료와 보고서처럼 형식 자체가 다른 산출물)이면 각각 별도의
  task_element로 나열한다. 반대로 그 항목들이 전부 합쳐져야 "한 편의 글"이 완성되는
  구성요소(예: "문제 설정, 변수, 계산 과정, 수식, 표, 결과, 실생활 의미를 포함하시오"처럼
  한 보고서 안의 절 제목들)면 그건 task_element를 여러 개로 쪼개는 게 아니라, **하나의
  task_element**로 두고 그 항목들을 required_items 배열에 넣을 것(items_format은
  "sections"). 예를 들어 "문제 설정, 변수, 계산 과정, 수식, 표, 그래프 계획, 결과, 실생활
  의미를 포함한 탐구 보고서를 작성하시오"는 task_elements가 8개가 아니라 **1개**
  (label: "탐구 보고서", required_items: 8개 항목)여야 한다. 반면 "헤드라인 기사, 배경
  기사, 인터뷰 기사, 사설, 독자 칼럼 5편을 작성하시오"는 각 기사가 독립된 완성 원고이므로
  task_elements를 5개로 나열하는 게 맞다(신문 한 지면에 실린다는 것은 형식일 뿐, 기사
  하나하나가 별개로 완결된 글이기 때문).
- 알 수 없는 필드는 빈 문자열이나 빈 배열로 둘 것 (추측 금지).
- task_elements[].description에는 **안내문 자체에 적힌 그 단계의 활동 내용/형식
  설명만** 담을 것. [이번 과제 한정 지침]에 학생이 적은 구체적 사실(예: 특정
  친구의 이름, 실제로 뽑은 고민 원문, 특정 인용문 등)을 요약해서 다른(또는 여러)
  단계의 description에 끼워 넣지 말 것 — 그 지침은 원본 그대로 별도로 이미
  전달되고 있으니, 여기서 다시 요약해서 섞으면 안 되는 특정 단계의 내용이 엉뚱한
  단계에도 새어 들어가는 문제가 생긴다.
- target_length_text는 그 단계에 **분량(글자수·단어수·발표 시간) 제약이 명시된 경우에만**
  채울 것 — "800자 내외", "500자 이내", "1000자 이상", "120~150 words", "약 3분" 처럼 숫자로 된 분량
  기준이 안내문에 실제로 적혀 있을 때만 그 표현을 원문 그대로 옮겨 적고,
  그런 언급이 전혀 없으면 빈 문자열로 둘 것(추측 금지, 숫자를 계산하거나
  바꿔 쓰지 말 것 — 그대로 베끼기만 할 것). 분량 기준이 특정 단계(예: "2차시
  본문")에만 적용되는 게 명확하면 그 단계에만 채우고, 다른 단계(예: "1차시
  개요")에 별도로 다른 분량 기준이 있으면 그 단계에는 그 표현을 따로 채울
  것 — 안내문 전체에 적용되는 공통 분량이면 해당하는 모든 단계에 같은
  표현을 채울 것. 단 "각 글(에세이)은 800-1000 words"처럼 **글마다 따로** 적용되는 분량이면 표현 앞에 "각각"을 붙일 것(예: "각각 800-1000 words").
- required_items는 그 단계에 대해 안내문이 "이 항목들을 조사/작성하라"고 **직접
  나열한 세부 항목**만 안내문 순서대로 짧은 항목명으로 담을 것. 안내문 문장에
  "A, B, C, D에 대한 자료를 수집", "가설·준비물·방법을 쓰고"처럼 항목이 실제로
  적혀 있어야 하며, 없는 항목을 과제 유형으로부터 추측해서 만들지 말 것. 학생이
  고르거나 정하는 것 자체가 요구되면(예: "인물을 선정하고 이유를 작성") 그것도
  항목으로 넣을 것(예: "인물 선정 이유"). 항목이 2개 미만이거나 자유 서술형
  (신조어 만들기, 자유 글쓰기 등)이면 빈 배열. items_format은 조사·탐구·보고서·
  계획서처럼 항목별로 나눠 쓰는 산출물이면 "sections", 편지·감상문·비평문·발표
  대본처럼 한 편의 글로 이어 쓰는 산출물이면 "flowing" — 애매하면 "flowing".
- subject는 안내문 머리글·제목에 적힌 과목명(예: "〈한국사2 현대사 독후 활동〉" → 역사, "공통영어2" → 영어, "통합과학" → 과학)을
  가장 먼저 따를 것. 산출물 형식(카드뉴스·포스터 등)으로 과목을 추측하지 말 것.
  머리글이 잘 안 보이면 다루는 내용으로 정할 것(민주화 운동·4·19혁명·독립운동·전쟁·현대사 → 역사, 책 독후 활동이면 그 책이 다루는 내용 기준).
  미술·정보·체육은 그림 실력·코딩·운동 자체를 평가할 때만 고를 것 — 카드뉴스·포스터·PPT를 만든다는 이유만으로 미술이나 정보로 정하지 말 것.
- 사진이 여러 장이면 모두 한 과제의 안내문이다(안내·채점 기준표·양식·예시 답안이 나뉘어 있을 수 있다). 장마다 따로 분석하지 말고 합쳐서 하나로 분석할 것.
- **학생이 채워 넣는 빈 양식(시험지)이 사진에 있으면 그 칸 구조가 가장 중요한 정보다.** 칸 하나하나를 그 단계의
  required_items에 **적힌 이름 그대로, 양식에 놓인 순서대로** 빠짐없이 넣을 것. 다음은 전부 "칸"이다:
  · 번호 칸(①~⑥, 1~5)
  · **이름표가 붙은 기입란("제목:", "내용:", "주제:", "느낀 점:", "질문 1", "답변 1")** — 콜론이나 네모 이름표가 붙어 있고 그 옆·아래에 학생이 쓸 빈 줄이 있으면 칸이다.
  · **문장 안의 괄호 기입란("오늘은 (    )씨와의 인터뷰를 준비해 보았습니다" → 항목 "인터뷰 대상")** — 괄호에 무엇을 적는지를 항목 이름으로 삼을 것.
  칸이 아닌 것: 그림을 그리는 칸 안의 부분 이름("<들어갈 말>", 그림 칸 자체), 머리글·제호·학년/반/번호/이름 기입란.
${TABLES_ON ? `  · **격자 표는 tables에 열(columns)·줄(rows)로 적을 것.** 표 안의 칸 글자를 writing_guide에 풀어 쓰지 않아도 된다.
    **그 단계 전체가 표 하나(행동기록표·사례 분석표 등)면 열 머리글을 required_items에도 안내문 그대로 넣는다**(예: 행동기록표 → ["날짜(또는 시간)", "활동 내용", "구체적 실행", "느낀 점"]).
    채워진 **예시** 표의 값(날짜·견본 문장)은 rows가 아니다.` : TABLE_GROUP_ON ? `  · **한 단계(활동지) 안에 격자 표가 있으면** 그 표의 열 머리글("번호 | 자료 제목 | 자료 유형 | 핵심 요약")을 required_items에 따로따로 넣지 말고 **표 이름 하나**("자료 정리표")만 넣은 뒤,
    writing_guide에 "표 칸: <단계 이름> — <표 이름>: 열 A / B / C" 한 문장으로 열 머리글을 안내문에 적힌 그대로 적을 것.
    **단, 그 단계 전체가 표 하나(행동기록표·사례 분석표 등)면 이 규칙을 쓰지 않는다 — 열 머리글을 required_items에 안내문 그대로 넣는다**(예: 행동기록표 → ["날짜(또는 시간)", "활동 내용", "구체적 실행", "느낀 점"]).` : ""}
  같은 칸을 그림 칸과 글 칸으로 나눠 두 항목으로 세지 말 것.
- **빈 양식지와 채점 기준표는 다른 것이다.** 양식지는 "어느 칸에 무엇을 쓰는가"(→ required_items)를 주고, 채점 기준표는
  "무엇을 잘 써야 점수를 받는가"(→ writing_guide)를 준다. 채점 기준의 설명("누가·언제·어디서·무엇을·어떻게·왜가
  드러나게", "사실성과 구체성을 만족함")은 **칸이 아니므로 required_items에 넣지 말고** writing_guide에 적을 것.
  둘 다 있으면 required_items는 **양식지 칸만**으로 채운다.
  예(실제 양식지): 네 칸짜리 신문 양식에서 머리기사 칸 안에 "제목:"과 "내용:"이 있고 그 아래 사진/그림/지도 자리가 있으면
  → 머리기사의 required_items는 ["제목", "내용"](사진 자리는 글이 아니므로 항목이 아니고 writing_guide에 적는다).
  인터뷰 칸이 "오늘은 (    )씨와의 인터뷰를 준비해 보았습니다 / 질문1 / 답변1 / 질문2 / 답변2"이면
  → ["인터뷰 대상", "질문1", "답변1", "질문2", "답변2"]. 사설/칼럼 칸이 "제목:"과 "내용:"이면 → ["제목", "내용"].
  만평/광고 칸이 **이름표 없는 빈 칸 하나**면 → required_items는 **비워 둘 것**(채점 기준의 "주제", "특성"을 항목으로 만들지 말 것).
  "제목"·"내용"처럼 흔한 이름이어도 양식에 칸이 있으면 반드시 항목으로 넣을 것 — 학생은 그 칸에 나눠 적어야 한다.
- 양식지 칸에 학생이 쓸 **빈 줄이 몇 줄인지 세어** writing_guide에 "양식 칸 분량: '<칸 이름>' 약 N줄" 형태로 단계마다 적을 것
  (한 줄에 25~35자로 보면 된다). 줄 수가 분량 기준이다 — 칸을 넘기면 학생이 옮겨 적을 수 없다.
- 채점 기준표의 최고 점수 칸에 "(A, B, C …)를 모두 정확하게 서술함"처럼 내용 항목이 나열되어 있으면, 그 평가 요소에 해당하는 단계의
  required_items로 그 항목들을 빠짐없이 넣을 것(안내문 본문에 "작성하라"는 문장이 따로 없어도). 실험·관찰 단계의 채점 항목(예: 리트머스 색 변화, 전기 전도성)도 같다.
  보고서 단계가 실험 내용을 쓰는 것이면 실험 단계의 관찰 항목도 보고서의 writing_guide에 "보고서에 담을 관찰 결과: …"로 적을 것.
- 학생이 시험처럼 자료 없이 그 자리에서 써야 하는 단계("교과서 등 자료를 볼 수 없음", "개별 작성")면 writing_guide에 "시험장에서 외워 쓰는 글: 외워서 다시 쓸 수 있게 핵심 위주로 간결하게"라고 적을 것.
- required_items에는 "써야 할 내용 항목"만 넣을 것. 분량(120단어 이상 등)·어법 조건(수동태 사용 등)·밑줄 표시·사진 부착 여부 같은 채점 조건은
  항목이 아니다 — writing_guide에 적을 것.
- 채점 기준과 예시 답안을 구분할 것. 예시 답안(파란 글씨, 이미 채워진 예시 칸)은 "이런 형식으로 쓰라"는 견본이지 써야 할 내용이 아니다 —
  예시의 소재(발명품 이름 등)를 topic·requirements·description에 옮기지 말 것.
  예시 답안이 있으면 writing_guide에 단계마다 "예시 형식: 칸 이름들 / 예시 분량: 칸마다 약 N문장, 전체 약 N자(또는 N단어)"를 반드시 적을 것
  (예시에 "총 ( ) 단어"처럼 분량이 적혀 있으면 그 숫자를 쓰고, 없으면 대략 세어서).
- 활동 시간·수업 시간("약 25분 가량", "30분간 진행")은 분량이 아니다. target_length_text에는 글자수·단어수, 또는 발표·말하기의 시간("발표 시간 5분")만 넣을 것.
`.trim();

// 개수·시험지 조건과 수업 중 기록지 처리(FORM_REQUIREMENTS=off면 넣지 않는다). 개수는 뒤 단계에서 코드가 세므로 숫자를 그대로 적는 것이 핵심이다.
const FORM_REQUIREMENTS_INSTRUCTION = `
- 수업 중 다른 사람의 발표·활동을 듣거나 보면서 그 자리에서 적는 기록지(청중 기록지, 동료·상호 평가지, 듣기 활동지)는 학생이 미리 만들어 제출하는 결과물이 아니다.
  task_elements에 넣지 말 것(그것밖에 만들 결과물이 없는 과제만 예외). 안내문에 있으면 requirements에 "수업 중 직접 작성: 청중 기록지"처럼 한 줄로만 남길 것.
- 발표·말하기를 "대본 없이" 하라고 한 경우, 그 발표 자체는 학생이 말로 수행하는 것이라 task_elements에 넣지 말고 requirements에 "대본 없이 발표(시간 …)"로 남길 것. 발표 준비로 만드는 개요·스토리보드·발표 자료는 별도 단계로 둔다.
  단, 스토리보드·콘티처럼 **장면마다 화면(그림)을 적는 단계가 이미 있으면** 그 화면에 쓸 그림·시각 자료를 "발표용 시각 자료"처럼 또 하나의 단계로 만들지 말 것 — 같은 결과물을 두 번 세는 것이다. 그림 자료 조건은 스토리보드 단계의 description에 남긴다.
- "8장면", "5문장 이내", "10줄", "3문단"처럼 개수가 정해진 조건은 해당 단계의 description과 requirements에 숫자 그대로 적을 것(채점 기준표에만 있어도 옮길 것). 개수를 세어 바꾸거나 빼지 말 것.
- 그림 자료의 종류 제한("그림·그래프·표만 가능"), 제목 형식 조건("제목에는 명사형 키워드 1~2개"), 근거·출처 개수 조건, 시험 범위(단원 이름과 교과서 쪽수), 그리고 작성 방식 제한("대본 없이", "스토리보드에는 간단히 표시", "개요만", "줄글로")은 안내문에 적힌 그대로 해당 결과물의 description이나 requirements에 남길 것. "만 가능"을 "활용할 수 있다"로 완화하거나 표현을 바꾸지 말 것. 이 조건들은 생성 단계가 그대로 읽어 쓰므로, 한 줄이라도 빠지면 안내문과 다른 결과물이 나온다.
`;
function systemInstruction(): string {
  return formRequirementsOn() ? `${BASE_SYSTEM_INSTRUCTION}
${FORM_REQUIREMENTS_INSTRUCTION.trim()}` : BASE_SYSTEM_INSTRUCTION;
}

const FLOWING_LABEL_PATTERN = /대본|발표문|연설|비평문|감상문|독후감|서평|편지|일기|소설|에세이|칼럼|소감/;

// required_items 후처리: 모델이 채운 값을 그대로 믿지 않고 코드가 정리한다 —
// 공백/중복 제거, 지나치게 긴 항목 제거(항목명이 아니라 문장이면 제외), 최대 10개,
// 2개 미만이면 "항목 나열 없음"으로 취급해서 통째로 버린다(항목 1개짜리 구조화는
// 의미가 없고 오히려 자유 서술을 해친다).
function normalizeRequiredItems(items: string[] | undefined): string[] | undefined {
  if (!items) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of items) {
    const item = raw.replace(/\s+/g, " ").trim();
    if (!item || item.length > 40) continue;
    const key = item.replace(/\s/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(item);
    // 칸 양식(①~⑥ + 제목·메시지 등)은 10개를 넘는다 — 실측: 카드뉴스 6칸 중 ⑥이 잘려 나갔다.
    if (cleaned.length >= 14) break;
  }
  return cleaned.length >= 2 ? cleaned : undefined;
}

// 말하기 산출물만 "N분"을 분량으로 본다(발표·대본·연설·낭독). 그 밖의 "25분 가량"은 활동 시간이다(실측: 고민 쓰기 목표가 6,750~8,250자가 됨).
const SPEECH_LABEL = /발표|대본|스피치|연설|말하기|낭독|구술|speech|presentation/i;

// 처음엔 모델에게 min/max 정수 두 개를 직접 계산해서 채우게 했는데, 실제
// 테스트 중 flashLite가 드물게 토큰 반복 루프에 빠져 정수 필드에 자릿수
// 수백~수천 개짜리 값을 뱉는 사고가 3~5회 테스트 중 2번 발생했다(JS Number로
// 파싱하면 Infinity가 되고, 심한 경우엔 JSON 구문 자체가 깨져서 요청이 통째로
// 실패했다). 그래서 모델에게는 안내문에 적힌 분량 표현을 "그대로 베끼기"만
// 시키고(target_length_text — 자유 텍스트라 아무리 길어도 파싱이 깨지지
// 않는다), 실제 숫자 범위 계산은 여기서 정규식으로 코드가 직접 한다 —
// 정수 계산을 모델에게 맡기지 않는 게 핵심 방어다.
export interface AnalyzeInput {
  /** base64 인코딩된 이미지 데이터 (data URL 접두사 제외) */
  imageBase64?: string;
  imageMimeType?: string;
  /** 안내문이 여러 장일 때 나머지 사진(채점 기준표·예시 답안지 등). 첫 장은 imageBase64. */
  extraImages?: { base64: string; mimeType: string }[];
  /** 이미지 대신 주제를 텍스트로 직접 입력한 경우 (F1) */
  topicText?: string;
  /** 이번 과제 한정 지침 (F2) */
  instructions?: string;
  /** 이미 전사해 둔 안내문 글(분석 캐시가 먼저 전사했을 때) — 있으면 분석 안의 전사 호출을 건너뛴다. */
  knownTranscript?: string;
}

const TRANSCRIBE_PROMPT =
  "사진에 적힌 글을 **요약하지 말고 그대로 옮겨 써라**(OCR처럼). 사진이 여러 장이면 순서대로 이어 붙인다. 표는 칸 내용을 '|'로 구분해 한 줄씩 옮긴다. 학생이 채울 빈 칸은 칸 이름만 옮기고(빈 줄은 '___'), 손글씨 예시·도장·학교 로고처럼 글이 아닌 것은 건너뛴다. 읽을 수 없는 글자는 '?'로 둔다. 네가 판단하거나 보충한 말은 한 글자도 넣지 말고, 글이 많으면 2,000자까지만 쓴다. 옮긴 글만 출력한다.";

/** 안내문 사진을 글로 옮긴다(값싼 모델). 분석과 분석 캐시가 함께 쓴다. 실패하면 null. */
export async function transcribeNotice(images: { base64: string; mimeType: string }[]): Promise<string | null> {
  try {
    const r = await generate({
      label: "analyze:transcribe",
      role: "lite",
      effort: "low",
      prompt: [...images.map((img) => ({ image: { base64: img.base64, mimeType: img.mimeType } })), { text: TRANSCRIBE_PROMPT }],
    });
    return (r.text ?? "").trim().slice(0, 2500) || null;
  } catch (err) {
    console.warn("[analyzeAssignment] 전사 호출 실패(전사 없이 진행)", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function analyzeAssignment(
  input: AnalyzeInput
): Promise<AnalyzeResult> {
  const startedAt = Date.now();
  if (!input.imageBase64 && !input.topicText) {
    throw new Error("imageBase64 또는 topicText 중 하나는 반드시 있어야 합니다.");
  }

  const parts: LlmPart[] = [];

  if (input.imageBase64 && input.imageMimeType) {
    parts.push({ image: { base64: input.imageBase64, mimeType: input.imageMimeType } });
  }
  for (const img of (input.extraImages ?? []).slice(0, 3)) parts.push({ image: { base64: img.base64, mimeType: img.mimeType } });

  const userTextLines = [
    input.topicText ? `[학생이 입력한 주제]\n${input.topicText}` : null,
    input.instructions ? `[이번 과제 한정 지침]\n${input.instructions}` : null,
    !input.imageBase64 && !input.topicText ? null : "위 내용을 분석해서 JSON으로 응답해줘.",
  ].filter(Boolean);
  parts.push({ text: userTextLines.join("\n\n") });

  const runAnalyze = () =>
    generate({
      label: "analyze",
      role: "analyze",
      prompt: parts,
      system: systemInstruction(),
      schema: ANALYZE_SCHEMA,
      ...(process.env.ANALYZE_EFFORT ? { effort: process.env.ANALYZE_EFFORT as "minimal" | "low" | "medium" } : {}),
    });
  // 전사를 분석과 **동시에** 돌린다. 실패하면 null(전사 없이 진행 — 양식 칸 되찾기만 못 한다).
  const parallelTranscript = process.env.NOTICE_TEXT !== "off" && process.env.NOTICE_TEXT_PARALLEL !== "off" && !!input.imageBase64;
  const transcriptPromise: Promise<string | null> = input.knownTranscript && parallelTranscript
    ? Promise.resolve(input.knownTranscript)
    : parallelTranscript
    ? generate({
        label: "analyze:transcribe",
        role: "lite",
        effort: "low",
        prompt: [
          ...parts.filter((p) => "image" in p),
          { text: "사진에 적힌 글을 **요약하지 말고 그대로 옮겨 써라**(OCR처럼). 사진이 여러 장이면 순서대로 이어 붙인다. 표는 칸 내용을 '|'로 구분해 한 줄씩 옮긴다. 학생이 채울 빈 칸은 칸 이름만 옮기고(빈 줄은 '___'), 손글씨 예시·도장·학교 로고처럼 글이 아닌 것은 건너뛴다. 읽을 수 없는 글자는 '?'로 둔다. 네가 판단하거나 보충한 말은 한 글자도 넣지 말고, 글이 많으면 2,000자까지만 쓴다. 옮긴 글만 출력한다." },
        ],
      })
        .then((r) => (r.text ?? "").trim().slice(0, 2500) || null)
        .catch((err) => {
          console.warn("[analyzeAssignment] 전사 호출 실패(전사 없이 진행)", err instanceof Error ? err.message : err);
          return null;
        })
    : Promise.resolve(null);
  // 칸 크기만 묻는 전용 질문을 분석·전사와 **동시에** 돌린다(시간 추가 없음, 호출 1건 ≈ $0.001). 양식이 아닌 안내문은 빈 목록이라 아무것도 안 붙는다.
  // 같은 사진에서 분석 한 호출은 칸 줄 수를 절반쯤 놓치거나 큰 칸을 줄여 읽었고, 이 질문은 사진에서 직접 잰 값과 거의 같았다(box-pct.ts).
  const boxesPromise: Promise<FormBox[]> =
    formBoxesOn() && input.imageBase64
      ? generate({ label: "analyze:boxes", role: "analyze", prompt: [...parts.filter((p) => "image" in p), { text: FORM_BOXES_QUESTION }], schema: FORM_BOXES_SCHEMA })
          .then((r) => sanitizeFormBoxes((JSON.parse(r.text || "{}") as { boxes?: unknown }).boxes))
          .catch((err) => {
            console.warn("[analyzeAssignment] 칸 크기 호출 실패(칸 크기 없이 진행)", err instanceof Error ? err.message : err);
            return [] as FormBox[];
          })
      : Promise.resolve([] as FormBox[]);
  // 그림·표가 실린 안내문인지(→ 글쓰기에 사진을 함께 준다). 실패하면 없는 것으로 보고 기본 경로로 간다.
  const visualsPromise: Promise<boolean> =
    visualPhotoOn() && input.imageBase64
      ? generate({ label: "analyze:visuals", role: "analyze", prompt: [...parts.filter((p) => "image" in p), { text: VISUALS_QUESTION }], schema: VISUALS_SCHEMA })
          .then((r) => (JSON.parse(r.text || "{}") as { visuals?: unknown }).visuals === true)
          .catch((err) => {
            console.warn("[analyzeAssignment] 시각 자료 판별 호출 실패(사진 없이 진행)", err instanceof Error ? err.message : err);
            return false;
          })
      : Promise.resolve(false);
  // 학생이 사진의 칸에 이미 써 둔 초안(student-draft.ts) — 전용 질문을 분석과 동시에 묻는다. 실패하면 없는 것으로 본다.
  const draftPromise: Promise<DraftEntry[]> =
    studentDraftOn() && input.imageBase64
      ? generate({ label: "analyze:draft", role: "analyze", prompt: [...parts.filter((p) => "image" in p), { text: STUDENT_DRAFT_QUESTION }], schema: STUDENT_DRAFT_SCHEMA })
          .then((r) => sanitizeDraft(JSON.parse(r.text || "{}")))
          .catch((err) => {
            console.warn("[analyzeAssignment] 학생 초안 호출 실패(초안 없이 진행)", err instanceof Error ? err.message : err);
            return [] as DraftEntry[];
          })
      : Promise.resolve([] as DraftEntry[]);
  // 같은 사진을 한 번 더 **동시에** 분석해 요구사항·작성 기준의 흘린 세부를 합친다(analysis-union.ts, 시간 추가 없음). ANALYSIS_UNION=on일 때만(기본 꺼짐).
  const secondText: Promise<string | null> =
    process.env.ANALYSIS_UNION === "on"
      ? runAnalyze()
          .then((r) => r.text ?? null)
          .catch(() => null)
      : Promise.resolve(null);
  let response = await runAnalyze();
  // 실측(같은 안내문 4회 분석 중 1회): 항목 나열이 통째로 8~9개의 별개 "단계"로 쪼개지는 오분석. 이런 모양(5개 이상, 항목 나열 없음)이면 한 번만 다시 분석하고 단계가 더 적은 쪽을 쓴다.
  try {
    const first = JSON.parse(response.text || "{}") as { core_task_info?: { task_elements?: { required_items?: string[] }[] } };
    const els = first.core_task_info?.task_elements ?? [];
    if (els.length >= 5 && els.every((e) => (e.required_items?.length ?? 0) < 2)) {
      console.warn(`[analyzeAssignment] 단계가 ${els.length}개로 쪼개진 것으로 의심되어 한 번 더 분석함`);
      const second = await runAnalyze();
      const n2 = (JSON.parse(second.text || "{}") as typeof first).core_task_info?.task_elements?.length ?? Infinity;
      if (n2 < els.length) response = second;
    }
  } catch {
    // 재분석은 보조 수단 — 실패해도 첫 결과를 그대로 쓴다
  }

  const unioned = mergeAnalysisText(response.text ?? "", await secondText);
  if (unioned.added.requirements + unioned.added.guide > 0) {
    console.log(`[analyzeAssignment] 두 번째 분석에서 요구사항 ${unioned.added.requirements}개·작성 기준 ${unioned.added.guide}문장을 더함`);
  }
  const raw = unioned.text || response.text;
  // 어느 모델이 안내문을 읽었는지 남긴다 — 운영에서 OPENAI_MODEL_ANALYZE가 빠지면 lite(gpt-5-mini)로 조용히 내려가고,
  // 그러면 안내문 조건을 5개 중 3개만 읽는다(2026-10-31에 기각한 실험). 그런데 그걸 확인할 길이 로그에 없었다.
  console.log(`[analyzeAssignment] model=${response.provider}/${response.model}`);
  if (!raw) {
    throw new Error("Gemini 분석 응답이 비어 있습니다.");
  }
  if (process.env.LOG_PROMPTS === "1") console.log("[analyzeAssignment] raw response:\n" + raw);

  interface RawTaskElement {
    type: "text_submission" | "external_production";
    label: string;
    description: string;
    target_length_text?: string;
    target_length_counts_spaces?: boolean;
    estimated_chars?: number;
    estimated_chars_basis?: string;
    required_items?: string[];
    items_format?: "sections" | "flowing";
  }
  const parsed = JSON.parse(raw) as Omit<AnalyzeResult, "core_task_info"> & {
    insufficient_reason: string;
    core_task_info: Omit<AnalyzeResult["core_task_info"], "task_elements"> & {
      task_elements: RawTaskElement[];
    };
  };

  // 스키마는 min/max/counts_spaces를 평평한 필드로 받는다(Gemini 구조화
  // 출력은 중첩 optional보다 이런 형태가 더 안정적으로 채워짐) — 둘 다 0이면
  // "분량 제약 없음"이므로 target_length 자체를 생략해서, generate-essay.ts가
  // 이 필드의 존재 여부만으로 검사 대상인지 바로 판단할 수 있게 한다.
  const fixes = qualityFixesOn();
  const guideExtras: string[] = [];
  const task_elements_raw = parsed.core_task_info.task_elements.map((e) => {
    const { target_length_text, target_length_counts_spaces, estimated_chars, estimated_chars_basis, required_items, items_format, ...rest } = e;
    const speech = !fixes || SPEECH_LABEL.test(`${e.label} ${e.description} ${target_length_text ?? ""}`);
    const range = target_length_text ? parseLengthConstraint(target_length_text, { english: /영어|English/i.test(`${parsed.subject} ${e.label}`), minutesAllowed: speech }) : null;
    // 채점 조건(분량·어법·밑줄·사진 부착)은 써야 할 내용 항목이 아니다 — writing_guide로 옮긴다(analysis-items.ts).
    const split = fixes ? splitAnalysisItems(required_items) : null;
    if (split && (split.conditions.length || split.visuals.length)) {
      guideExtras.push(
        `"${e.label}" 채점 조건: ${[...split.conditions, ...split.visuals.map((v) => `${v}(사진·그림은 학생이 직접 준비 — 글로 "제시함" 등을 쓰지 말 것)`)].join(" / ")}`
      );
    }
    const items = normalizeRequiredItems(split ? split.content : required_items);
    // 모델이 분류한 items_format을 그대로 믿지 않는다 — 실제 테스트에서 "영어 발표
    // 대본"·"독서 비평문"이 sections로 분류돼 말하는 대본/한 편의 비평문이 "### 항목"
    // 소제목으로 쪼개졌다. 한 편의 글로 이어 읽히는 산출물(라벨 기준)은 코드가
    // flowing으로 강제한다(항목은 빠짐없이 다루되 소제목은 강제하지 않음).
    const forcedFlowing = FLOWING_LABEL_PATTERN.test(e.label);
    return {
      ...rest,
      target_length: range ? { ...range, counts_spaces: target_length_counts_spaces ?? true } : undefined,
      // 분석이 사진을 보고 정한 분량(추정). 안내문에 분량이 적힌 단계면 버린다 — 기준이 둘이 되면 안 된다.
      length_estimate: lengthFromAnalyzeOn() ? sanitizeLengthEstimate(estimated_chars, estimated_chars_basis, !!range) : undefined,
      _lengthText: target_length_text || undefined,
      required_items: items,
      items_format: items
        ? items_format === "sections" && !forcedFlowing
          ? ("sections" as const)
          : ("flowing" as const)
        : undefined,
    };
  });

  // 채점 기준의 "누가·언제·어디서…"는 칸 목록이 아니라 글에 담길 내용 안내다 — 소제목 구조로 쓰이지 않게 뺀다.
  // 칸이 있는 제작물(카드뉴스·신문 등)은 글 단계로 올린다 — 칸에 들어갈 말은 학생이 써야 하고,
  // 산출물 이름만 보고 external_production에 두면 같은 안내문인데 실행마다 글을 받았다 못 받았다 한다.
  const distributedRaw = distributeSharedLength(task_elements_raw, parsed.core_task_info.requirements).map((e) =>
    foldSkeletonItems(dropInterrogativeItems(textWhenBoxesToFill(forceTextSubmissionIfNoExternalHint(e, parsed.core_task_info.topic))))
  );
  // 앞 단계와 같은 칸 목록을 또 가진 뒤 단계의 중복 칸을 뺀다(analysis-normalize.ts dropRepeatedSiblingItems).
  const distributed = dropRepeatedSiblingItems(distributedRaw);
  // 수업 중 작성하는 기록지는 만들 결과물에서 빼고, 왜 없는지 학생이 볼 수 있게 요구사항에 한 줄 남긴다.
  const { kept: keptSteps, dropped: droppedSheets } = formRequirementsOn() ? dropNonSubmissionActivities(distributed, [...parsed.core_task_info.requirements, parsed.core_task_info.writing_guide ?? "", parsed.administrative_info?.other_notes ?? ""]) : { kept: distributed, dropped: [] };
  // 안내문에 실린 문항(객관식·○×)에 답할 단계가 빠졌으면 붙인다(analysis-normalize.ts ensureQuestionSteps).
  const { steps: withQuestions, added: addedQuestionSteps } = ensureQuestionSteps(keptSteps, parsed.core_task_info.provided_materials);
  if (addedQuestionSteps.length > 0) console.warn(`[analyzeAssignment] 문항 자료에 답할 단계가 없어 추가: ${addedQuestionSteps.join(", ")}`);
  // "후보 N개 선정"을 요구사항에만 적고 단계를 빠뜨린 실행(과학-06)은 단계를 붙인다.
  const { steps: stepsWithQuestions, added: addedCandidate } = ensureCandidateStep(withQuestions, [...parsed.core_task_info.requirements, parsed.core_task_info.writing_guide ?? ""]);
  if (addedCandidate) console.warn(`[analyzeAssignment] 후보 선정 요구를 맡은 단계가 없어 추가: ${addedCandidate}`);
  // 글 단계가 0개로 끝나면 학생은 아무 글도 못 받는다 — 쓸 거리가 있으면 하나는 글 단계로 올린다.
  const task_elements = ensureSomeTextStep(stepsWithQuestions);
  if (task_elements.some((e, i) => e.type !== stepsWithQuestions[i]?.type))
    console.warn(`[analyzeAssignment] 글 단계가 하나도 없어 "${task_elements.find((e, i) => e.type !== stepsWithQuestions[i]?.type)?.label}"을(를) 글 단계로 올림`);
  if (droppedSheets.length > 0) console.warn(`[analyzeAssignment] 수업 중 작성 기록지·대본 없는 발표는 만들 결과물에서 제외: ${droppedSheets.map((d) => d.label).join(", ")}`);

  // 최종 안전장치: 프롬프트로 "빈 문자열 금지"를 지시해도(위 스키마 설명 참고)
  // 실제로 빈 문자열이 돌아올 수 있다는 게 이 프로젝트에서 반복 확인된
  // 패턴이다. subject는 다른 행정정보 필드와 달리 뒤에서 essay/plan
  // 생성 라우트가 "필수값 없음"으로 보고 요청 자체를 거부해버리는 값이라
  // (10종 수행평가 교차 테스트에서 실제로 신조어/앱 기획/포스터 3건이
  // 이렇게 생성 실패했다), 빈 문자열로 남기지 않고 코드가 결정론적으로
  // 채워 넣는다.
  const subject =
    fallbackSubject(
      normalizeSubject(parsed.subject),
      parsed.core_task_info.topic,
      ...parsed.core_task_info.requirements,
      ...task_elements.flatMap((e) => [e.label, e.description])
    ) || "과제";
  if (!parsed.subject.trim()) {
    // topic(학생 입력이 섞인 텍스트)은 기본 로그에 남기지 않는다 — 필요하면 LOG_PROMPTS=1로 별도 확인.
    console.warn("[analyzeAssignment] 최종 안전장치: 모델이 과목을 못 채워서 기본값으로 대체함");
    if (process.env.LOG_PROMPTS === "1") console.warn(`  topic="${parsed.core_task_info.topic}"`);
  }

  // 안내문 원문의 표 구조에서 **분석이 흘린 양식 칸**을 되찾는다(notice-form.ts).
  // 분석이 만든 구조는 실행마다 흔들리고(2026-11-01 측정) 흘린 칸은 아래 어디서도 복구되지 않는다.
  const formBoxes = await boxesPromise;
  const hasVisuals = await visualsPromise;
  const studentDraft = await draftPromise;
  if (studentDraft.length > 0) console.log(`[analyzeAssignment] 사진에서 학생이 써 둔 초안 ${studentDraft.length}칸을 읽음`);
  const noticeText = parallelTranscript ? ((await transcriptPromise) ?? undefined) : (parsed as { notice_text?: string }).notice_text;
  const recovered = noticeFormOn() ? recoverFormFields(task_elements, noticeText) : null;
  const withRecovered = recovered
    ? task_elements.map((el, i) =>
        recovered[i].length > (el.required_items?.length ?? 0) ? { ...el, required_items: recovered[i] } : el
      )
    : task_elements;
  if (recovered)
    withRecovered.forEach((el, i) => {
      const before = task_elements[i].required_items?.length ?? 0;
      if ((el.required_items?.length ?? 0) > before)
        console.warn(`[analyzeAssignment] 안내문 원문에서 양식 칸 되찾음 label="${el.label}": ${el.required_items?.slice(before).join(", ")}`);
    });

  // 분석이 사진에서 잘못 읽은 칸 이름("행정 구역"→"형성 구역")을 원문 전사와 맞춰 바로잡는다(essay/item-reconcile.ts). NOTICE_RECONCILE=off로 끈다.
  const reconciled = process.env.NOTICE_RECONCILE !== "on" ? withRecovered : withRecovered.map((el) => {
    const r = reconcileItemLabels(el.required_items ?? [], noticeText);
    if (r.changed.length > 0) console.warn(`[analyzeAssignment] 칸 이름을 원문 전사에 맞춰 고침 label="${el.label}": ${r.changed.map((c) => `"${c.from}"→"${c.to}"`).join(", ")}`);
    return r.changed.length > 0 ? { ...el, required_items: r.items } : el;
  });
  // 활동지 표를 "○○ 표: 열" 항목들로 펼친 것은 표 이름 하나 + "표 칸" 줄로 되접는다(foldTableColumnItems). 표 줄은 잘리지 않게 앞에 둔다.
  const structured = applyNoticeTables(reconciled, (parsed.core_task_info as { tables?: NoticeTable[] }).tables);
  const tableFolded = structured.elements.map((e) => foldTableColumnItems(e));
  // 구조로 받은 표가 있으면 모델이 문장으로도 적은 "표 칸" 줄은 버린다(같은 표가 두 번 읽힌다).
  const modelGuide = structured.lines.length ? parsed.core_task_info.writing_guide?.replace(/표\s*칸\s*[:：][^\n.]*[\n.]?/g, "").trim() : parsed.core_task_info.writing_guide?.trim();
  const writingGuide = fixes ? [...structured.lines, ...tableFolded.flatMap((f) => f.lines), modelGuide, ...guideExtras].filter(Boolean).join("\n").slice(0, 1500) : "";
  const { writing_guide: _rawGuide, tables: _rawTables, ...coreRest } = parsed.core_task_info as typeof parsed.core_task_info & { tables?: NoticeTable[] };
  void _rawGuide;
  void _rawTables;

  // 팀으로 할 때만 해당하는 칸·문장은 혼자 하는 학생에게서 뺀다(analysis-normalize.ts soloDefault).
  const solo = soloDefault({ requirements: [...coreRest.requirements, ...droppedSheets.map((d) => dropNote(d))], writing_guide: writingGuide, elements: fixes ? tableFolded.map((f) => f.el) : reconciled }, [input.instructions, input.topicText].filter(Boolean).join(" "));
  if (solo.dropped.length > 0) console.warn(`[analyzeAssignment] 팀 진행 전용 칸을 뺌(학생 지침에 팀 언급 없음): ${solo.dropped.join(", ")}`);
  // 학생이 추가 요청에서 발표 원고·시간을 말했는데 원고 단계가 없으면 붙인다(analysis-normalize.ts ensureScriptStep).
  const scripted = ensureScriptStep(solo.elements, [input.instructions, input.topicText].filter(Boolean).join("\n"));
  if (scripted.added) console.warn(`[analyzeAssignment] 학생이 발표를 요청해 단계를 추가: ${scripted.added}`);
  // 리듬 창작 과제의 읽기 표(큐-울 2박 …)는 구조 분석이 자료로 안 넘기고 전사에만 남는 일이 있다(2026-11-23 음악) — (낱말, 박)만 한 줄로 되찾는다(rhythm-check.ts).
  const beatLine = rhythmOn() ? recoverBeatTable(coreRest.provided_materials, noticeText, [...solo.requirements, coreRest.topic, ...solo.elements.flatMap((e) => [e.label, e.description])]) : null;
  if (beatLine) console.warn(`[analyzeAssignment] 안내문 전사의 음표 읽기 표를 자료에 되찾음: ${beatLine.slice(0, 80)}`);

  // 칸마다 누가 채우는가(slot-spec.ts, SLOT_SPEC=on). 최종 단계·항목에 번호를 매겨 물어야 해서 분석 뒤에 한 번(약 2~8초, lite) 더 부른다. 실패하면 없이 진행.
  let slotOwners: ReturnType<typeof slotOwnersFrom> = [];
  // 분석 요청은 60초 제한이다(route maxDuration). 본 분석이 재시도로 늦어진 실행(50.9초, 2026-12-05)에 이 호출을 붙이면 분석 전체가 실패한다 —
  // 늦었으면 건너뛰고(기존 규칙이 대신), 부를 때도 12초 안에 안 오면 버린다.
  if (slotSpecOn() && input.imageBase64 && scripted.steps.length > 0 && Date.now() - startedAt < SLOT_OWNER_DEADLINE_MS) {
    const keys = slotKeys(scripted.steps);
    try {
      // 병렬로 두 번 묻고 둘 다 동의할 때만 비운다(agreedOwners) — 시간은 한 번과 같다.
      const ask = () =>
        generate({ label: "analyze:owners", role: "analyze", prompt: [...parts.filter((p) => "image" in p), { text: slotOwnerQuestion(keys) }], schema: SLOT_OWNER_SCHEMA }).then((r) =>
          slotOwnersFrom(keys, (JSON.parse(r.text || "{}") as { items?: unknown }).items)
        );
      const both = Promise.all([ask(), ask()]);
      both.catch(() => undefined);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const [first, second] = await Promise.race([
        both,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("칸 주인 호출 12초 초과")), 12_000);
        }),
      ]).finally(() => clearTimeout(timer));
      slotOwners = agreedOwners(first, second);
    } catch (err) {
      console.warn("[analyzeAssignment] 칸 주인 호출 실패(없이 진행)", err instanceof Error ? err.message : err);
    }
  }

  return {
    ...parsed,
    // 병렬 전사는 분석 JSON 밖에서 왔으므로, 순차 모드와 같은 모양이 되게 결과에 얹는다(측정 도구·되찾기가 읽는다).
    ...(parallelTranscript && noticeText ? { notice_text: noticeText } : {}),
    subject,
    core_task_info: { ...coreRest, ...(beatLine ? { provided_materials: [...(coreRest.provided_materials ?? []), beatLine] } : {}), ...(noticeText ? { notice_text: noticeText } : {}), ...(formBoxes.length >= 2 ? { form_boxes: formBoxes } : {}), ...(hasVisuals ? { has_visual_material: true } : {}), ...(slotOwners.length ? { slot_owners: slotOwners } : {}), ...(studentDraft.length ? { student_draft: studentDraft } : {}), requirements: withoutOtherAreaNotes({ requirements: solo.requirements }).requirements, task_elements: scripted.steps, ...(solo.writing_guide ? { writing_guide: solo.writing_guide } : {}) },
    // 분석이 만들 결과물을 하나도 못 찾았으면(강의계획서·무관한 사진처럼 과제 설명이 없는 문서) 빈 선택 화면으로 넘기지 않고 "읽지 못했어요"로 돌려보낸다.
    // 모델이 insufficient_data를 안 켠 채 빈 목록을 낸 실측: 광주대 강의계획서(2026-11-29). 걸러낸 결과가 비는 경우(수업 중 평가만 있는 안내문)는 건드리지 않는다.
    insufficient_data: parsed.insufficient_data || (process.env.EMPTY_ANALYSIS !== "off" && task_elements_raw.length === 0),
    insufficient_reason: parsed.insufficient_reason || null,
  };
}
