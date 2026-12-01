"use client";

/**
 * 역할 상세 입력 칸 — 역할 관리(commRoleMng) 상세 정보와 권한 작업대(commPermBench) 「역할 편집」·「역할 추가」 창이 같이 쓴다.
 * 칸 모양·라벨(MDM)·글자 수는 이 파일 한 곳에서 고친다. 저장(역할 관리 = 바로 저장, 작업대 = 초안)과 확인 상자는 감싸는 쪽 몫이다.
 *
 * - `variant="screen"`: 역할 관리. ROLE_ID(읽기만) + ID(새 역할만 입력) 두 줄, 사용 여부 Radio, 유효 개시일·기한일.
 * - `variant="bench"`: 작업대 창. 역할 ID 한 줄(새 역할만 입력), 종류·예외 사유, 사용 여부는 읽기만(사용 안 함은 합치기·나누기나 역할 관리에서),
 *   기간 칸 없음(작업대 초안 ROLE 줄에 날짜가 없다).
 * - `children` = 표 끝에 붙일 줄(역할 관리의 「들어 있는 그룹」·「받은 사람」 등).
 *
 * 입력 상태는 들고 있지 않다. 값은 `value`, 바꿀 때는 `onField(칸, 값)`.
 */
import { memo, type ReactNode } from "react";
import { DETAIL_TABLE_STYLE, DETAIL_LABEL_CELL, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { DatePicker, Input, Radio, Textarea } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";

export type RoleFieldKey =
  | "ROLE_ID"
  | "ID"
  | "ROLE_NM"
  | "ROLE_DESC"
  | "ROLE_KIND_TP"
  | "EXCEPT_RSN"
  | "USE_TP"
  | "START_ACTIVE_DATE"
  | "END_ACTIVE_DATE";

export type RoleFieldValues = Partial<Record<RoleFieldKey, unknown>>;

export const ROLE_USE_TP_OPTIONS: { value: string; label: string }[] = [
  { value: "Y", label: "사용" },
  { value: "N", label: "미사용" },
];

export const ROLE_KIND_OPTIONS: { value: string; label: string }[] = [
  { value: "B", label: "기본 역할" },
  { value: "A", label: "추가 역할(더한 화면만)" },
];

/** 역할 이름 최대 길이(역할 관리·작업대 공통). */
export const ROLE_NM_MAX = 100;
/** 역할 관리 화면 ROLE_DESC 입력 상한(AsIs xfdl maxlength). 작업대는 목적 규칙(300자)을 쓴다. */
export const ROLE_DESC_SCREEN_MAX = 100;
/** 작업대 목적·예외 사유 상한(서버 V2). */
export const ROLE_TEXT_MAX = 300;
/** 작업대 역할 ID 상한(서버 V2). 역할 관리는 100. */
export const ROLE_ID_BENCH_MAX = 30;

/**
 * BE LocalDateTime ISO / "yyyyMMdd" 8자 / "yyyy-MM-dd" / null → "yyyy-MM-dd" (W5 정본).
 */
export function toRoleDateValue(v: unknown): string {
  if (v == null) return "";
  const s = String(v).trim();
  if (!s || s === "null") return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
  if (/^\d{8}$/.test(s)) return `${s.substring(0, 4)}-${s.substring(4, 6)}-${s.substring(6, 8)}`;
  return "";
}

const str = (v: unknown): string => (v == null ? "" : String(v));

export interface RoleDetailFieldsProps {
  value: RoleFieldValues;
  onField: (field: RoleFieldKey, value: string) => void;
  /** 새 역할(아직 DB 에 없음) — ID 를 입력한다. */
  isNew: boolean;
  variant: "screen" | "bench";
  /** 작업대: 예외 사유 칸을 보인다(종류 B · 폴더 2곳 이상). */
  showExcept?: boolean;
  /** 칸별 오류 글. */
  errors?: Partial<Record<RoleFieldKey, string>>;
  /** 모두 잠근다(SYSADMIN 등). */
  disabled?: boolean;
  /** 역할 관리: 사용 여부 바꾸기를 가로챈다(사용 안 함 확인). 없으면 onField("USE_TP"). */
  onUseChange?: (v: string) => void;
  /** 사용 여부 칸 아래에 붙일 것(확인 상자 등). */
  useExtra?: ReactNode;
  /** 표 끝에 붙일 줄. */
  children?: ReactNode;
}

export const RoleDetailFields = memo(function RoleDetailFields({
  value,
  onField,
  isNew,
  variant,
  showExcept = false,
  errors = {},
  disabled = false,
  onUseChange,
  useExtra,
  children,
}: RoleDetailFieldsProps) {
  const bench = variant === "bench";
  const roleId = str(value.ROLE_ID);
  return (
    <table style={DETAIL_TABLE_STYLE}>
      <tbody>
        {bench ? (
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_ID" label="역할 ID" required /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={roleId}
                maxLength={ROLE_ID_BENCH_MAX}
                readOnly={!isNew}
                disabled={disabled}
                error={errors.ROLE_ID}
                onChange={(v) => onField("ROLE_ID", v)}
                aria-label="역할 ID"
                autoComplete="off"
              />
            </td>
          </tr>
        ) : (
          <>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_ID" label="역할 ID" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                {/* 읽기만 — 새 역할은 아래 ID 를 그대로 ROLE_ID 로 쓰고(앞뒤 공백 제거), 기존 역할은 ROLE_ID 가 바뀌지 않는다. */}
                <Input value={roleId} maxLength={100} readOnly placeholder="ID 를 입력하면 같은 값으로 채워진다" />
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ID" meta={false} label="ID" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                {/* 기존 역할 = ROLE_ID 전체(읽기만). 새 역할 = 입력한 ID — 그대로 ROLE_ID 가 된다. */}
                <Input
                  value={isNew ? str(value.ID) : roleId}
                  maxLength={100}
                  readOnly={!isNew}
                  disabled={disabled}
                  error={errors.ID}
                  onChange={(v) => onField("ID", v)}
                />
              </td>
            </tr>
          </>
        )}

        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_NM" label="역할명" required /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Input
              value={str(value.ROLE_NM)}
              maxLength={ROLE_NM_MAX}
              disabled={disabled}
              error={errors.ROLE_NM}
              onChange={(v) => onField("ROLE_NM", v)}
              aria-label="역할명"
              autoComplete="off"
            />
          </td>
        </tr>

        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_DESC" label="역할 설명" required={bench} /></th>
          <td style={DETAIL_VALUE_CELL}>
            {bench ? (
              <Textarea
                value={str(value.ROLE_DESC)}
                onChange={(v) => onField("ROLE_DESC", v)}
                rows={2}
                maxLength={ROLE_TEXT_MAX}
                disabled={disabled}
                error={errors.ROLE_DESC}
                placeholder="누가 무엇을 하려고 쓰는 역할인지 10자 이상"
                aria-label="역할 설명"
              />
            ) : (
              <Input
                value={str(value.ROLE_DESC)}
                maxLength={ROLE_DESC_SCREEN_MAX}
                disabled={disabled}
                error={errors.ROLE_DESC}
                onChange={(v) => onField("ROLE_DESC", v)}
              />
            )}
          </td>
        </tr>

        {bench && (
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_KIND_TP" meta={false} label="종류" /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Radio
                name="ROLE_KIND_TP"
                value={str(value.ROLE_KIND_TP) === "A" ? "A" : "B"}
                options={ROLE_KIND_OPTIONS}
                disabled={disabled}
                onChange={(v) => onField("ROLE_KIND_TP", v)}
                aria-label="역할 종류"
              />
            </td>
          </tr>
        )}

        {bench && showExcept && (
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="EXCEPT_RSN" meta={false} label="예외 사유" /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Textarea
                value={str(value.EXCEPT_RSN)}
                onChange={(v) => onField("EXCEPT_RSN", v)}
                rows={2}
                maxLength={ROLE_TEXT_MAX}
                disabled={disabled}
                error={errors.EXCEPT_RSN}
                placeholder="기본 역할이 폴더 여러 곳에 걸치는 이유(비우면 지웁니다)"
                aria-label="예외 사유"
              />
            </td>
          </tr>
        )}

        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="USE_TP" label="사용 여부" /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Radio
              name="USE_TP"
              value={str(value.USE_TP) || "Y"}
              options={ROLE_USE_TP_OPTIONS}
              disabled={disabled || bench}
              onChange={onUseChange ?? ((v) => onField("USE_TP", v))}
            />
            {bench && !isNew && (
              <div className="pb-small pb-muted">사용 안 함은 합치기·나누기 또는 역할 관리에서 합니다.</div>
            )}
            {useExtra}
          </td>
        </tr>

        {!bench && (
          <>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="START_ACTIVE_DATE" label="유효 개시일" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <DatePicker
                  value={toRoleDateValue(value.START_ACTIVE_DATE)}
                  disabled={disabled}
                  onChange={(iso) => onField("START_ACTIVE_DATE", iso ?? "")}
                />
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="END_ACTIVE_DATE" label="유효 기한일" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <DatePicker
                  value={toRoleDateValue(value.END_ACTIVE_DATE)}
                  disabled={disabled}
                  onChange={(iso) => onField("END_ACTIVE_DATE", iso ?? "")}
                />
              </td>
            </tr>
          </>
        )}

        {children}
      </tbody>
    </table>
  );
});
