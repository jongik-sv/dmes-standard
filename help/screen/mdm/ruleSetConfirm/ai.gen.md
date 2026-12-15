<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=b62adad435c8b8ef631a04c79425083ad34e576629a9a3d4a343a59e8ad7ffd4 -->
# 룰 세트 확정 (mdm:dme/ruleSetConfirm)
하는 일: 룰 세트의 작성 중 버전을 검사하고 적용 시작 일시를 지정해 확정합니다
담당자: 이기준(샘플) · MDM 운영팀 · ☎ 2001 · sample@example.com
아닌 때: 룰 하나의 버전 확정하기 → 버전 확정(ruleConfirm) / 마스터 코드의 버전 확정하기 → 버전 확정(codeConfirm) / 확정한 세트 버전을 취소하기, 흐름 고치기 → 룰 세트 편집(ruleSetEdit)
단추: 조회 · 검사 · 확정
작업 순서: 룰 세트 버전 확정하기 · 참조 룰이 확정되지 않아 거부되었을 때 · 미래 일시로 확정한 뒤 되돌리기
절:
- 한눈에 보기 → ruleSetConfirm#한눈에-보기
- 화면 구성 → ruleSetConfirm#화면-구성
- 작업 순서 → ruleSetConfirm#작업-순서
- 세트 확정 조건과 바뀌는 것 → ruleSetConfirm#세트-확정-조건과-바뀌는-것
- 검사 결과 읽기 → ruleSetConfirm#검사-결과-읽기
- 미래 일시로 확정할 때 → ruleSetConfirm#미래-일시로-확정할-때
- 확정 버튼이 눌리지 않을 때 → ruleSetConfirm#확정-버튼이-눌리지-않을-때
- 자주 나는 문제 → ruleSetConfirm#자주-나는-문제
다음 화면: 룰 세트 편집(ruleSetEdit), 룰 세트(ruleSetMng), 버전 확정(ruleConfirm)
낱말: DRAFT = 작성 중인 버전 / RELEASED = 확정한 버전 / 흐름 구조 = 노드와 선이 바르게 이어졌는지 보는 검사 / 참조 룰 = 세트의 흐름에 놓인 룰
