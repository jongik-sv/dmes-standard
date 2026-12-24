# @dk-oasis/m-mqc

> 2026-12-23 사진 관리(`qca/photoMng`) 화면을 더했다. 이 모듈의 백엔드가 아니라 미디어 관리 서버(MMS)를 포털을 거쳐 부른다.

품질·검사 도메인의 **화면 라이브러리** 패키지다. 단독 실행되는 Next.js 앱이 아니라,
tsup 으로 빌드한 페이지 컴포넌트를 서브패스로 내보내고 포털 호스트인 `@dk-oasis/mcm` (m-mcm) 이
이를 마이크로 프론트엔드 모듈로 조합해 렌더링한다.

## 디렉토리 규약

```
pages/{group}/{leaf}/page.tsx   포털 화면 (default export = 페이지 컴포넌트, componentPath = {group}/{leaf})
pages/{group}/_xxx/             그 그룹 화면이 함께 쓰는 코드·데이터 (`_` 접두라 포털 화면 목록에 오르지 않는다)
pages/sample/index.tsx          옛 자리표시자 (포털 미등재)
src/                            배럴(src/index.ts — 공용 타입만 재수출)과 자리표시자 구현
tests/                          vitest — page.tsx 와 tsup entry 정합, 화면 시험
```

| componentPath | 화면 | 비고 |
| --- | --- | --- |
| `qca/photoMng` | 사진 관리 | 신규. 부적합·샘플 사진과 동영상. 용도와 입력 항목은 MMS 등록 정보를 따른다 |

`qca/photoMng` 는 `/api/mqc/rest/photoMng/{search|save|delete}/api/mms/...` 를 부른다. 포털이 권한(`mqc/photoMng` 의 `search`·`save`·`delete`)을
확인하고 `MMS_WAS_URL` 로 넘긴다. 부를 수 있는 경로는 `m-mcm/lib/http/rest-routes.ts` 에 적힌 것뿐이다.

## 화면 추가 절차

1. `pages/{group}/{leaf}/page.tsx` 를 만들고 페이지 컴포넌트를 default export 한다.
2. `tsup.config.ts` 의 두 번째 설정 `entry` 에 `"pages/{group}/{leaf}/page": "pages/{group}/{leaf}/page.tsx"` 를 1줄 추가한다.
   빠뜨리면 `tests/page-entries.test.ts` 가 실패한다.
3. `package.json` 의 `exports` 는 `"./pages/*"` 와일드카드라 별도 수정이 필요 없다.
4. 포털 등재는 m-mcm codegen(`node scripts/generate-page-registry.mjs`, predev/prebuild 훅)이 디스크의 page.tsx 를 보고 한다.
   생성물 `m-mcm/lib/generated/page-registry.ts` 는 커밋한다.
5. 메뉴는 DB 메뉴(PARENT_MENU_ID = group, OBJECT_ID = leaf)로 단다.

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `pnpm build` | tsup 번들 생성 (`dist/`) |
| `pnpm dev` | tsup watch — 호스트 dev 서버와 병행 |
| `pnpm dev:next` | 포트 5005 단독 미리보기 |
| `pnpm lint` | `tsc --noEmit` 타입 검사 |
| `pnpm test` | vitest 단위 테스트 |

## 자리표시자

`src/sample/SampleInspectionPanel.tsx` 는 `@dk-oasis/shared/layout` 의
`PageLayout` / `ContentBody` / `ContentPanel` 사용법만 보여주는 더미다.
실제 업무 화면을 채울 때 삭제한다.
