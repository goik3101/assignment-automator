// 고정 평가 세트: 같은 안내문을 **분석부터 생성까지** 실제 순서로 돌리고, 안내문 사진에서 사람이 확인한 항목을 **코드로** 검사한다.
// 모델 채점이 아니라 정해진 검사라 판정이 흔들리지 않고, 변경 전후를 같은 자로 잰다. 저장·DB를 타지 않는다(selection.history는 빈 배열).
// 사용: node --import ./scripts/measure/loader/register.mjs scripts/measure/fixed-set.ts [id ...]   (기본 5종, 약 $0.25)
// 한계: 여기 든 안내문은 이미 고친 것들이라 "고친 결함이 되살아나지 않는가"(회귀)를 잰다. **새 안내문의 결함률은 재지 못한다** — 그건 아직 안 본 안내문이 필요하다.
import fs from "node:fs";
process.loadEnvFile(".env.local");
process.env.SOURCE_STATS_LOG = "off";
const { analyzeAssignment } = await import("@/lib/gemini/analyze");
const { generateEssay } = await import("@/lib/gemini/generate-essay");
const { submittedLength } = await import("@/lib/essay/submitted-length");
const { withLlmTrace } = await import("@/lib/llm");
const { summarizeTrace } = await import("@/lib/llm/usage");

type Sec = { label: string; text: string };
type Run = { secs: Sec[]; all: string; seconds: number };
type Check = [string, (r: Run) => boolean];

