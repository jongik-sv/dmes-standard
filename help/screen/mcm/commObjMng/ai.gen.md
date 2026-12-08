<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=a413cddca1d7fa9ec1856948043b8732ed9dd0f59262e1b77a3cd9253fed245b -->
# OBJECT 관리 (mcm:csa/commObjMng)
하는 일: 권한을 부여할 화면을 오브젝트로 등록하고 사용할 수 있는 버튼 코드를 관리합니다
담당자: 김공통(샘플) · 정보기술팀 · ☎ 1002 · sample@example.com
아닌 때: 메뉴 폴더와 메뉴 순서 바꾸기 → 메뉴 관리(commMenuMng) / 역할에 버튼 권한 켜기 → PERMISSION 관리(commPermMng) / 역할마다 쓸 화면 정하기 → 역할 관리(commRoleMng)
목록·입력: 이 오브젝트의 퍼미션 · 이 오브젝트를 가리키는 메뉴 · OBJECT 목록
단추: 퍼미션 관리 →(확인) · 조회 · 초기화(확인) · 저장(확인) · 행취소(확인)
작업 순서: 새 화면 올리고 권한 주기 · 코드 제외 전 영향 확인 · 안 쓰는 오브젝트 삭제하기 · 본떠 등록하기
절:
- 한눈에 보기 → commObjMng#한눈에-보기
- 화면 구성 → commObjMng#화면-구성
- 작업 순서 → commObjMng#작업-순서
- 오브젝트 찾기 → commObjMng#오브젝트-찾기
- 새 오브젝트 만들기 → commObjMng#새-오브젝트-만들기
- 오브젝트 복사하기 → commObjMng#오브젝트-복사하기
- 오브젝트 정보 수정하기 → commObjMng#오브젝트-정보-수정하기
- 버튼·팝업 코드 추가와 제외 → commObjMng#버튼팝업-코드-추가와-제외
- 사용 안 함으로 바꾸기 → commObjMng#사용-안-함으로-바꾸기
- 오브젝트 삭제하기 → commObjMng#오브젝트-삭제하기
- 저장 전 되돌리기 → commObjMng#저장-전-되돌리기
- 퍼미션과 메뉴 보기 → commObjMng#퍼미션과-메뉴-보기
- 권한 → commObjMng#권한
- 자주 나는 문제 → commObjMng#자주-나는-문제
다음 화면: 메뉴 관리(commMenuMng), PERMISSION 관리(commPermMng)
낱말: 오브젝트 = 권한을 주는 화면 하나 / 퍼미션 = 역할 하나가 오브젝트 하나에서 쓰는 버튼과 팝업 / 허용 값 = 퍼미션에서 고를 수 있는 버튼과 팝업 코드
