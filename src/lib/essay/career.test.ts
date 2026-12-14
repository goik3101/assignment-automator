import test from "node:test";
import assert from "node:assert/strict";
import { careerBookLine, careerCandidateLine, careerFits, careerFor, careerHome, careerWritingBlock, stripCareerTag, type CareerTask } from "./career.ts";

const task = (topic: string, labels: string[], requirements: string[] = [], items?: string[]): CareerTask => ({
  topic,
  requirements,
  task_elements: labels.map((label) => ({ type: "text_submission", label, description: "", required_items: items })),
});

test("답이 정해진 과제에는 진로를 넣지 않는다", () => {
  assert.equal(careerFits("한문", task("한문 문장의 번역·독음·한자쓰기", ["한문 수행평가 답안"], ["자신의 생각을 쓰지 말 것"])), false);
  assert.equal(careerFits("수학", task("이차부등식의 해 탐구", ["공학 도구 탐구 활동지"], ["풀이를 제안한다"])), false);
  assert.equal(careerFits("수학", task("미적분 수리논술 문항 제작", ["문항 출제 계획"], ["주제를 선정해 출제"])), false);
  assert.equal(careerFits("과학", task("건전지 개수에 따른 전압 측정", ["실험 보고서"], ["자신의 생각을 쓴다"])), false);
});

test("고르거나 자기 생각을 쓰는 과제에는 넣는다", () => {
  assert.equal(careerFits("사회", task("해양 플라스틱 정책 제안", ["정책 제안서"])), true);
  assert.equal(careerFits("통합사회", task("사회 현안 탐구", ["탐구 결과물"], ["관심 있는 현안 주제를 선정한다"])), true);
  assert.equal(careerFits("과학", task("과학 도서 독서 탐구", ["독서 활동지"])), true);
});

test("안내문이 진로를 직접 물으면 닫힌 과제 낱말보다 먼저다", () => {
  assert.equal(careerFits("수학", task("진로와 연계한 방정식 활용 탐구", ["탐구 보고서"])), true);
});

test("'사건'이 든 문장을 관심사로 읽지 않는다", () => {
  assert.equal(careerFits("역사", task("광복 전후 신문 만들기", ["머리기사"], ["관심 사건 위주로 쓴다"])), false);
});

test("비었거나 스위치가 꺼졌으면 아무것도 없다", () => {
  const t = task("정책 제안", ["제안서"]);
  assert.equal(careerFor("   ", "사회", t), undefined);
  assert.equal(careerFor(undefined, "사회", t), undefined);
  assert.equal(careerCandidateLine(undefined), "");
  assert.equal(careerBookLine(undefined), "");
  process.env.CAREER_PROFILE = "off";
  assert.equal(careerFor("간호사", "사회", t), undefined);
  delete process.env.CAREER_PROFILE;
  assert.equal(careerFor(" 간호사가\n꿈 ", "사회", t), "간호사가 꿈");
  assert.equal(careerFor("가".repeat(1000), "사회", t)!.length, 300);
});

test("진로를 말할 곳은 한 곳만 정한다", () => {
  assert.equal(careerHome(task("t", ["탐구 보고서"], [], ["주제 선정 동기", "결론"])), '"탐구 보고서" 단계의 "주제 선정 동기" 항목');
  assert.equal(careerHome(task("t", ["행동기록", "영화 감상 에세이"])), '"영화 감상 에세이" 단계의 끝부분');
  assert.match(careerWritingBlock("간호사", task("t", ["논술문"])), /"논술문" 단계의 끝부분 한 곳/);
});

test("후보 이름의 진로 꼬리만 뗀다", () => {
  assert.equal(stripCareerTag("병원 내 플라스틱 폐기물(진로 연계: 간호사 관련)"), "병원 내 플라스틱 폐기물");
  assert.equal(stripCareerTag("감염관리 균형 (간호사 진로 연계)"), "감염관리 균형");
  assert.equal(stripCareerTag("해양 플라스틱(미세플라스틱 포함)"), "해양 플라스틱(미세플라스틱 포함)");
});
