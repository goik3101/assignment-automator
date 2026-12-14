// 비수기에도 "생성이 죽었는지"를 알 수 있게 하는 상태 점검. alias import 없음 — node:test에서 바로 시험한다.
//
// 왜(2026-12-13): gpt-5-mini 종료로 원고 생성이 하루 가까이 실패했는데 아무도 몰랐다. 모델 조회(GET /v1/models/…)는
// 종료된 모델에도 200을 주므로 **실제 호출**을 해야 한다.

export type HealthRole = "main" | "lite" | "write" | "analyze" | "study" | "research";

export interface HealthDeps {
  /** 설정이 가리키는 모델 이름(중복 포함해도 된다). */
  modelFor: (role: HealthRole) => string;
  /** 그 역할의 모델을 한 번 아주 짧게 부른다. 실패하면 던진다. */
  ping: (role: HealthRole) => Promise<void>;
  embed: () => Promise<void>;
  db: () => Promise<void>;
}

export interface HealthResult {
  ok: boolean;
  checks: { db: boolean; models: boolean; embeddings: boolean };
  /** 서버 로그용 — 응답에는 싣지 않는다. */
  errors: string[];
}

const ROLES: HealthRole[] = ["main", "lite", "write", "analyze", "study", "research"];

export async function checkHealth(deps: HealthDeps): Promise<HealthResult> {
  const errors: string[] = [];
  const run = async (name: string, f: () => Promise<void>) => {
    try {
      await f();
      return true;
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
      return false;
    }
  };
  // 같은 모델을 여러 역할이 쓰면 한 번만 부른다.
  const byModel = new Map(ROLES.map((r) => [deps.modelFor(r), r]));
  const [db, embeddings, ...models] = await Promise.all([
    run("db", deps.db),
    run("embeddings", deps.embed),
    ...[...byModel].map(([model, role]) => run(`model ${model}`, () => deps.ping(role))),
  ]);
  const checks = { db, models: models.every(Boolean), embeddings };
  return { ok: checks.db && checks.models && checks.embeddings, checks, errors };
}
