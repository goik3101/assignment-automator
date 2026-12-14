// 비수기 뒤(4월) 또는 큰 변경 뒤에 "지금 멀쩡한가"를 한 번에 본다. 사용: npm run season-check
// 비용: 단위 테스트·감사는 0원, 실서비스 상태 확인은 1센트 미만. 실제 생성 시험은 여기서 하지 않는다(docs/hibernation.md "4월 재개").
import { spawnSync } from "node:child_process";

const run = (name, args) => {
  const r = spawnSync(process.execPath, args, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  return { name, ok: r.status === 0, out: (r.stdout ?? "") + (r.stderr ?? "") };
};
const measure = (script) => ["--import", "./scripts/measure/loader/register.mjs", `scripts/measure/${script}.ts`];
const results = [];

const unit = run("단위 테스트", ["--test", "src/**/*.test.ts"]);
results.push({ ...unit, note: /ℹ pass (\d+)/.exec(unit.out)?.[1] + "개 통과" });
for (const [script, label, line] of [
  ["rule-audit", "안내문 읽기 규칙", /=== 합계: (.+?) ===/],
  ["prompt-audit", "지시문 충돌", /=== 블록 충돌 (\d+건) ===/],
  ["replay-audit", "저장 분석 전수 재현", /(분석 \d+개 실행 \(오류 \d+\))/],
]) {
  const r = run(label, measure(script));
  results.push({ ...r, note: line.exec(r.out)?.[1] ?? "출력을 확인하세요" });
}

try {
  const res = await fetch("https://assignment-automator.vercel.app/api/health", { signal: AbortSignal.timeout(90_000) });
  const body = await res.json().catch(() => ({}));
  results.push({ name: "실서비스 상태", ok: res.ok, note: JSON.stringify(body.checks ?? body), out: "" });
} catch (e) {
  results.push({ name: "실서비스 상태", ok: false, note: e.message, out: "" });
}

for (const r of results) console.log(`${r.ok ? "정상" : "확인 필요"}  ${r.name}: ${r.note}`);
const bad = results.filter((r) => !r.ok);
for (const r of bad) console.log(`\n--- ${r.name} 마지막 출력 ---\n${r.out.split("\n").slice(-15).join("\n")}`);
process.exit(bad.length ? 1 : 0);
