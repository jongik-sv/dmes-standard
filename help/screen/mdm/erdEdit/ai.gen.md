<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=435dd0c9193e5cb2134f5a562693fe26b00d17d1c69cb223e98d3c984777d7fd -->
# ERD 설계 (mdm:dma/erdEdit)
하는 일: DB의 표와 관계를 그림으로 보고 표준에 맞게 설계합니다
아닌 때: 컬럼 하나의 이름과 도메인 등록 → 컬럼 사전(columnMng) / 값의 타입, 길이, 검증식 정하기 → 도메인 관리(domainMng)
절:
- 이 화면에서 하는 일 → erdEdit#이-화면에서-하는-일
다음 화면: 컬럼 사전(columnMng)
낱말: 모델 = 스키마 하나를 담은 ERD 자료 / 추정 관계 = 설계 문서, SQL 조인, 이름 규칙으로 짐작한 관계 / 표준 위반 = 컬럼이 사전의 타입이나 도메인과 다르거나 사전에 없는 것 / 확정본 = 확정해서 더 고치지 않는 버전
