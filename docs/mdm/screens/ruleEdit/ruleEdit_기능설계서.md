---
screenId: ruleEdit
asIsId: 해당 없음 (As-Is 레거시 없음 — 06 설계 문서 기반 신규 화면)
moduleId: mdm
moduleGroup: dme
작성일: 2026-09-24
작성자: Agent
---

# mdm — 룰 화면 기능설계서

> **인용 정본 예외 (DEC-001 선례 준용, TSK-04-02 D14·TSK-04-04 선례)**: As-Is 레거시가 없는 신규 화면이라 5종을 **기능설계서 1종**으로
> 줄인다. 근거는 원천 설계(`docs/mdm/design/basic/06-business-rule.md`)와 `docs/mdm/tasks/TSK-08-02/design.md` 다.
>
> **카드별 절** — 이 화면은 카드 슬롯(`pages/dme/ruleEdit/cards.ts`)으로 넓어진다. TSK-08-02 가 카드 ①②③⑧을 만들었고,
> TSK-08-03(열 설정 표·입력 계약 — 표 카드 아래 섹션)과 TSK-08-04(값 테스트·테스트 결과·테스트 케이스 카드)는
> 이 문서에 **§5.x 카드 절을 더한다**. 기존 절은 고치지 않는다. 카드 ⑦ 배포 대상은 보류다(D11).
>
> **2026-09-28 — 피벗 보기 섹션과 조건 열 `axis` 제거.** 피벗은 결과 열 그룹(`res_grp`/`grp_cond`)이 조건식으로 표현하던
> 것을 표로 한 번 더 펼쳐 놓은 것뿐이었고 엔진은 축을 읽지 않았다. 두 표현 중 그룹만 남긴다. 아래 절에서 이
> 둘을 언급하지 않는다.
>
> **2026-10-01 — 적중 정책은 이 화면(§5.3)에서 고친다(D-133, D-105 (4) 번복).** D-105 로 ① 헤더·② 버전 카드(§5.1·§5.2)는
> 룰 화면(`ruleMng`) 상세로 옮겨 갔고 그쪽이 정본이다(이 문서의 §5.1·§5.2 는 옮기기 전 기록). 적중 정책은 D-105 (4) 때 함께
> `ruleMng` ② 버전으로 갔다가 D-133 으로 되돌아왔다 — 의사결정표의 해석 규칙이라 표와 함께 고치고 [표 저장] 한 번에 저장한다.
> `ruleMng` 은 버전 목록에 보이기만 한다.
>
> **2026-11-04 — 열 설정과 테스트를 팝업으로 옮겼다.** 현업이 한 화면에 내용이 너무 많다고 했다. 본문에는 의사결정표와 활용처만 둔다.
> 화면에 보이는 카드 번호(①~⑧)는 지웠다. 이 문서의 번호는 절을 가리키는 이름으로만 남는다. 구조는 §2 가 정본이다.
>
> **Frontend 개발 연계 값** — mesModule `m-mdm` / moduleGroup `dme` / pageName `ruleEdit` / pageId `ruleEdit` / 포털 pageId
> `mdm:dme/ruleEdit` / tsup entry key `pages/dme/ruleEdit/page`

## 1. 화면 개요

### 1.1 업무/설계 측면

| 항목 | 내용 |
|---|---|
| 화면명 | 룰 화면 |
| 화면 식별자 | `ruleEdit` |
| 모듈 | `mdm` / moduleGroup `dme`(업무기준) |
| 화면 목적 | 룰 하나의 헤더·버전·의사결정표·활용처를 한 화면에서 보고 고친다. 편집은 DRAFT 소유자만 한다(06 「DRAFT 소유권」, 수용 4) |
| 주요 사용자 | 담당자(`MDM_STEWARD`) — 편집은 DRAFT 소유자만 / 표준 관리자 — 조회만 |
| 접근 경로 | 포털 → 마루 MDM > 업무기준 > 룰 화면, 또는 룰 목록(`ruleMng`)의 룰 ID·등록 성공·활용처 링크 |

### 1.2 Frontend 개발 연계 값

| 항목 | 값 | 근거 |
|---|---|---|
| moduleId / moduleGroup | `mdm` / `dme` | design D1 |
| screenId = serviceId = OBJECT_ID | `ruleEdit` | design I23 |
| 주요 API path | UI→BFF `POST /api/mdm/oasis/ruleEdit/{action}`, BFF→BE `POST /oasis/ruleEdit/{action}` | design §6.1 |
| Frontend 파일 | `m-mdm/pages/dme/ruleEdit/page.tsx`, `cards.ts`, `cards/*`, `decision-table/*`, `state/useRuleEdit.ts` | design §2.1-FE·FT |
| action 어휘 | `search`·`view`(READ), `save`·`delete`·`copy`·`lock`·`unlock`·`handover`·`validate`·`execute`(EDIT, `execute` 는 TSK-08-04 값 테스트) | design §6.1, TSK-08-04 design D3 |
| 화면 간 이동 | `@/dme/rule-handoff`(`openRuleEdit`·`takeRuleEditTarget`). 룰 세트 디버깅에서 오면 대상에 `inputs`(읽은 값) — §5.5 값 채우기 | design D9·I28 |

## 2. 화면 영역 정의

| 영역ID | 영역명 | 설명 |
|---|---|---|
| `A-TOP` | 상단 바 | 룰 고르기(ID·룰명 앞부분 20건), 현재 룰 ID·룰명, 버전 고르기, 버전 상태·잠금 배지, 외부 원천이면 "조회 전용" 배지, 알림, MDM001 이면 "다시 불러오기" |
| `C-1` | ① 헤더 | §5.1 |
| `C-2` | ② 버전 | §5.2 |
| `C-3` | ③ 의사결정표 | §5.3 |
| `C-8` | ⑧ 활용처 | §5.4 |

룰을 고르기 전에는 "룰을 고르세요 …" 빈 상태만 보인다. 본문은 16칸 격자에 의사결정표와 활용처를 16칸씩 놓는다(`RULE_EDIT_CARDS`). 나머지는 표 머리 버튼으로 여는 팝업이다.

| 팝업 | 여는 곳 | 내용 |
|---|---|---|
| 열 설정(`rule-section-columns`) | [열 설정](`dt-open-columns`), [열 설정 보기] | §5.3 열 설정. 초안이 있으면 버튼에 "열 설정 · 초안 있음"을 보인다 |
| 테스트(`rule-tests-popup`) | [테스트](`dt-open-tests`), 룰 세트 디버깅 값(`inputs`)이 있는 이동 | 탭 2개. [값 테스트] = §5.5 + §5.6, [테스트 케이스 N] = §5.7 |

