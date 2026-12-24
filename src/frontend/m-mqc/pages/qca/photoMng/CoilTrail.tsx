"use client";

/** 코일 이력 — 원재료부터 마지막 코일까지 공정 순서로 늘어놓고 공정마다 찍은 사진을 편다. */
import { Button, LinkButton, NoticeBox } from "@dk-oasis/shared/form";
import { ImageStrip } from "@dk-oasis/shared/image-gallery";
import type { CoilHistory, Photo } from "./photo-api";
import { toStripItem } from "./photo-model";
import type { TrailRow } from "./folder-model";

const STYLE_HREF = "mqc-coil-trail";
const CSS = `
.mqc-trail { list-style: none; margin: 0; padding: 0; }
.mqc-trail-row { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: var(--spacing-md); padding: 0 var(--spacing-lg); }
.mqc-trail-row[data-found="true"] { background: var(--color-primary-soft); }
.mqc-trail-line { position: relative; display: flex; justify-content: center; }
.mqc-trail-line::before { content: ""; position: absolute; top: 0; bottom: 0; border-left: 2px solid var(--color-border-medium); }
.mqc-trail-row[data-first="true"] .mqc-trail-line::before { top: 50%; }
.mqc-trail-row[data-end="true"] .mqc-trail-line::before { bottom: 50%; }
.mqc-trail-no { position: relative; align-self: center; display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 28px; height: 28px; border: 2px solid var(--color-border-hover); border-radius: 50%; background: var(--color-bg); font-size: var(--font-size-sm); font-weight: 600; font-variant-numeric: tabular-nums; }
.mqc-trail-row[data-found="true"] .mqc-trail-no { border-color: var(--color-primary); background: var(--color-primary); color: var(--color-bg); }
.mqc-trail-body { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-xs) var(--spacing-lg); min-height: 44px; padding: var(--spacing-sm) 0; border-bottom: 1px solid var(--color-border-light); font-size: var(--font-size-md); }
.mqc-trail-proc { flex: 0 0 104px; font-weight: 600; }
.mqc-trail-sub { display: block; font-size: var(--font-size-xs); font-weight: 400; color: var(--color-text-muted); }
.mqc-trail-coil { flex: 0 0 132px; font-size: var(--font-size-title); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.mqc-trail-tag { display: block; font-size: var(--font-size-xs); font-weight: 600; color: var(--color-primary); }
.mqc-trail-day { flex: 0 0 84px; font-variant-numeric: tabular-nums; }
.mqc-trail-pics { flex: 1 1 260px; min-width: 0; }
.mqc-trail-note { flex: 1 0 100%; font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.mqc-trail-gap { margin: var(--spacing-md) var(--spacing-lg); }
`;

export interface CoilTrailProps {
  history: CoilHistory;
  rows: readonly TrailRow[];
  selectedId?: string | null;
  lineName: (code: string) => string;
  onSelect: (photo: Photo) => void;
  onOpen: (photo: Photo) => void;
  /** 다른 공정의 번호로 다시 찾는다. */
  onCoil: (coilId: string) => void;
  /** 같은 번호를 쓴 다른 때의 코일을 본다. */
  onPeriod: (at: string) => void;
  /** 앞 공정의 번호를 넣는다. 저장 권한이 없으면 주지 않는다. */
  onLink?: (coilId: string) => void;
}

export function CoilTrail({ history, rows, selectedId, lineName, onSelect, onOpen, onCoil, onPeriod, onLink }: CoilTrailProps) {
  const pick = (id: string, use: (photo: Photo) => void) => {
    const photo = rows.flatMap((r) => r.photos).find((p) => p.fileId === id);
    if (photo) use(photo);
  };
  return (
    <>
      <style href={STYLE_HREF} precedence="default">{CSS}</style>
      {history.otherPeriods.length > 0 ? (
        <div className="mqc-trail-gap">
          <NoticeBox tone="warning" testId="photo-trail-reused">
            같은 번호를 다른 때에도 사용했습니다. 아래는 {history.at?.slice(0, 4)}년의 {history.coilId} 코일입니다.{" "}
            {history.otherPeriods.map((at) => (
              <LinkButton key={at} onClick={() => onPeriod(at.slice(0, 10))}>{at.slice(0, 4)}년 코일 보기</LinkButton>
            ))}
          </NoticeBox>
        </div>
      ) : null}
      <ol className="mqc-trail" aria-label="거쳐 온 코일" data-testid="photo-trail">
        {rows.map((row, i) => (
          <li key={row.coilId}>
            {row.linkMissing ? (
              <div className="mqc-trail-gap">
                <NoticeBox tone="warning" testId={`photo-trail-missing-${row.coilId}`}>
                  <strong>{row.coilId} 앞 공정이 연결되지 않았습니다.</strong> 앞 공정에서 찍은 사진이 있어도 여기에 나오지 않습니다.{" "}
                  {onLink ? <Button size="sm" onClick={() => onLink(row.coilId)}>앞 공정 번호 넣기</Button> : null}
                </NoticeBox>
              </div>
            ) : null}
            <div className="mqc-trail-row" data-found={row.position === "SELF"} data-first={i === 0} data-end={i === rows.length - 1} data-testid={`photo-trail-${row.coilId}`}>
              <span className="mqc-trail-line"><span className="mqc-trail-no">{row.no ?? "?"}</span></span>
              <div className="mqc-trail-body">
                <span className="mqc-trail-proc">
                  {row.rawMaterial ? "원재료" : (row.processCode ?? "공정 모름")}
                  {row.lineCode ? <span className="mqc-trail-sub">{lineName(row.lineCode)}</span> : null}
                </span>
                <span className="mqc-trail-coil">
                  {row.position === "SELF" ? row.coilId : <LinkButton onClick={() => onCoil(row.coilId)}>{row.coilId}</LinkButton>}
                  {row.position === "SELF" ? <span className="mqc-trail-tag">찾은 번호</span> : null}
                  {row.last ? <span className="mqc-trail-tag">현재 마지막 코일</span> : null}
                </span>
                <span className="mqc-trail-day">{row.workAt?.slice(0, 10) ?? ""}</span>
                <div className="mqc-trail-pics">
                  {row.photos.length > 0 ? (
                    <ImageStrip
                      aria-label={`${row.coilId} 사진`}
                      items={row.photos.map(toStripItem)}
                      selectedId={selectedId}
                      itemHeight={70}
                      onSelect={(id) => pick(id, onSelect)}
                      onOpen={(id) => pick(id, onOpen)}
                      testId={`photo-trail-strip-${row.coilId}`}
                    />
                  ) : (
                    <span style={{ color: "var(--color-text-muted)" }}>사진 없음</span>
                  )}
                </div>
                {row.others.length > 0 ? (
                  <span className="mqc-trail-note">이 코일은 다음 공정에서 나뉘었습니다. 다른 쪽 번호: {row.others.map((o) => <LinkButton key={o} onClick={() => onCoil(o)}>{o}</LinkButton>)}</span>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
