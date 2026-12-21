"use client";

/**
 * 「선택한 컬럼」 의 「맵핑 — 사전 컬럼에 연결」 칸(시안 1-B) — 사람이 기존 컬럼(테이블 행)을 컬럼 사전 컬럼에 잇는다(사람 지정 맵핑, B-009·B-010).
 *
 * - 대상 행: 「관련 테이블에서 체크한 행 n개」 또는 「이 컬럼명 전체 n행」(제외·보류 행은 서버가 뺀다). 관련 테이블에서 체크하면 체크한 행으로 바뀐다.
 * - 두 방법을 단추 묶음으로 고른다.
 *   - [새 이름으로 등록]: 새 논리명·물리명을 고쳐 [컬럼 등록 대상으로] 담는다(`mapSave` 새 이름). 사전 컬럼은 만들지 않는다 —
 *     이름은 사람 지정 이름으로 남고 「등록 대상」 탭 [모두 등록]이 사전 컬럼을 만들고 맵핑한다. 이름이 사전 컬럼과 같으면(물리명·논리명)
 *     [맵핑 등록]으로 바로 잇는다. 이름이 없거나 `***` 가 있으면 이름 없이 담는다(`targetAdd`).
 *   - [사전 컬럼 고르기]: [사전 컬럼 찾기]로 있는 컬럼을 골라 [맵핑 등록]으로 바로 잇는다 — 분해 결과·상태와 관계없이 고를 수 있다.
 *     [컬럼 등록 대상으로]는 이름 없이 담는다(`targetAdd`).
 * - 이미 담은 사람 지정 이름(`view.regName`)이 있으면 그 이름으로 칸을 채우고 「사람 지정 이름」 배지를 보인다.
 * - 단추는 대상이 없거나 대상 행이 모두 확정 맵핑이면 꺼진다.
 * - 등록 판정의 단추(추천으로 이름 고치기·이 사전 컬럼에 맵핑·사전 컬럼 찾기)는 핸들(`LegacyMapPartHandle`)로 이 칸을 바꾼다.
 * - 입력 값·고른 컬럼은 이 컴포넌트만 갖는다(가이드 R12). 확인 창·서버 호출·다시 조회는 부모(LegacyTab)가 한다.
 */
import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useState, type CSSProperties } from "react";

import { Badge, Button, Input, NoticeBox, Radio, SegmentedControl } from "@dk-oasis/shared/form";
import { ColumnPickModal } from "@/layout/ColumnPickModal";
import { dictPickKeyword } from "./MapHelpers";
import type { ColumnInfo } from "@/layout/types";

import { dictSearch, toPickRow, type DictPickRow } from "./api";
import {
  draftFromSuggest,
  groupMaps,
  hasPlaceholder,
  isMapLocked,
  mapNameText,
  mapStatBadge,
  mapTargetInfo,
  mapTargetOf,
  mapTargetRows,
  remapLines,
  unmappedCount,
  type MapDraft,
  type MapPicked,
  type MapScope,
} from "./helpers";
import { useDictByPhys } from "./LegacyDictHook";
import type { LegacyTableRow, MapEntry, MapTarget, TargetParams, ViewResult } from "./types";

/** 부모에게 넘기는 맵핑 등록 계획 — 확인 창 글과 요청 값. */
export interface MapSavePlan {
  scope: MapScope;
  target: MapTarget;
  /** 알림에 쓸 사전 컬럼 이름(논리명, 없으면 물리명). */
  name: string;
  /** 확인 창에 쓸 `논리명 (물리명)`. */
  label: string;
  /** 대상 물리명(강제 맵핑 확인 문구용). */
  phys: string;
  /** 맵핑할 행 수(체크한 행 수 또는 제외·보류 뺀 행 수). */
  count: number;
  /** 다시 맵핑하면 바뀌는 맵핑(옛 → 새). */
  remaps: string[];
  /** 새 이름으로 보내는지(있는 컬럼을 고르지 않음). */
  typed: boolean;
  /** 새 이름에 `***` 가 있는지(늘 false — `***` 면 이름 없이 담는다). */
  placeholder: boolean;
  /** 새 이름을 등록 대상에 담는가(사전 컬럼을 만들지 않음). false 면 있는 사전 컬럼에 바로 잇는다. */
  stage: boolean;
}

/** 부모에게 넘기는 맵핑 해제 계획. */
export interface MapCancelPlan {
  scope: MapScope;
  /** 해제할 행 수(지금 맵핑된 대상 행). */
  count: number;
}

/** 등록 판정 단추가 부르는 동작. */
export interface LegacyMapPartHandle {
  /** [새 이름으로 등록] 으로 바꾸고 이름을 채운다(추천으로 이름 고치기). */
  fill: (logical: string, phys: string) => void;
  /** [사전 컬럼 고르기] 로 바꾸고 그 컬럼을 고른다. */
  pick: (col: MapPicked) => void;
  /** [사전 컬럼 고르기] 로 바꾸고 사전 컬럼 찾기 창을 연다. */
  openDict: () => void;
}