- 두 팝업은 크기를 조절하고 옮길 수 있다. 폭은 공용 `Modal` 의 `xl`(1024px)에서 시작한다.
- 팝업을 닫아도 입력은 남는다. 열 설정 초안은 팝업 밖 상태에, 값 테스트 입력과 케이스 체크·상세는 `useKeptState` 에 둔다. 룰이 바뀌면 비운다.
- 테스트의 두 탭은 함께 마운트하고 숨기기만 한다. 케이스 실행이 값 테스트의 대상·입력을 쓰기 때문이다. [값 테스트로 보내기](목록 머리 줄 — 체크한 1건, 상세 — 지금 보는 케이스의 입력, 저장 안 한 고침 포함)와 룰 세트 디버깅 값은 값 테스트 탭으로 옮긴다.
- 값 테스트를 실행하면 결과는 팝업을 닫아도 표에 칠한 채로 남는다.

표 카드의 검사 영역은 오류가 있을 때만 펼쳐 둔다. 접혀 있어도 머리에 개수와 첫 항목(`dt-check-first`)을 보인다.
④ 의 입력 변수는 표(변수·타입·계약·키 보냄·값·설명)로 보인다.
표 카드 아래에는 입력 계약 변경 알림만 둔다(2026-09-29 조건 변수·행별 필수·선택 표를 뺐다. 같은 계약은 ④ 입력 표의 계약 배지가 보인다). DRAFT 의 입력 계약이 RELEASED(base) 버전과 다를 때만 한 줄씩 보인다: 필수 입력이 늘거나 선택이 필수가 되면 경고(`contract-diff-warning`), 필수가 빠지거나 선택이 되면 알림(`contract-diff-info`). 같거나 최초 버전이면 아무것도 그리지 않는다.

## 3. 편집 가능 여부 (서버 판정)

화면은 편집 여부를 스스로 계산하지 않고 `view` 응답의 두 값만 따른다(I7).

| 값 | 규칙(서버) | 화면에서 켜는 것 |
|---|---|---|
| `editable` | 원천 MDM && 선택 버전 DRAFT && 소유자 = 나 | 의사결정표 편집(DECISION 만) |
| `headerEditable` | 원천 MDM && (미적용 버전에 소유자가 있으면 그 소유자 = 나, 없으면 담당자 역할) | 헤더 입력·헤더 저장·폐기 |

카드 안 버튼은 `canDoButton(rbac, "ruleEdit", action)` 도 함께 본다 — 권한이 없으면 숨기지 않고 비활성이다(§6.7.0).

## 4. 상단 바 (A-TOP)

| 필드ID | 화면 표시명 | 입력 방식 | 설명 |
|---|---|---|---|
| T-001 | 룰 | TextBox + [찾기] | `search{keyword}` → 결과 버튼 목록. 누르면 `view{maruRuleId}` |
| T-002 | 버전 | ComboBox | 고르면 `view{maruRuleId, ver}` |
| T-003 | (배지) | 표시 | `VersionStatusBadge`·`DraftLockBadge`("편집 중(나)"·"잠김 · {소유자} 편집 중"·"선점 가능") |

`view` 에 버전을 주지 않으면 서버가 고른다: **미적용(작성 중 DRAFT·결재 중 REQUESTED·APPROVED·`apply_from > now` 인 RELEASED=예정 확정) 가운데 가장 큰 ver → 현재 RELEASED(`apply_from <= now < apply_to`) → 가장 큰 버전**(§6.3.1). 이 미적용 판정은 같은 응답의 `unappliedVersionExists`·룰 목록의 "미적용 버전" 칸과 한 정의다(공통 `RuleVersions.isUnapplied`) — 공통 버전 서비스가 미적용 2개를 막으므로 실제로는 0~1개다.

예정 확정 RELEASED 를 1순위에 두는 이유: **확정 취소(D8)는 `apply_from > now` 인 RELEASED 에서만 가능하다.** 지금 적용 중인 RELEASED 로 먼저 떨어지면 그 버전은 확정 취소를 할 수 없어, 첫 진입에서 ② 버전 카드의 동작이 전부 꺼진 채 뜬다(확정 취소·삭제·해제·넘기기·확정 이동·새 버전). 룰 목록은 이미 그 버전을 "미적용"으로 가리키는데 룰 화면이 다른 버전을 여는 불일치가 있었다 — 회귀 시험 `RuleEditViewTest.예정_확정_버전이_현재_RELEASED_보다_먼저다`.
저장 안 한 변경이 있는 채 룰·버전을 바꾸면 확인을 받는다(§6.9).

## 5. 카드

### 5.1 카드 ① 헤더 (`RuleHeaderCard`)

| 필드ID | DB 컬럼명 | 화면 표시명 | 입력 방식 | 필수 | 설명 |
|---|---|---|---|---|---|
| H-001 | `MARU_RULE_ID` | 룰 ID | 표시 | — | |
| H-002 | `MARU_RULE_NAME` | 룰명 | TextBox | Y | 100자 이하 |
| H-003 | `DESCRIPTION` | 설명 | Textarea | N | |
| H-004 | `USAGE_NOTE` | 활용처 메모 | Textarea | N | |
| H-005 | `SOURCE_KIND`/`SOURCE_SYSTEM` | 원천 | 표시 | — | `MDM` 또는 `EXTERNAL · 시스템` |

| 버튼 | action | 규칙 |
|---|---|---|
| 헤더 저장 | `save{part: HEADER, maruRuleId, maruRuleName, description, usageNote}` | 버전과 무관하게 바로 저장(06:913). 마지막 저장이 이긴다 |
| 폐기 → 폐기 확인 | `delete{maruRuleId, target: RULE}` | INUSE 일 때만 보이고 두 번 눌러야 한다(06:766). 미적용 버전이 있으면 비활성(서버도 거부, I9) |

### 5.2 카드 ② 버전 (`RuleVersionCard`)

표: 버전(누르면 그 버전을 연다)·상태 배지·적용 구간·소유자·base.

