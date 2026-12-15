<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=9099f4c38db16dd02f02e6eebee281ac392cb9ca60e40556f685f26142dbaed4 -->
# 룰 만들기에서 버전 확정까지 (flow:rule-make)
하는 일: 룰을 등록하고 의사결정표를 고친 뒤 버전을 확정합니다
담당자: 홍길동(샘플) · 정보기술팀 · ☎ 1001 · sample@example.com
화면 순서: 룰(ruleMng) → 룰 화면(ruleEdit) → 버전 확정(ruleConfirm)
아닌 때: 룰 여러 개를 이어 세트로 만들기 → 룰 세트(ruleSetMng) / 마스터 코드를 고치고 확정하기 → 마스터 코드(codeMng)
절:
- 한눈에 보기 → flow:rule-make#한눈에-보기
- 1단계 새 룰 등록하기 → flow:rule-make#1단계-새-룰-등록하기
- 1단계 쓰고 있는 룰의 새 버전 만들기 → flow:rule-make#1단계-쓰고-있는-룰의-새-버전-만들기
- 2단계 열 설정과 의사결정표 수정하기 → flow:rule-make#2단계-열-설정과-의사결정표-수정하기
- 3단계 값으로 시험하기 → flow:rule-make#3단계-값으로-시험하기
- 4단계 버전 확정하기 → flow:rule-make#4단계-버전-확정하기
- 확정한 뒤 되돌리기 → flow:rule-make#확정한-뒤-되돌리기
- 자주 나는 문제 → flow:rule-make#자주-나는-문제
다음 화면: 룰(ruleMng), 룰 세트(ruleSetMng)
낱말: DRAFT = 작성 중인 버전 / 선점 = 내가 고치는 동안 다른 사람이 고치지 못하게 잡아 두는 일 / 적용 시작 일시 = 새 버전이 쓰이기 시작하는 때