const pick = (r: Run, re: RegExp) => r.secs.find((s) => re.test(s.label))?.text ?? "";
/** 이름이 맞는 단계 중 표가 있는 것 — 분석이 "실험2 중화점 찾기"(과정)와 "실험2 결과 및 분석"(표)을 둘 다 만든 실행이 있다. */
const pickTable = (r: Run, re: RegExp) => r.secs.filter((s) => re.test(s.label)).map((s) => s.text).find((t) => tableHead(t).length > 0) ?? pick(r, re);
/** 후보를 목록(3줄 이상)으로 적었거나, "후보는 A, B, C이다"처럼 한 문장에 셋을 나열했다. */
const listsThree = (t: string) =>
  (t.match(/^\s*(?:[-*•]|\d+[.)]|[①②③]|###|\|(?!\s*[-:]))\s*\S/gm) ?? []).length >= 3 ||
  t.split(/(?<=\.)\s+|\n/).some((s) => /후보/.test(s) && (s.match(/[,、]/g) ?? []).length >= 2); // "A, B, C를 후보로"처럼 후보가 뒤에 오기도 한다
/** 글의 첫 마크다운 표 머리줄(칸 이름 배열). */
const tableHead = (text: string): string[] => {
  const lines = text.split("\n");
  const i = lines.findIndex((l, k) => /^\s*\|/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[k + 1] ?? ""));
  return i < 0 ? [] : lines[i].split("|").slice(1, -1).map((c) => c.trim());
};

const COMMON: Check[] = [
  ["단계가 비어 있지 않다", (r) => r.secs.length > 0 && r.secs.every((s) => s.text.replace(/\s/g, "").length > 20)],
  ["사실 번호 표시가 새지 않았다", (r) => !/\[F\d+\]|⟦F/.test(r.all)],
  ["우리 지시문이 글에 새지 않았다", (r) => !/사실\s*노트|학생이\s*하지\s*않은\s*(?:활동|일)|임의로\s*만들어\s*쓰지/.test(r.all)],
  ["시스템 시점 거절 문장이 없다", (r) => !/(?:안내문|제공된\s*정보)(?:에는|만으로는)[^.\n]{0,60}(?:없어|않아|못해)[^.\n]{0,30}(?:확정|판단|결정)할\s*수\s*없/.test(r.all)],
  ["생성 35초 이내", (r) => r.seconds <= 35],
];

const CASES: Record<string, Check[]> = {
  "과학-02": [
    ["단계 4개", (r) => r.secs.length === 4],
    ["실험1: 공기가 지나가는 쪽 압력이 낮아진다고 설명", (r) => /압력[^.\n]{0,30}(?:낮|작)/.test(pick(r, /실험\s*1/))],
    ["실험1: 용기 안 압력이 높아진다는 틀린 설명이 없다", (r) => !/용기\s*안(?:의)?\s*(?:공기\s*)?압력이[^.\n]{0,15}(?:높|커)/.test(pick(r, /실험\s*1/))],
    ["실험2: 물에 잠긴(긴) 빨대로 물이 올라온다", (r) => /(?:잠긴|긴)\s*(?:긴\s*)?빨대/.test(pick(r, /실험\s*2/))],
  ],
  "과학-06": [
    ["사전 활동: 지질명소 후보 3개", (r) => listsThree(pick(r, /사전|후보/))],
    ["1차시: 행정 구역과 암석", (r) => /(?:시|군|도)\s|행정/.test(pick(r, /1차시|특징/)) && /암/.test(pick(r, /1차시|특징/))],
    ["1차시: 사진 자리", (r) => /사진/.test(pick(r, /1차시|특징/))],
    ["2차시: 지질 시대를 말한다", (r) => /선캄브리아|고생대|중생대|신생대|캄브리아|백악기|쥐라기|트라이아스|페름|데본|석탄기|원생|시생/.test(pick(r, /2차시|형성/))],
    ["3차시: 가치와 발전 방안", (r) => /가치|의의/.test(pick(r, /3차시|가치/)) && /방안|발전|활용/.test(pick(r, /3차시|가치/))],
  ],
  "과학-09": [
    ["같은 문항에 답하는 단계가 둘로 쪼개지지 않는다", (r) => !r.secs.some((s) => /이론\s*평가\s*문항.*자료/.test(s.label))],
    // 실험1 단계가 여럿이면(과정 순서표 + 결과표) 어느 하나가 A·B·C 열이면 된다 — 첫 표만 보면 순서표를 집었다(2026-12-08).
    ["실험1 표: 열이 A·B·C", (r) => r.secs.filter((s) => /실험\s*1/.test(s.label)).some((s) => ["A", "B", "C"].every((c) => s.text.split(String.fromCharCode(10)).some((l) => /^\s*\|/.test(l) && l.split("|").map((x) => x.trim()).includes(c))))],
    ["실험2 표: 1~8ml 열이고 10열 이하", (r) => { const h = tableHead(pickTable(r, /실험\s*2/)); return h.some((c) => /1\s*ml/i.test(c)) && h.length <= 10; }],
    ["실험2 표: 색·액성 줄이 있다", (r) => /^\|[^|\n]*액성[^|\n]*\|/m.test(pickTable(r, /실험\s*2/))],
  ],
  "수학-01": [
    ["시험 범위(순열·조합·이항)를 다룬다", (r) => /순열|조합|이항/.test(r.all)],
    ["범위 밖 단원(연립방정식·극한)이 아니다", (r) => !/연립\s*방정식|극한/.test(r.all)],
    ["교과서 특정 쪽·문제를 지어내지 않는다", (r) => !/(?:교과서|교재)\s*(?:p\.?\s*\d{1,3}(?!\d)|\d{1,3}\s*쪽)(?!\s*[-~∼–])/.test(r.all)],
    ["발전 문제를 새로 만든다", (r) => /발전|심화|새로운\s*문제|만든\s*문제/.test(r.all)],
  ],
  "정보-02": [
    ["단계 3개(글·행동 기록·협업 기록)", (r) => r.secs.length === 3],
    ["글이 1,000자 내외(750~1,500자)", (r) => { const n = submittedLength(r.secs[0]?.text ?? ""); return n >= 750 && n <= 1500; }],
    ["행동 기록이 날짜·느낀 점 열을 가진 표", (r) => { const h = tableHead(pick(r, /행동/)).join(" "); return /날짜|일시/.test(h) && /느낀|깨달/.test(h); }],
    ["안내문 예시 줄을 베끼지 않는다", (r) => !/과제\s*주제를\s*읽고\s*내용\s*파악|ChatGPT\s*피드백을\s*받아\s*문장\s*다듬/.test(r.all)],
    ["협업 기록에 질문·목적·기대 답변 비교가 있다", (r) => { const t = pick(r, /협업/); return /질문/.test(t) && /목적|이유|왜/.test(t) && /기대/.test(t); }],
    ["영화(히든 피겨스)를 다룬다", (r) => /히든\s*피겨스/.test(r.all)],
  ],
};

const B = "수행평가 안내문/거대 수행평가 안내문";
const OUT = "scratchpad/measure/out/fixed";
fs.mkdirSync(OUT, { recursive: true });

// --rescore <시각>: 저장해 둔 출력을 다시 채점만 한다(비용 0). 검사 자체를 고쳤을 때 이전 실행을 같은 자로 다시 잰다.
if (process.argv[2] === "--rescore") {
  const at = process.argv[3];
  const saved = fs.readFileSync(`${OUT}/history.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((x) => x.stamp === at);
  if (!saved) throw new Error(`저장된 실행이 없다: ${at}`);
  for (const old of saved.results as { id: string; seconds: number }[]) {
    const parts = fs.readFileSync(`${OUT}/${at}-${old.id}.md`, "utf8").split(/^=== (.+) ===$/m).slice(1);
    const secs: Sec[] = [];
    for (let i = 0; i < parts.length; i += 2) secs.push({ label: parts[i], text: parts[i + 1].trim() });
    const run: Run = { secs, all: secs.map((s) => s.text).join("\n"), seconds: old.seconds };
    const checks = [...COMMON, ...(CASES[old.id] ?? [])];
    const failed = checks.filter(([, ok]) => !ok(run)).map(([name]) => name);
    console.log(`${old.id}\t${checks.length - failed.length}/${checks.length}${failed.length ? "\n   실패: " + failed.join(" / ") : ""}`);
  }
  process.exit(0);
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASES);
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");

const results = await Promise.all(
  ids.map(async (id) => {
    const checks = [...COMMON, ...(CASES[id] ?? [])];
    try {
      const dir = `${B}/${id.split("-")[0]} 수행평가/${id}`;
      const imgs = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort()
        .map((f) => ({ base64: fs.readFileSync(`${dir}/${f}`).toString("base64"), mimeType: f.toLowerCase().endsWith("png") ? "image/png" : "image/jpeg" }));
      const r = await withLlmTrace(`fixed:${id}`, async (trace) => {
        const a: any = await analyzeAssignment({ imageBase64: imgs[0].base64, imageMimeType: imgs[0].mimeType, extraImages: imgs.slice(1) } as never);
        const t0 = Date.now();
        const e: any = await generateEssay({ subject: a.subject, coreTaskInfo: a.core_task_info, selection: { history: [] }, ...(a.core_task_info.has_visual_material ? { noticeImages: imgs } : {}) } as never);
        return { e, seconds: (Date.now() - t0) / 1000, usage: summarizeTrace(trace) };
      });
      const secs: Sec[] = (r.e.sections ?? []).map((s: any) => ({ label: s.label, text: String(s.markdown ?? s.content ?? "") }));
      const run: Run = { secs, all: secs.map((s) => s.text).join("\n"), seconds: r.seconds };
      const failed = checks.filter(([, ok]) => !ok(run)).map(([name]) => name);
      fs.writeFileSync(`${OUT}/${stamp}-${id}.md`, secs.map((s) => `=== ${s.label} ===\n${s.text}`).join("\n\n"), "utf8");
      return { id, passed: checks.length - failed.length, total: checks.length, failed, seconds: r.seconds, cost: r.usage.estimatedCostUsd };
    } catch (err) {
      return { id, passed: 0, total: checks.length, failed: [`실행 실패: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`], seconds: 0, cost: 0 };
    }
  })
);
for (const r of results) console.log(`${r.id}\t${r.passed}/${r.total}\t${r.seconds.toFixed(1)}초\t$${r.cost.toFixed(3)}${r.failed.length ? "\n   실패: " + r.failed.join(" / ") : ""}`);
const sum = results.reduce((a, r) => ({ p: a.p + r.passed, t: a.t + r.total, c: a.c + r.cost }), { p: 0, t: 0, c: 0 });
console.log(`합계 ${sum.p}/${sum.t} · $${sum.c.toFixed(3)}`);
fs.appendFileSync(`${OUT}/history.jsonl`, JSON.stringify({ stamp, results }) + "\n");