| 버튼 | action | 켜지는 조건(화면) | 서버 판정 |
|---|---|---|---|
| 새 버전 | `copy{maruRuleId}` → 새 버전으로 다시 불러온다 | MDM && 미적용 버전 없음 && DEPRECATED 아님 | 직전 RELEASED 복사(I5), 미적용 버전이 있으면 MDM006(수용 5) |
| 확정 이동 | — | `confirmScreenReady`(TSK-08-05 부터 true) && MDM 원천 && 선택 버전 DRAFT. 누르면 버전 확정(`dme/ruleConfirm`)을 그 룰·버전으로 연다 | — |
| 삭제 | `delete{maruRuleId, ver, rowVersion, target: VERSION}` | DRAFT && 소유자 = 나 | 공통 `VersionStateService.deleteDraft`(I6) |
| 선점 | `lock{maruRuleId, ver, rowVersion}` | 소유자 없는 DRAFT 에서만 보인다 | 공통 `DraftOwnershipService.acquire` |
| 해제 | `unlock{…}` | DRAFT && 소유자 = 나 | `release` |
| 넘기기 | `handover{…, newOwnerId}` | DRAFT && 소유자 = 나, 대상 ID 입력 | `handover`(대상 담당자 검사는 포트 — D5) |
| **확정 취소** | `delete{maruRuleId, ver, rowVersion, target: CONFIRM}` | **서버 판정값 `versions[].cancelConfirmable` 만 따른다**(ADR-0002 D8, TSK-02-01 D4-1). `RELEASED && apply_from > now && owner==me && 미적용 1개`. 확인창에 **06 교차 효과**(이 룰을 멤버로 가진 룰 세트와 이 룰의 결과를 쓰는 다른 룰의 확정이 잠시 막히고, 재확정하면 풀림)를 알린다 | 공통 `VersionStateService.cancelConfirm` — `RELEASED` 아니면 MDM002, 이미 적용됐으면 MDM025, 직전 구간 복회 값이 어긋나면 MDM001 |

> 확정 취소 버튼(action `delete`, `target: CONFIRM`)은 04 `codeEdit` 와 **같은 액션·같은 target 문자열**을 쓴다 — 액션
> 어휘 16종이 늘지 않는다(D8-13). `target` 은 `VERSION`(DRAFT 삭제)·`RULE`(폐기)·`CONFIRM`(확정 취소) 3종이다.

미적용 버전이 있으면 "미적용 버전 N 이 있어 새 버전을 만들 수 없습니다(한 번에 하나)" 를 보인다. 모든 쓰기 뒤에는 `view` 를 다시 불러
row_version 을 서버 값으로 맞춘다. 거부가 MDM001 이면 "다른 창에서 바뀌었습니다. 다시 불러오세요" 와 [다시 불러오기] 를 준다.

### 5.3 카드 ③ 의사결정표 (`DecisionTableCard`)

**적중 정책**(DECISION 만, D-133): 표 위 Select(`dt-hit-policy`) — FIRST·UNIQUE·PRIORITY·COLLECT·ANY 와 한 줄 설명. 산출(DERIVE)
룰은 "산출 룰은 열 설정(TSK-08-03)에서 편집한다" 안내와 읽기 전용 표이고 정책 칸이 없다.

| 항목 | 규칙 |
|---|---|
| 고칠 수 있는 때 | 표 편집과 같다 — 서버 `editable`(원천 MDM·선택 버전 DRAFT·소유자 = 나) && DECISION && `save` 권한. 아니면 Select 가 꺼진다 |
| 바꾸면 | 즉시 검사(Worker, I13)가 새 정책으로 다시 돈다(예: UNIQUE 면 겹침이 오류). 정책만 바꿔도 "저장 안 한 변경"(`dt-dirty`)이고, 머리에 `불러온 값 → 새 값 (표 저장 때 함께 저장)`(`dt-hit-policy-changed`)을 보인다. 값 테스트(편집본)도 이 정책으로 돈다 |
| 되돌리기 | 행과 함께 정책도 불러온 값으로 되돌린다 |
| 저장 | 따로 저장하지 않는다 — [표 저장] 이 `hitPolicy` 를 실어 행과 같은 트랜잭션에 저장한다(서버는 같은 값이면 쓰지 않는다) |
| 열 설정과 어긋남 | 정책을 바꿨을 때 저장된 열 설정이 새 정책과 맞지 않으면 열 설정 검사와 같은 문구로 알리고(`dt-hit-policy-conflicts`, [열 설정 보기]) [표 저장] 을 끈다: 집계(LIST 밖)는 COLLECT, 순위는 PRIORITY, 결과 열 그룹은 FIRST·UNIQUE 에서만(`AGG_COLLECT`·`PRIO_PRIORITY`·`GRP_POLICY`). 기본 집계 LIST 는 어긋남이 아니고, 정책이 COLLECT 밖으로 바뀌면 서버가 그 버전의 LIST 를 비운다. 열 설정을 먼저 지금 정책에서 고친 뒤 정책을 바꾼다 |
| 열 설정 섹션 | 열 설정 검사·적용은 **저장된** 정책을 쓴다(표의 저장 안 한 정책은 쓰지 않는다). 열 설정 초안이 있으면 표 저장이 막히므로(불변 13) 둘이 섞여 저장되지 않는다 |

**그리드 열**(3줄 머리 — shared `AgDataGrid` 열 그룹, D8):

맨 윗줄 묶음 머리는 「조건 IF · 모든 조건 셀이 참이면」(초록 `--color-success-soft`)과 「결과 THEN · 결과 변수에 대입」(파랑 `--color-primary-soft-hover`)이다. 결과 변수의 변수·칸 머리는 옅은 파랑(`--color-primary-soft`)으로 칠한다(06 시안 `tr.grp`, 시안의 남색은 단일 동작색 표준에 따라 파랑으로 바꿨다).
결과 열 그룹(`varMeta.resGrp`)이 있으면 결과 쪽 머리는 `결과 → 그룹 → 변수 → 칸` 4줄이다. seq 순으로 같은 그룹이 연달아 나오는 열을 그룹 머리 하나로 묶고(열 순서는 바꾸지 않는다), 그룹 머리는 컬럼 사전 표시명(`varCandidates` COLUMN)·그룹 이름·「열 조건으로 한 열을 고른다」를 보인다(사전에 없으면 이름만, 색 `--c-blue-150`). 각 결과 열의 열 조건(`grpCond`, 없으면 "기본 열")은 변수 머리 툴팁에 붙인다.

