<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=96b39fdb248ccc96560ba7af6f9bf3cde3a59a143df171953568634b22e15615 -->
# PO기준 입고(샘플) (mls:lsi/subMatPoWhs)
하는 일: 반입한 배차의 부재료에 PO를 붙여 입고 처리하는 샘플 화면입니다
담당자: 박물류(샘플) · 물류운영팀 · ☎ 3001 · sample@example.com
아닌 때: 포장ID별 하차위치 정하기 → 상하차실적처리(샘플)(subMatLoadRslt) / 입고한 부재료의 수입검사 결과 보기 → 수입검사대상 조회(샘플)(subMatInspTargetInq) / 지금 남은 재고 보기 → 재고현황(그룹별) 조회(샘플)(subMatStockGrpInq)
목록·입력: 계량정보조회 · PO정보조회 · 배차 선택
단추: 조회 · 배차 선택(확인) · 저장(확인) · 행 복사(확인) · 복사본 삭제(확인) · 닫기 · 선택(확인)
작업 순서: 1. 배차 불러오기 · 2. 줄마다 PO 붙이기 · 3. 입고 값 확인 · 4. 저장
절:
- 한눈에 보기 → subMatPoWhs#한눈에-보기
- 화면 구성 → subMatPoWhs#화면-구성
- 작업 순서 → subMatPoWhs#작업-순서
- 배차 불러오기 → subMatPoWhs#배차-불러오기
- PO 붙이고 입고하기 → subMatPoWhs#po-붙이고-입고하기
- PO 잔량이 모자랄 때 → subMatPoWhs#po-잔량이-모자랄-때
- 행 복사와 복사본 삭제 → subMatPoWhs#행-복사와-복사본-삭제
- 입고종료 → subMatPoWhs#입고종료
- 권한 → subMatPoWhs#권한
- 자주 나는 문제 → subMatPoWhs#자주-나는-문제
다음 화면: 소모보고(샘플)(subMatConsumeRpt)
낱말: PO잔량 = PO 발주량 중 아직 입고하지 않은 양 / 복사본 = 한 줄을 두 PO로 나눠 입고하려고 만든 줄. 「복」으로 표시 / 무상입고 = PO 없이 받는 입고(입고유형 무상) / 입고전기일 = 입고를 장부에 올리는 날짜
