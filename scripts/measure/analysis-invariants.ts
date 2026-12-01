// 안내문 분석의 **불변조건** 점검 — 분석 프롬프트·스키마·분석 뒤 보정을 바꿀 때마다 돌린다(실제 모델 호출, 케이스 8종 × 3회 ≈ $0.15).
//
// 왜(2026-11-29): 분석 결과(core_task_info)는 파일 30여 개가 읽는 공용 자료인데, 분석 프롬프트에 문장 하나를 더했더니 무관한 안내문(정보-02)의
// "행동기록" 항목이 비는 비율이 0/8 → 3/8이 됐다. 우연히 같이 돌려서 잡았다 — 이 도구가 그 "우연"을 절차로 만든다.
// 각 케이스는 이번 주에 실제로 터진 결함 하나를 **불변조건**으로 적은 것이다("표 단계의 열을 알 수 있다", "서론에서 대상을 소개한다는 조건이 남아 있다" …).
// 분석은 매번 조금씩 달라서 3회 중 최소 2회(기본) 지켜지면 통과로 본다 — 3회 모두 지켜져야 하는 것은 `strict: true`.
//
// 사용: node --import ./scripts/measure/loader/register.mjs scripts/measure/analysis-invariants.ts [--n 3] [--only 정보-02,사회-06]
// 실제 안내문 사진(`수행평가 안내문/`, gitignore)이 있는 컴퓨터에서만 돈다. 모델 호출이 있어 CI에는 넣지 않는다 — CI(vercel 빌드)는 단위 테스트가 맡는다.
import fs from "node:fs";
import path from "node:path";
process.loadEnvFile(path.join(process.cwd(), ".env.local"));
process.env.SOURCE_STATS_LOG = "off";
process.env.ANALYSIS_UNION = process.env.ANALYSIS_UNION ?? "off";

const { analyzeAssignment } = await import("@/lib/gemini/analyze");
const { tableSpecs } = await import("@/lib/essay/table-form");
const { selectionCount, hasCandidateStep } = await import("@/lib/selection/selection-need");

type Core = {
  topic: string;
  requirements: string[];
  writing_guide?: string;
  provided_materials?: string[];
  task_elements: { label: string; description: string; required_items?: string[]; target_length?: { min: number; max: number } | null }[];
};
type Result = { insufficient_data?: boolean; core_task_info: Core };

const textOf = (c: Core) =>
  [c.topic, ...c.requirements, c.writing_guide ?? "", ...(c.provided_materials ?? []), ...c.task_elements.flatMap((e) => [e.label, e.description, ...(e.required_items ?? [])])].join("\n");

interface Invariant {
  name: string;
  /** 3회 모두 지켜져야 통과(기본은 과반). */
  strict?: boolean;
  check: (c: Core) => boolean;
}
interface Case {
  id: string;
  folder: string; // 수행평가 안내문/거대 수행평가 안내문/ 아래
  why: string;
  invariants: Invariant[];
}

// 모든 케이스에 붙는 공통 조건.
const COMMON: Invariant[] = [
  { name: "만들 결과물이 1개 이상", strict: true, check: (c) => c.task_elements.length >= 1 },
  { name: "요구사항이 1개 이상", check: (c) => c.requirements.length >= 1 },
  { name: "분량이 0~0인 단계가 없다", strict: true, check: (c) => c.task_elements.every((e) => !(e.target_length && e.target_length.min <= 0 && e.target_length.max <= 0)) },
  { name: "작성 기준이 1,500자 이하", check: (c) => (c.writing_guide ?? "").length <= 1500 },
];

