import { test } from "node:test";
import assert from "node:assert/strict";
import { readableTitle, isBoardNoticeTitle, classifySourceTier } from "./source-quality.ts";

test("레포트 판매·커뮤니티는 약한 출처, 나무위키 미러는 백과·위키", () => {
  // 실측(2026-10-24): 아래 출처가 모두 "일반"으로 매겨져 핵심 근거로 쓰였다.
  assert.equal(classifySourceTier("https://www.allreport.co.kr/search/detail.asp?pk=1"), "weak");
  assert.equal(classifySourceTier("https://docs.orbi.kr/attach/public/7514"), "weak");
  assert.equal(classifySourceTier("https://www.happycampus.com/report-doc/1/"), "weak");
  assert.equal(classifySourceTier("https://www.namu.moe/w/abc"), "reference");
  assert.equal(classifySourceTier("https://www.khan.co.kr/article/1"), classifySourceTier("https://www.khan.co.kr/article/2"));
});

test("멀쩡한 공공·언론·학술이 '일반'으로 떨어지지 않는다 (2026-11-10 전수 측정에서 69개 중 대부분)", () => {
  // 공공 — 학생 화면에 "일반 사이트"로 보이면 멀쩡한 근거를 못 믿게 된다
  assert.equal(classifySourceTier("https://www.korea.kr/briefing/pressReleaseView.do?newsId=1"), "official");
  assert.equal(classifySourceTier("https://institute.nps.or.kr/jsppage/research/1.jsp"), "official");
  assert.equal(classifySourceTier("https://archives.kdemo.or.kr/photo-archives/view/1"), "official");
  assert.equal(classifySourceTier("https://www.airkorea.or.kr/web/realSearch"), "official");
  assert.equal(classifySourceTier("https://contents.kocw.or.kr/document/1.pdf"), "official");
  assert.equal(classifySourceTier("https://onlinelibrary.wiley.com/doi/10.1111/abc"), "official");
  // 언론 — 전자신문은 전수에서 37회였다
  assert.equal(classifySourceTier("https://www.etnews.com/20260101000001"), "reliable");
  assert.equal(classifySourceTier("https://m.etnews.com/20260101000001"), "reliable");
  assert.equal(classifySourceTier("https://news.tf.co.kr/read/economy/1.htm"), "reliable");
  assert.equal(classifySourceTier("https://www.mt.co.kr/view/mtview.php?no=1"), "reliable");
  // 넓혀도 약한 출처·위키 판정은 그대로
  assert.equal(classifySourceTier("https://blog.naver.com/abc/1"), "weak");
  assert.equal(classifySourceTier("https://ko.wikipedia.org/wiki/abc"), "reference");
  assert.equal(classifySourceTier("https://www.scribd.com/document/1"), "general");
  // or.kr을 통째로 넣지 않았다 — 시민단체·사설 기관은 '일반'으로 남는다
  assert.equal(classifySourceTier("https://opennet.or.kr/12345"), "general");
});

test("2026-11-14 점검: 외국 정부·통계·조사기관은 공식, 자료 판매·쇼핑몰은 근거로 못 쓴다", () => {
  assert.equal(classifySourceTier("https://www.stat.go.jp/english/data/handbook/"), "official");
  assert.equal(classifySourceTier("https://ourworldindata.org/population"), "official");
  assert.equal(classifySourceTier("https://www.pewresearch.org/short-reads/"), "official");
  assert.equal(classifySourceTier("https://kosis.kr/statHtml/statHtml.do"), "official");
  assert.equal(classifySourceTier("https://www.coupang.com/vp/products/1"), "weak");
  // 서점 판매 페이지는 책 서지 확인에 쓰이므로 그대로 둔다
  assert.equal(classifySourceTier("https://www.yes24.com/product/goods/1"), "general");
});

test("분실물·채용 알림 게시물은 근거가 아니다", () => {
  assert.equal(isBoardNoticeTitle("국립한글박물관 뉴스: 분실물 정보알림 등 관련 게시물"), true);
  assert.equal(isBoardNoticeTitle("우리역사넷: 훈민정음과 세종의 과학 사업"), false);
});

test("우회 사이트는 약한 출처, 뜻 없는 파일 제목은 사이트 주소로", () => {
  assert.equal(classifySourceTier("https://unvis.it/www.britannica.com/event/x"), "weak");
  assert.equal(readableTitle("PowerPoint 프레젠테이션", "https://data.kma.go.kr/a.pdf"), "data.kma.go.kr");
  assert.equal(readableTitle("기상청 자료", "https://data.kma.go.kr/a.pdf"), "기상청 자료");
});
