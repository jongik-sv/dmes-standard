---
이름: 사진 관리 — IT 담당자 안내
설명: 미디어 관리 서버(MMS)와의 연결, 권한, 저장 규칙, 장애 대응입니다
찾는 말: [MMS, 미디어 관리 서버, MMS_WAS_URL, MMS_CLIENT_KEY, 사진 업로드, "413", 용도 등록, 불량 유형 태그, image-gallery, ImageGroupList]
---

# 사진 관리 IT 담당자 안내

사진과 업무 정보는 DMES DB 가 아니라 미디어 관리 서버(MMS)에 저장합니다. 포털이 권한을 확인하고 MMS 를 부릅니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 사진 관리 · `mqc:qca/photoMng` |
| 현행 화면 | 없음(신규) |
| OASIS 서비스 · BPMN | 없음 |
| REST | `/api/mqc/rest/photoMng/{search\|save\|delete}/api/mms/...` → `${MMS_WAS_URL}/api/mms/...` |
| 테이블 | DMES 에는 없음. MMS 가 자기 DB 와 저장 폴더에 보관 |
| 동작 | `search`(조회·원본·축소본) · `save`(등록·수정·태그) · `delete`(휴지통·되돌리기) |
| 줄 번호 기준 | `b55c60ffa` 에 이 화면을 더한 상태 |

- 줄 번호만 적은 것은 `page.tsx` 의 줄입니다. 다른 파일의 줄은 파일 이름을 함께 적습니다.

## 연결과 권한

| 설정 (포털 환경변수) | 뜻 |
|---|---|
| `MMS_WAS_URL` | MMS 주소. 포트는 MMS 기본값이 8097 입니다 |
| `MMS_CLIENT_KEY` | MMS 가 DMES 에 내준 키. 비면 `BACKEND_CLIENT_KEY` 를 보냅니다. 운영에서는 반드시 따로 정합니다 |

- `BACKEND_CLIENT_KEY` 를 가진 쪽은 아무 사용자로나 DMES 백엔드를 부를 수 있습니다. 그래서 MMS 에는 다른 키를 줍니다(`be-proxy.ts` :31).
- 권한키는 `mqc/photomng/search` · `save` · `delete` 입니다. 키마다 부를 수 있는 경로가 `rest-routes.ts` :42 에 정해져 있고, 없는 경로는 403 입니다.
- MMS 는 DMES 의 화면 권한을 모릅니다. 포털을 거치지 않은 요청은 키를 가진 서버만 할 수 있습니다.
- 등록(`POST .../api/mms/files`)은 전용 라우트가 받습니다. 일반 라우트는 본문 10MB 를 넘기면 413 입니다.

## 화면 동작

| 동작 | 메서드 | MMS 호출 | 처리 내용 |
|---|---|---|---|
| 화면 열기 | `PhotoMngPage` | `GET purposes` · `tags` | 용도와 태그를 받은 뒤 조건과 입력 칸을 만듭니다 |
| [조회] | `search` :125 | `GET files/groups`(코일별) · `files`(사진별·휴지통) | 실패하면 앞 결과를 지우고 까닭을 표시합니다 |
| [n장 더] | `expand` :324 | `GET files` | 그 묶음의 사진을 200장까지 받습니다 |
| 사진 선택 | `loadSiblings` :177 | `GET files` | 같은 묶음의 사진을 200장까지 받습니다 |
| [저장] | `handleSave` :252 | `PATCH files/{id}` → `POST files/tags` | 고친 칸만 `version` 과 함께 보냅니다. 태그가 실패해도 정보는 저장된 상태입니다 |
| [삭제] · [되돌리기] | `handleTrash` :280 · `handleRestore` :295 | `DELETE files/{id}` · `POST files/{id}/restore` | 휴지통에 넣고 꺼냅니다. 파일은 지우지 않습니다 |
| 폴더 열기 | `FolderView` | `GET files/folders` · `files/groups` · `files` | 나무는 펼칠 때 읽습니다. `folders` 는 값마다 장수와 크기를 줍니다 |
| 코일 이력 | `CoilTrail` | `GET coils/{번호}/history` · `files?coilScope=all` · `coils/last` | 앞뒤 공정의 번호를 이어 사진을 붙입니다. 1,000장까지 폅니다 |
| 코일 연결 [n줄 저장] · [취소] | `LinkForm` | `POST coil-links` · `DELETE coil-links/{id}` | 줄마다 결과가 옵니다. 거절된 줄만 남깁니다 |
| 내 폴더 | `CollectionModal.tsx` | `GET·POST folders` · `PATCH·DELETE folders/{id}` · `POST folders/{id}/files` | 사진과 폴더의 관계만 저장합니다 |
| [ZIP 으로 내려받기] | `zip` (`FolderView.tsx`) | `GET files/zip` | 500장, 2GB 까지. 넘으면 부르지 않고 안내합니다 |
| 등록 [저장] | `save` (`RegisterModal.tsx` :84) | `POST files` | 파일마다 한 번씩 부릅니다. 하나가 실패해도 계속합니다 |

