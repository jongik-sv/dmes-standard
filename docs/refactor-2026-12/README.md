# 화면 리팩토링·튜닝 2026-12 (3회차) — 작업 관리

작성일 2026-12-14. 대상은 화면(`src/frontend`)이다. 1·2회차는 백엔드만 다뤘다([1회차](../refactor-2026-10/README.md), [2회차](../refactor-be-2026-10/README.md)).
항목별 근거는 [findings.md](./findings.md) 에 있다.

- 사용자 결정(2026-12-14): 범위는 화면 중심. 특히 **공통 컴포넌트(`@dk-oasis/shared`)를 쓰지 않는 곳**을 확인한다. 진행은 한 세션에서 차례대로 한다(병렬 레인 없음).
- 백엔드 이월 항목(2회차 F8 보안·S1~S9)은 이번 범위 밖이다.
- 기준 커밋: 착수할 때 `dev` 에 태그 `refactor-2026-12-base` 를 단다.

## 1. 진행 규칙

- 동작과 모습은 그대로 둔다. 바꾸기 전에 지금 동작을 고정하는 시험을 먼저 둔다. 동작이 바뀌는 수정은 `fix(...)` 커밋으로 따로 둔다.
- 지우지 않는다. 쓰지 않는 코드는 `git mv` 로 archive 에 옮긴다.
- **새 shared 컴포넌트 등록**은 묻지 않고 한다(CLAUDE.md). **기존 shared 컴포넌트의 props·동작·모습을 바꾸는 일**은 사용자 승인 뒤에 한다. 이런 항목은 상태를 「결정 필요」 로 둔다.
- 화면을 고치면 `A audit`·`M audit`(mantine-aggrid-ui 스킬), 대상 앱 tsc·vitest, ego-browser 화면 확인을 한다. 화면 문서가 있으면 help-doc 스킬로 갱신한다.
- 한 항목 = 한 브랜치·한 커밋 묶음. dev 머지·push·u12 반영은 그때마다 사용자에게 묻는다.

## 2. 상태 값

대기 · 결정 필요 · 진행 · 완료(커밋) · 보류. 작업량 S·M·L, 위험 L·M·H. 검증 = `확인`(코드로 확인) 또는 `미확인`.

## 3. 항목

### R — 리팩토링(공통 부품 미사용)

| ID | 항목 | 대상 | 작업량 | 위험 | 검증 | 상태 |
|---|---|---|---|---|---|---|
| R1 | 쓰지 않는 폴더·개발용 화면 보관: `page-components/access-management/`(가져다 쓰는 곳 없음), `app/oasis-test`(로그인 없이 열리는 옛 시험 화면, 기본값 admin/admin) | m-mcm | S | L | 확인 | 완료 |
| R2 | 규칙 흐름 편집기 캔버스의 shared `react-flow` 사본 8개 정리 — 같은 것 2개는 바로 교체, 갈라진 6개는 차이를 shared 로 올리거나 화면 전용으로 남김 | m-mdm ruleSetEdit | M | M | 확인 | 일부 완료 — `snap`·`viewport-guard` 바로 교체, `ToolButton`·`ViewportGuard` 는 shared 부품을 `rsf` 접두로 감쌈. 남은 4개(`ContextMenu`·`FindWidget`·`shortcuts`·`context-menu`)는 메뉴 자료 모양·testid 규칙이 달라 보류 |
| R3 | 새 shared 부품: 아이콘 단추·링크 모양 단추(`IconButton`·`LinkButton` 가칭) — 원시 `<button>` 83곳의 주된 이유 | shared | M | L | 확인 | 완료(부품만 — 화면 교체는 R6·R7) |
| R4 | 새 shared 훅: 기다릴 수 있는 확인 창(`await confirm(...)` 모양) — `window.confirm` 12곳 교체용 | shared | S | L | 확인 | 완료(`useConfirm`) |
| R5 | 옛 관리 화면 5개 정리: `window.confirm` → 공통 확인 창, 손으로 그린 「상세 정보」 상자(색 값 직접) → `CardFrame`·`ContentPanel`, 2천 줄 파일 나누기 | m-mcm csa: commMenuMng·commRoleMng·commUserMng·commRoleGrpMng·commUserRoleCopy | L | M | 확인 | 일부 완료 — `window.confirm` 9곳 → `useConfirm`, 「메뉴 구조」·「상세 정보」 상자 3개 → 새 `PanelFrame`. 남음: 파일 나누기·T2. m-mdm 동기 확인 3곳은 시험 10개 파일이 `window.confirm` 을 흉내 내고 AI 는 기본 창 다리로 이미 답하므로 보류 |
| R6 | 권한 작업대 원시 단추 20곳 → R3 부품 | m-mcm commPermBench | M | L | 확인 | 완료 — 비교 링크 → `LinkButton`, 칸 접기·변경 되돌리기 → `IconButton`(c9504d302, 접기 단추 색이 주 색 → 흐린 글자색, 사용자 승인). 눈(세 상태 색)·폴더 연필(↗ 표시)은 작업대 고유 모양이라 그대로 |
| R7 | 로그 뷰어·DB 뷰어의 손으로 만든 탭·트리·`<select>`·칸 나누기·아이콘 단추 → `closable-tabs`·`tree`·`Select`·`ContentBody resizable`·R3 | m-analog | L | M | 확인(위치), 미확인(대체 가능성) | 대기 |
| R8 | m-mcm `app/page-layout.css`(973줄)가 shared `page-layout.css` 사본이다. 차이 303줄이 화면 전체에 덧씌워진다. 진짜 차이만 남기고 사본을 없앤다 | m-mcm, shared | M | H | 확인 | 완료(5ffdce2ff) — shared 정본 하나로 합치고 포털은 `@dk-oasis/shared/layout.css` 를 싣는다. 포털이 그리던 모양을 기준으로 합쳐 운영 빌드 전후 캡처 15장이 같다. 바뀐 곳은 마루 데이터 항목 편집 조회 칸 폭 하나(그 화면용 규칙이 사본에 빠져 있었음) |
| R9 | 그리드 머리줄 이름 없음(audit P-S2) 29곳 — 카드 틀·대화 상자 안은 제외하고 나머지에 `title` | m-mdm, m-analog | S | L | 미확인(분류 전) | 일부 완료(6239a3180) — 이름 없는 그리드 6개에 `title`, 탭·카드 제목 아래 10곳은 예외로 적음. 남은 11곳(ruleEdit·ruleSetEdit)은 R2 작업 뒤 |

