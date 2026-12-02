"use client";

/**
 * commPermBench 화면 안 작은 부품 — 칸 껍데기·역할 칩·상태 꼬리표·원래 프로그램 링크 아이콘.
 * 업무(역할·그룹) 이름을 읽으므로 화면 폴더에 둔다.
 */
import { createContext, memo, useContext, type ReactNode } from "react";
import { IconChevronsLeft, IconEye, IconEyeOff, IconPencil } from "@tabler/icons-react";
import { Button } from "@dk-oasis/shared/form";
import { SortToggle, type SortState } from "@dk-oasis/shared/sort-toggle";
import { legacyTip, openLegacy, type LegacyMode, type LegacyTarget } from "./nav";
import { COL_SORT_OPTIONS, roleColorIndex, roleInitial, type BenchIndex, type ColSortKey } from "./model";

/** 작업대 자료 색인 + 3단계 링크 사용 여부. 자료를 다 읽은 뒤에만 그린다. */
export interface BenchCtx {
  /** 초안을 얹은 색인(칸·체크가 보는 값). */
  bench: BenchIndex;
  /** 서버 현재 값 색인(초안 차이 꼬리표의 기준). */
  base: BenchIndex;
  canLink: boolean;
  /** 로그인한 관리자가 SYSADMIN 인가 — 아니면 SYSADMIN 이 걸린 소속 체크를 잠근다. */
  isSysadmin: boolean;
  /**
   * 원래 프로그램 대신 작업대 창으로 여는 대상(사용자·폴더 — 바로 저장). 그 화면 저장 권한이 있을 때만 page 가 넣는다.
   * 없거나 대상이 빠져 있으면 링크 아이콘은 원래 프로그램을 연다.
   */
  popup?: { targets: ReadonlySet<LegacyTarget>; open: (target: LegacyTarget, mode: LegacyMode, id?: string) => void };
  /** 편집 버튼을 흐리게 할 때 보일 이유(D35). 편집할 수 있으면 null 또는 없음. */
  editBlocked?: string | null;
}

export const BenchContext = createContext<BenchCtx | null>(null);

/** 편집 버튼을 못 쓸 때 기본 이유(page 가 이유를 넣지 않은 시험 · 옛 호출). */
export const EDIT_BLOCKED_DEFAULT = "지금은 고칠 수 없습니다";

/**
 * 버튼 이유 말풍선(D35). 흐린(disabled) 버튼은 마우스 이벤트를 받지 않아 title 이 뜨지 않는 브라우저가 있다 →
 * 감싼 span 에 title 을 둔다. tip 이 없으면 감싸지 않는다.
 */
export function Why({ tip, children }: { tip?: string | null; children: ReactNode }) {
  return tip ? (
    <span className="pb-why" title={tip}>
      {children}
    </span>
  ) : (
    <>{children}</>
  );
}

export function useBench(): BenchCtx {
  const v = useContext(BenchContext);
  if (!v) throw new Error("BenchContext 가 없습니다.");
  return v;
}

/** 칸 접기 상태 — page 가 넣는다. 키 = 칸 키(groups·roles·menu, ResizableColumns 칸 키와 같다). */
export interface FoldCtx {
  folded: ReadonlySet<string>;
  toggle: (key: string) => void;
}

export const FoldContext = createContext<FoldCtx | null>(null);

