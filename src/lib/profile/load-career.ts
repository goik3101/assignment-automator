import type { SupabaseClient } from "@supabase/supabase-js";

// 설정에 적은 진로·관심 분야를 서버가 직접 읽는다(클라이언트가 보낸 값을 믿지 않는다). 세션 클라이언트라 RLS로 본인 행만 보인다.
// 개인정보라 임베딩·클러스터·과제 기록(instructions)에는 넣지 않고 생성 프롬프트에만 쓴다. 못 읽으면 반영 없이 그대로 생성한다.
export async function loadCareer(supabase: SupabaseClient, userId: string | null | undefined): Promise<string | undefined> {
  if (!userId || process.env.CAREER_PROFILE === "off") return undefined;
  const { data, error } = await supabase.from("user_settings").select("interests").eq("user_id", userId).maybeSingle();
  if (error) console.warn("[career] 설정 조회 실패(반영 없이 진행)", error.code);
  return data?.interests?.trim() || undefined;
}
