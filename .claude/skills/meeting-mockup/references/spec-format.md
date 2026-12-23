# 화면 정의(JSON) 형식 — meeting-mockup 정본

회의 중 시안은 이 JSON 으로만 표현한다. 모델은 **변경분(ops)** 만 쓰고, CLI(`scripts/mockup.mjs`)가 검사·적용해 완성된 화면 정의를 만들며, 렌더러(`m-design-dummy/src/mockup`)는 완성본만 그린다.

## 1. 화면 정의 (Spec)

```jsonc
{
  "screenId": "M301001010",        // 새 화면이면 "NEW"
  "title": "배차정보 조회",
  "breadcrumb": "부재료관리 > 입고관리 > 배차정보 조회",
  "buttons": [{ "id": "btn_search", "label": "조회", "primary": true }],   // 표준 순서: 조회·신규·저장·삭제·엑셀, 그 뒤 업무 버튼
  "filters": [
    // type: text | select | date | dateRange. field = master 그리드에서 거를 열 key(생략하면 key)
    { "key": "alcCarNo", "label": "배차번호", "type": "text" },
    { "key": "alcCarRgsDh", "label": "배차등록일자", "type": "dateRange", "value": ["2026-12-18", "2026-12-24"] },
    { "key": "lateYn", "label": "지연", "type": "select", "options": [{ "value": "", "label": "전체" }, { "value": "Y", "label": "지연만" }], "value": "" }
  ],
  "grids": [                         // 1개(조회) 또는 2개(마스터-디테일). 첫 번째 id 는 "master", 두 번째는 "detail"
    {
      "id": "master", "title": "배차 공통 정보", "rowKey": "alcCarNo",
      "buttons": [{ "id": "btn_ret_print", "label": "반출증" }],
      "columns": [
        // kind: text | number | date | badge | progress. editable 은 선택(그리드 편집형)
        { "key": "alcCarNo", "header": "배차번호", "width": 130, "kind": "text", "pinned": true },
        { "key": "smtlAlcPrgNm", "header": "상태", "width": 80, "kind": "badge", "tones": { "확정": "info", "완료": "success", "취소": "danger", "등록": "warning" } },
        { "key": "unload", "header": "하차 진행", "width": 120, "kind": "progress" },     // 값은 "3/10" 글자
        { "key": "grp", "header": "배차", "children": [ /* 열, 1단만 */ ] }
      ],
      "rowTone": { "field": "lateYn", "equals": "Y", "tone": "danger" },                  // 없으면 null
      "rows": [{ "alcCarNo": "D1221-003", "smtlAlcPrgNm": "확정" }]
    },
    { "id": "detail", "title": "배차 상세 정보", "rowKey": "smtlId", "parentKey": "alcCarNo", "columns": [], "rows": [] }
    // parentKey: detail 행이 가진 master rowKey 값의 필드 이름
  ],
  "form": null,                      // 오른쪽 상세 폼(조회+상세형): { "title": "…", "fields": [Field] }. grids 가 1개일 때만
  "popup": null                      // 등록 팝업: { "title": "…", "openButton": "btn_new", "fields": [Field] }
}
```

- Field: `{ "key", "label", "type": "text|number|select|date|textarea", "required": false, "options": [{ "value", "label" }] }`. 상세 폼은 선택한 master 행에서 key 가 같은 값을 보인다. 목록에 없는 값은 행 필드로 넣는다(`setCells`)
- 버튼 id 는 화면 전체(페이지·그리드)에서 겹치지 않는다. 조회조건의 `value` 기본값은 처음 열 때부터 목록에 적용된다
- tone: `info | success | warning | danger | muted`
- key 는 camelCase 영문·숫자(`^[a-z][A-Za-z0-9]*$`). 표준 컬럼이 있으면 그 이름을 쓴다.
- master rows 는 12행, detail rows 는 모두 합쳐 36행을 넘지 않는다(행이 많을수록 생성이 느리다).
- rows 는 **지어낸 값만** 쓴다. 운영 조회 값·실제 업체명·사람 이름·전화번호를 넣지 않는다.

### 휴대폰 앱·현장 터치 화면 (devices)

PC 화면과 **함께** 두는 화면이다. 휴대폰은 PC 화면을 줄인 것이 아니라 앱이다: 상단 바, 카드 목록, 한 화면에 한 가지 일, 아래 고정 버튼. 형식은 A2UI 1.0 을 따르고 부품 목록은 시안 전용(`dmes-mockup/v1`)이다.