| 열 | 머리(위 → 아래) | 칸 | 편집 |
|---|---|---|---|
| 행 | 행 | 행 번호(`seq`, 기본 행은 "기본") + `row N`(새 행은 "새 행"), 드래그 손잡이(NORMAL 만), 누르면 행 선택 | — |
| 조건 2 타입 | 조건 → 변수 → OP·하한·상한 | `c{varId}_op`·`_left`·`_right` | OP 는 `opsFor` 드롭다운, 상한은 구간 op 일 때만 |
| 조건 1 타입 | 조건 → 변수 → OP·값(String 이면 값·목록) | `op`·`left` | IN·NOT IN 값은 콤마·줄바꿈으로 끊는다. 코드 도메인 열의 값 칸은 콤보이고 후보는 그 행의 OP 로 정한다: `=`·`<>` 코드, IN·NOT IN 코드 쉼표 목록, IN 카테고리는 카테고리(N-7) |
| 조건 Equal | 조건 → 변수 → 값 | `left` | 값을 넣으면 `{op:EQ,left}`, 비우면 무관 `{op:NA}`(2026-12-02 무관 체크 칸 없앰. Expression 조건 열도 식을 비우면 무관). 허용 값이 있는 열·BOOLEAN 열은 드롭다운으로 고른다: 맨 위 빈 줄(무관, 글자 없음) + 허용 값(BOOLEAN 은 TRUE·FALSE)(N-6). 코드 도메인 열은 콤보다: 글자를 그대로 적거나 「코드 · 이름」 목록에서 고르고, 칸에는 코드를 적는다. 비우면 무관(「무관」 글자·빈 줄 없음)(N-7) |
| 조건 Expression | 조건 → 변수 → 무관·식 | `na`·`expr` | 읽기 전용(D7 — 식 편집은 08-03·08-04) |
| 결과 Value / Expression | 결과 → 변수 → 값 / 식 | `val` / `expr` | 값만 편집, 식은 읽기 전용. 허용 값이 있는 Value 열·BOOLEAN 열은 드롭다운으로 고른다(무관 없음, N-6). 코드 도메인 Value 열은 콤보(글자 입력 + 「코드 · 이름」 목록, N-7) |
| 행 설명 | 행 설명 | `note` | 편집 |
| 검사 | 검사 | 행별 "오류 n · 경고 m"(서버 결과면 "(서버)") | — |
| 삭제 | 삭제 | ✕ | 편집 가능할 때 |

변수 머리(가운데 줄): 표시명·물리명·값 타입 배지(`Number(2)`·`일자`·`코드`·`String`·`Boolean`·`자유식`·`타입 없음`)·표시 타입
배지(`Equal`·`1 타입`·`2 타입`·결과 `상수`/`식`), 툴팁은 설명·도메인명. 타입은 서버가 해석한 값만 쓴다(I16).

**op 목록**(06:310, 순서 고정): String 9 · Number 11 · 일자 11 · 코드 도메인 String 10(+IN 카테고리) · Boolean 4 · 2 타입은 끝에
구간 넷. 셀 편집 규칙은 design §6.7.4 표를 따른다(I19).

| 버튼 | 동작 |
|---|---|
| 행 추가 | 조건 셀 모두 `-`, 결과 셀 없음, 기본 행 앞(임시 ID 는 음수, 지운 번호를 다시 쓰지 않는다) |
| 기본 행 추가 | 기본 행이 없을 때만 |
| 되돌리기 | 마지막으로 불러온 상태로(적중 정책 포함, D-133) |
| 표 저장 | `save{part: TABLE, maruRuleId, ver, rowVersion, hitPolicy}` + `grids.rows.rows[{rowId, rowKind, cells(JSON 문자열), note?}]`(보이는 순서, seq 는 서버가 정한다 — I10). `hitPolicy` 는 DECISION 만 싣고(비우면 서버가 저장된 값을 쓴다, DERIVE 에 오면 거부), 정책이 바뀌면 서버가 새 정책으로 검사·저장한다(D-133). part COLUMNS·CASE 에 `hitPolicy` 가 오면 거부한다. ~~조건 전부 `-` 인 행(ALL_NA_ROW 오류)이 있어도 저장한다(D3)~~ → TSK-08-04 부터 저장 시 검사 ERROR 가 하나라도 있으면 쓰기 전에 거부한다(§6.1). 거부되면 표 아래 `dt-save-rejected` 와 오류 창이 뜨고 편집은 남는다 |

**강조**: base 버전 대비 새 행(초록)·바뀐 칸(노랑, `ast` 는 견주지 않는다 — I22), 선택 행의 `-` 가 아닌 조건 칸(테두리), 검사
이슈가 걸린 칸(오류 붉게·경고 노랗게). 색은 shared 그리드 셀 상태 클래스만 쓴다.

**검사**: 저장 안 한 변경이 있으면 화면 JS 즉시 검사(evalex `analyzeRule`, I13), 없으면 서버 검사(`view.issues`)를 보인다. 행 이슈는
"오류/경고 [코드] 행 a, b — 메시지", 표 단위(VALUE_GAP·NULL_GAP)는 "표 단위 검사" 줄에 모은다. 표 저장 응답이 오면 저장 전 화면
검사(임시 ID 를 발급 번호로 바꾼 것)와 서버 검사를 견주어 "화면·서버 검사 일치" 또는 "서버 결과가 기준" 을 보인다(수용 7).
화면 분석기가 예외를 내는 칸(값 칸이 없는 셀 등)이 있으면 "화면 검사를 할 수 없는 칸이 있습니다(저장하면 서버가 검사한다)".

**열 설정 팝업**(TSK-08-03, `rule-section-columns`, 2026-11-04 섹션에서 팝업으로 옮김): 표 머리 [열 설정](`dt-open-columns`)으로 연다.
적중 정책을 바꿔 열 설정과 어긋날 때는 표 카드의 [열 설정 보기](`dt-hit-policy-show-columns`)로도 연다. 도구 줄에 조건·결과 열 추가,
「열 설정 초안(저장 안 함)」(`col-dirty`)·「읽기 전용」(`col-readonly`) 배지, 미리보기 입력을 둔다. 바닥 줄은 초안 버리기·열 설정 적용·닫기다.
적용에 성공하면 닫는다. 닫아도 초안은 남고 표 저장은 계속 막는다(불변 13). 표의 열 머리를 누르면 그 줄을 기억해 두었다가 팝업을 열 때
강조한다. 열 머리 클릭과 초안 복원으로는 팝업을 자동으로 열지 않는다. 대신 초안이 있으면 버튼 글자로 알린다.
열 순서(seq)는 표 맨 앞 「순서」 칸(1부터)에 보이고, 편집할 수 있으면 그 칸의 손잡이로 줄을 끌어 바꾼다(2026-12-02, 위·아래 버튼은 없앴다).
조건 열은 늘 결과 열 앞이다 — 조건 줄을 결과 줄 사이에 놓아도 조건 묶음 끝에 머문다.
「열 조건」 칸은 두 가지로 쓴다. 그룹에 든 결과 열에서는 그 열을 고르는 조건이고, Expression 이 아닌 조건 열에서는 그 열 값을 계산하는
식이다(계산식 조건 열, N-8). Expression 조건 열과 그룹 없는 결과 열에서는 칸을 막는다. 표시 타입을 Expression 으로 바꾸면 변수 칸과
열 조건을 함께 비운다.

