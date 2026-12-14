import { restoreOptional } from "../schema-convert.ts";
import { LlmError, type LlmProvider, type LlmRequest, type LlmResponse, type ModelRole } from "../types.ts";
import { currentSourceScope } from "../scope.ts";
import { liveModel, buildRequestBody, checkBody, classifyHttpError, normalizeResponse, type OpenAiResponse } from "./openai-core.ts";

// OpenAI Responses API 제공자(SDK 없이 fetch로 직접 호출 — 의존성을 늘리지 않는다).
// API 키는 OPENAI_API_KEY를 쓰고, 마이그레이션 기간에만 예전 이름 OPEN_API_KEY도 읽는다(제거 예정).
const BASE = "https://api.openai.com/v1";

function apiKey(): string {
  const key = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
  if (!key) throw new LlmError("OPENAI_API_KEY 환경변수가 설정되어 있지 않습니다.", "auth", false);
  return key;
}

// 우선 처리(service_tier=priority)는 같은 모델이 약 3배 빠르다(실측: 1,500자 15.1초 → 5.7초). 단가가 더 비싸고 계정·한도에 따라 거절될 수 있어,
// 거절되면 10분간 끄고 일반 등급으로 다시 요청한다. OPENAI_SERVICE_TIER=default로 끈다.
let tierOffUntil = 0;
function wantedTier(): string | null {
  const t = process.env.OPENAI_SERVICE_TIER ?? "priority";
  return t === "default" || t === "" || Date.now() < tierOffUntil ? null : t;
}

const timeoutMs = (search: boolean) => Number(process.env.OPENAI_TIMEOUT_MS ?? (search ? 90_000 : 75_000));

async function post(path: string, body: unknown, ms: number): Promise<{ status: number; json: unknown; retryAfterMs?: number }> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey()}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    });
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) throw new LlmError(`OpenAI 요청이 ${ms}ms 안에 끝나지 않았습니다.`, "timeout", true);
    throw new LlmError(err instanceof Error ? err.message : "네트워크 오류", "network", true);
  }
  const json = await res.json().catch(() => null);
  const ra = res.headers.get("retry-after-ms") ?? (res.headers.get("retry-after") ? String(Number(res.headers.get("retry-after")) * 1000) : null);
  return { status: res.status, json, retryAfterMs: ra && Number.isFinite(Number(ra)) ? Number(ra) : undefined };
}

