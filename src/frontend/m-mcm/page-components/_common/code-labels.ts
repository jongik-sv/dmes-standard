/**
 * 공통관리(m-mcm) 화면이 함께 쓰는 코드 이름 상수 — 같은 뜻을 화면마다 다른 글자로 보이던 것을 한 곳에 모은다(2026-12-15 마스터코드 전환 5단계).
 *
 * - 마스터 코드로 옮긴 것(USE_YN 등)은 여기 값을 조회 실패 때의 기본 이름으로만 쓴다. 조회는 같은 폴더의 훅이 맡는다.
 * - 값(코드)은 바꾸지 않는다. 화면에 보이는 이름만 맞춘다.
 * - @dk-oasis/shared 를 런타임 import 하지 않는다(순수 모델 파일과 시험이 그대로 불러 쓴다).
 */

// ── 사용 여부(USE_YN) ─────────────────────────────────────────────

/** 사용 여부 열 머리·칸 이름. 화면마다 사용구분·사용 유무·사용여부·사용으로 달랐다. */
export const USE_YN_HEADER = "사용 여부";

/** 마스터 코드 USE_YN 조회 실패 때 쓸 이름. 모듈 상수로 둔다(useMasterCode fallback 규칙). */
export const USE_YN_FALLBACK: Readonly<Record<string, string>> = { Y: "사용", N: "미사용" };

// ── 모듈(MODULE) ──────────────────────────────────────────────────

/**
 * 마스터 코드 MODULE 조회 실패 때 쓸 이름 — 값은 대문자 모듈 코드.
 * 화면마다 MCM · MCM 공통 · 공통 · mcm (공통관리)로 달랐던 표시를 이 이름 하나로 맞춘다.
 */
export const MODULE_NAME_FALLBACK: Readonly<Record<string, string>> = {
  MCM: "공통",
  MDM: "기준정보",
  MPP: "생산",
  MLS: "물류",
  MQC: "품질",
  MPN: "APS",
};

/** 모듈 코드 → 이름. 대소문자를 맞춰 찾고(위젯·MDM 캐시는 소문자 값), 모르는 코드는 그대로, 빈 값은 빈 문자열. */
export function moduleNameOf(labels: Readonly<Record<string, string>>, code: string | null | undefined): string {
  if (!code) return "";
  return labels[code.toUpperCase()] ?? code;
}

/**
 * 모듈 값 목록 → 선택지. 값은 화면 상수 그대로(작업 경로·URL 이 값을 쓴다 — 소문자 값도 그대로), 이름만 `nameOf` 로 고른다.
 * `nameOf` 는 useModuleNames 가 준다.
 */
export function moduleOptions(codes: readonly string[], nameOf: (code: string) => string): { value: string; label: string }[] {
  return codes.map((value) => ({ value, label: nameOf(value) }));
}