### AI 도우미

- 그림 목록은 표가 아니라서 `useScreenList` 로 지금 보이는 목록을 AI 도우미에 올립니다. 내용은 `listTable`(`photo-model.ts`)이 만듭니다.
- 채팅에 붙인 그림의 원본은 브라우저 메모리에 있습니다(`attachedFiles`, 최근 30개). 서버에는 저장하지 않고, [새 대화]를 누르거나 포털을 새로 고치면 지웁니다.
- 등록 창의 「사진 파일」 칸은 붙인 그림 가운데 형식과 크기가 맞는 것만 AI 도우미에 이름으로 보여 줍니다. AI 가 이름을 넣으면 원본이 들어갑니다. 등록은 사람이 할 때와 같은 경로와 권한입니다.

## 데이터 규칙

- 용도와 입력 칸은 MMS 의 용도 정의에서 옵니다. MMS 에 용도나 항목을 등록하면 화면을 고치지 않아도 나옵니다.
- 불량 유형은 MMS 의 태그입니다. 화면의 [새로 만들기]로 늘어납니다. 태그 그룹 `USAGE`(학습 사용)는 화면에 표시하지 않습니다(`photo-model.ts` :30).
- 라인 이름은 마스터 코드 `LINE_CD` 입니다. 받지 못하면 `PhotoFields.tsx` :17 의 이름을 씁니다. MMS 에는 코드 값만 저장합니다.
- 코일 번호가 실제로 있는 번호인지는 확인하지 않습니다.
- 코일 번호의 앞뒤 관계는 MMS 가 가지고 있습니다. 새 MES 가 공정이 끝날 때 `POST coil-links` 로 보내면 되고, 그 전에는 화면에서 넣습니다.
- 같은 코일 번호는 약 20년 뒤 다시 사용합니다. MMS 는 작업일이 10년 넘게 떨어지면 다른 코일로 보고, 화면은 `at` 으로 때를 정해 부릅니다.
- 원본을 내보낸 사진은 `original` 이 거짓이고 원본 주소가 410 입니다. 화면은 축소 이미지와 보관 위치(`exportedTo`)를 보입니다.
- 촬영 일시는 JPEG 에 기록된 시각(EXIF)이고, 없으면 파일의 수정 시각입니다(`taken-at.ts` :52).
- 파일 형식은 MMS 가 내용으로 다시 확인합니다. 화면의 검사는 안내용입니다. 동영상은 H.264(소리 AAC·MP3)만 받습니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 화면을 열면 연결 오류 | MMS 가 멈췄거나 `MMS_WAS_URL` 이 다름 | `GET {MMS}/actuator/health` 확인 |
| 모든 호출이 로그인 만료로 처리됨 | `MMS_CLIENT_KEY` 가 MMS 에 등록된 키와 다름 | 두 값을 맞추고 포털 재시작 |
| 「등록된 용도가 없습니다」 | MMS 에 이 시스템의 용도가 없음 | MMS README 의 「용도 등록」 |
| 10MB 넘는 파일만 실패(413) | 앞단 프록시의 본문 제한 | Nginx 에 `location = /api/mqc/rest/photoMng/save/api/mms/files` 를 두고 `client_max_body_size 101m` 을 줍니다 |
| 동영상만 저장 실패(503) | MMS 서버에 ffmpeg 가 없거나 처리 시간 초과 | MMS README 의 「동영상」 |
| 메뉴에 화면이 없음 | 메뉴·오브젝트가 등록되지 않음 | 상위 메뉴 `qca`, 모듈 `mqc`, 오브젝트 `photoMng`, 동작 `search`·`save`·`delete` 로 등록 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mqc/pages/qca/photoMng/` | `page.tsx` 조회·목록, `PhotoDetail.tsx` 상세, `PhotoFields.tsx` 입력 칸, `RegisterModal.tsx` 등록, `HistoryModal.tsx` 이력, `FolderView.tsx` 폴더 보기, `CoilTrail.tsx` 코일 이력, `LinkForm.tsx` 코일 연결, `CollectionModal.tsx` 내 폴더 |
| 호출·규칙 | `photo-api.ts` · `photo-model.ts` · `folder-model.ts` · `taken-at.ts` (같은 폴더) | MMS 호출, 조회 조건·입력 검사, 폴더 자리와 연결 표, 촬영 시각 |
| 포털 | `src/frontend/m-mcm/lib/http/rest-routes.ts` · `be-proxy.ts` · `upload-route.ts` | 허용 경로, 서버 선택과 키, 큰 파일 전달 |
| 공통 | `src/frontend/shared/src/components/image-gallery/` | 묶음 목록·격자·원본 크기 창·파일 첨부 칸 |
| 시험 | `src/frontend/m-mqc/tests/photo-mng.test.ts` · `photo-folder.test.ts` · `src/frontend/m-mcm/tests/http/` | 화면 동작, 포털 연결 |
