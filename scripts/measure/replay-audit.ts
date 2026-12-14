// 비용 0 전수 감사: 저장된 분석 전부를 **실제 generateEssay**에 통과시키되, 모델 자리에는 "모범 답안"을 돌려주는 가짜를 꽂는다.
// 맞는 답이 들어갔으니 (1) 지워지거나 (2) 다시 쓰라는 호출이 나가면 그 층이 결함이다. 지시문도 함께 모아 모순·중복을 센다.
// 사용: replay-audit.ts [--only <낱말>] [--dump <낱말>]   (저장·네트워크·DB 없음)
import fs from "node:fs";
import path from "node:path";
process.env.SOURCE_STATS_LOG = "off";
process.env.LLM_LEDGER = "off";
process.env.ESSAY_ITEM_PARALLEL = "off";
process.env.LLM_PROVIDER = "openai";
globalThis.fetch = (async () => { throw new Error("replay-audit: 네트워크 금지"); }) as typeof fetch;

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const only = arg("--only");
const dump = arg("--dump");
const career = arg("--career"); // 설정의 진로를 넣고 돌린다(essay/career.ts) — 비우면 예전과 같아야 한다
const why = arg("--why"); // 결함 종류 이름의 일부 — 안내문마다 첫 사례와 그때의 로그를 찍는다
const whySeen = new Set<string>();

const { setProviderForTest } = await import("@/lib/llm");
const { generateEssay } = await import("@/lib/gemini/generate-essay");

// 문장끼리 낱말이 겹치면 중복 삭제가 걸려 자가 틀린다 — 뜻 없는 음절로 매번 다른 낱말을 만든다(조사·어미만 진짜).
const SYL = "가누도라무비소우주추쿠투푸후거너더러머버서어저처커터퍼허고노로모보오조초코토포호";
let rnd = 7;
const next = (n: number) => (rnd = (rnd * 48271) % 2147483647) % n;
const word = () => Array.from({ length: 2 + next(2) }, () => SYL[next(SYL.length)]).join("");
const sentence = (_seed: number) => `${word()} ${word()}의 ${word()} ${word()}에서 ${word()} ${word()}이 ${word()} 모습으로 나타난다.`;

// **지시문만 읽고 그대로 따르는** 가짜 작성자 — 분석 자료를 직접 보면 파이프라인이 중간에 바꾼 항목·분량을 몰라 자가 틀린다.
const VALUE_ITEM = /^(?:책\s*(?:이름|제목)|도서명|저자|지은이.*|출판사|제목|인터뷰\s*대상|등장\s*인물|주제)$/;
function perfectAnswer(prompt: string): { text: string; bySection: Map<string, string> } {
  const block = prompt.slice(prompt.indexOf("[작성해야 할 단계들]"));
  const labels: string[] = [];
  for (const line of block.split("\n").slice(1)) {
    const m = /^\d+\. "(.+?)" — /.exec(line);
    if (m) labels.push(m[1]);
    else if (labels.length && /^\S*\[|^【/.test(line)) break;
  }
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const bySection = new Map<string, string>();
  for (const label of labels) {
    const items = new RegExp(`- "${esc(label)}" 단계의 필수 항목\\(이 순서대로\\): (.+)`).exec(prompt)?.[1].split(" → ");
    const target = Number(new RegExp(`- "${esc(label)}" 단계:[^\\n]*?약 (\\d+)자`).exec(prompt)?.[1] ?? 600);
    const tableAt = prompt.indexOf(`"${label}" 칸은 안내문 양식이 **표**다`);
    const tableLines: string[] = [];
    if (tableAt >= 0) {
      for (const line of prompt.slice(tableAt).split("\n").slice(1)) {
        if (/^\s*\|/.test(line)) tableLines.push(line.trim());
        else if (tableLines.length) break;
      }
    }
    let body: string;
    if (tableLines.length >= 2) {
      const [head, sep, ...rows] = tableLines;
      const n = head.split("|").length - 2;
      body = [head, sep, ...(rows.length && !rows.every((r) => r.split("|")[1].trim() === "…") ? rows : ["| 첫째 |", "| 둘째 |", "| 셋째 |"]).map((r) => `| ${r.split("|")[1].trim()} | ${Array.from({ length: n - 1 }, () => sentence(0)).join(" | ")} |`)].join("\n");
    } else if (items) {
      const long = items.filter((i) => !VALUE_ITEM.test(i)).length || 1;
      const per = Math.max(1, Math.round(target / long / 42));
      body = items.map((it) => `### ${it}\n\n${VALUE_ITEM.test(it) ? `${word()} ${word()} ${word()} ${word()}` : Array.from({ length: per }, () => sentence(0)).join(" ")}`).join("\n\n");
    } else {
      const total = Math.max(1, Math.round(target / 42));
      body = Array.from({ length: Math.ceil(total / 4) }, (_, i) => Array.from({ length: Math.min(4, total - i * 4) }, () => sentence(0)).join(" ")).join("\n\n");
    }
    const dataLine = prompt.split("【표·그래프")[1]?.split("단계는 수치나 연표를")[0] ?? "";
    if (dataLine.includes(`"${label}"`) && tableLines.length < 2) body += `

| 연도 | 값 |
| --- | --- |
| 2011 | ${word()} |
| 2019 | ${word()} |`;
    bySection.set(label, body);
  }
  const text = `- ${sentence(0)}\n- ${sentence(0)}\n- ${sentence(0)}\n\n` + [...bySection].map(([l, b]) => `## ${l}\n\n${b}`).join("\n\n");
  return { text, bySection };
}

let current: { answer?: { text: string; bySection: Map<string, string> }; calls: { label: string; role: string; prompt: string; images: number }[] };
setProviderForTest({
  name: "openai",
  model: (role) => `fake-${role}`,
  async generate(req) {
    const prompt = typeof req.prompt === "string" ? req.prompt : req.prompt.map((p) => ("text" in p ? p.text : "")).join("\n");
    const images = typeof req.prompt === "string" ? 0 : req.prompt.filter((p) => "image" in p).length;
    current.calls.push({ label: req.label, role: req.role, prompt, images });
    const writes = /:write$|:stepA$/.test(req.label);
    if (writes) current.answer ??= perfectAnswer(prompt);
    return { text: writes ? current.answer!.text : req.schema ? "{}" : "", usage: { inputTokens: 0, outputTokens: 0, searchCalls: 0 }, provider: "openai", model: `fake-${req.role}` };
  },
  async embed() { return []; },
});

const files: string[] = [];
const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".json") && /analys|^an-/.test(e.name)) files.push(p); } };
walk("scratchpad");