export interface LegacyMapPartProps {
  /** 고른 컬럼 상세(found=true). */
  view: ViewResult;
  /** 관련 테이블 지금 행(체크한 행의 지금 맵핑을 본다). */
  tables: readonly LegacyTableRow[];
  checkedIds: readonly number[];
  /** 이 컬럼명의 제외·보류 아닌 행 수(「전체」 필터 응답에서 센다). view.maps 가 없을 때만 쓴다. */
  mappableCnt: number | null;
  canSave: boolean;
  canCancel: boolean;
  /** 컬럼 등록 대상 넣기 권한(`targetAdd`). */
  canTarget: boolean;
  busy: boolean;
  onSave: (plan: MapSavePlan) => void;
  onCancel: (plan: MapCancelPlan) => void;
  /** [컬럼 등록 대상으로] — 대상 행(체크한 행 ID 또는 컬럼명). */
  onTarget: (params: TargetParams) => void;
}

type Mode = "new" | "pick";

const MODE_OPTIONS = [
  { value: "new", label: "새 이름으로 등록" },
  { value: "pick", label: "사전 컬럼 고르기" },
];

export const PLACEHOLDER_BLOCK = "*** 자리는 미등록 낱말. 이 이름으로는 담지 않음(이름 없이 담음) — 낱말을 등록하거나, 추천으로 이름을 고치거나, [사전 컬럼 고르기] 사용";

/** 새 이름을 담을 때의 도움말. */
export const STAGE_HELP = "새 이름은 「등록 대상」 탭 [모두 등록]에서 한 번에 사전 컬럼으로 만들고 맵핑합니다";

const ROW_GAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const FIELDS: CSSProperties = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)", alignItems: "flex-end" };
const FIELD: CSSProperties = { display: "flex", flexDirection: "column", gap: 2, width: 220, maxWidth: "100%" };
const MUTED: CSSProperties = { color: "var(--color-text-secondary)", fontSize: "var(--font-size-sm)" };
const MONO: CSSProperties = { fontFamily: "var(--font-family-mono)" };
const PICKED: CSSProperties = {
  padding: "4px 10px",
  borderRadius: "var(--radius-sm, 6px)",
  border: "1px solid var(--color-primary)",
  background: "var(--color-primary-soft)",
  display: "inline-flex",
  gap: 6,
  alignItems: "center",
};

async function searchDict(keyword: string): Promise<ColumnInfo[]> {
  return (await dictSearch(keyword)).map(toPickRow);
}

/** 처음 입력 값 — 담아 둔 사람 지정 이름, 없으면 제안 값. */
function initialDraft(view: ViewResult): MapDraft {
  const r = view.regName;
  return r?.phys ? { logical: r.logical ?? "", phys: r.phys } : draftFromSuggest(view.suggest);
}

/** 고른 컬럼이 없을 때 처음 모드 — 제안 이름이 사전에 있으면 그 컬럼을 고른 상태로 연다(시안 1-B). 사람 지정 이름이 있으면 새 이름. */
function initialPick(view: ViewResult): MapPicked | null {
  if (view.regName?.phys) return null;
  const s = view.suggest;
  return s?.dictColId != null ? { colId: s.dictColId, columnName: s.logical ?? "", physName: s.phys ?? "" } : null;
}

