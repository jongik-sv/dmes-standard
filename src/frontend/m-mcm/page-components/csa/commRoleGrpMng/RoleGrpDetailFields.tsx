"use client";

/**
 * 역할 그룹 상세 입력 칸 — 역할 그룹 관리(commRoleGrpMng) 상세 정보와 권한 작업대(commPermBench) 「역할 그룹 편집·추가」 창이 같이 쓴다.
 * 칸 모양·라벨(MDM)·글자 수는 이 파일 한 곳에서 고친다. 저장(역할 그룹 관리 = 바로 저장, 작업대 = 초안)은 감싸는 쪽 몫이다.
 *
 * - `variant="screen"`: 역할 그룹 관리. 유효 개시일·기한일을 보인다.
 * - `variant="bench"`: 작업대 창. 기간 칸이 없다(작업대 초안 ROLEGROUP 줄에 날짜가 없다). 새 그룹은 사용 여부를 고를 수 없다(늘 사용).
 *
 * 입력 상태는 들고 있지 않다. 값은 `value`, 바꿀 때는 `onField(칸, 값)`. 날짜 값은 "yyyy-MM-dd"(빈 글 = 지움)로 넘긴다.
 */
import { memo } from "react";
import { DETAIL_TABLE_STYLE, DETAIL_LABEL_CELL, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { DatePicker, Input, Radio } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { USE_YN_HEADER } from "@/page-components/_common/code-labels";
import { useUseYnOptions } from "@/page-components/_common/use-yn";
import { ROLE_ID_MAX } from "../commPermBench/roleRules";

export type RoleGrpFieldKey = "ROLE_GROUP_ID" | "ROLE_GROUP_NM" | "ROLE_GROUP_DESC" | "USE_TP" | "START_ACTIVE_DATE" | "END_ACTIVE_DATE";

export type RoleGrpFieldValues = Partial<Record<RoleGrpFieldKey, unknown>>;

/** 역할 그룹 ID 최대 길이 = DB 칸 길이(역할 ID 와 같은 30자, 서버도 같은 값으로 거절). */
export const ROLE_GROUP_ID_MAX = ROLE_ID_MAX;
/** 역할 그룹 이름·설명 최대 길이(AsIs xfdl maxlength, 역할 그룹 관리·작업대 공통). */
export const ROLE_GROUP_NM_MAX = 100;
export const ROLE_GROUP_DESC_MAX = 100;


/** As-Is `yyyyMMdd`(8자)·ISO → `yyyy-MM-dd`. */
export function toRoleGrpDateValue(raw: unknown): string {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s || s === "null") return "";
  if (s.includes("T")) return s.slice(0, 10);
  if (s.length >= 10 && s.charAt(4) === "-" && s.charAt(7) === "-") return s.slice(0, 10);
  if (s.length === 8 && /^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s;
}

const str = (v: unknown): string => (v == null ? "" : String(v));

export interface RoleGrpDetailFieldsProps {
  value: RoleGrpFieldValues;
  onField: (field: RoleGrpFieldKey, value: string) => void;
  /** 새 그룹(아직 DB 에 없음) — ID 를 입력한다. */
  isNew: boolean;
  variant: "screen" | "bench";
  errors?: Partial<Record<RoleGrpFieldKey, string>>;
  disabled?: boolean;
  /** 작업대: 사용 여부를 고칠 수 있는가(서버가 초안 ROLEGROUP UPD 사용 여부를 받을 때). 기본 = 고칠 수 있음. */
  useEditable?: boolean;
}

export const RoleGrpDetailFields = memo(function RoleGrpDetailFields({
  value,
  onField,
  isNew,
  variant,
  errors = {},
  disabled = false,
  useEditable = true,
}: RoleGrpDetailFieldsProps) {
  const bench = variant === "bench";
  // 사용 여부 이름 = 마스터 코드 USE_YN(조회 실패 때 사용 · 미사용).
  const { options: useYnOptions } = useUseYnOptions();
  return (
    <table style={DETAIL_TABLE_STYLE}>
      <tbody>
        {/* D-001 역할 그룹 ID — 신규 행만 편집 (PK / V-004 필수) */}
        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_ID" label="역할 그룹 ID" required /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Input
              value={str(value.ROLE_GROUP_ID)}
              maxLength={ROLE_GROUP_ID_MAX}
              readOnly={!isNew}
              disabled={disabled}
              error={errors.ROLE_GROUP_ID}
              onChange={(v: string) => onField("ROLE_GROUP_ID", v)}
              aria-label="역할 그룹 ID"
              autoComplete="off"
            />
          </td>
        </tr>
        {/* D-002 BIZ SYSTEM 콤보 폐기 (정책 #1) */}
        {/* D-003 역할 그룹명 (xfdl:240 maxlength=100) */}
        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_NM" label="역할 그룹명" required={bench} /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Input
              value={str(value.ROLE_GROUP_NM)}
              maxLength={ROLE_GROUP_NM_MAX}
              disabled={disabled}
              error={errors.ROLE_GROUP_NM}
              onChange={(v) => onField("ROLE_GROUP_NM", v)}
              aria-label="역할 그룹명"
              autoComplete="off"
            />
          </td>
        </tr>
        {/* D-004 역할 그룹 설명 (xfdl:260 maxlength=100) */}
        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_DESC" label="역할 그룹 설명" /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Input
              value={str(value.ROLE_GROUP_DESC)}
              maxLength={ROLE_GROUP_DESC_MAX}
              disabled={disabled}
              error={errors.ROLE_GROUP_DESC}
              onChange={(v) => onField("ROLE_GROUP_DESC", v)}
              aria-label="역할 그룹 설명"
            />
          </td>
        </tr>
        {/* D-005 사용 여부 — Radio. 이름은 마스터 코드 USE_YN(2026-12-15, 옛 Yes/No) */}
        <tr>
          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="USE_TP" label={USE_YN_HEADER} /></th>
          <td style={DETAIL_VALUE_CELL}>
            <Radio
              name="USE_TP"
              value={str(value.USE_TP) || "Y"}
              options={useYnOptions}
              disabled={disabled || (bench && (isNew || !useEditable))}
              onChange={(v) => onField("USE_TP", v)}
            />
          </td>
        </tr>
        {!bench && (
          <>
            {/* D-006 유효 개시일 — DatePicker (xfdl:259 cal_start_active_date) */}
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="START_ACTIVE_DATE" label="유효 개시일" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <DatePicker
                  value={toRoleGrpDateValue(value.START_ACTIVE_DATE)}
                  disabled={disabled}
                  onChange={(iso) => onField("START_ACTIVE_DATE", iso ?? "")}
                />
              </td>
            </tr>
            {/* D-007 유효 기한일 — DatePicker (xfdl:239 cal_end_active_date) */}
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="END_ACTIVE_DATE" label="유효 기한일" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <DatePicker
                  value={toRoleGrpDateValue(value.END_ACTIVE_DATE)}
                  disabled={disabled}
                  onChange={(iso) => onField("END_ACTIVE_DATE", iso ?? "")}
                />
              </td>
            </tr>
          </>
        )}
      </tbody>
    </table>
  );
});
