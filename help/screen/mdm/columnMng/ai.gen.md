<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=896312feb64383e6df7fdd81cfbc5de2943f08d64b602ee6c10055d9160c5534 -->
# 컬럼 사전 (mdm:dma/columnMng)
하는 일: 컬럼의 논리명, 표준 물리명, 도메인과 시스템별 실제 이름을 관리합니다
아닌 때: 단어 하나와 그 영문 약어 등록 → 용어 관리(termMng) / 값의 타입, 길이, 검증식 정하기 → 도메인 관리(domainMng) / 표와 관계를 그림으로 설계 → ERD 설계(erdEdit)
목록·입력: 컬럼 목록 · 시스템별 실제 필드명
단추: 조회 · 신규 · 저장(확인) · 분해 · 열기(확인) · 상세에 적용 · *** 용어 등록(확인)
작업 순서: 새 컬럼 만들기 · 분해 중 용어 등록하기 · 도메인 바꾸기 · 시스템 필드명 붙이기
절:
- 한눈에 보기 → columnMng#한눈에-보기
- 화면 구성 → columnMng#화면-구성
- 작업 순서 → columnMng#작업-순서
- 새 컬럼 저장하기 → columnMng#새-컬럼-저장하기
- 컬럼 고치기 → columnMng#컬럼-고치기
- 마루 코드 컬럼 → columnMng#마루-코드-컬럼
- 시스템별 실제 필드명 → columnMng#시스템별-실제-필드명
- 권한 → columnMng#권한
- 자주 나는 문제 → columnMng#자주-나는-문제
다음 화면: 용어 관리(termMng), 도메인 관리(domainMng), ERD 설계(erdEdit)
낱말: 논리명 = 컬럼의 한글 이름 / 표준 물리명 = 용어의 영문 약어를 이은 컬럼 이름 / 실제 필드명 = 시스템마다 쓰는 컬럼 이름
