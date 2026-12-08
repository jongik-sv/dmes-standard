"use client";

/** 왼쪽 — 찾기 칸, 업무 묶음, 목록. 서버 호출과 상태는 page.tsx 가 갖는다. */
import { useState, type KeyboardEvent } from "react";

import { Button, Input, NoticeBox, Spinner } from "@dk-oasis/shared/form";
import type { HelpAudience } from "@/lib/help/help-doc";

import { isRowSelected, PINNED_SECTION, type HelpRow, type HelpRowSection } from "./model";

export interface HelpListPaneProps {
  audience: HelpAudience;
  query: string;
  onQuery: (q: string) => void;
  /** Enter — 기다리지 않고 바로 찾는다. */
  onFindNow: () => void;
  groups: readonly string[];
  group: string;
  onGroup: (group: string) => void;
  /** 찾는 중이 아니면 묶은 목록, 찾을 때는 제목 없는 묶음 하나. */
  sections: readonly HelpRowSection[];
  finding: boolean;
  loading: boolean;
  error: string | null;
  /** 줄이 없을 때의 안내. */
  emptyText: string;
  onRetry: () => void;
  selectedRef: string | null;
  onOpen: (row: HelpRow) => void;
}

/** 위·아래 화살표로 목록 줄 사이를 옮긴다(고르기는 Enter·Space). */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  // 접은 묶음(hidden 목록) 안의 줄은 건너뛴다.
  const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button.hd-row")].filter((b) => !b.closest("[hidden]"));
  const at = rows.indexOf(document.activeElement as HTMLButtonElement);
  const next = rows[at + (e.key === "ArrowDown" ? 1 : -1)];
  if (at < 0 || !next) return;
  e.preventDefault();
  next.focus();
}

export function HelpListPane(p: HelpListPaneProps) {
  const total = p.sections.reduce((n, s) => n + s.rows.length, 0);
  // 접은 업무 묶음. 찾기 결과(제목 없는 묶음)는 접지 않는다.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const titled = p.sections.filter((s) => s.title).map((s) => s.key);
  const allFolded = titled.length > 0 && titled.every((k) => folded.has(k));
  return (
    <>
      <div className="hd-top">
        <Input
          type="search"
          value={p.query}
          onChange={p.onQuery}
          onKeyDown={(e) => {
            // 한글 조합을 끝내는 Enter 는 찾기로 보지 않는다.
            if (e.key === "Enter" && !e.nativeEvent.isComposing) p.onFindNow();
          }}
          maxLength={200}
          placeholder="예: 의사결정표, 레포트, 계산기"
          aria-label="도움말 찾기"
          data-testid="help-query"
        />
        {p.groups.length > 2 && (
          <div className="hd-groups" role="group" aria-label="업무">
            {p.groups.map((g) => (
              <Button key={g} size="sm" variant={g === p.group ? "primary" : "default"} aria-pressed={g === p.group} onClick={() => p.onGroup(g)}>
                {g}
              </Button>
            ))}
          </div>
        )}
      </div>
      {p.error !== null ? (
        <div className="hd-state">
          <NoticeBox tone="danger" alert testId="help-list-error">
            {p.error}
          </NoticeBox>
          <Button size="sm" onClick={p.onRetry}>
            다시 시도
          </Button>
        </div>
      ) : p.loading && total === 0 ? (
        <div className="hd-state">
          <Spinner label="불러오는 중..." />
        </div>
      ) : (
        <>
          <p className="hd-count" role="status" data-testid="help-count">
            {p.loading ? "찾는 중..." : p.finding ? `찾은 도움말 ${total}건` : `도움말 ${total}건`}
            {titled.length > 1 && (
              <button type="button" className="hd-count__fold" onClick={() => setFolded(allFolded ? new Set() : new Set(titled))} data-testid="help-fold-all">
                {allFolded ? "모두 펼치기" : "모두 접기"}
              </button>
            )}
          </p>
          <div className="hd-list" data-stale={p.loading ? "true" : undefined} aria-busy={p.loading} onKeyDown={moveFocus} data-testid="help-list">
            {total === 0 && !p.loading && (
              <div className="hd-state" data-testid="help-list-empty">
                {p.emptyText}
              </div>
            )}
            {p.sections.map((s) => (
              <section key={s.key} aria-label={s.title || s.label || "찾은 도움말"} className={s.key === PINNED_SECTION ? "hd-pinned" : undefined}>
                {s.title && (
                  <h3 className="hd-sec">
                    <button
                      type="button"
                      className="hd-sec__btn"
                      aria-expanded={!folded.has(s.key)}
                      onClick={() => toggle(s.key)}
                      data-testid={`help-sec-${s.key}`}
                    >
                      <svg className="hd-sec__chev" viewBox="0 0 12 12" aria-hidden="true">
                        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                      </svg>
                      <span className="hd-sec__title">{s.title}</span>
                      <span className="hd-sec__n" aria-label={`${s.rows.length}개`}>
                        {s.rows.length}
                      </span>
                    </button>
                  </h3>
                )}
                <ul className="hd-rows" hidden={Boolean(s.title) && folded.has(s.key)}>
                  {s.rows.map((r) => (
                    <li key={r.key}>
                      <button
                        type="button"
                        className="hd-row"
                        aria-current={isRowSelected(r, p.audience, p.selectedRef) ? "true" : undefined}
                        data-testid={`help-row-${r.docRef}`}
                        onClick={() => p.onOpen(r)}
                      >
                        <span className="hd-row__name">{r.name}</span>
                        {r.desc && <span className="hd-row__desc">{r.desc}</span>}
                        {r.hitTitle && <span className="hd-row__hit">절: {r.hitTitle}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