### 5.4 카드 ⑧ 활용처 (`RuleUsageCard`)

활용처 메모, 이 룰을 담은 룰 세트(ID·이름·상태)와 세트 안 의존 룰(이 룰이 읽는 이름을 만드는 룰)·역의존 룰(이 룰이 만드는 이름을
읽는 룰). 룰 ID 는 룰 화면 링크, 세트는 글자로만 둔다(세트 화면 TSK-08-06 이 없다).

### 5.5 카드 ④ 값 테스트 (`ValueTestCard`, TSK-08-04)

근거: `docs/mdm/tasks/TSK-08-04/design.md` §6.5·§6.7, 06 「값 테스트」. 액션 `execute`(EDIT 권한, 원장에 쓰지 않는다 — 수용 3).

| 요소 | 내용 |
|---|---|
| 대상(`vt-target`) | 편집할 수 있고 고른 버전이 DRAFT 면 첫 항목 `편집본 · 버전 N 저장 전`(기본값, 값 `BODY`), 그 뒤 `버전 N · 상태`(값 `V:N`) 전부 |
| 모드 설명(`vt-mode`) | "본문 정의"(표 카드의 저장 안 한 행·적중 정책으로 돌린다, 변수는 그 DRAFT 의 저장된 열) / "저장된 버전"(서버가 원장에서 읽어 판정). 열 설정 초안이 dirty 면 "열 설정 초안은 반영하지 않습니다"(`vt-col-draft`) |
| 입력 표(`AgDataGrid`, 행 키 = 변수명) | 입력 계약(`always` ∪ 행별 필수·선택)의 이름마다 한 행: 변수(라벨·물리명, `vt-field-<NAME>`)·타입 배지·계약 배지("조건·키 필수"/"N행 필수"/"N행 선택")·**키 보냄** 확인란(`vt-key-<NAME>`, 기본 켬)·값 칸(`col-id=value`, 누르면 편집·Enter 로 확정, 비었으면 "NULL", 키 보냄 끔이면 "(키 없음)" 으로 보이고 편집 불가)·설명·도메인. 키 보냄 끔 = 레코드에 키 없음(MISSING_KEY), 빈 칸 = 키 있고 값 null(필수면 REQUIRED_NULL) |
| 룰 세트 디버깅 값 채우기(`vt-prefilled`) | 룰 세트 편집 디버그 모드의 룰 링크로 넘어오면(handoff 대상 `inputs`·`from: "ruleSetDebug"`, 새 탭·이미 열린 탭 모두) 그 룰 노드의 값(커서 앞에서 실행된 노드는 읽은 값 `reads`, 커서 노드는 커서 시점 변수 값)으로 입력 칸을 채우고 "룰 세트 디버깅 값으로 채웠습니다." 한 줄을 보인다. 규칙: 읽은 값에 있는 이름(대소문자 무시)은 값을 넣고 키 보냄 켬, 없는 칸은 빈 칸(NULL)·키 보냄 켬, 입력 줄에 없는 이름은 버린다. 값 변환은 케이스 불러오기와 같다(NULL → 빈 칸, 목록 → JSON). 열린 버전이 실행한 버전과 달라도 이름으로 채운다. 한 이동에서 한 이름은 한 번만 채우므로 고친 값은 덮지 않고, 식 파싱이 늦어 나중에 생긴 칸만 더 채운다. 탭을 다시 열면 지난 값을 채우지 않는다. 다른 룰로 바꾸기·케이스 불러오기·값 없는 이동이면 알림을 감춘다(값 없는 이동은 칸을 그대로 둔다) |
| 실행 (`vt-run`) | `execute{maruRuleId, target, ver, hitPolicy?, inputJson}` + BODY 면 `grids.rows`. 서버 오류(요청 상한 등 MDM021)는 카드 안 `vt-error` 에 보인다 |
| 케이스로 저장 | 이름(`vt-case-name`)이 있어야 켜진다. 같은 대상·같은 입력으로 방금 돌린 결과가 있으면 그 결과를 기대값으로 싣는다(`save` part `CASE`) |

도메인 표준 식·예시 값은 보이지 않는다(view 에 표준 식이 없고 컬럼 사전에 예시 칼럼이 없다 — TSK-08-04 build-log B7·B8 보고).

### 5.6 카드 ⑤ 테스트 결과 (`TestResultCard`, TSK-08-04)

결과 없음이면 `vt-result-empty`. 결과가 오면 대상·"판정함/판정 오류"·평가 시각(`vt-result-target`), 판정 오류(단계·코드·메시지,
`vt-result-errors`), 결과 변수 표(`vt-result-values`, 결과 열 그룹이면 "그룹 열 N개 가운데 라벨 물리명"), 적중 행("{seq}행 (row_id id)",
기본 행이면 "어느 행도 참이 아니어서 기본 행"), 경고·깨진 셀·뺀 행. 결과가 표 카드에 보이는 정의(BODY 또는 같은 버전·같은 row_version·
저장 안 한 변경 없음)면 표 카드에 칠하고 "적중 행은 위 의사결정표에 칠했다"(`vt-result-on-table`), 아니면 그 버전의 읽기 전용 표
(`vt-result-table`)를 따로 칠한다 — 적중 행 초록(`ag-row-test-hit`), 첫 거짓 칸 붉음(`cell-test-false`), 그룹 고른 열 강조·나머지 흐림.
BODY 결과 뒤 표가 바뀌면 칠한 것을 지우고 "표가 바뀌어 값 테스트 결과를 지웠습니다. 다시 실행하세요."(`dt-test-stale`).

### 5.7 카드 ⑥ 테스트 케이스 (`TestCaseCard`, TSK-08-04)

`TB_MDM_RULE_TEST_CASE · 버전과 무관`. 왼쪽 목록과 오른쪽 상세로 나누고 경계를 끌어 폭을 바꾼다(`mdm.dme.ruleEdit.testCases`).
목록의 열은 `체크 · 번호 · 이름 · 결과(대상)` 이고, 없으면 "테스트 케이스가 없습니다"(`tc-empty`).

