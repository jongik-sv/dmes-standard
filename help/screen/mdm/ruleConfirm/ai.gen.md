<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=b42071688bc4f0586aa7d38876b85c339621edafd8c63af2171ffe88b86fff15 -->
# 버전 확정 (mdm:dme/ruleConfirm)
하는 일: 룰의 작성 중 버전을 검사하고 적용 시작 일시를 정해 확정합니다
담당자: 이기준(샘플) · MDM 운영팀 · ☎ 2001 · sample@example.com
아닌 때: 마스터 코드의 버전 확정하기 → 버전 확정(codeConfirm) / 룰 세트의 버전 확정하기 → 룰 세트 확정(ruleSetConfirm) / 전문 레이아웃 확정하기 → 레이아웃 확정(layoutConfirm) / 확정한 룰 버전을 취소하기, 새 버전 만들기 → 룰(ruleMng)
목록·입력: 버전 확정
단추: 조회 · 검사 · 확정 · 취소 · 확인(확인)
작업 순서: 룰 버전 확정하기 · 검사에서 거부가 나왔을 때 고치고 다시 확정하기 · 미래 일시로 확정한 뒤 되돌리기
절:
- 한눈에 보기 → ruleConfirm#한눈에-보기
- 화면 구성 → ruleConfirm#화면-구성
- 작업 순서 → ruleConfirm#작업-순서
- 확정 조건과 바뀌는 것 → ruleConfirm#확정-조건과-바뀌는-것
- 검사 결과 읽기 → ruleConfirm#검사-결과-읽기
- 미래 일시로 확정할 때 → ruleConfirm#미래-일시로-확정할-때
- 확정 버튼이 눌리지 않을 때 → ruleConfirm#확정-버튼이-눌리지-않을-때
- 자주 나는 문제 → ruleConfirm#자주-나는-문제
다음 화면: 룰(ruleMng), 룰 화면(ruleEdit), 룰 세트 확정(ruleSetConfirm)
낱말: DRAFT = 작성 중인 버전 / RELEASED = 확정한 버전 / 직전 RELEASED = 바로 앞의 확정 버전 / 입력 계약 = 룰을 부를 때 보내야 하는 입력 값의 약속 / 적용 순서 = 적용 시작 일시가 직전 확정 버전보다 뒤인지 보는 검사
