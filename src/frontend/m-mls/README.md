# @dk-oasis/m-mls

> 공지사항 화면(`lsh/noticeMgmt`)은 2026-10-07 m-mcm 으로 옮겼다([DEC-001](../../../docs/ai-build-log/DEC-001_noticeMgmt-on-mls.md)).
> 2026-11-29 부재료관리(`lsi`) 샘플 화면 4종을 더했다. 표본 데이터만 쓰고 백엔드를 부르지 않는다.

물류·재고 도메인의 **화면 라이브러리** 패키지다. 단독 실행되는 Next.js 앱이 아니라,
tsup 으로 빌드한 페이지 컴포넌트를 서브패스로 내보내고 포털 호스트인 `@dk-oasis/mcm` (m-mcm) 이
이를 마이크로 프론트엔드 모듈로 조합해 렌더링한다.

## 디렉토리 규약

```
pages/{group}/{leaf}/page.tsx   포털 화면 (default export = 페이지 컴포넌트, componentPath = {group}/{leaf})
pages/{group}/_xxx/             그 그룹 화면이 함께 쓰는 코드·데이터 (`_` 접두라 포털 화면 목록에 오르지 않는다)
pages/sample/index.tsx          옛 자리표시자 (포털 미등재)
src/                            배럴(src/index.ts — 공용 타입만 재수출)과 자리표시자 구현
tests/                          vitest — page.tsx 와 tsup entry 정합
```

| componentPath | 화면 | 비고 |
| --- | --- | --- |
| `lsi/subMatDispatchInq` | 배차정보 조회 | 샘플(현행 M301001010), mock data |
| `lsi/subMatInspTargetInq` | 수입검사대상 조회 | 샘플(현행 M301004020), mock data |
| `lsi/subMatConsumeInq` | 소모실적 조회 | 샘플(현행 M302001010), mock data |
| `lsi/subMatStockGrpInq` | 재고현황(그룹별) 조회 | 샘플(현행 M303001010), mock data |
| `lsi/subMatConsumeRpt` | 소모보고 | 샘플(현행 M302001050·QR 팝업 pop01), mock data. 저장하지 않는다 |
| `lsi/subMatConsumeCnl` | 소모취소처리 | 샘플(현행 M302001090), mock data. 고른 소모문서를 취소하지 않는다 |
| `lsi/subMatLoadRslt` | 상하차실적처리 | 샘플(현행 M301002020), mock data. 하(상)차 실적을 저장하지 않는다 |
| `lsi/subMatPoWhs` | PO기준 입고 | 샘플(현행 M301002040), mock data. 입고를 저장하지 않는다 |
| `lsi/subMatDispatchReg` | 배차등록(일반) | 샘플(현행 M301001020), mock data. 배차를 저장하지 않는다 |

`lsi` 화면의 표본 데이터는 `pages/lsi/_data/m30-mock-data.ts`(처리 화면은 `_data/m30-*-demo.ts`), 공통 도우미는 `pages/lsi/_shared/m30-common.tsx` 에 있다. 처리 화면의 현행 검사 규칙은 `pages/lsi/_shared/m30-*-rules.ts` 순수 함수로 두고 `tests/` 가 시험한다.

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
| `pnpm dev:next` | 포트 5004 단독 미리보기 |
| `pnpm lint` | `tsc --noEmit` 타입 검사 |
| `pnpm test` | vitest 단위 테스트 |
