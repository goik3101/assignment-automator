// "참고 도서: 제목 / 저자(지은이)" 칸에 **지어낸 책**이 들어가지 못하게 한다. alias import 없음 — node:test에서 바로 불러옴.
//
// 왜(2026-11-14, 거대 안내문 점검 역사-05): 안내문이 참고 도서의 제목·저자를 칸으로 요구하는데 학생 지침에는 책이 없었다.
// 결과물은 『일제강점기 독립운동 개론서(근현대사 교과서 수준의 입문서)』 / 저자 "지은이 미상"을 적었다 —
// 실제로 있지도 않은 책이고, 학생이 그대로 내면 없는 책을 참고했다고 적어 낸 거짓 기록이다.
// 프롬프트의 "지어내지 말 것"은 이 칸에서 지켜지지 않았다(칸은 채워야 한다는 압력이 더 강하다) — 코드가 직접 비운다.
//
// 책이 **확인된** 경우는 건드리지 않는다: 학생 지침에 그 제목이 있거나, 검색 출처의 제목에 그 제목이 나온 경우.
// 그 밖의 책은(모델이 기억으로 쓴 진짜 책이라도) 학생이 직접 확인해 적도록 빈칸으로 둔다 — 틀린 저자·출판 정보가 나가는 것보다 낫다.

export interface ReferenceContext {
  /** 학생이 지침 칸에 적은 말. 책 제목이 여기 있으면 학생이 정한 책이다. */
  instructions?: string;
  /** 이 글이 실제로 연 검색 출처의 제목들. */
  sourceTitles: string[];
}

const TITLE_HEADING = /^\s*#{2,4}\s*(?:참고\s*)?(?:도서\s*|문헌\s*|자료\s*)?(?:제목|도서명|책\s*이름|책\s*제목)\s*$/;
const AUTHOR_HEADING = /^\s*#{2,4}\s*(?:저자|지은이|글쓴이|작가)(?:\s*\(.*\))?\s*$/;
const ANY_HEADING = /^\s*#{1,4}\s+\S/;
const TITLE_LINE = /^(\s*(?:[-*•]\s*)?[*_]{0,2}(?:참고\s*)?(?:도서\s*|문헌\s*)?(?:제목|도서명|책\s*이름|책\s*제목)[*_]{0,2})\s*[:：]\s*(.*)$/;
const AUTHOR_LINE = /^(\s*(?:[-*•]\s*)?[*_]{0,2}(?:저자|지은이|글쓴이|작가)(?:\s*\(.*?\))?[*_]{0,2})\s*[:：]\s*(.*)$/;

export const BOOK_TITLE_BLANK = "[직접 작성: 참고한 도서 제목]";
export const BOOK_AUTHOR_BLANK = "[직접 작성: 참고한 도서의 저자]";