```jsonc
"front": "phone",                    // 창에서 앞에 보일 것: pc | phone | kiosk. 마지막 변경에 맞춰 CLI 가 정한다. ops 로 쓰지 않는다
"devices": [{                        // 없거나 1~2개. id 는 phone(휴대폰 앱, 세로) | kiosk(현장 터치, 가로) 하나씩
  "id": "phone", "title": "공구 대여", "start": "home",
  "data": { "toolId": "", "qty": 1, "tools": [{ "id": "T1", "name": "토크렌치", "place": "공구실 A", "state": "대여 가능" }] },  // 모든 페이지가 함께 쓰는 값. 지어낸 값만
  "tabs": [{ "page": "home", "label": "대여", "icon": "tool" }, { "page": "mine", "label": "내 대여", "icon": "list" }],     // 아래 탭 메뉴. phone 만, 선택, 2~4개
  "pages": [{                        // 2~6개
    "id": "home", "title": "공구 대여", "kind": "page",   // page | sheet(아래에서 올라오는 창) | done(완료 화면)
    "components": [{ "id": "root", "component": "Column", "children": ["find", "list"] }, …],   // 평평한 목록. root 필수. 페이지당 40개까지
    "footer": ["next"]               // 아래에 고정할 Button id(0~2개). root 아래에 또 넣지 않는다
  }]
}]
```

부품. 값 자리에는 글자·숫자 또는 `{"@path":"/toolId"}`(목록 안에서는 `{"@path":"name"}` 처럼 행 기준)를 쓴다.

| component | 속성 |
|---|---|
| `Column` / `Row` | `children`: id 배열 |
| `List` | `children`: `{"componentId":"틀 id","path":"/tools"}`. 행마다 틀을 그린다 |
| `Card` | `child`: id, `action`(선택) |
| `Text` | `text`, `variant`: title·body·caption·number |
| `Divider` | — |
| `ListItem` | `title`, `sub`, `value`(오른쪽 글), `icon`, `badge`, `tone`, `action`. 목록 한 줄. 앱 목록은 이것을 먼저 쓴다 |
| `Summary` | `items`: `[{"label","value"}]`. 확인 화면의 이름-값 묶음 |
| `Stat` | `label`, `value`, `unit`, `tone`. 큰 숫자 |
| `Steps` | `items`: 글 배열, `current`: 0부터 |
| `Banner` | `text`, `tone`, `icon` |
| `Tiles` | `value`: `{"@path"}`, `options`: `[{"value","label","sub","icon"}]`, `columns`: 1~4, `action`(선택, 누르면 고르고 바로 실행). 큰 선택 버튼. 현장 터치는 이것을 먼저 쓴다 |
| `KeyPad` | `value`: `{"@path"}`, `label`, `unit`. 숫자판 |
| `TextField` | `label`, `value`: `{"@path"}`, `placeholder`, `type`: text·number·tel·longText |
| `DateTimeInput` | `label`, `value`: `{"@path"}`, `enableDate`, `enableTime` |
| `ChoicePicker` | `label`, `value`: `{"@path"}`, `options`: `[{"value","label"}]` |
| `CheckBox` | `label`, `value`: `{"@path"}` |
| `Photo` | `label`, `kind`: photo·qr·sign·map. 사진·QR 스캔·서명·지도 자리. 누르면 채워진 모습이 된다 |
| `Button` | `label`, `icon`, `variant`: primary·secondary·danger·text, `action` |