export function Panel({ title, icon, count, icons, hint, children, bodyClassName = "pb-scroll", head, fold }: {
  title?: ReactNode;
  /** 제목 앞 칸 아이콘. 접을 수 있는 칸이면 이 아이콘이 접기 단추이고, 접은 띠에도 이 아이콘만 남는다. */
  icon?: ReactNode;
  count?: ReactNode;
  icons?: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  bodyClassName?: string;
  /** 머리 줄을 통째로 바꾼다(미리보기). */
  head?: ReactNode;
  /** 칸 접기 키. 주고 FoldContext 가 있으면 제목 앞 아이콘을 누르면 칸을 좁은 띠로 접는다. */
  fold?: string;
}) {
  const foldCtx = useContext(FoldContext);
  const foldKey = !head && fold && foldCtx ? fold : null;
  const name = typeof title === "string" ? title : "이 칸";
  if (foldKey && foldCtx?.folded.has(foldKey)) {
    const tip = `「${name}」 칸 펴기`;
    return (
      <section className="pb-panel is-folded" data-testid={`pb-fold-${foldKey}`}>
        <button type="button" className="pb-foldbar" title={tip} aria-label={tip} aria-expanded={false} onClick={() => foldCtx.toggle(foldKey)}>
          <span className="pb-hicon" aria-hidden>
            {icon}
          </span>
        </button>
      </section>
    );
  }
  return (
    <section className="pb-panel">
      {head ?? (
        <div className="pb-panel-head">
          {foldKey && foldCtx ? (
            <button
              type="button"
              className="pb-hicon"
              title={`「${name}」 칸 접기`}
              aria-label={`「${name}」 칸 접기`}
              aria-expanded
              data-testid={`pb-foldbtn-${foldKey}`}
              onClick={() => foldCtx.toggle(foldKey)}
            >
              {icon ?? <IconChevronsLeft size={16} stroke={2} aria-hidden />}
            </button>
          ) : (
            icon && (
              <span className="pb-hicon" aria-hidden>
                {icon}
              </span>
            )
          )}
          <h3>{title}</h3>
          {count !== undefined && <span className="pb-count">{count}</span>}
          {icons && <span className="pb-icobtns">{icons}</span>}
        </div>
      )}
      {hint && <div className="pb-colhint">{hint}</div>}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export const RoleChip = memo(function RoleChip({ roleId, off = false, className = "" }: { roleId: string; off?: boolean; className?: string }) {
  const { bench } = useBench();
  const name = bench.roleById.get(roleId)?.ROLE_NM ?? roleId;
  return <span className={`pb-rchip pb-rc${roleColorIndex(bench.roleOrder, roleId)}${off ? " is-off" : ""} ${className}`.trim()}>{name}</span>;
});

export function GroupChip({ groupId }: { groupId: string }) {
  const { bench } = useBench();
  return <span className="pb-gchip">{bench.groupById.get(groupId)?.ROLE_GROUP_NM ?? groupId}</span>;
}

/** 칩 범례 줄(D35) — 칸 안 칩의 뜻. 칩 모양은 칸과 같은 StatusTag · 팀 칩. */
const LEGEND: readonly { kind: "add" | "del" | "mod" | "block" | "team"; chip: string; text: string }[] = [
  { kind: "del", chip: "동일", text: "권한이 같은 역할이 있음" },
  { kind: "block", chip: "유사 n%", text: "권한이 90% 이상 같은 역할이 있음" },
  { kind: "block", chip: "폴더 N곳", text: "메뉴 폴더 여러 곳(참고)" },
  { kind: "team", chip: "팀", text: "팀 표준으로 받음" },
  { kind: "add", chip: "새", text: "초안에서 만듦" },
  { kind: "add", chip: "넣음", text: "초안에서 넣음" },
  { kind: "del", chip: "뺌", text: "초안에서 뺌" },
  { kind: "block", chip: "사용 안 함", text: "쓰지 않는 역할 · 그룹" },
];

export const ChipLegend = memo(function ChipLegend() {
  return (
    <div className="pb-legend pb-small pb-muted" role="note" aria-label="칩 뜻">
      <span>칩 뜻</span>
      {LEGEND.map((l) => (
        <span key={l.chip}>
          {l.kind === "team" ? <span className="pb-teamchip">{l.chip}</span> : <StatusTag kind={l.kind}>{l.chip}</StatusTag>} {l.text}
        </span>
      ))}
    </div>
  );
});

/** 상태 꼬리표. kind: add·del·mod·block. */
export function StatusTag({ kind, children, title }: { kind: "add" | "del" | "mod" | "block"; children: ReactNode; title?: string }) {
  return (
    <span className={`pb-st ${kind}`} title={title}>
      {children}
    </span>
  );
}

/**
 * 칸 머리 아이콘 = 원래 프로그램 링크(↗). 3단계(f4) 전에는 그려 두되 누를 수 없다.
 * 시안은 1·2단계에서 이 아이콘을 숨긴다(body[data-phase] CSS). 여기서는 지시대로 보이되 비활성으로 둔다.
 */
export const LegacyIconButton = memo(function LegacyIconButton({ target, mode, id, label, icon, disabled = false }: {
  target: LegacyTarget;
  mode: LegacyMode;
  id?: string | null;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
}) {
  const { canLink, popup } = useBench();
  const viaPopup = !!popup?.targets.has(target);
  const tip = viaPopup ? `${label} — 창에서 고치고 바로 저장합니다` : legacyTip(target, label);
  return (
    <Button
      size="mini"
      className="pb-go"
      ariaLabel={tip}
      title={canLink ? tip : `${tip} (3단계에서 엽니다)`}
      disabled={!canLink || disabled}
      onClick={() => (viaPopup ? popup!.open(target, mode, id ?? undefined) : openLegacy(target, mode, id ?? undefined))}
    >
      {icon}
    </Button>
  );
});

/** 메뉴 칸 폴더 줄의 연필 = 「폴더 편집」 창(메뉴 관리 폴더 저장 권한이 있을 때) 또는 메뉴 관리 링크. */
export function FolderPen({ folderId, name, canLink }: { folderId: string; name: string; canLink: boolean }) {
  const { popup } = useBench();
  const viaPopup = !!popup?.targets.has("folder");
  const tip = viaPopup ? `${name} 폴더 이름·표시 — 창에서 고치고 바로 저장합니다` : legacyTip("folder", `${name} 폴더 이름`);
  return (
    <button
      type="button"
      className="pb-pen pb-go"
      aria-label={tip}
      title={canLink ? tip : `${tip} (3단계에서 엽니다)`}
      disabled={!canLink}
      data-pb-stop="1"
      onClick={(e) => {
        e.stopPropagation();
        if (viaPopup) popup!.open("folder", "edit", folderId);
        else openLegacy("folder", "edit", folderId);
      }}
    >
      <IconPencil size={13} stroke={2} aria-hidden />
    </button>
  );
}

/**
 * 사람 기준 항목의 눈 아이콘(2026-12-01) — 미리보기 계산만 바꾼다(초안·DB 는 그대로).
 * - 받은 것(held): 켜짐 = 넣음(기본), 누르면 뺌(주황).
 * - 안 받은 것: 꺼짐(흐림, 기본), 누르면 받았다고 보고 더함(초록).
 * 줄 고르기·체크로 번지지 않게 이벤트를 멈춘다.
 */
export function SimEye({ held, active, name, onToggle }: { held: boolean; active: boolean; name: string; onToggle: () => void }) {
  const tip = held
    ? active
      ? `「${name}」 미리보기 계산에서 뺐습니다(초안·DB 는 그대로) — 누르면 다시 넣습니다`
      : `「${name}」 미리보기 계산에서 빼고 보기(초안·DB 는 그대로)`
    : active
      ? `「${name}」 받았다고 보고 미리보기를 계산하는 중(초안·DB 는 그대로) — 누르면 뺍니다`
      : `「${name}」 받았다고 보고 미리보기 계산(초안·DB 는 그대로)`;
  const shown = held !== active;
  const cls = held ? (active ? " is-off" : "") : active ? " is-add" : " is-idle";
  return (
    <button
      type="button"
      className={`pb-eye${cls}`}
      aria-label={tip}
      aria-pressed={shown}
      title={tip}
      data-pb-stop="1"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {shown ? <IconEye size={14} stroke={2} aria-hidden /> : <IconEyeOff size={14} stroke={2} aria-hidden />}
    </button>
  );
}

/** 역할 그룹 한 글자 칩(미리보기 메뉴 줄 끝 역할 칩과 같은 모양). 색 = 그룹 목록 순서. */
export function GroupInitials({ groupIds, title }: { groupIds: readonly string[]; title?: (names: string) => string }) {
  const { bench } = useBench();
  if (!groupIds.length) return null;
  const nm = (g: string) => bench.groupById.get(g)?.ROLE_GROUP_NM ?? g;
  return (
    <span className="pb-gones" title={title?.(groupIds.map(nm).join(", "))}>
      {groupIds.map((g) => (
        <span key={g} className={`pb-rchip pb-rone pb-rc${Math.max(0, bench.groups.findIndex((x) => x.ROLE_GROUP_ID === g)) % 12}`}>
          {roleInitial(nm(g))}
        </span>
      ))}
    </span>
  );
}

/** 첫 칸의 「사람 | 팀」 고르기(4단계). */
export function PeopleModeToggle({ team, onChange }: { team: boolean; onChange: (team: boolean) => void }) {
  return (
    <span className="pb-modes" role="group" aria-label="사람·팀 모드">
      <Button size="mini" variant={team ? undefined : "primary"} aria-pressed={!team} onClick={() => onChange(false)}>
        사람
      </Button>
      <Button size="mini" variant={team ? "primary" : undefined} aria-pressed={team} onClick={() => onChange(true)}>
        팀
      </Button>
    </span>
  );
}

/** 칸 머리 정렬 단추(ID·이름, 오름·내림). 상태는 칸이 쥔다. */
export const ColSort = memo(function ColSort({ label, value, onChange, testId }: {
  label: string;
  value: SortState<ColSortKey>;
  onChange: (next: SortState<ColSortKey>) => void;
  testId: string;
}) {
  return <SortToggle options={COL_SORT_OPTIONS} value={value} onChange={onChange} aria-label={label} testId={testId} />;
});