행을 누르면 오른쪽 상세(`tc-detail`, `TestCaseDetail`)에서 그 케이스를 바로 보고 고친다(2026-11-04 — 표 칸의 JSON 은 잘려 값을 알기 어렵고, 수정 팝업을 따로 여는 일과 폼이 차지하는 높이가 부담이라는 요청). 수정 팝업과 [수정] 버튼은 없앴다. 고르기 전에는 안내 문구(`tc-detail-empty`)를 보인다. 저장 권한이 없으면 값은 보이되 고칠 수 없다.

행을 눌러도 체크는 바뀌지 않는다. 버튼 대상은 체크 칸으로 고른다. 저장 안 한 변경이 있으면 다른 행으로 옮기기 전에 확인을 받는다. 고치던 내용은 팝업을 닫았다 열어도 남고, 저장해 row_version 이 바뀌면 새로 읽는다.

머리 "모두 실행"은 ④ 의 대상·입력으로 `execute{runCases: true}` 를 부르고(⑤ 는 요청에 실린 ④ 입력의 판정 대신 케이스 실행 요약 `vt-result-cases` 만 보이고 표에 칠하지 않는다) 결과 배지(`tc-badge-<caseId>`)
"통과"/"실패 · 불일치 키"/"실행만"(기대값 없음)을 보인다. 기대 JSON 은 결과 변수 이름 → 값과 `hit`(적중 행 하나면 row_id 숫자,
여럿이면 배열, 기본 행이면 기본 행 row_id). 동작: "값 테스트로 보내기"(④ 입력 칸 채움, 키가 없는 변수는 키 보냄 끔. 상세에도 같은 버튼이 있어 체크 없이 지금 보는 케이스를 보낸다), "기대값 갱신"(모두 실행
결과로, 담당자), "삭제"(한 번 더 눌러 "삭제 확인", 담당자). 쓰기는 `save` part `CASE`(`caseId`·`rowVersion` 조건, 삭제는 `caseDeleted`)이고
DRAFT·소유와 무관하게 담당자면 된다.

**상세**: 이름·설명 한 줄 아래 [표 | JSON] 탭(`tc-edit-tab-form`·`tc-edit-tab-json`). 표 탭으로 연다(저장된 JSON 이
객체가 아니면 JSON 탭으로 열고 사유를 보인다). 아래에 [테스트 실행]·[되돌리기](`tc-edit-revert`)·[저장](`tc-edit-save`)을 둔다. 저장은 바뀐 것이 있을 때만 켜지고, 저장해도 상세는 그대로 열려 있다.
- 입력값 그리드(`tc-form-input`): ④ 입력 줄(계약 이름 순서)마다 변수·타입·계약·값·키 보냄. 값 칸을 눌러 고치고 Enter 로 확정한다. 키 보냄 끔 = 키 없음, 빈 칸 = null, 값은 문자열.
  계약에 없는 저장 키는 "계약에 없음" 줄로 남기고 [빼기]로만 지운다.
- 기대값 그리드(`tc-form-expected`): "기대값 없이 실행만"(켜면 기대 JSON 빈 값), 결과 변수마다 타입·값·비교, 그리드 아래 한 줄에 적중 행(`tc-form-hit`,
  표 행을 골라 row_id 로 — 없음 null·하나 숫자·여럿 배열, 표시 순서로 정렬). 서버는 기대 JSON 에 있는 키만 견주므로 비교 끔 = 키 없음.
  숫자 결과 변수는 적은 글자 그대로 JSON 숫자로 싣는다. 결과 열 그룹(`varMeta.resGrp`)은 엔진 결과 이름대로 그룹 이름 한 줄
  (행 키 = 그룹 이름)이고 그룹에 든 열은 줄을 만들지 않는다.
- [값 테스트 입력으로 바꾸기]는 ④ 의 지금 입력으로 입력 줄을 바꾼다. ④ 칸이 모두 비었으면(모든 키 null) 꺼 두어 케이스 값을 NULL 로 덮지 않는다.
- JSON 탭은 복사한 JSON 을 붙여 넣을 때 쓴다. 탭을 바꿀 때 서로 변환하고, 못 읽는 JSON 이면 탭을 바꾸지 않는다. 표에서 고치지 않은 쪽은
  원래 JSON 글자(키 순서·숫자 표기)를 그대로 저장한다. 표 탭 아래 "저장될 JSON 보기"(`tc-edit-preview`)는 접어 두고, 펼치면 보인다.
- [테스트 실행](`tc-edit-run`)은 저장하지 않은 지금 입력·기대로 ④ 가 고른 대상을 판정한다: `execute{…, inputJson, judgeInput: true,
  expectedJson}` → 응답 `draftCase`(케이스 결과와 같은 모양, 비교는 서버 `RuleCaseJudge.judged` — 저장된 케이스와 같은 기준, I24).
  결과는 상세 안(`tc-edit-run-result`: 배지·다른 값·결과·적중 행·판정 오류)에만 보이고 ⑥ 배지·표 칠은 바꾸지 않는다. 이름이 비어도
  실행한다(JSON 검사만). 칸을 고치거나 탭을 바꾸면 결과를 지운다. ④ 대상이 없으면 끈다.

## 6. 입력값 검증 규칙

| 규칙ID | 대상 | 검증 | 판정 |
|---|---|---|---|
| V-001 | 헤더 룰명 | 필수, 100자 이하 | 서버(화면은 빈 값이면 저장 버튼을 막는다) |
| V-002 | 표 셀 | 셀 JSON 모양(키 일곱, 문자열 값, 그 버전의 var_id) | 서버 `RuleCellsCodec.validateShape`(I17) |
| V-003 | 표 행 | 기본 행은 DECISION 에 하나까지, 기존 row_id 는 그 DRAFT 에 있던 것만 | 서버(I10) |
| V-004 | 겹침·빈틈·도달 불가 | 이슈로 알린다. TSK-08-04 부터 ALL_NA_ROW 와 UNIQUE 표의 OVERLAP 은 저장을 거부하고 나머지는 경고다(§6.1) | 화면(즉시)·서버(저장 응답) 동치(수용 7 — 분석기 코드만 견준다) |

값 테스트·저장 시 검사 20여 종은 TSK-08-04 가 이 절에 더한다.

### 6.1 저장 시 검사 (TSK-08-04)

