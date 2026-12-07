// 우리가 모델에게 준 **프롬프트의 표기**가 학생이 낼 글에 그대로 묻어 나온 것을 코드가 지운다. alias import 없음.
//
// 왜(2026-11-15, 거대 안내문 점검 사회-06): 책이 미리 정해진 과제에서 프롬프트가 "『제목』 (저자: 이름)" 꼴로 책을 알려 주는데,
// 모델이 그 표기를 문장에 베껴 "리처드 탈러와 캐스 선스타인이 공동으로 쓴 『『넛지』』 (저자: 캐스 선스타인)"이 나왔다.
// 겹낫표가 두 겹이고, 이미 저자를 말한 문장 끝에 괄호 저자가 또 붙었다(그 저자는 둘 중 한 명뿐이라 틀리기까지 했다).
// 프롬프트에 "베끼지 말 것"을 더하는 길 대신 후처리가 지운다 — 학생이 제출하는 글에 괄호 저자 표기는 필요 없다.

const DOUBLE_OPEN: Record<string, string> = { "『『": "『", "「「": "「" };

// 우리가 모델에게 준 **지시문의 낱말**이 학생 글에 그대로 들어간 문장(2026-12-01, 안내문 사진을 글쓰기 모델이 직접 읽는 경로 10종 시험, 정보-02):
// AI 협업 기록 칸이 "AI에게 요청한 내용"을 쓰라고 하자 모델이 우리 프롬프트를 베꼈다 —
//   "사실 노트에 있는 정보만 근거로 쓰고, 사실을 쓴 문장에는 표시를 붙이며 …" · "학생이 하지 않은 활동을 했다고 쓰지 말고, 안내문에 맞는 형식으로 작성하도록 했다."
// 그 칸만 다시 쓰게 하는 보완(refusal.ts 경로)은 같은 말을 되풀이했다(4회 중 보완이 돈 2회 모두 남음). 이 낱말들은 학생 글에 있을 수 없어 코드가 문장을 지운다.
// 표 칸 안의 문장도 지운다. LEAK_CHECK=off로 끈다.
const PROMPT_ECHO = /사실\s*노트|학생이\s*하지\s*않은\s*(?:활동|일)|임의로\s*만들어\s*쓰지|사실을\s*쓴\s*문장에는\s*표시|안내문에\s*맞는\s*형식으로\s*작성하도록/;
const SENTENCE_BREAK = /(?<=[.!?。](?:\[\d+\])*)\s+/;

function dropEchoSentences(text: string): { text: string; dropped: number } {
  let dropped = 0;
  const keep = text
    .split(SENTENCE_BREAK)
    .filter((s) => {
      if (!PROMPT_ECHO.test(s)) return true;
      dropped++;
      return false;
    });
  return { text: keep.join(" "), dropped };
}

// 출처 번호 대신 **말로 지어낸 출처 괄호**와 괄호만 있는 발표 시간 줄(2026-12-04 사용자 피드백, 음악 포스터: 출처 0개인데 문장마다
// "(메시아 초연 관련 자료)"가 붙고, 470자 원고 끝에 "(발표 시간: 약 2분 20초)"). 문장 끝 바로 뒤에 붙은 것만 본다 — 출처 목록의 제목에 든
// "(… 관련 자료)"(저장 결과물 2,238개에서 확인)는 앞뒤 모양이 달라 남는다. 시간은 모델이 셀 수 없어 줄을 지운다.
const FAKE_REFERENCE = /(?<=[다요.!?])[ \t]*[(（][^()（）\n]{0,40}?(?:관련\s*자료(?:\s*(?:참조|참고))?|자료\s*(?:참조|참고)|(?:연도|초연|출처)[^()（）\n]{0,16}\s확인)[)）](?=\s*(?:[.!?]|$))/g;
const SPOKEN_TIME_LINE = /^[ \t]*[(（]\s*(?:예상\s*)?(?:발표|낭독|소요)\s*시간[^()（）\n]{0,30}[)）][ \t]*$/;

export function stripPromptLeaks(content: string): { content: string; fixed: number } {
  let fixed = 0;
  let out = content;
  if (process.env.LEAK_CHECK !== "off") {
    out = out
      .split("\n")
      .filter((line) => {
        if (!SPOKEN_TIME_LINE.test(line)) return true;
        fixed++;
        return false;
      })
      .map((line) =>
        /https?:\/\/|^\s*(?:\||#|\[\d+\])/.test(line)
          ? line
          : line.replace(FAKE_REFERENCE, () => {
              fixed++;
              return "";
            })
      )
      .join("\n");
  }
  if (process.env.LEAK_CHECK !== "off" && PROMPT_ECHO.test(out)) {
    const lines: string[] = [];
    for (const line of out.split("\n")) {
      if (!PROMPT_ECHO.test(line)) {
        lines.push(line);
        continue;
      }
      if (/^\s*\|/.test(line)) {
        // 표 줄: 칸마다 문장을 지우고 칸 구조(| 개수)는 그대로 둔다.
        lines.push(
          line
            .split("|")
            .map((cell) => {
              const r = dropEchoSentences(cell.trim());
              fixed += r.dropped;
              return r.dropped ? ` ${r.text} ` : cell;
            })
            .join("|")
        );
        continue;
      }
      const r = dropEchoSentences(line);
      fixed += r.dropped;
      if (r.text.trim()) lines.push(r.text); // 문장이 다 지워져 빈 줄이 되면 그 줄을 뺀다
    }
    out = lines.join("\n");
  }
  // 겹낫표 → 한 겹. 『『넛지』』 → 『넛지』
  out = out.replace(/(『『|「「)([^『』「」\n]{1,80})(』』|」」)/g, (_m, open: string, title: string) => {
    fixed++;
    return `${DOUBLE_OPEN[open]}${title}${open === "『『" ? "』" : "」"}`;
  });
  // 프롬프트의 "(저자: 이름)" 표기. 칸 이름표("저자: ")는 괄호가 없으므로 건드리지 않는다.
  out = out.replace(/[ \t]*\(저자\s*[:：][^()\n]{1,40}\)/g, () => {
    fixed++;
    return "";
  });
  return { content: out, fixed };
}