- `required: true` 를 TextField·DateTimeInput·ChoicePicker·Tiles·KeyPad·Photo 에 쓸 수 있다. 비어 있으면 그 페이지의 primary 버튼을 눌러도 넘어가지 않고 칸 아래에 알린다.
- 동작: `"action": {"event":{"name":"go","context":{"page":"confirm"}}}`. 이름은 `go`(page 로 이동. sheet 면 올라옴) · `back` · `toast`(`text`). 어느 동작이든 `context.set` 에 `{"/toolId": "T1"}` 또는 `{"/toolId": {"@path":"id"}}` 를 써서 값을 함께 넣을 수 있다. 누를 수 있는 것은 모두 이 셋 중 하나를 한다.
- 뒤로 가기는 상단 바가 저절로 보인다(start·탭 페이지 제외). done 페이지에는 처음으로 가는 버튼을 둔다.
- `sample`(device 의 선택 필드): `{"/toolName": "토크렌치", "/qty": 2}`. 회의록용 캡처와, 진행자가 페이지 목록에서 바로 건너뛸 때만 쓰는 표본값. 확인·완료 페이지에 나오는 경로마다 하나씩 지어낸 값을 넣는다. 고객이 처음부터 누르는 흐름에는 쓰지 않는다. sample 만 바뀐 것은 changed 에 넣지 않는다
- `KeyPad` 는 `unit` 이 있으면 수량(숫자, 쉼표 표시), 없으면 번호(글자, 앞자리 0 유지)다
- icon: `truck` `package` `scale` `qrcode` `camera` `map` `calendar` `clock` `user` `phone` `list` `search` `bell` `check` `alert` `home` `settings` `tool` `droplet` `factory` `clipboard` `barcode` `edit` `plus` `arrow`
- 고른 값·넣은 값은 확인 페이지의 `Summary` 에 `@path` 로 다시 보인다. 완성된 예: `references/device-example.json`
- 검사: root·start·action 의 page·footer·children 이 가리키는 id 가 모두 있을 것, 갈 수 없는 페이지 없음, 같은 페이지 안 id 겹침 없음, `@path` 의 첫 이름이 `data` 에 있을 것, 글에 `${}`·`{{}}` 없음, device 하나의 JSON 20,000자 이하.
- `devices` 가 있으면 `grids` 는 빈 배열이어도 된다(휴대폰만 있는 시안). 이때 `buttons`·`filters` 도 빈 배열, `form`·`popup` 은 null.

## 2. 변경분 (ops)

| op | 필드 | 뜻 |
|---|---|---|
| `addColumn` | `grid`, `after`(열 key, 맨 앞이면 null), `column`, `values`, `default` | 열 추가. `values` 는 `{ rowKey 값: 셀 값 }`. 빠진 행은 `default` 값으로 채우며, `default` 도 없으면 오류 |
| `updateColumn` | `grid`, `key`, `set`(header·width·kind·tones·editable) | 열 속성 변경 |
| `moveColumn` | `grid`, `key`, `after` | 열 이동 |
| `removeColumn` | `grid`, `key` | 열 삭제. rowKey 열은 못 지움 |
| `addFilter` | `after`(생략하면 맨 끝), `filter` | 조회조건 추가. `field` 가 가리키는 값이 master rows 에 있어야 함 |
| `removeFilter` | `key` | 조회조건 삭제 |
| `addButton` / `removeButton` | `target`(`page` 또는 그리드 id), `button` / `id` | 버튼 |
| `setRowTone` / `clearRowTone` | `grid`, `field`·`equals`·`tone` / — | 행 강조 |
| `setCells` | `grid`, `key`, `values`, `default` | 행의 값을 채우거나 바꿈(표에 없는 `lateYn` 같은 필드 포함). 열은 만들지 않음. 없던 필드는 모든 행이 채워져야 함 |
| `setTitle` | `title`, `breadcrumb` | 제목 |
| `setForm` / `setPopup` | `form` / `popup` (null 이면 제거) | 상세 폼·등록 팝업 |
| `addGrid` | `grid`(detail 전체 정의) | 디테일 그리드 추가 |
| `setDevice` | `device`(전체 정의) | 휴대폰·터치 화면을 추가하거나 통째로 바꿈 |
| `updateDevice` | `id`, `set`(title·start·tabs·data·sample) | 일부만 변경. `data` 는 첫 이름 단위로 덮어씀 |
| `setPage` / `removePage` | `device`, `page`(전체 정의), `after`(선택) / `device`, `id` | 페이지 하나를 추가·교체 / 삭제. 고칠 때는 `setDevice` 대신 이것을 쓴다 |
| `removeDevice` | `id` | 휴대폰·터치 화면 제거 |

`newScreen`(`{ "op": "newScreen", "spec": Spec }`)은 첫 버전에서 맨 앞에 한 번만 쓴다. 자료(그림·글) 경로에서만 build 입력에 `"replaceScreen": true` 를 두면 이미 PC 화면이 있어도 첫 op 의 `newScreen` 이 PC 화면을 통째로 바꾼다(`devices` 는 버린다. 새 버전의 요구 목록은 새 요구뿐, 앞 버전은 그대로). 예외: PC `grids` 가 빈 시안(휴대폰·터치만)에는 나중 버전에서도 써서 PC 화면을 더한다. 이때 `devices` 는 그대로 두고, `changed` 에 PC 항목을 낱낱이 넣지 않는다.

## 3. build 입력