export const openaiProvider: LlmProvider = {
  name: "openai",
  model(role: ModelRole) {
    const main = process.env.OPENAI_MODEL_MAIN ?? "gpt-6-luna";
    const lite = process.env.OPENAI_MODEL_LITE ?? "gpt-6-luna";
    if (role === "write") return liveModel(process.env.OPENAI_MODEL_WRITE || main);
    if (role === "analyze") return liveModel(process.env.OPENAI_MODEL_ANALYZE || lite);
    if (role === "study") return liveModel(process.env.OPENAI_MODEL_STUDY || lite);
    // 검색으로 사실을 모으는 조사는 따로 둔다 — luna는 역사 조사에서 2번 모두 사실 0개였고 nano는 4과제 9~14개(2026-12-14).
    if (role === "research") return liveModel(process.env.OPENAI_MODEL_RESEARCH || "gpt-5.4-nano");
    return liveModel(role === "main" ? main : lite);
  },
  async generate(req: LlmRequest, model: string): Promise<LlmResponse> {
    const search = !!req.search;
    const contextSize = process.env.OPENAI_SEARCH_CONTEXT_SIZE ?? "low";
    let body = buildRequestBody(req, model, { searchContextSize: contextSize, sourceScope: currentSourceScope() });
    const tier = wantedTier();
    if (tier) body = { ...body, service_tier: tier };
    // 추론이 출력 한도를 다 써서 다시 요청하면 첫 응답의 토큰도 청구된다 — 버리지 않고 마지막 응답의 사용량에 더해 비용에 잡는다.
    let carried: { inputTokens: number; outputTokens: number; reasoningTokens: number; cachedInputTokens: number; searchCalls: number } | null = null;
    const withCarried = (u: { inputTokens: number; outputTokens: number; reasoningTokens: number; cachedInputTokens: number; searchCalls: number }) =>
      carried
        ? {
            inputTokens: u.inputTokens + carried.inputTokens,
            outputTokens: u.outputTokens + carried.outputTokens,
            reasoningTokens: u.reasoningTokens + carried.reasoningTokens,
            cachedInputTokens: u.cachedInputTokens + carried.cachedInputTokens,
            searchCalls: u.searchCalls + carried.searchCalls,
          }
        : u;
    for (let pass = 0; pass < 3; pass++) {
      const { status, json, retryAfterMs } = await post("/responses", body, timeoutMs(search));
      if (status >= 400 && body.service_tier && /service[_ ]?tier|priority/i.test(JSON.stringify(json ?? ""))) {
        console.warn(`[openai] 우선 처리 등급이 거절돼 10분간 끄고 일반 등급으로 다시 요청합니다 (HTTP ${status})`);
        tierOffUntil = Date.now() + 10 * 60_000;
        const { service_tier: _drop, ...rest } = body;
        void _drop;
        body = rest;
        continue;
      }
      // 일부 모델(실측 2026-10-22: gpt-5.4-mini)은 reasoning.effort "minimal"을 거부한다 — 그 모델은 "low"로 한 번 다시 요청한다.
      const reasoning = body.reasoning as { effort?: string } | undefined;
      if (status === 400 && reasoning?.effort === "minimal" && /minimal/i.test(JSON.stringify(json ?? ""))) {
        console.warn(`[openai] ${model}이 reasoning.effort "minimal"을 지원하지 않아 "low"로 다시 요청합니다`);
        body = { ...body, reasoning: { ...reasoning, effort: "low" } };
        continue;
      }
      if (status >= 400) throw classifyHttpError(status, json as never, retryAfterMs);
      const resp = json as OpenAiResponse;
      const n = normalizeResponse(resp, search);
      if (search && n.usage.searchCalls === 0) {
        // 진단용: 검색을 켰는데(강제 여부 포함) 검색이 0회였던 경우의 요청/응답 형태(본문·키는 남기지 않는다)
        console.warn(`[openai] 검색 0회 label=${req.label} tool_choice=${String(body.tool_choice)} status=${resp.status} output=${(resp.output ?? []).map((o) => o.type).join(",")}`);
      }
      const problem = checkBody(resp, n);
      if (problem) {
        // 추론이 출력 한도를 다 써서 본문이 빈 경우: 한도를 두 배로 늘려 한 번만 다시 시도한다.
        if (problem.kind === "empty_output" && pass === 0 && resp.status === "incomplete") {
          const cur = Number(body.max_output_tokens ?? 6000);
          body = { ...body, max_output_tokens: Math.min(cur * 2, 32000) };
          carried = withCarried(n.usage);
          continue;
        }
        problem.usage = withCarried(n.usage);
        problem.servedTier = (resp as { service_tier?: string }).service_tier;
        throw problem;
      }
      let text = n.text;
      if (req.schema) {
        try {
          text = JSON.stringify(restoreOptional(JSON.parse(text), req.schema));
        } catch {
          const bad = new LlmError(`${req.label}: 구조화 출력이 JSON이 아닙니다.`, "invalid_output", true);
          bad.usage = withCarried(n.usage);
          bad.servedTier = (resp as { service_tier?: string }).service_tier;
          throw bad;
        }
      }
      const rawText = search
        ? (resp.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("")
        : undefined;
      return {
        text,
        rawText,
        grounding: n.grounding,
        usage: withCarried({ inputTokens: n.usage.inputTokens, outputTokens: n.usage.outputTokens, reasoningTokens: n.usage.reasoningTokens, cachedInputTokens: n.usage.cachedInputTokens, searchCalls: n.usage.searchCalls }),
        provider: "openai",
        model,
        servedTier: (resp as { service_tier?: string }).service_tier,
      };
    }
    throw new LlmError("응답을 받지 못했습니다.", "empty_output", false);
  },
  async embed(text) {
    const model = process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";
    const dimensions = Number(process.env.OPENAI_EMBEDDING_DIMENSIONS ?? 768);
    const { status, json, retryAfterMs } = await post("/embeddings", { model, input: text.slice(0, 9000), dimensions }, 30_000);
    if (status >= 400) throw classifyHttpError(status, json as never, retryAfterMs);
    const v = (json as { data?: { embedding?: number[] }[] } | null)?.data?.[0]?.embedding;
    if (!v || v.length !== dimensions) throw new LlmError("임베딩 응답이 비어 있거나 차원이 다릅니다.", "empty_output", false);
    return v;
  },
};
