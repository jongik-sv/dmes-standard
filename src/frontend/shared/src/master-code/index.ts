/**
 * `@dk-oasis/shared/master-code` — 마스터 코드(MDM 「마루 코드」) 항목 조회 훅·함수.
 * 루트 `src/index.ts` 에서 다시 내보내지 않는다 — tsup `splitting:false` 에서 루트 번들에 보관소 사본이 하나 더 생긴다.
 */
export {
  useMasterCode,
  fetchMasterCode,
  resetMasterCodeCache,
  masterCodeLabels,
  MASTER_CODE_TIMEOUT_MS,
  type MasterCodeOption,
  type MasterCodeFallback,
  type UseMasterCodeOptions,
  type MasterCodeState,
} from "./use-master-code";