```jsonc
{
  "base": "dispatch-inquiry",       // 첫 build 만: screens/ 의 이름. 새 화면이면 "new" + 첫 op 가 newScreen
  "instruction": "하차 진행과 지연 강조를 넣어줘. 업체 묶기는 빼줘",  // 필수, 500자 이내. 진행자가 한 말과 고른 답. 회의록에 남는다
  "requests": [
    {
      "title": "목록에서 하차 진행을 바로 보기",   // 60자 이내, 회의 발화를 그대로 옮기지 않는다
      "sourceIds": [101, 102],                     // 근거 발화 id (1개 이상, 마지막 pull 에 있던 id)
      "origin": "meeting",                         // meeting(기본) | host. host = 진행자가 직접 말한 요구. sourceIds 를 비워도 된다
      "replaces": null,                            // 앞 요구를 뒤집었으면 그 요구 id(예: "R2")
      "status": "applied",                         // applied | question | skipped
      "note": "",
      "ops": []
    }
  ]
}
```

- `origin: "host"` 는 pull 을 한 번도 하지 않았어도 build 할 수 있고, source 는 항상 `ok` 다(sourceIds 를 준 경우에는 meeting 과 같게 비교한다).
- `applied`: ops 1개 이상. `question`: 회의에서 더 물어야 할 것. ops 없음. 질문은 title 에 "?"로 끝나게 쓰거나 note 에 쓴다(둘 중 하나 필수). `skipped`: 진행자가 이번에 빼기로 한 것. ops 없음.
- `replaces`: CLI 는 앞 요구의 상태를 `superseded` 로 바꾸기만 한다. 화면을 되돌리는 ops 는 새 요구에 직접 쓴다.
- applied 요구가 하나도 없으면 새 버전을 만들지 않고 요구 목록만 갱신한다.
- 요구 id(R1, R2 …)와 버전 번호는 CLI 가 매긴다. 오류가 하나라도 있으면 아무것도 바꾸지 않고 `오류: requests[0].ops[1]: …` 를 한국어로 모두 출력하며 종료 코드 1 이다.

## 4. 버전

- 버전 0 은 바탕 화면(새 화면이면 없음). 번호는 1씩 늘고 **다시 쓰지 않는다**.
- 버전마다 부모 번호, 완성된 Spec, changed, 그 시점의 요구 목록을 보관한다.
- `revert N` 은 현재 위치만 N 으로 옮긴다. 다음 build 는 N 을 부모로 하고 번호는 지금까지의 최댓값 + 1 이다.
- `publish` 는 현재 버전의 Spec 을 고객 화면에 복사한다. 이 명령 말고는 `customer.json` 을 쓰지 않는다.

## 5. 전사 비교

- 비교 키는 발화 `id` 다(`sequence_number` 는 청크 단위라 겹친다). 회의 서버는 매번 전체를 돌려준다.
- **발화 본문은 디스크에 저장하지 않는다.** `{ id: { 본문 해시, 시작 시각(ms) } }` 만 저장한다. 본문은 `pull` 이 표준 출력으로만 내보낸다.
- `pull` 은 **마지막으로 성공한 build** 때와 비교해 추가·수정된 발화를 출력한다. build 하지 않고 두 번 pull 해도 빠지지 않는다. 성공한 build 가 마지막 pull 결과를 '처리함'으로 표시한다.
- 요구의 근거 발화 중 하나라도 바뀌면 `source: "changed"`, 하나라도 사라지면 `source: "removed"`. `removed` 인 요구는 저장된 모든 버전에서 title·note·그 요구의 ops 를 지우고, 그 요구를 만든 build 의 instruction 도 지운다. 고객 화면은 자동으로 바꾸지 않고, 띄운 버전에 그 요구가 들어 있으면 `pull` 이 경고를 출력한다.

## 6. 저장 위치와 렌더러로 가는 파일

저장소 밖 `~/.dmes-mockup/`(환경변수 `DMES_MOCKUP_HOME` 이 있으면 그 폴더). 폴더 0700, 파일 0600, 쓰기는 임시 파일 뒤 rename.

- `current.json` 지금 회의 번호, `sessions/<회의번호>/session.json` 회의별 작업, `server.json` 시안 서버 pid
- `view/host.json`: `{ "version": 2, "spec": Spec, "changed": ["master.unload", "filter.lateYn", "button.btn_x", "rowTone.master", "form", "popup", "title"], "requests": [{ "id", "title", "status", "source", "note" }], "publishedVersion": 1, "updatedAt": "ISO" }`. 아직 Spec 이 없으면(build 전, 또는 새 화면인데 applied 요구가 없음) 파일을 쓰지 않는다. `spec` 없는 host.json 은 없다. 띄운 적 없으면 `publishedVersion: null`
  - status: `applied | question | skipped | superseded`, source: `ok | changed | removed`
  - changed 의 열은 `<그리드 id>.<열 key>`, 기기 화면은 `device.phone`(새로 생김·title·tabs·start·data 변경)과 `page.phone.<page id>`. 부모 버전과 비교해 추가·변경·이동된 것만(삭제는 넣지 않고 build 출력으로 알린다)