### T — 화면 튜닝(빠르게 뜨고 덜 다시 그리기)

| ID | 항목 | 대상 | 작업량 | 위험 | 검증 | 상태 |
|---|---|---|---|---|---|---|
| T0 | 기준 수치 재기: 화면 첫 로딩 시간·내려받는 JS 양·뜨는 동안 다시 그린 부품 수(§6) | m-mcm | S | L | — | 완료(옛 관리 화면 5개·포털) |
| T1 | 첫 조회 상한 없음(audit P-R1) 6곳 — 조건 없이 누르면 전체 행을 받는다 | userQueryMng·CodePickerModal·domainMng·domainRegPop·codeMng·dataMng | M | M | 확인 | 완료(오탐 판정) — 6곳 모두 상한이 필요 없다: 사용자 쿼리 정의·마루 코드·마루 데이터는 정의 마스터, 도메인 관리는 트리라 전체 행이 필요, 코드 고르기·비슷한 도메인은 서버가 이미 자른다. audit 예외로 적음(b31985053·99c0c296c). 마루 코드·데이터는 운영 건수 미확인 |
| T2 | 큰 관리 화면의 상세 폼이 화면 맨 위에 상태를 두는지(한 글자마다 화면 전체 다시 그림, 가이드 R12) — T0 측정 뒤 해당 화면만 고침 | R5 화면들, 규칙 화면 | M | M | 확인 | 완료 — 역할그룹 관리 글자당 커밋 11·부품 3,900 → 1·338, 메뉴 관리 51·44,698 → 1·888(`useDetailDraft`). m-mcm·m-mls 다른 화면 20개는 글자당 커밋 1·부품 250~1,130(위젯 관리만 3·1,850) |
| T3 | m-mls 샘플 화면이 1만 줄 가짜 데이터(`m30-mock-data.ts`)를 그대로 묶음에 넣음 | m-mls | S | L | 확인 | 보류(샘플 단계) |

이미 잘 되어 있는 것: 포털 화면은 화면마다 따로 불러온다(`lib/generated/page-registry.ts` 의 `import()`). 금지 라이브러리(`@mantine/*`·`ag-grid-*`) 직접 사용은 0건이다.

## 4. 순서(제안)

1. T0 기준 수치 → R1 보관(oasis-test 는 결정 뒤)
2. R3·R4 새 shared 부품 → R2 바로 교체분
3. R5 옛 관리 화면(한 화면씩) + T2
4. T1 → R6 → R9
5. R7 analog, R8 CSS 사본(결정 뒤)

