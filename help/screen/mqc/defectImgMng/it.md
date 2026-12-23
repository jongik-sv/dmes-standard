---
이름: 불량 이미지 관리(샘플) — IT 담당자 안내
설명: 서버 호출 없이 표본 이미지를 보여 주는 샘플 화면의 동작과 소스 위치입니다
찾는 말: [샘플 화면, mock data, defect-img-mock, image-gallery, ImageFileInput]
---

# 불량 이미지 관리(샘플) IT 담당자 안내

서버 호출 없음(샘플). 화면에 포함된 표본만 필터링하고, 추가한 이미지는 브라우저 메모리에만 둡니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 불량 이미지 관리 · `mqc:qca/defectImgMng` |
| 현행 화면 | 없음(신규) |
| OASIS 서비스 | 없음. 백엔드 호출 없음(샘플) |
| BPMN · 서비스 빈 | 없음 |
| 테이블 | 없음. 표본 `pages/qca/_data/defect-img-mock.ts` |
| 동작 | 화면 버튼 `search`(조회) · `save`(신규). 서버 권한 검사 대상이 아님 |
| 줄 번호 기준 | `912b87bec` 에 이 화면을 더한 상태 |

- 줄 번호만 적은 것은 `page.tsx` 의 줄입니다. 다른 파일의 줄은 파일 이름을 함께 적습니다.

## 업무 목적

- 작업자가 불량 이미지를 올리고 모아 보는 화면의 형태를 미리 확인하기 위한 샘플입니다.
- 실제 저장은 미디어 관리 서버와 연결할 때 만듭니다. 화면 상단에 `SampleNotice` 안내가 항상 표시됩니다.

## 조회 동작

| 동작 | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| [조회] | `handleSearch` :86 | 화면 상태 | 시작일 > 종료일이면 `시작일이 종료일보다 늦을 수 없습니다.` 경고. 그렇지 않으면 조건을 적용하고 선택을 해제합니다 |
| 목록 필터링 | `filterImages` (`types.ts` :65) | 추가한 이미지 + `DEFECT_IMAGES`(12건) | 촬영일 범위(양 끝 포함), 라인·불량 유형 일치, 코일 번호 부분 일치. 촬영일이 늦은 순서 |
| [저장] (팝업) | `handleSave` (`RegisterModal.tsx` :37) → `handleRegister` :95 | 화면 상태 | `checkForm`(`types.ts` :80) 통과 시 파일마다 `blob:` 주소를 만들어 목록에 추가합니다. 서버에는 보내지 않습니다 |

- 추가한 이미지는 `useState` 에 있습니다. `blob:` 주소는 다른 창에서 쓸 수 없어 새 창 분리 때 넘기지 않습니다.
- `blob:` 주소는 화면이 닫힐 때 해제합니다(:74).

## 데이터

- 라인 5종은 마스터 코드 `LINE_CD` 의 값과 이름을 옮겨 적은 것입니다(`types.ts` :37).
- 불량 유형 5종은 마스터 코드에 없어 지은 표본 값입니다(`types.ts` :46).
- 표본 그림은 코드로 그린 SVG 입니다. 사진 파일은 없습니다.
- 파일 제한은 공통 부품의 `DEFAULT_IMAGE_RULE` 을 그대로 씁니다. 형식은 브라우저가 준 값으로만 확인하므로, 실제 저장을 붙일 때 서버가 파일 내용으로 다시 확인해야 합니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 추가한 이미지가 사라짐 | 저장하지 않는 샘플 | 정상 |
| 메뉴에 화면이 없음 | 메뉴·오브젝트가 등록되지 않음 | 상위 메뉴 `qca`, 오브젝트 `defectImgMng`, 모듈 `mqc` 로 등록 |

- 버튼은 권한 제어를 받지 않습니다. `PageLayout` 에 `objId` 를 전달하지 않습니다.

## 확인 필요

- **영역 코드 `qca`**: 영역 이름과 범위가 확정 전입니다(식별자 사전 §A.2.2 `[임시]`, defectImgMng Q-001).
- **입력 항목**: 코일 번호·라인·불량 유형·촬영일·비고는 제안입니다. 업무 담당자 확인이 필요합니다.
- **불량 유형 코드**: 마스터 코드 등록이 필요합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mqc/pages/qca/defectImgMng/page.tsx` · `RegisterModal.tsx` · `types.ts` | 조회·목록·상세, 등록 팝업, 선택지와 검사 규칙 |
| 표본 | `src/frontend/m-mqc/pages/qca/_data/defect-img-mock.ts` | `DEFECT_IMAGES` :63 |
| 공통 | `src/frontend/shared/src/components/image-gallery/` | 이미지 목록·큰 그림·파일 첨부 칸 |
| 시험 | `src/frontend/m-mqc/tests/defect-img-mng.test.ts` · `src/frontend/shared/tests/unit/image-gallery.unit.test.ts` | 필터·입력 검사·화면 동작 |
| 등록 | `src/frontend/m-mqc/tsup.config.ts` · `src/frontend/m-mcm/app/portal/module-config.ts` · `src/frontend/m-mcm/lib/generated/page-registry.ts` | 빌드 진입점, 포털 모듈·화면 키 |