const UNKNOWN_AUTHOR = /미상|확인할\s*수\s*없|알\s*수\s*없|정보\s*없|알려지지|불명|없음/;
const norm = (s: string) => s.replace(/[\s『』《》「」"'“”‘’()\[\]·,.:;!?-]/g, "").toLowerCase();

/** 칸 값에서 책 제목만 꺼낸다 — 『…』·《…》가 있으면 그 안, 없으면 첫 줄 전체. */
export function bookTitleOf(value: string): string {
  const m = /[『《「]([^』》」]{2,80})[』》」]/.exec(value);
  if (m) return m[1].trim();
  return value.split("\n")[0].replace(/[*_]/g, "").trim();
}

function isVerified(title: string, ctx: ReferenceContext): boolean {
  const key = norm(title);
  if (key.length < 2) return false;
  if (norm(ctx.instructions ?? "").includes(key)) return true;
  return ctx.sourceTitles.some((t) => norm(t).includes(key));
}

function isBlank(value: string): boolean {
  return /\[직접\s*작성/.test(value);
}

export function blankUnverifiedReferenceBook(content: string, ctx: ReferenceContext): { content: string; blanked: string[] } {
  const lines = content.split("\n");
  const blanked: string[] = [];

  // 판정: 제목 값과 저자 값을 보고 둘 다 비워야 하는가
  const shouldBlank = (titleValue: string, authorValue: string): boolean => {
    if (isBlank(titleValue) && isBlank(authorValue)) return false;
    const title = bookTitleOf(titleValue);
    if (!title) return false;
    if (UNKNOWN_AUTHOR.test(authorValue) && !isBlank(authorValue)) return true; // 저자를 모른다고 적은 책은 확인된 책이 아니다
    return !isVerified(title, ctx);
  };

  // 1) 소제목 꼴: "### 제목" 다음 본문, "### 저자(지은이)" 다음 본문
  for (let i = 0; i < lines.length; i++) {
    if (!TITLE_HEADING.test(lines[i])) continue;
    let tEnd = i + 1;
    while (tEnd < lines.length && !ANY_HEADING.test(lines[tEnd])) tEnd++;
    if (tEnd >= lines.length || !AUTHOR_HEADING.test(lines[tEnd])) continue; // 저자 칸이 바로 이어지는 "책 서지 칸"일 때만
    let aEnd = tEnd + 1;
    while (aEnd < lines.length && !ANY_HEADING.test(lines[aEnd])) aEnd++;
    const titleValue = lines.slice(i + 1, tEnd).join("\n").trim();
    const authorValue = lines.slice(tEnd + 1, aEnd).join("\n").trim();
    if (!shouldBlank(titleValue, authorValue)) {
      i = tEnd;
      continue;
    }
    blanked.push(bookTitleOf(titleValue));
    lines.splice(tEnd + 1, aEnd - tEnd - 1, "", BOOK_AUTHOR_BLANK, "");
    lines.splice(i + 1, tEnd - i - 1, "", BOOK_TITLE_BLANK, "");
    i = i + 4; // 방금 쓴 칸을 건너뛴다
  }

  // 2) 이름표 꼴: "제목: …" 다음 몇 줄 안에 "저자(지은이): …"
  for (let i = 0; i < lines.length; i++) {
    const tm = TITLE_LINE.exec(lines[i]);
    if (!tm) continue;
    let j = -1;
    for (let k = i + 1; k <= Math.min(i + 3, lines.length - 1); k++) {
      if (AUTHOR_LINE.test(lines[k])) {
        j = k;
        break;
      }
    }
    if (j < 0) continue;
    const am = AUTHOR_LINE.exec(lines[j])!;
    if (!shouldBlank(tm[2], am[2])) continue;
    blanked.push(bookTitleOf(tm[2]));
    lines[i] = `${tm[1]}: ${BOOK_TITLE_BLANK}`;
    lines[j] = `${am[1]}: ${BOOK_AUTHOR_BLANK}`;
  }

  return { content: lines.join("\n"), blanked };
}

// ── 교과서의 특정 쪽·문제 번호 ──────────────────────────────────────────────────────────────────
// 교과서의 몇 쪽 몇 번 문제인지는 **학생이 가진 책**에만 있고 모델은 그 쪽을 본 적이 없다.
// 왜(2026-12-03, 수학-01): 안내문은 시험 범위 "교과서 p10-p25"만 말하는데 글이 "교과서 p15의 문제 중 다음 문제를 선택했다"고 지어냈다(분석→생성 2회 중 1회, 이전 측정에서도 "p15 문제 4").
// 학생이 그대로 내면 교과서에 없는 문제를 실렸다고 적게 된다. 안내문이 **한 쪽을 직접 말했거나**(과학-11 "교과서 p.217") 2~3쪽의 좁은 범위, 학생 지침, 연 출처 제목에 있는 쪽은 둔다.
// TEXTBOOK_REF=off로 끈다.
export const TEXTBOOK_BLANK = "[직접 작성: 교과서 쪽·번호]";

const PAGE_NUM = String.raw`(?:p\.?\s*(\d{1,3})(?!\d)(?:\s*쪽)?|(\d{1,3})\s*(?:쪽|페이지))`;
const RANGE = /(?:p\.?\s*)?(\d{1,3})\s*(?:쪽|페이지)?\s*[-~∼–]\s*(?:p\.?\s*)?(\d{1,3})\s*(?:쪽|페이지)?/gi;
const NARROW_RANGE = 3;

/** 안내문·지침·출처에서 "직접 말한 쪽". 넓은 범위(시험 범위) 안의 쪽은 포함하지 않는다. */
function namedPages(texts: string[]): Set<number> {
  const out = new Set<number>();
  for (const t of texts) {
    const rest = (t ?? "").replace(RANGE, (_m, a: string, b: string) => {
      const lo = Number(a), hi = Number(b);
      if (hi >= lo && hi - lo < NARROW_RANGE) for (let p = lo; p <= hi; p++) out.add(p);
      return " ";
    });
    for (const m of rest.matchAll(new RegExp(PAGE_NUM, "gi"))) out.add(Number(m[1] ?? m[2]));
  }
  return out;
}

export function blankInventedTextbookPage(content: string, allowedTexts: string[]): { content: string; blanked: string[] } {
  if (process.env.TEXTBOOK_REF === "off") return { content, blanked: [] };
  const allowed = namedPages(allowedTexts);
  const blanked: string[] = [];
  // 뒤에 범위 표시가 붙은 것("교과서 p10-p25")은 범위를 말하는 것이라 건드리지 않는다. 쪽 뒤의 "문제 4번" 같은 번호도 함께 지어낸 것이라 번호를 뗀다.
  const re = new RegExp(
    String.raw`(교과서|교재)\s*` + PAGE_NUM + String.raw`(?!\s*[-~∼–]\s*(?:p\.?\s*)?\d)((?:\s*의)?\s*(?:문제|예제|유제|연습\s*문제))?(?:\s*\d{1,3}\s*번)?`,
    "gi"
  );
  const out = content.replace(re, (m: string, book: string, p1: string | undefined, p2: string | undefined, what: string | undefined) => {
    const page = Number(p1 ?? p2);
    if (allowed.has(page)) return m;
    blanked.push(m.trim());
    const tail = what ?? "";
    // 첫 곳만 빈칸으로 두고 같은 단계의 뒤 언급은 쪽 번호만 뗀다(빈칸이 되풀이되지 않게).
    return blanked.length === 1 ? `${book} ${TEXTBOOK_BLANK}${tail}` : `${book}${tail}`;
  });
  return { content: out, blanked };
}