근거: `docs/mdm/tasks/TSK-08-04/design.md` §6.1(검사 × 적용 지점 정본)·§6.3·§6.4, 06 「저장 시 검사」. 공용 검사기
`common/rule/check/RuleSaveValidator` 를 표 저장(TABLE)·열 적용(COLUMNS)·값 테스트 본문(TEST_BODY)이 함께 부른다. 거부는 **쓰기 전**이다 —
ERROR 가 하나라도 있으면 저장이 롤백되고 행·적중 정책·row_version·행 카운터가 그대로다. 거부 메시지는
`룰 저장 거부: <코드> <메시지>; …`(MDM021), 경고는 저장 응답 issues 에 분석 이슈 뒤로 붙어 표 카드 "서버 저장 검사"(`dt-server-checks`)에 보인다.

| 검사 | TABLE | COLUMNS | 값 테스트 BODY |
|---|---|---|---|
| 타입·op 허용·범위 자리·경계 순서(한쪽 빈 구간은 1 타입 op 로 바꿔 저장)·목록(정렬·중복 제거)·`=` 패턴·CONTAINS·INSTR | 거부 | — | 셀 오류(그 행을 판정에서 뺀다) |
| Expression(서버 재파싱·AST 덮어쓰기·참조 변수·같은 변수 대소 비교 2회) | 거부 | 거부(08-03 파싱) | 셀 오류 |
| 생성해 보기(셀 텍스트 생성·컴파일) | 거부 | — | 셀 오류 |
| 미완성(NORMAL 행 조건 키 없음·결과 셀 없음) | 거부 | — | NA 로 판정 + 경고 |
| 도달 불가(ALL_NA_ROW 거부·UNREACHABLE 경고)·겹침(UNIQUE 만 거부)·빈틈(경고) | 거부/경고 | — | — |
| 룰 세트 순서(순서·순환 거부, 같은 결과 변수 중복 경고) | 거부/경고 | 거부/경고 | — |
| MDM 참조(`MASTER`·`MASTER_AT` 대상·카테고리·attr 라벨) | 거부 | 거부 | — |
| 코드 참조(값 없음 경고, `CODE_IN` 카테고리 없음 거부)·도메인 범위·필수 컬럼 IS NULL | 경고(카테고리 없음만 거부) | — | — |
| 허용 값(`ALLOW_LIST_VALUE`, N-6) — 조건 `=`·대소·구간 경계·IN·NOT IN 목록 값, 결과 `val` 이 열의 허용 값 밖이면 오류. NUMBER 는 값으로 견준다(1.0 = 1) | 거부 | 목록 자체 검사만(아래) | — |
| 입력 계약 변경·Expression 결과 타입(저장된 케이스로) | 경고 | 경고 | — |
| 요청 크기 상한(행 수·셀 길이·입력 JSON 길이·키 수·케이스 수) | 거부 | — | 거부 |

EXTERNAL 룰은 저장 자체가 막히므로 검사를 돌리지 않는다. 상한 값은 `RuleLimits` 한 곳에 있다(design D6).

## 7. 상태 정의 및 상태별 제어

| 버전 상태 | 표 편집 | 새 버전 | 삭제·해제·넘기기 | 선점 | 확정 취소 |
|---|---|---|---|---|---|
| DRAFT(소유자 = 나) | O | X(미적용) | O | — | — |
| DRAFT(다른 소유자) | X | X | X | — (버튼 없음) | — |
| DRAFT(소유자 없음) | X | X | X | O | — |
| REQUESTED·APPROVED | X | X | X | — | — |
| **예정 확정 RELEASED**(`apply_from > now`, 소유자 = 나, 미적용 1개) | X | X | — | — (버튼 없음) | **O** |
| **예정 확정 RELEASED**(소유자 ≠ 나) | X | X | — | — (버튼 없음) | X |
| 현재 RELEASED(미적용 없음) | X | O | — | — | X |
| 이미 적용된 RELEASED(`apply_from <= now`) | X | O | — | — (버튼 없음) | X |

예정 확정 RELEASED 행은 확정 취소(D8)의 유일한 근거다 — 서버 `RuleVersions.isUnapplied` 와 `cancelConfirmable` 판정(`RELEASED && apply_from > now && owner==me && 미적용 1개`)이 같으므로 §4 의 기본 버전 선택이 이 버전을 1순위로 고른다. D8 도입 이전 이 표에는 확정 취소 열이 없어 "REQUESTED·APPROVED·적용 전 RELEASED" 를 한 행으로 묶고 전부 X 로 적어 놓았다.

룰 상태 DEPRECATED 면 새 버전을 거부한다. EXTERNAL 룰은 모든 쓰기를 거부하고 "조회 전용" 배지를 단다.

## 8. 권한 정의

| 기능 | SYSADMIN | MDM_STEWARD | MDM_STD_ADMIN | 비고 |
|---|---|---|---|---|
| 조회(`search`·`view`) | O | O | O | 비소유자도 된다(수용 4) |
| 헤더·표 저장(`save`) | O | O(서버: D6·소유자) | X | |
| 새 버전(`copy`) | O | O | X | 서버 담당자 역할 검사 |
| 삭제·선점·해제·넘기기 | O | O(서버: 소유자) | X | 선점은 공통 서비스가 담당자 역할을 본다 |
| 값 테스트(`execute`) | O | O | X | 비소유 담당자·DRAFT 아닌 버전도 된다. 원장에 쓰지 않는다(TSK-08-04) |
| 테스트 케이스 저장·삭제(`save` part `CASE`) | O | O(서버: 담당자 MDM013) | X | 버전·DRAFT 소유와 무관(TSK-08-04) |

## 9. 연동 화면 / 팝업

| 대상 | 방식 |
|---|---|
| 룰 목록(`ruleMng`) → 이 화면 | `openRuleEdit` — sessionStorage 대상 + `mdm-rule-edit-target` 이벤트 + `portal-open-tab`(`mdm:dme/ruleEdit`). 이 화면은 마운트할 때 대상을 한 번 읽고 지우며, 열린 뒤에는 이벤트를 듣는다 |
| 활용처의 룰 링크 → 이 화면(다른 룰) | 같은 방식 |
| 이 화면 → 확정 화면(`ruleConfirm`, TSK-08-05) | 카드 ② `확정 이동` — `openMdmPage("dme/ruleConfirm", {maruRuleId, ver: String(선택 버전)})`(`mdm:dme/ruleConfirm` 탭). 활성 = `confirmScreenReady` && MDM 원천 && 선택 버전 DRAFT(08-05 I40). 소유자 판정은 확정 화면·서버가 한다 |

## 10. 기타 열거형 (LoV)

