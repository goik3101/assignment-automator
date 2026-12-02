// 수식을 LaTeX 표기("\(x^2\)", "\frac{1}{2}", "\le")로 쓰면 화면에는 **역슬래시가 그대로** 보인다 — 앱에는 수식 렌더러가 없다. alias import 없음 — node:test에서 바로 불러옴.
// 왜(2026-12-03, 새 안내문 수학 + 저장 결과물 점검): 수학·과학·물리 결과물 1,041개 중 30개(안내문 7종 이상)에 이 표기가 남아 학생이 그대로 옮기면 알아볼 수 없다.
// 종이에 손으로 옮기는 글이라 유니코드 기호가 맞는 표기다. 프롬프트로 "LaTeX 쓰지 말 것"을 더하는 길 대신 코드가 바꾼다. MATH_PLAIN=off로 끈다.

const SYMBOLS: Record<string, string> = {
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", pm: "±", mp: "∓", times: "×", div: "÷", cdot: "·", approx: "≈",
  to: "→", rightarrow: "→", Rightarrow: "⇒", infty: "∞", pi: "π", theta: "θ", alpha: "α", beta: "β", gamma: "γ", mu: "μ", sigma: "σ", lambda: "λ", omega: "ω",
  Delta: "Δ", delta: "δ", sum: "Σ", int: "∫", lim: "lim", sin: "sin", cos: "cos", tan: "tan", log: "log", ln: "ln", circ: "°", angle: "∠", in: "∈",
  cdots: "⋯", ldots: "…", dots: "…", max: "max", min: "min", rho: "ρ", epsilon: "ε", phi: "φ",
};
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", n: "ⁿ", "-": "⁻", "+": "⁺" };
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };

const mapAll = (s: string, table: Record<string, string>): string | null => ([...s].every((c) => table[c]) ? [...s].map((c) => table[c]).join("") : null);
const group = (s: string) => (/^[A-Za-z0-9]+$|^.$/.test(s) ? s : `(${s})`);

function convert(math: string): string {
  let s = math;
  s = s.replace(/\\(?:text|mathrm|operatorname|mathbf|boldsymbol|boxed)\s*\{([^{}]*)\}/g, "$1");
  // 첨자를 먼저 풀어야 분수의 중괄호가 한 겹이 된다("\frac{x^{2}}{3}")
  const scripts = (t: string) =>
    t
      .replace(/\^\{([^{}]*)\}|\^([0-9n])/g, (_m, a?: string, b?: string) => {
        const v = (a ?? b ?? "").trim();
        return mapAll(v, SUP) ?? `^(${v})`;
      })
      .replace(/_\{([^{}]*)\}|_([0-9])/g, (m, a?: string, b?: string) => mapAll((a ?? b ?? "").trim(), SUB) ?? m);
  s = scripts(s);
  // 분수·근호·이항계수는 안쪽부터 세 겹까지
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, a: string, b: string) => `${group(a.trim())}/${group(b.trim())}`);
    s = s.replace(/\\[dt]?binom\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, n: string, k: string) => `${group(n.trim())}C${group(k.trim())}`);
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, a: string) => `√${group(a.trim())}`);
  }
  s = s.replace(/\\sqrt\s*([A-Za-z0-9])/g, "√$1").replace(/\\[dt]?frac\s*([0-9A-Za-z])\s*([0-9A-Za-z])/g, "$1/$2");
  s = s.replace(/\\(?:left|right|displaystyle|limits)(?![A-Za-z])/g, "").replace(/\\[,;:!]|\\quad|\\qquad/g, " ").replace(/\\([{}%$#&_])/g, "$1");
  s = s.replace(/\\([A-Za-z]+)/g, (m, name: string) => SYMBOLS[name] ?? m);
  s = scripts(s);
  return s.replace(/[ \t]{2,}/g, " ").trim();
}

export function plainMath(content: string): { content: string; fixed: number } {
  if (process.env.MATH_PLAIN === "off" || !/\\[([]|\\(?:frac|sqrt|leq?|geq?|neq?|pm|times|cdot)(?![A-Za-z])/.test(content)) return { content, fixed: 0 };
  let fixed = 0;
  // 수식 구간: \( … \), \[ … \]
  let out = content.replace(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g, (_m, a?: string, b?: string) => {
    fixed++;
    return convert(a ?? b ?? "");
  });
  // 구간 밖에 남은 명령(줄 단위)
  out = out
    .split("\n")
    .map((line) => {
      if (!/\\(?:frac|sqrt|leq?|geq?|neq?|pm|times|cdot)(?![A-Za-z])/.test(line)) return line;
      fixed++;
      return convert(line.replace(/^(\s*)/, "")).replace(/^/, line.match(/^\s*/)![0]);
    })
    .join("\n");
  return { content: out, fixed };
}
