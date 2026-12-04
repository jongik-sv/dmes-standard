<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=3409b28ad4c6a55460e4558246d4344e99a23f1cb33f4f779e99b6723c05273b -->
# 전문 레이아웃 (mdm:dmb/layoutMng)
하는 일: 전문의 헤더 구성과 본문 항목, 송수신 시스템을 정하고 검사합니다
아닌 때: 헤더 안 항목의 구성과 길이 바꾸기 → 전문 헤더 정의(headerMng) / 전문 버전 확정 → 레이아웃 확정(layoutConfirm) / 항목이 쓰는 도메인의 타입과 길이 바꾸기 → 도메인 관리(domainMng)
절:
- 이 화면에서 하는 일 → layoutMng#이-화면에서-하는-일
다음 화면: 전문 헤더 정의(headerMng), 레이아웃 확정(layoutConfirm)
낱말: 전문 = 시스템끼리 주고받는 메시지 / 본문 = 헤더 뒤에 오는 업무 항목 / 시각 T = 총 길이와 샘플을 계산하는 기준 시각 / 상수 = 전문마다 정해 놓는 고정 값