- `view/customer.json`: `{ "version": 1, "spec": Spec }`. 요구 목록·발화·changed 를 넣지 않는다.

다른 회의로 `start` 하면 `view/` 를 먼저 비운다. 앞 회의의 시안이 고객 창에 남지 않게 하기 위해서다. 같은 회의를 이어서 하면 host.json 만 되살리고 고객 화면은 다시 `publish` 해야 나온다.

## 7. 시안 서버

- `m-design-dummy/vite.mockup.config.ts`. `127.0.0.1:5185`, strictPort. 기존 `vite.config.ts`(0.0.0.0:5175)와 따로 둔다.
- `/` 와 `/index.html` 은 시안 페이지(`mockup.html`)를 연다. 기존 더미 앱은 이 서버에서 열리지 않는다(M30 화면에 운영 조회 값이 있다).
- `/?view=host`(기본) 진행자 화면, `/?view=customer` 고객 화면.
- 두 파일의 상태(inode·시각·크기)를 0.3초마다 비교한다(원자적 교체와 폴더 삭제 때문에 파일 감시는 끊긴다). 바뀌면 모든 창에 내용 없이 `mockup:changed` 만 보낸다. 각 창이 `mockup:get`(`{ view }`)으로 자기 것만 요청하고, 서버는 그 창에만 `mockup:state`(`{ view, state }`)로 답한다. 파일이 없으면 state 는 null, 읽을 수 없는 JSON 이면 `{ view, error: true }` 이고 창은 직전 화면을 유지한다.

## 8. 회의록에 남기기 (save)

`save` 와 `finish` 는 시안 기록을 만들어 **그 회의의 첨부(참고자료)** 로 올린다. `finish --no-save` 는 올리지 않는다.

1. 전사를 다시 받아 근거를 확인한다. 근거가 사라진 applied 요구가 든 버전은 올리지 않고 알린다(이미 올린 것은 지우지 않고, 회의 화면에서 지우라고 알린다).
2. 아직 올리지 않은 버전(v1 이상)마다 화면을 PNG 로 찍는다. 되돌리기 전에 만든 버전도 포함한다.
3. `sessions/<회의번호>/record/` 에 파일을 만든다.
   - `화면시안_v2.png`: 위는 시안 화면(바뀐 곳 노란 표시), 아래는 그 화면을 만든 지시와 요구
   - `화면시안_생성프롬프트_v1-v3.md`: 이번에 올리는 모든 버전의 시작 화면, 부모 버전, 만든 시각, 고객 화면에 띄운 시각, instruction, 반영한 요구(근거 발화 시각 mm:ss, 진행자 지시면 "진행자 지시"), 뺀 요구, 확인할 것, ops JSON. 발화 본문은 넣지 않는다
4. `python3 <ddobak_api.py> attach <회의번호> <파일> --name <표시 이름> --category reference --json` 으로 올린다. 표시 이름: `화면 시안 v2 (14:07)`, `화면 시안 생성 프롬프트 v1-v3`
5. 올린 파일의 첨부 id 를 session.json 에 적는다. 다시 실행하면 올리지 않은 것만 올린다. 모두 올라가면 `record/` 를 지운다.
6. 올리지 못하면(연결 불가·404·409 잠긴 회의·절단된 회의) 파일을 `record/` 에 남기고 경로와 이유를 알린다. 진행자가 회의 화면의 「참고자료」에 직접 추가할 수 있다. 409 meeting_redacted 이면 파일도 지운다.

화면 찍기: CLI 가 `view/shot.json`(`{ "version", "spec", "changed", "createdAt", "instruction", "requests" }`)을 쓰고 Playwright(`src/frontend` 에 설치된 `@playwright/test`, 설치된 Chrome 먼저, 없으면 내장 chromium)로 `/?view=shot&v=<버전>` 을 연다. 페이지는 그 버전을 다 그리면 `<html data-shot-ready="<버전>">` 를 붙인다. 폭 1440, 전체 페이지로 찍고 끝나면 `shot.json` 을 지운다. 렌더러는 첫 master 행을 선택해 detail 을 보이고, 요구 목록 패널과 토스트를 그리지 않는다.