const CASES: Case[] = [
  {
    id: "정보-02",
    folder: "정보 수행평가/정보-02",
    why: "11-29 표 열 문장이 '행동기록' 항목을 비웠다(0/8→3/8). 표 단계는 열(3개 이상)을 항목이나 '표 칸:' 문장으로 알 수 있어야 한다.",
    invariants: [
      {
        name: "행동기록이 표이고 열이 3개 이상",
        check: (c) => tableSpecs(c.task_elements as never, c.writing_guide, c.requirements).some((t) => /행동/.test(t.label) && t.columns.length >= 3),
      },
    ],
  },
  {
    id: "사회-06",
    folder: "사회 수행평가/사회-06",
    why: "11-29 분석이 '서론: 비평 대상 소개'를 흘려 비평문이 입장부터 시작했다(3/5).",
    invariants: [{ name: "서론에서 비평 대상을 소개한다는 조건이 남음", check: (c) => /서론[^.\n]{0,40}(소개|대상)/.test(textOf(c)) }],
  },
  {
    id: "과학-06",
    folder: "과학 수행평가/과학-06",
    why: "11-27 '후보 3개 선정' 단계 · '지층이 생성된 지질 시대' 항목이 분석에서 빠졌다.",
    invariants: [
      { name: "후보 여러 개를 먼저 정하는 단계가 읽힘", check: (c) => hasCandidateStep(c as never) },
      { name: "지질 시대(지층 형성 시기) 요구가 남음", check: (c) => /지질\s*시대|지층이\s*(생성|형성)된\s*시/.test(textOf(c)) },
    ],
  },
  {
    id: "가정-01",
    folder: "가정 수행평가/가정-01",
    why: "11-27 '효과적인 것 한 가지·보완이 필요한 것 한 가지'를 한 정책으로 썼다 · 문제 설정 칸이 '명칭으로 작성'이었다.",
    invariants: [{ name: "서로 다른 정책 2개를 고르라고 읽힘", check: (c) => selectionCount(c as never) >= 2 }],
  },
  {
    id: "역사-03",
    folder: "역사 수행평가/역사-03",
    why: "11-22 문화유산 2가지를 한 대상으로 썼다.",
    invariants: [{ name: "서로 다른 대상 2개를 고르라고 읽힘", check: (c) => selectionCount(c as never) >= 2 }],
  },
  {
    id: "사회-01",
    folder: "사회 수행평가/사회-01",
    why: "11-27 두 국가를 고르라는데 한 나라만 골랐다.",
    invariants: [{ name: "서로 다른 대상 2개를 고르라고 읽힘", check: (c) => selectionCount(c as never) >= 2 }],
  },
  {
    id: "사회-05",
    folder: "사회 수행평가/사회-05",
    why: "11-14 안내문에 인쇄된 확인 문제(○×·보기)가 분석에서 사라져 생성이 없는 문항을 지어 답했다.",
    invariants: [{ name: "확인 문제가 자료·단계에 남음", check: (c) => /확인\s*문제|○|보기/.test(textOf(c)) }],
  },
  {
    id: "수학-01",
    folder: "수학 수행평가/수학-01",
    why: "12-01 시험 범위(순열과 조합·이항정리)가 요구사항에서 빠져(저장 분석 중 1회) 자동 선정이 연립방정식 문제를 골랐다.",
    invariants: [{ name: "시험 범위 단원(순열·조합·이항정리)이 요구사항·주제·작성 기준에 남음", check: (c) => /순열|조합|이항/.test([c.topic, ...c.requirements, c.writing_guide ?? ""].join("\n")) }],
  },
  {
    id: "역사-05",
    folder: "역사 수행평가/역사-05",
    why: "12-01 시험 범위(일제의 국권침탈기~노무현 정권)가 빠진 저장 분석이 3회 중 2회.",
    invariants: [{ name: "시험 범위(국권침탈기~)가 요구사항·주제·작성 기준에 남음", check: (c) => /국권\s*침탈|일제/.test([c.topic, ...c.requirements, c.writing_guide ?? ""].join("\n")) }],
  },
  {
    id: "과학-09",
    folder: "과학 수행평가/과학-09",
    why: "11-29 실험표 열이 12개로 펼쳐졌다(서술 질문이 열이 됨).",
    invariants: [{ name: "표 단계의 열이 8개 이하", check: (c) => tableSpecs(c.task_elements as never, c.writing_guide, c.requirements).every((t) => t.columns.length <= 8) }],
  },
];

const args = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const N = Number(arg("n", "3"));
const only = arg("only", "").split(",").filter(Boolean);
const ROOT = path.join(process.cwd(), "수행평가 안내문", "거대 수행평가 안내문");

let failed = 0;
for (const cs of CASES) {
  if (only.length && !only.includes(cs.id)) continue;
  const dir = path.join(ROOT, cs.folder);
  if (!fs.existsSync(dir)) {
    console.log(`- ${cs.id}: 사진 폴더 없음 — 건너뜀`);
    continue;
  }
  const files = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
  const imgs = files.map((f) => ({ base64: fs.readFileSync(path.join(dir, f)).toString("base64"), mimeType: /\.png$/i.test(f) ? "image/png" : "image/jpeg" }));
  const runs = (await Promise.all(Array.from({ length: N }, () => analyzeAssignment({ imageBase64: imgs[0].base64, imageMimeType: imgs[0].mimeType, extraImages: imgs.slice(1) } as never).catch(() => null)))) as (Result | null)[];
  const ok = runs.filter((r): r is Result => !!r && !r.insufficient_data);
  console.log(`\n${cs.id} — 분석 ${ok.length}/${N}회 성공 (${cs.why})`);
  for (const inv of [...COMMON, ...cs.invariants]) {
    const pass = ok.filter((r) => {
      try {
        return inv.check(r.core_task_info);
      } catch {
        return false;
      }
    }).length;
    const need = inv.strict ? ok.length : Math.ceil(N / 2);
    const good = ok.length > 0 && pass >= need;
    if (!good) failed++;
    console.log(`  ${good ? "통과" : "실패"} ${pass}/${ok.length}  ${inv.name}${inv.strict ? " (전부)" : ""}`);
  }
}
console.log(`\n${failed === 0 ? "모든 불변조건 통과" : `실패한 불변조건 ${failed}개`}`);
process.exit(failed === 0 ? 0 : 1);
