import { NextResponse } from "next/server";
import { generate, embedText, llmModel } from "@/lib/llm";
import { getServiceClient } from "@/lib/supabase/service-client";
import { checkHealth, type HealthResult } from "@/lib/health/health";

// 공개 주소지만 응답에는 항목별 참/거짓만 싣는다. 결과는 서버 메모리에 6시간 — 누가 반복해서 불러도 모델 호출이 늘지 않게.
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const TTL_MS = 6 * 60 * 60 * 1000;
let cached: { at: number; result: HealthResult } | null = null;

export async function GET() {
  if (!cached || Date.now() - cached.at > TTL_MS || !cached.result.ok) {
    // 실패는 1분만 붙잡는다(고친 뒤 바로 다시 확인할 수 있게, 그러면서 연타로 호출이 쌓이지 않게).
    if (!cached || cached.result.ok || Date.now() - cached.at > 60_000) {
      const result = await checkHealth({
        modelFor: llmModel,
        ping: async (role) => void (await generate({ label: "health:ping", role, prompt: "1+1=? 숫자만", effort: "low", maxOutputTokens: 300 })),
        embed: async () => void (await embedText("상태 확인", "clustering")),
        db: async () => {
          const { error } = await getServiceClient().from("clusters").select("id").limit(1);
          if (error) throw new Error(error.message);
        },
      });
      if (!result.ok) console.error("[health] 실패", result.errors);
      cached = { at: Date.now(), result };
    }
  }
  const { ok, checks } = cached.result;
  return NextResponse.json({ ok, checks, checkedAt: new Date(cached.at).toISOString() }, { status: ok ? 200 : 503 });
}