export const LegacyMapPart = memo(
  forwardRef<LegacyMapPartHandle, LegacyMapPartProps>(function LegacyMapPart(
    { view, tables, checkedIds, mappableCnt, canSave, canCancel, canTarget, busy, onSave, onCancel, onTarget },
    ref,
  ) {
    const suggest = view.suggest ?? null;
    const [draft, setDraft] = useState<MapDraft>(() => initialDraft(view));
    const [picked, setPicked] = useState<MapPicked | null>(() => initialPick(view));
    const [mode, setMode] = useState<Mode>(() => (initialPick(view) ? "pick" : "new"));
    const [picking, setPicking] = useState(false);
    const hasChecked = checkedIds.length > 0;
    const [scope, setScope] = useState<MapScope>(hasChecked ? "checked" : "column");

    // 새 상세가 오면(다른 컬럼·저장 뒤 다시 조회) 제안 값으로 다시 채운다.
    useEffect(() => {
      const p = initialPick(view);
      setDraft(initialDraft(view));
      setPicked(p);
      setMode(p ? "pick" : "new");
    }, [view]);

    // 체크한 행이 있으면 「체크한 행」, 체크를 모두 풀면 「이 컬럼명 전체」.
    useEffect(() => {
      setScope(hasChecked ? "checked" : "column");
    }, [hasChecked]);

    useImperativeHandle(
      ref,
      () => ({
        fill: (logical, phys) => {
          setDraft({ logical, phys });
          setMode("new");
        },
        pick: (col) => {
          setPicked(col);
          setMode("pick");
        },
        openDict: () => {
          setMode("pick");
          setPicking(true);
        },
      }),
      [],
    );

    // 새 이름의 물리명이 사전에 있는지(입력이 멈춘 뒤 한 번) · 고른 컬럼의 도메인.
    const draftDict = useDictByPhys(mode === "new" ? draft.phys : null, 300);
    const pickedDict = useDictByPhys(mode === "pick" ? picked?.physName : null);

    const maps = useMemo<MapEntry[]>(() => view.maps ?? [], [view.maps]);
    const groups = useMemo(() => groupMaps(maps), [maps]);
    const unmapped = unmappedCount(maps);
    const rows = useMemo(() => mapTargetRows<{ lgcColId: number; colId?: number | null; colName?: string | null; colPhys?: string | null; mapStat?: string | null; procStat?: string | null }>(scope, checkedIds, tables, maps), [checkedIds, maps, scope, tables]);
    const count = scope === "checked" ? checkedIds.length : maps.length > 0 ? rows.length : (mappableCnt ?? view.tableCnt ?? 0);
    const mappedInTarget = rows.filter((r) => r.colId != null).length;
    const locked = isMapLocked(rows);

    const blocked = mode === "new" && hasPlaceholder(draft.logical, draft.phys);
    const target: MapTarget | null = mode === "pick" ? (picked ? { colId: picked.colId } : null) : blocked ? null : mapTargetOf(null, draft, suggest);
    const info = mode === "pick" && picked ? mapTargetInfo(picked, draft, suggest) : mapTargetInfo(null, draft, suggest);
    const pickedName = pickedDict && picked && pickedDict.colId === picked.colId ? pickedDict.columnName : (picked?.columnName ?? "");
    // 새 이름이 사전 컬럼과 같으면(제안 그대로 또는 같은 물리명·같은 논리명) 담지 않고 바로 잇는다.
    const sameDict = mode === "new" && draftDict != null && draftDict.columnName === draft.logical.trim();
    const linkNow = target != null && ("colId" in target || sameDict);
    const stage = mode === "new" && target != null && !linkNow;
    const canRegister = canSave && !busy && !locked && count > 0 && target != null;
    const targetParams = (): TargetParams => (scope === "checked" ? { lgcColIds: [...checkedIds] } : { columnNames: [view.columnName] });
    const regName = view.regName?.phys ? view.regName : null;

    const save = () => {
      if (!target) return;
      const name = mode === "pick" ? pickedName : info.name;
      onSave({
        scope,
        target,
        name: name || info.phys,
        label: mapNameText(name, info.phys),
        phys: info.phys,
        count,
        remaps: remapLines(rows, { ...info, name }),
        typed: mode === "new",
        placeholder: false,
        stage,
      });
    };

    const setField = (k: keyof MapDraft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));
    const scopeOptions = [
      { value: "checked", label: `관련 테이블에서 체크한 행 ${checkedIds.length.toLocaleString()}개` },
      { value: "column", label: `이 컬럼명 전체 ${(view.tableCnt ?? 0).toLocaleString()}행` },
    ];
    const existsText =
      draftDict && mode === "new"
        ? `사전에 같은 물리명 「${mapNameText(draftDict.columnName, draftDict.physName)}」 있음 — ${
            draftDict.columnName !== draft.logical.trim() ? "논리명이 달라 담을 때 한 번 더 확인(그 컬럼에 강제 연결 가능)" : "[맵핑 등록]으로 그 컬럼에 바로 연결"
          }`
        : "";

    return (
      <>
        <div style={ROW_GAP}>
          <span style={MUTED}>대상 행</span>
          <Radio aria-label="맵핑 대상 행" value={scope} onChange={(v) => setScope(v as MapScope)} options={scopeOptions} />
        </div>

        <div>
          <SegmentedControl value={mode} onChange={(v) => setMode(v as Mode)} options={MODE_OPTIONS} ariaLabel="맵핑 방법" testId="lgc-map-mode" />
        </div>

        {mode === "new" ? (
          <>
            <div style={FIELDS}>
              <label style={FIELD}>
                <span style={MUTED}>새 논리명</span>
                <Input data-testid="lgc-map-logical" aria-label="새 논리명" value={draft.logical} onChange={setField("logical")} maxLength={200} disabled={!canSave} />
              </label>
              <label style={FIELD}>
                <span style={MUTED}>새 물리명</span>
                <Input data-testid="lgc-map-phys" aria-label="새 물리명" value={draft.phys} onChange={setField("phys")} maxLength={50} disabled={!canSave} style={MONO} />
              </label>
              <span style={MUTED}>{regName ? "담아 둔 사람 지정 이름으로 채움 · 고칠 수 있음" : "제안 값으로 채움 · 고칠 수 있음"}</span>
            </div>
            {regName ? (
              <div style={ROW_GAP} data-testid="lgc-map-regname">
                <Badge label="사람 지정 이름" tone="primary" />
                <span>{mapNameText(regName.logical, regName.phys)}</span>
                <span style={MUTED}>· 등록 대상에 {regName.rowCnt.toLocaleString()}행 담김</span>
              </div>
            ) : null}
            {blocked ? (
              <NoticeBox tone="warning" testId="lgc-map-placeholder">
                {PLACEHOLDER_BLOCK}
              </NoticeBox>
            ) : null}
            {existsText ? (
              <NoticeBox tone="primary" testId="lgc-map-exists">
                {existsText}
              </NoticeBox>
            ) : null}
          </>
        ) : (
          <div style={ROW_GAP}>
            {picked ? (
              <span style={PICKED} data-testid="lgc-map-picked">
                <span>{pickedName}</span>
                <span style={MONO}>{picked.physName}</span>
                {pickedDict?.domainName ? <span style={MUTED}>· {pickedDict.domainName}</span> : null}
              </span>
            ) : null}
            <Button size="sm" onClick={() => setPicking(true)} disabled={!canSave}>
              사전 컬럼 찾기
            </Button>
            <span style={MUTED}>분해 결과·상태와 관계없이 고를 수 있음(사람 지정 맵핑)</span>
          </div>
        )}

        {scope === "checked" && !hasChecked ? <div style={MUTED}>관련 테이블에서 맵핑할 행을 체크하세요.</div> : null}
        {locked ? <div style={MUTED}>대상 행이 모두 확정 맵핑입니다. 바꾸려면 변환 규칙에서 확정을 해제하세요.</div> : null}
        {mode === "new" && !linkNow ? <div style={MUTED} data-testid="lgc-map-stage-help">{target ? STAGE_HELP : "이름 없이 담습니다 — 「등록 대상」 탭에서 이름을 정합니다"}</div> : null}

        <div style={ROW_GAP}>
          {mode === "pick" || linkNow ? (
            <Button size="sm" variant="primary" onClick={save} disabled={!canRegister} aiPress="never">
              맵핑 등록
            </Button>
          ) : null}
          <Button size="sm" onClick={() => onCancel({ scope, count: mappedInTarget })} disabled={!canCancel || busy || mappedInTarget === 0} aiPress="never">
            맵핑 해제
          </Button>
          {stage ? (
            <Button size="sm" variant="primary" onClick={save} disabled={!canRegister} aiPress="never">
              컬럼 등록 대상으로
            </Button>
          ) : (
            <Button size="sm" onClick={() => onTarget(targetParams())} disabled={!canTarget || busy || count === 0} aiPress="never">
              컬럼 등록 대상으로
            </Button>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="lgc-map-current">
          <div style={MUTED}>지금 맵핑 — 테이블 행 단위. 같은 컬럼명도 행마다 다른 사전 컬럼 가능</div>
          {groups.length === 0 && unmapped === 0 ? <div style={MUTED}>맵핑한 행이 없습니다.</div> : null}
          <ul style={{ margin: 0, paddingLeft: "var(--spacing-md)" }} data-testid="lgc-map-groups">
            {groups.map((g) => {
              const b = mapStatBadge(g.stat);
              return (
                <li key={g.colId}>
                  <span style={ROW_GAP}>
                    <span style={MONO}>{view.columnName}</span> <span>→</span> <strong>{g.colName ?? ""}</strong>{" "}
                    <span style={MONO}>{g.colPhys ?? ""}</span> {b ? <Badge label={b.label} tone={b.tone} /> : null}{" "}
                    <span style={MUTED}>{g.rowCnt.toLocaleString()}행</span>
                  </span>
                </li>
              );
            })}
            {unmapped > 0 ? (
              <li>
                <span style={ROW_GAP}>
                  <span style={MONO}>{view.columnName}</span> <span>→ —</span> <Badge label="맵핑 안 됨" tone="neutral" />{" "}
                  <span style={MUTED}>{unmapped.toLocaleString()}행</span>
                </span>
              </li>
            ) : null}
          </ul>
        </div>

        <ColumnPickModal
          gridId="modal-lgcDictPick"
          open={picking}
          initialKeyword={dictPickKeyword(draft.phys, view.columnName)}
          onClose={() => setPicking(false)}
          search={searchDict}
          onPick={(c) => {
            const r = c as DictPickRow;
            setPicked({ colId: r.colId, columnName: r.COLUMN_NAME, physName: r.PHYS_NAME });
            setMode("pick");
          }}
        />
      </>
    );
  }),
);
