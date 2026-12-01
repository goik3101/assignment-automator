// 빈칸 "[직접 작성: …]" 바로 뒤에 "…에 적는다"·"여기에 적는다"처럼 **작성 안내**를 덧붙인 문장을 빈칸이 값인 문장으로 바꾼다. alias import 없음.
//
// 왜(2026-11-29 정보-02 "AI 챗봇 협업 기록"): "실제 답변의 핵심은 [직접 작성: …]에 적는다."·"실제 입력 문장은 사용 기록에 맞춰 여기에 적는다."처럼 학생 글 속에 지시문이 남았다.
// 빈칸이 있는 저장 결과물 61개 중 10개(수학-02·정보-02·과학-11)가 이 꼴이었다. 안내 문장은 제출 글이 아니라 우리가 학생에게 하는 말이다 —
// 지우면 빈칸 자체가 사라지므로(학생이 채울 자리) 빈칸이 값 자리에 오게 고친다. BLANK_INSTRUCTIONS=off로 끈다.

const BLANK = String.raw`\[직접 작성[^\]]*\]`;

export function normalizeBlankInstructions(text: string): string {
  if (process.env.BLANK_INSTRUCTIONS === "off" || !text.includes("[직접 작성")) return text;
  // "…은 [직접 작성: x]에 적는다." → "…은 [직접 작성: x]이다." (주제 표지 은/는 뒤에서만 — "값을 […]에 적는다"는 문법이 달라 그대로 둔다)
  let t = text.replace(new RegExp(String.raw`(?<=[은는]\s)(${BLANK})\s*(?:에|으로|로)\s*(?:적는다|적어\s*둔다|기록한다|기록해\s*둔다)\.`, "g"), "$1이다.");
  // "[직접 작성: x]을 이곳에 기록한다." → "[직접 작성: x]"
  t = t.replace(new RegExp(String.raw`(${BLANK})\s*(?:을|를)?\s*(?:이곳|여기)에\s*(?:적는다|기록한다)\.`, "g"), "$1");
  // 빈칸 없이 "…여기에 적는다." 안내만 남은 문장은 지운다(표 줄은 건드리지 않는다)
  t = t
    .split("\n")
    .map((line) => (line.includes("|") ? line : line.replace(/(?:(?<=[.!?]\s)|^)[^.!?\n[\]]*(?:여기에|이곳에)\s*(?:적는다|적을|기록한다)[^.!?\n[\]]*\.\s*/g, "")))
    .join("\n");
  return t;
}