const layers = new Map<string, Set<string>>();
const realLog = console.log, realWarn = console.warn, realErr = console.error;
const totals = new Map<string, { runs: number; keys: Set<string>; sample: string }>();
const hit = (kind: string, key: string, sample: string) => {
  const t = totals.get(kind) ?? { runs: 0, keys: new Set<string>(), sample };
  t.runs++; t.keys.add(key); totals.set(kind, t);
};
let ran = 0, failed = 0;
const { factSearchReason } = await import("@/lib/llm/search-policy");
const sizes: number[] = [];
// 서로 반대를 말하는 지시 짝(지시문에 둘 다 있으면 결함)
const PAIRS: [string, RegExp, RegExp][] = [
  ["빈칸 금지 ↔ [직접 작성]", /대괄호 빈칸을 남기지/, /\[직접 작성: 무엇\]/],
  ["각주 숫자만 ↔ [F번호]", /순수 숫자만/, /\[F3\]/],
  ["검색 연결 지시 ↔ 사실 노트", /검색 결과를 연결할 것/, /\[사실 노트\]/],
  ["## 로 산출물 구분 ↔ ## 는 단계 이름만", /마크다운 제목\(##\)으로 각 산출물/, /토씨 하나/],
];
const tableLines = (s: string) => s.split("\n").filter((l) => /^\s*\|/.test(l)).length;
const headings = (s: string) => s.split("\n").filter((l) => /^###/.test(l)).length;
const plain = (s: string) => s.replace(/[\s#*|\-:]/g, "").length;

for (const f of files) {
  if (only && !f.includes(only)) continue;
  let j: any; try { j = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
  const core = j.core_task_info ?? j;
  if (!core?.task_elements?.some((e: any) => e.type === "text_submission") || !Array.isArray(core.requirements)) continue;
  const key = /(과학|국어|사회|수학|역사|영어|정보|가정|한문|음악|미술|체육)-\d\d/.exec(path.basename(f))?.[0] ?? String(core.topic).slice(0, 18);
  current = { calls: [] };
  const logs: string[] = [];
  console.log = console.warn = console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  let result: any;
  try {
    // 실제처럼: 검색을 강제하는 과제는 (빈) 조사 노트를 주고, 아니면 주지 않아 검색 없는 길을 탄다.
    const forced = factSearchReason(core.topic, ...core.requirements, ...core.task_elements.flatMap((e: any) => [e.label, e.description])).search;
    result = await generateEssay({ subject: j.subject ?? "기타", coreTaskInfo: structuredClone(core), personalization: career, ...(forced ? { researchNotes: { facts: [] } } : {}) } as never);
  } catch (e) {
    failed++; hit("실행 오류", key, String(e).slice(0, 160));
  } finally {
    console.log = realLog; console.warn = realWarn; console.error = realErr;
  }
  if (!result?.sections) { if (result) hit("결과 없음(insufficient)", key, String(result.reason).slice(0, 80)); continue; }
  ran++;
  const ans = current.answer!;
  if (!ans) continue;
  if (dump && f.includes(dump)) {
    const w = current.calls.find((c) => /:write$|:stepA$/.test(c.label));
    fs.writeFileSync("scratchpad/measure/out/replay-prompt.txt", w?.prompt ?? "");
    fs.writeFileSync("scratchpad/measure/out/replay-final.md", result.sections.map((s: any) => `=== ${s.label} ===\n${s.markdown}`).join("\n\n"));
    fs.writeFileSync("scratchpad/measure/out/replay-log.txt", logs.join("\n"));
  }
  for (const c of current.calls) if (!/:write$|:stepA$|:research|selectBook|verify/i.test(c.label)) hit(`모범 답안인데 AI 보완 호출 — ${c.label}`, key, c.prompt.replace(/\s+/g, " ").slice(-160));
  for (const s of result.sections) {
    const before = ans.bySection.get(s.label);
    if (before === undefined) continue;
    const after = String(s.markdown);
    if (tableLines(after) < tableLines(before)) hit("후처리가 표 줄을 없앰", key, `${s.label} ${tableLines(before)}→${tableLines(after)} ${after.slice(0, 80).replace(/\n/g, " ")}`);
    if (headings(after) < headings(before)) hit("후처리가 소제목을 없앰", key, `${s.label} ${headings(before)}→${headings(after)}`);
    if (plain(after) < plain(before) * 0.8) hit("후처리가 본문 20% 이상 지움", key, `${s.label} ${plain(before)}→${plain(after)} | ${after.slice(0, 100).replace(/\n/g, " ")}`);
    if (!after.trim()) hit("빈 단계", key, s.label);
    if (s.lengthWarning) hit("모범 답안에 분량·형식 경고", key, `${s.label}: ${s.lengthWarning.slice(0, 90)}`);
    if (s.structureWarning) hit("모범 답안에 항목 누락 경고", key, `${s.label}: ${s.structureWarning.slice(0, 90)}`);
  }
  if (why) for (const [kind, t] of totals) if (kind.includes(why) && t.keys.has(key) && !whySeen.has(key)) {
    whySeen.add(key);
    const bad = result.sections.find((x: any) => { const b = ans.bySection.get(x.label) ?? ""; return kind.includes("20%") ? plain(x.markdown) < plain(b) * 0.8 : kind.includes("소제목") ? headings(x.markdown) < headings(b) : kind.includes("lengthAdjust") ? true : !!(x.lengthWarning || x.structureWarning); });
    realLog(`
## ${key} | ${path.basename(f)} | ${bad?.label ?? ""} ${bad?.lengthWarning ?? ""} ${bad?.structureWarning ?? ""}`);
    realLog(logs.filter((l) => /지움|제거|뗌|되돌림|빈칸|자리 표시|덜어|줄임|남김|분량|감지|위반/.test(l) && !/가이드|안내문 규칙|추적|시간 예산|손글씨 한도/.test(l)).slice(0, 6).map((l) => "   " + l.replace("[generateEssay] ", "").slice(0, 220)).join(String.fromCharCode(10)));
  }
  // 어느 층이 움직였나: 지움·되돌림·보완·감지 로그를 모양별로 센다
  for (const line of logs) {
    if (!/지움|제거|뗌|되돌림|빈칸|자리 표시|감지|보완|덜어|줄임|남김|경고|미준수|위반|넘침|아님|않음/.test(line) || /안내문 규칙|분량 가이드|각주 추적/.test(line)) continue;
    const head = line.replace(/\[generateEssay\]\s*/, "").replace(/label=.*$|"[^"]*"|\[.*$|\{.*$|\d+/g, "").replace(/\s+/g, " ").trim().slice(0, 50);
    (layers.get(head) ?? layers.set(head, new Set()).get(head)!).add(key);
  }
  const sent = current.calls.filter((c) => /:write$|:stepA$/.test(c.label));
  if (sent[0]) sizes.push(sent[0].prompt.length);
  if (sent[0]?.prompt.includes("[학생의 진로·관심")) hit("(참고) 진로 지시가 붙은 과제", key, "");
  for (const [name, x, y] of PAIRS) if (x.test(sent[0]?.prompt ?? "") && y.test(sent[0]?.prompt ?? "")) hit(`지시문 모순 — ${name}`, key, "");
  if (sent.some((c) => /첨부 사진/.test(c.prompt) && c.images === 0)) hit("첨부 사진을 따르라면서 사진 없음", key, sent[0].label);
  // 지시문: 같은 긴 줄이 두 번
  const w = current.calls.find((c) => /:write$|:stepA$/.test(c.label))?.prompt ?? "";
  const seen = new Set<string>();
  for (const line of w.split("\n")) {
    const t = line.trim();
    if (t.length < 60 || /^\|/.test(t)) continue;
    if (seen.has(t)) hit("지시문에 같은 줄 두 번", key, t.slice(0, 90));
    seen.add(t);
  }
}
console.log(`분석 ${ran}개 실행 (오류 ${failed}) · 글쓰기 지시문 평균 ${Math.round(sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length))}자 · 최대 ${Math.max(0, ...sizes)}자\n`);
for (const [kind, t] of [...totals].sort((a, b) => b[1].keys.size - a[1].keys.size)) console.log(`■ ${kind}: ${t.runs}건 / 안내문 ${t.keys.size}종\n   예: [${[...t.keys].slice(0, 5).join(", ")}] ${t.sample}`);
console.log("--- 모범 답안에 손댄 층(안내문 종수) ---");
for (const [h, k] of [...layers].sort((a, b) => b[1].size - a[1].size)) if (k.size >= 2) console.log(`  ${k.size}종  ${h}  [${[...k].slice(0, 3).join(", ")}]`);
process.exit(0);
