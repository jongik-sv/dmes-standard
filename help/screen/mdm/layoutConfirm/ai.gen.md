<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=9386c23a30bb638178dfdb7b0e34b4517b8cdda34d9395cd17075d2a0a30a143 -->
# 레이아웃 확정 (mdm:dmb/layoutConfirm)
하는 일: 전문과 전문 헤더의 작성 중 버전을 검사하고 확정합니다
담당자: 이기준(샘플) · MDM 운영팀 · ☎ 2001 · sample@example.com
아닌 때: 마스터 코드 버전 확정 → 버전 확정(codeConfirm) / 룰 버전 확정 → 버전 확정(ruleConfirm) / 룰 세트 버전 확정 → 룰 세트 확정(ruleSetConfirm) / 전문 내용 고치기 → 전문 레이아웃(layoutMng) / 확정 되돌리기 → 전문 레이아웃(layoutMng)
단추: 조회 · 검사 · 확정(확인)
작업 순서: 전문 버전 확정하기 · 헤더 버전 확정하기 · 적용 시각을 바꿔 다시 확정하기
절:
- 한눈에 보기 → layoutConfirm#한눈에-보기
- 화면 구성 → layoutConfirm#화면-구성
- 작업 순서 → layoutConfirm#작업-순서
- 확정 버튼이 켜지는 조건 → layoutConfirm#확정-버튼이-켜지는-조건
- 확정하면 바뀌는 것 → layoutConfirm#확정하면-바뀌는-것
- 헤더를 확정할 때 → layoutConfirm#헤더를-확정할-때
- 권한 → layoutConfirm#권한
- 자주 나는 문제 → layoutConfirm#자주-나는-문제
다음 화면: 전문 레이아웃(layoutMng), 전문 헤더 정의(headerMng)
낱말: 확정 대기 = 작성 중이라 아직 확정하지 않은 상태 / 적용 시작 일시 = 확정한 버전을 쓰기 시작하는 시각 / 동시 전환 = 송신과 수신 양쪽이 같은 시각에 바꿔야 하는 변경
