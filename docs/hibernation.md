# 비수기 동면과 4월 재개

작성 2026-12-14. 대상: 12월~3월은 거의 안 쓰이고 4월 수행평가 철에 다시 쓴다.

## 동면 중에 저절로 도는 것
| 무엇 | 하는 일 | 비용 |
|---|---|---|
| Vercel 크론 `/api/cron/purge-feedback` (매일) | 1년 지난 피드백 삭제. DB를 매일 조회해 Supabase 무료 플랜의 7일 무활동 일시정지를 막는다 | 0 |
| GitHub Actions `health` (매일 09:30) | `/api/health`를 불러 DB·설정 모델·임베딩이 살아 있는지 확인. **실패하면 GitHub이 메일을 보낸다** | 호출당 1센트 미만 |

- 사용자가 없으면 OpenAI 비용은 상태 확인뿐이다.
- 저장소가 공개라 GitHub은 60일간 활동이 없으면 예약 작업을 끈다. 작업이 매번 스스로를 다시 켜게 했지만 GitHub이 보장하는 동작은 아니다. **꺼졌다는 메일이 오면 Actions 화면에서 Enable을 누른다.**

## 실패 메일이 오면
응답의 `checks`에서 어느 것이 거짓인지 본다. 자세한 이유는 Vercel 로그의 `[health] 실패`.
- `models`: 모델이 종료됐을 가능성이 가장 크다(2026-12-13 gpt-5-mini). Vercel의 `OPENAI_MODEL_*`를 살아 있는 이름으로 바꾸고 Redeploy. 코드에서 바로 막으려면 `src/lib/llm/providers/openai-core.ts`의 `RETIRED_MODELS`.
- `db`: Supabase 대시보드에서 프로젝트가 일시정지인지 확인하고 Restore.
- `embeddings`: `OPENAI_EMBEDDING_MODEL` 확인.
- 전부 거짓: OpenAI 결제·API 키, Vercel 배포 상태.

## 동면 전에 사람이 할 일 (자동으로 못 함)
- [ ] OpenAI 결제 화면에서 월 사용 한도 설정(예: $5) — 비수기 오남용 방지.
- [ ] 도메인·결제 카드 만료일 확인.
- [ ] Vercel `OPENAI_MODEL_MAIN`·`OPENAI_MODEL_LITE`를 `gpt-6-luna`로 바꾸기(코드가 대체하지만 설정도 맞춰 둔다).
- [ ] GitHub 알림 설정에서 Actions 실패 메일이 켜져 있는지 확인.

## 4월 재개 (3월 말에 하루)
1. `npm run season-check` — 테스트·규칙·지시문·저장 분석 전수·실서비스 상태를 한 번에.
2. OpenAI [deprecations](https://platform.openai.com/docs/deprecations)에서 쓰는 모델(`.env`의 `OPENAI_MODEL_*`, 기본 `gpt-6-luna`·`gpt-5.4-nano`·`text-embedding-3-small`) 확인.
3. `npm outdated`로 Next.js·Supabase 보안 업데이트 확인(올리면 1번을 다시).
4. 분석 불변조건 `scripts/measure/analysis-invariants.ts`(약 $0.17)와 고정 평가 세트 `scripts/measure/fixed-set.ts`(약 $0.2) — 지난 기록: 불변조건 전부 통과, 고정 세트 44~47/48.
5. 새 학기 안내문 2~3장으로 직접 생성해 안내문과 나란히 읽기. 분석이 흘린 것은 `scripts/measure/notice-loss.ts`.
6. 피드백함과 `ai_usage_log`의 실패 확인.