| 열거형 | 코드값 | 표시 |
|---|---|---|
| op 코드 | `NA`·`EQ`·`NE`·`LT`·`LE`·`GT`·`GE`·`IN`·`NOT_IN`·`CODE_IN`·`CONTAINS`·`INSTR`·`IS_NULL`·`NOT_NULL`·구간 넷 | `-`·`=`·`<>`·`<`·`<=`·`>`·`>=`·`IN`·`NOT IN`·`IN 카테고리`·`CONTAINS`·`INSTR`·`IS NULL`·`IS NOT NULL`·(구간은 코드 그대로, I18) |
| `HIT_POLICY` | FIRST·UNIQUE·PRIORITY·COLLECT·ANY | 좌동 |
| `DISP_TYPE`(06 표기) | `Equal`·`1`·`2`·`Expression`·`Value` | Equal·1 타입·2 타입·식·상수 |

## 11. 특이사항 / 설계 결정

| ID | 항목 | 근거 |
|---|---|---|
| N-1 | 식(Expression) 칸은 읽기 전용이고 저장에 받은 그대로 되돌려 보낸다 | design D7 |
| N-2 | 겹침·ALL_NA_ROW 오류가 있어도 표를 저장한다(거부 정책은 TSK-08-04) | design D3 |
| N-3 | 의사결정표 그리드는 열 구조·편집 여부·버전이 바뀌면 새로 마운트한다(열 정의가 바뀌면 ag-grid 머리 그룹 셀이 null 그룹을 읽어 죽는다 — e2e 실측) | design Build 이탈 B9 |
| N-4 | 카드 ⑦ 배포 대상은 그리지 않는다 | design D11 |
| N-5 | 적중 정책은 이 화면 ③ 에서 고르고 표 저장과 함께 저장한다. `ruleMng save target VERSION` 은 없앴다 | decisions.md D-133(D-105 (4) 번복) |
| N-6 | **허용 값**(2026-12-02, `TB_MDM_RULE_VAR.ALLOW_LIST` JSON 배열, mdm V13). 열 설정 「도메인」 오른쪽 칸에 쉼표로 적는다(예 `냉연, 도금, 칼라`). 조건 열과 결과 Value 열에 둔다. 도메인과 둘 중 하나만 둔다 — 도메인·Expression·BOOLEAN 열은 칸을 막고 서버도 거부한다. NUMBER 열은 숫자만, 그 밖은 `%`·`_` 를 쓸 수 없다(`=` 칸의 패턴 글자). 값이 겹치면 거부한다. 표 칸은 드롭다운으로 고르고, 표 저장은 목록 밖 값을 거부한다(`AllowListCheck`). 룰 실행 때 들어오는 입력 값은 검사하지 않는다. 목록을 바꿔 기존 칸이 밖으로 나가면 열 설정은 저장되고 「허용 값 밖의 칸이 n개 행에 있습니다」 경고를 보인다 — 표에서 고쳐야 표를 저장할 수 있다. 값 타입 고르기에서 DATE 를 뺐다(이미 DATE 인 열은 그대로 보인다) | decisions.md D-158 |
| N-7 | **코드 칸 콤보**(2026-12-02). 코드 도메인 변수(`maruCodeId` 있음)의 조건 Equal 값 칸(`left`)·결과 Value 칸(`val`)·1 타입 조건 값 칸(`left`)은 shared 그리드 콤보 편집기(`cellEditor: "combo"`)다. 글자를 그대로 적어도 되고, 「코드 · 이름」 목록에서 고르면 코드를 적는다(칸에는 코드가 보인다). 글자를 치면 코드·이름에 그 글자가 든 줄만 남는다. ↑·↓·Enter 로 고르고 Escape 는 취소한다. 1 타입 칸의 후보는 칸을 열 때 그 행의 OP 로 정한다: `=`·`<>` 는 코드 하나, IN·NOT IN 은 쉼표 목록(마지막 쉼표 뒤 글자로 거르고, 고르면 마지막 조각을 바꾸고 이어 고른다. 이미 적은 코드는 목록에서 뺀다. Enter·칸 떠남은 글자 전체를 저장), IN 카테고리는 그 마루 코드의 카테고리(「ID · 이름」), 그 밖의 OP(CONTAINS·INSTR 등)는 후보 없이 글자 입력이다. 2 타입(구간) 칸은 글자 입력이다. 조건 칸을 비우면 무관이다(「무관」 글자·빈 줄 없음). 목록은 view `codeOptions`(var_id → 코드·이름)·`codeCates`(var_id → 카테고리 ID·이름)이고, 서버가 저장 검사(코드 참조 `CodeReferenceCheck`)와 같은 해석기·카테고리·카테고리 목록(`RuleCodeDomains`)으로 view 시각에 푼다. 허용 값·BOOLEAN 열은 콤보가 아니라 드롭다운(N-6)이다. 목록 밖 값은 조건 칸이면 저장 때 기존대로 경고(`CODE_VALUE_MISSING`)만 하고(IN 카테고리 밖 카테고리는 `CODE_CATE_MISSING` 오류), 결과 칸은 코드 참조 검사 대상이 아니다 | decisions.md D-160 |
| N-8 | **계산식 조건 열**(2026-12-02, D-098 「식 변수 금지」를 고친 결정). Expression 이 아닌 조건 열(Equal·1·2)의 열 조건에 그 열 값을 계산하는 식을 적는다(예 변수 `THK_GRP`, 값 타입 STRING, 열 조건 `IF(COIL_THK >= 1, "THICK", "THIN")`). 저장 칸은 결과 열 그룹 조건과 같은 `GRP_COND`·`GRP_COND_AST` 다. 변수명·값 타입(도메인 또는 기본 타입)이 필수이고, 선언한 타입이 그 열의 타입이다. 조건 열에는 그룹을 둘 수 없다. 식은 위쪽 계산식 열·이 룰의 조건 변수·컬럼 사전·앞 룰 결과만 읽는다. 자기 자신·뒤 계산식 열·이 룰의 결과 변수·모르는 이름은 거부한다. 이름은 컬럼 사전·앞 룰 결과·다른 열 이름과 겹칠 수 없다(대소문자 무시). 엔진은 행을 고르기 전에 열 순서대로 한 번 계산하고, 읽는 입력이 없거나 NULL 이면 값은 NULL 이다(오류 아님). 계산식 열 이름은 입력 계약·룰 세트 입출력에 들지 않고 식이 읽는 이름이 든다. 경계값 생성은 계산식 열 칸이 든 행을 건너뛴다. 함수 `IN(v, a, b, ...)` 를 더했다 | decisions.md D-161 |
