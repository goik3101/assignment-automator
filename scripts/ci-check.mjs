// 배포 앞 관문 — 단위 테스트가 하나라도 실패하면 빌드를 멈춰 **깨진 코드가 배포되지 않게** 한다(vercel.json buildCommand).
// 왜(2026-11-29 구조 점검): 저장소에 CI가 없어 푸시가 테스트를 거치지 않았고, 이번 주 분석 프롬프트 한 문장이 다른 안내문을 깨뜨린 것도 우연히 발견했다.
// 로컬에서도 `npm run check`로 같은 것을 돌린다. 모델 호출이 있는 불변조건 점검은 여기 넣지 않는다(scripts/measure/analysis-invariants.ts, 사진이 이 컴퓨터에만 있다).
// 비상구: 환경변수 SKIP_CI_CHECK=1이면 건너뛴다(Vercel 환경변수에 잠깐 넣고 재배포).
import { spawnSync } from "node:child_process";

if (process.env.SKIP_CI_CHECK === "1") {
  console.log("[ci-check] SKIP_CI_CHECK=1 — 단위 테스트를 건너뜁니다.");
  process.exit(0);
}
const [major, minor] = process.versions.node.split(".").map(Number);
// TypeScript 테스트 파일을 그대로 실행하려면 Node의 타입 제거 기능(22.18+/23.6+)이 필요하다.
const canRunTs = major > 23 || (major === 23 && minor >= 6) || (major === 22 && minor >= 18);
if (!canRunTs) {
  console.warn(`[ci-check] Node ${process.versions.node}는 TypeScript 테스트를 직접 못 돌려 건너뜁니다 — Node 22.18 이상이면 자동으로 켜집니다.`);
  process.exit(0);
}
const t0 = Date.now();
const r = spawnSync(process.execPath, ["--test", "src/**/*.test.ts"], { stdio: "inherit" });
console.log(`[ci-check] 단위 테스트 ${r.status === 0 ? "통과" : "실패"} (${((Date.now() - t0) / 1000).toFixed(1)}초)`);
process.exit(r.status ?? 1);
