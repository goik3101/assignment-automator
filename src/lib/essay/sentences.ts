// **학생 글**을 문장으로 자르는 규칙은 여기 하나다. alias import 없음.
//
// 왜(2026-12-14): 15곳이 저마다 정규식으로 잘랐고 같은 버그가 파일을 바꿔 가며 되풀이됐다 — 소수점("85.[1]49%", 10-31),
// 영어 약자(11-30에 hard-trim만 고침 → 각주 붙이는 함수에는 남아 "워싱턴 D.[2]C."가 사용자 결과물에 나감, 11-25).
// 안내문 글을 읽는 쪽(table-form·form-requirements 등)은 다른 일이라 여기를 쓰지 않는다.

/** 마침표로 끝나도 문장 끝이 아닌 것: 영어 이니셜·약자(D.C., U.S., Dr., No.). */
const ABBR = String.raw`(?<!\b(?:[A-Z]|Dr|Mr|Mrs|Ms|Prof|St|vs|No|Jr|Sr|Inc|Co)\.)`;
const MARKS = String.raw`(?:\[(?:F?\d+)(?:\s*,\s*F?\d+)*\])*`;

/** 문장 사이의 빈칸(문장부호와 뒤따르는 각주 번호 다음). */
export const SENTENCE_BREAK = new RegExp(String.raw`(?<=[.!?。]${MARKS})${ABBR}\s+`);

export const splitSentences = (line: string): string[] => line.split(SENTENCE_BREAK);

/**
 * 각주를 붙일 "문장 끝"을 찾는 전역 정규식 — 소수점(뒤에 숫자)·약자 속 점(뒤에 글자, 앞이 이니셜)은 끝이 아니고, 이미 번호가 붙은 자리는 건너뛴다.
 */
export const sentenceEnds = (): RegExp =>
  new RegExp(String.raw`([^\n]+?(?:(?<!\b(?:[A-Z]|Dr|Mr|Mrs|Ms|Prof|St|vs|No|Jr|Sr|Inc|Co))\.|[!?。]))(?![A-Za-z0-9])(?!\s*\[)`, "g");
