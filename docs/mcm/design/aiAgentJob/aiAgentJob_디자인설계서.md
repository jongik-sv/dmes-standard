# aiAgentJob 디자인설계서 (AI 예약)

- 날짜: 2026-12-23
- 작성 방식: 구현 후 작성(사용자 승인, 스펙 Q4)
- 스펙: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`
- 시안: 화면 배치와 문구의 근거. 시안과 다른 점은 스펙 §2.3

## 1. 레이아웃

```
PageLayout  buttons: 조회 · 신규(내 예약 탭)
  Tabs  받은 결과 · 내 예약 · 전체 예약(searchAll 권한)
  [받은 결과]
    SearchArea autoSearch   읽음 여부
    ContentBody resizable storageKey="mcm.cmq.aiAgentJob"
      ContentPanel          GridPanel 받은 결과 목록
      ContentBody column resizable storageKey="mcm.cmq.aiAgentJob.result"
        ContentPanel        보고서(ResultReport)
        ContentPanel        조회 자료(ResultRows)
  [내 예약 · 전체 예약]
    SearchArea autoSearch   이름 · 사용 여부
    안내 줄(기능 꺼짐, 전체 정지)
    ContentPanel            GridPanel 예약 목록 + 버튼
  JobFormModal              등록·변경
```

- 폭과 높이 조절 값은 사용자별로 저장된다.
- 안쪽 `ContentBody` 는 바깥 `ContentBody` 의 직계 자식이어야 한다. 다른 컴포넌트로 감싸면 높이가 접힌다.

## 2. 사용 컴포넌트

| 컴포넌트 | 출처 | 설정 |
|---|---|---|
| `PageLayout`, `SearchArea`, `SearchField`, `ContentBody`, `ContentPanel` | `@dk-oasis/shared/layout` | 위 레이아웃 |
| `Tabs` | `@dk-oasis/shared/tabs` | 탭 3개 |
| `GridPanel`, `AgDataGrid` | `@dk-oasis/shared/grid` | 결과 목록 `results`, 조회 자료 `ai-result-rows` |
| `Badge`, 입력 부품 | `@dk-oasis/shared/form` | 상태 배지, 등록 창 |
| 위젯 `home/aiResults` | `src/frontend/m-mcm/widgets/home/aiResults/` | 기본 크기 7×10. 제목 한 줄(말줄임), 대상일은 둘째 줄 |

- 새 공통 부품은 만들지 않았다. 기존 공통 부품의 props·동작·모습도 바꾸지 않았다.
- 색은 의미 토큰만 사용한다.

## 3. 상태 배지

| 상태 값 | 표시 |
|---|---|
| `WAIT` / `RUN` | 대기 / 실행 중 |
| `DONE` | 완료 |
| `DONE_NOAI` | 완료(AI 문장 없음) |
| `NO_DATA` | 자료 없음 |
| `BLOCKED` | 권한 없음 |
| `STOPPED` | 전체 정지 |
| `FAIL` | 실패 |

## 4. 보고서 표시

| 영역 | 내용 |
|---|---|
| 머리 | 제목, 대상일, 완료 시각, 등록자 |
| 숫자 칸 | 양식이 정한 핵심 숫자(`headline`) |
| 요약, 확인할 점 | AI 문장. 배지 「AI가 작성한 문장」. 문장이 없으면 표시하지 않는다 |
| 계산 값 | 프로그램이 계산한 값 전부. 문장과 비교하는 근거 |

## 5. testid

| testid | 위치 |
|---|---|
| `ai-result-report` | 보고서 |
| `ai-job-notice` | 기능 꺼짐·전체 정지 안내 |
| `ai-job-problem` | 등록 창의 문제 안내 |
| `ai-job-next` | 다음 실행 3개 |
| `ai-job-report-desc` | 등록 창의 양식 설명 |
| `portal-notifications` | 완료 알림. 포털 머리의 종 단추 목록(`portal-notifications-panel`)에 지난 알림과 함께 보인다 |
| `home-ai-results-list`, `home-ai-results-empty`, `home-ai-results-error` | 홈 위젯 |