## 5. 기준 수치(T0)

측정 방법: m-mcm 운영 빌드(`next start -H 127.0.0.1 -p 5190`), ego-browser, 캐시 끔, 화면마다 3번 열어 가운데 값. 화면은 단독 창 경로(`/popup/mcm/…`)로 연다.
「그린 부품 수」 는 React DevTools 자리(`__REACT_DEVTOOLS_GLOBAL_HOOK__`)에 넣은 집계 스크립트가 화면이 뜨고 2.5초 동안 실제로 다시 실행된 함수·클래스 부품 수를 센 값이다(AG Grid 셀 부품 포함). 스크립트: 세션 scratchpad `r3/measure/`.

| 화면 | 첫 API 끝(ms) | JS(KB, 개) | API 호출 | 커밋 | 그린 부품 수 |
|---|---|---|---|---|---|
| 포털 홈 | 415 | 3,686 / 43 | 16 | 207 | 17,272 |
| 메뉴 관리 commMenuMng | 357 | 2,607 / 28 | 11 | 81 | 51,023 |
| 역할 관리 commRoleMng | 260 | 2,672 / 28 | 11 | 56 | 18,204 |
| 사용자 관리 commUserMng | 270 | 2,829 / 29 | 10 | 74 | 37,421 |
| 역할그룹 관리 commRoleGrpMng | 236 | 2,499 / 25 | 9 | 53 | 13,202 |
| 사용자 권한 복사 commUserRoleCopy | 135 | 958 / 16 | 2 | 8 | 242 |

## 6. 기록

| 날짜 | 내용 |
|---|---|
| 2026-12-14 | 점검(읽기 전용) 끝, 이 문서·findings.md 작성 |
| 2026-12-14 | 기준 태그 `refactor-2026-12-base`(=33cbef6bc, 위젯 AI 수정 로컬 dev 머지 뒤). R1 보관, R4 `useConfirm`, T0 기준 수치 |
| 2026-12-14 | R3 `IconButton`·`LinkButton`(580250f8d), R2 일부(c65ba00da), R5 확인 창(3554265c5)·`PanelFrame`(27f17e66a·b73f2b7d4). 5190 운영 빌드로 메뉴·역할그룹 관리 화면과 확인 창 확인. 룰 세트 편집기는 MDM 백엔드가 꺼져 있어 화면 확인 못 함(시험 1,939건 통과) |
| 2026-12-14 | 변경 뒤 수치(after-R5): 관리 화면 5개는 JS 양·호출 수·그린 부품 수가 기준과 같은 범위. 포털은 커밋 161~227 → 55~61, 그린 부품 16,576~21,641 → 11,378~12,705 로 줄었고 원인 미확인(이번 변경은 포털을 건드리지 않음 — 측정 시점의 위젯·알림 상태 차이 가능). 마지막 API 끝 시간은 화면마다 50~80ms, 포털은 약 220~300ms 늘었고 원인 미확인(바꾸지 않은 화면도 늘어 백엔드 상태 차이로 추정) |
| 2026-12-14 | 원래 있던 실패: m-mdm `tests/ui-meta-lock.test.ts` 가 m-mcm `commObjMng`·`commPermBench` 기록 갱신을 요구한다(dev 그대로에서도 실패). shared `ui_docs coverage` 의 `placeRows` 미등재 1건도 dev 그대로 |
| 2026-12-14 | T2: 역할그룹 관리(ca209e526)·메뉴 관리(72509338e) 상세 입력을 폼 안 초안으로. 5190 에서 칸 벗어날 때 반영·저장 확인·행취소·오브젝트 고르기 확인. T1 은 서버 변경 필요로 보류 |
| 2026-12-14 | 링크 단추 → `LinkButton`(2c1f53ee5): 룰·마루 코드·마루 데이터 ID 링크, 로그 뷰어 서비스 목록, 권한 작업대 보고서. MDM 백엔드가 꺼져 있고 로컬 로그가 0건이라 화면에서 링크 모양은 못 봄(CSS 로드·시험 통과만 확인) |
| 2026-12-14 | dev 로 합치고 push(e9b7996eb). 이어서 R6 완료·R8 완료·T1 오탐 판정·R9 일부. 위젯 관리 입력: 목록 패널·미리보기 틀 memo(19525ba30), 한 글자당 주 스레드 23.2ms → 20.6ms(메뉴 관리 1.5ms), 남은 비용은 폼 입력 칸 전체 다시 그리기·GC |
