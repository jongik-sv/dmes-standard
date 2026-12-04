"use client";

/**
 * 오른쪽 — 고른 도움말. 제목·설명·[화면 열기], 같은 폴더 문서 탭, 문서 본문을 보인다.
 * 다른 문서를 고르면 새 문서가 올 때까지 앞 문서를 그대로 둔다(Local-Rules §11, 읽기만 하는 화면이라 잠그지 않고 [화면 열기] 만 막는다). 늦게 온 앞 문서는 useLatest 가 버린다.
 */
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";

import { Button, NoticeBox, SegmentedControl, Spinner } from "@dk-oasis/shared/form";
import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";
import { Tabs, type TabItem } from "@dk-oasis/shared/tabs";
import { openPortalPage } from "@dk-oasis/shared/widget";
import { HELP_NOT_FOUND, loadHelpDoc, type HelpAudience, type HelpDocument } from "@/lib/help/help-doc";
import { rewriteHelpLinks, type HelpLinkTarget } from "@/lib/help/help-links";
import { HelpLinkArea } from "@/lib/help/HelpLinkArea";

import { baseOf, docRefOf, sectionTarget, slugOf, titleKey, viewText, type HelpSelection, type HelpSubject } from "./model";
import { useLatest } from "./useLatest";

/** 이 화면 자신은 [화면 열기] 를 두지 않는다. */
const OWN_PAGE_ID = "mcm:csa/helpDoc";
const VIEW_TEST_ID = "help-doc";
const AUDIENCE_OPTIONS = [
  { value: "user", label: "사용자" },
  { value: "it", label: "IT 담당자" },
];

/** 문서 보기 안에서 절로 옮긴다. ## · ### 은 목차 단추를 눌러 목차 표시까지 맞추고, #### 은 제목을 찾아 옮긴다. */
function jumpTo(root: HTMLElement, doc: HelpDocument, slug: string) {
  const target = sectionTarget(doc.sections, slug);
  if (!target) return;
  const top = root.querySelector<HTMLElement>(".cm-doc-body");
  if (target.level >= 4) {
    const heads = [...root.querySelectorAll<HTMLElement>(".cm-doc-body h4")].filter((h) => titleKey(h.textContent ?? "") === target.key);
    heads[heads.length - 1 - target.fromEnd]?.scrollIntoView({ block: "start" });
    return;
  }
  // 목차에는 수준 표시가 없어 절(section)의 data-level 로 가린다.
  const toc = [...root.querySelectorAll<HTMLElement>("button[data-toc-id]")].filter(
    (b) =>
      titleKey(b.textContent ?? "") === target.key &&
      root.querySelector(`section[id="${b.dataset.tocId}"]`)?.getAttribute("data-level") === String(target.level),
  );
  const button = toc[toc.length - 1 - target.fromEnd];
  // 머리글(「개요」 절)은 목차에 없다 — 맨 위가 그 자리다.
  if (button) button.click();
  else if (top) top.scrollTop = 0;
}

export interface HelpDocViewProps {
  /** 지금 보는 목록의 독자. */
  audience: HelpAudience;
  /** 「사용자 / IT 담당자」 고르기를 보인다(둘 다 볼 수 있을 때). */
  canSwitch: boolean;
  onAudience: (audience: HelpAudience) => void;
  selection: HelpSelection | null;
  /** 고른 문서를 볼 권한이 있는가. 없으면 서버를 부르지 않고 없는 문서로 보인다. */
  allowed: boolean;
  userId: string;
  subjects: ReadonlyMap<string, HelpSubject>;
  menuNames: ReadonlyMap<string, string>;
  /** 내가 열 수 있는 화면(메뉴를 받기 전이면 null). */
  menuPageIds: ReadonlySet<string> | null;
  /** 같은 폴더의 다른 문서. */
  onTab: (ref: string) => void;
  onLink: (target: HelpLinkTarget) => void;
  /** 받은 문서의 정식 주소 — 목록의 선택 표시에 쓴다. */
  onLoaded: (ref: string) => void;
}

export function HelpDocView(p: HelpDocViewProps) {
  const { selection, allowed, userId, subjects, menuNames, menuPageIds, onTab, onLink, onLoaded } = p;
  const docRef = selection ? docRefOf(selection.ref) : null;
  const audience = selection?.audience ?? p.audience;
  const load = useCallback(async () => ({ docRef, audience, doc: docRef ? await loadHelpDoc(docRef, audience, userId) : null }), [docRef, audience, userId]);
  const { data, loading, error, retry } = useLatest(docRef !== null && allowed ? load : null);
  const doc = data?.doc ?? null;
  const rootRef = useRef<HTMLDivElement | null>(null);

  const loadedRef = doc?.ref ?? null;
  useEffect(() => {
    if (loadedRef !== null && !loading) onLoaded(loadedRef);
  }, [loadedRef, loading, onLoaded]);

  const slug = selection ? slugOf(selection.ref) : null;
  const jumpNo = selection?.n ?? 0;
  useEffect(() => {
    if (!loading && doc && slug && rootRef.current) jumpTo(rootRef.current, doc, slug);
  }, [loading, doc, slug, jumpNo]);

  const markdown = useMemo(() => (doc ? rewriteHelpLinks(viewText(doc.text), doc.ref, window.location.origin) : ""), [doc]);

  const openId = doc && doc.pageId !== OWN_PAGE_ID && menuPageIds?.has(doc.pageId ?? "") ? doc.pageId : null;

  let content: ReactNode;
  if (!selection) content = <div className="hd-state">왼쪽에서 도움말을 고르세요.</div>;
  else if (error !== null) {
    content = (
      <div className="hd-state">
        <NoticeBox tone="danger" alert testId="help-doc-error">
          {error}
        </NoticeBox>
        <Button size="sm" onClick={retry}>
          다시 시도
        </Button>
      </div>
    );
  } else if (!doc && loading) {
    content = (
      <div className="hd-state">
        <Spinner label="불러오는 중..." />
      </div>
    );
  } else if (!doc) {
    content = (
      <div className="hd-state" role="status" data-testid="help-doc-none">
        {selection.follow ? `이 항목에는 볼 수 있는 ${selection.audience === "it" ? "IT 담당자" : "사용자"} 도움말이 없습니다.` : HELP_NOT_FOUND}
      </div>
    );
  } else {
    const base = baseOf(doc.ref);
    const subject = subjects.get(base);
    const screen = (doc.pageId && menuNames.get(doc.pageId)) || subject?.name || (data?.audience === "it" ? base : doc.name);
    // 사용자 첫 문서는 화면 이름으로, 나머지는 문서 이름으로 보인다.
    const labelOf = (ref: string, name: string) => (docRefOf(ref) === base ? screen : name || ref);
    const tabs: TabItem[] = doc.docs.map((d) => ({ key: d.ref, label: labelOf(d.ref, d.name) }));
    const label = labelOf(doc.ref, doc.name);
    content = (
      <div className="hd-doc" aria-busy={loading} data-late={loading ? "true" : undefined}>
        <div className="hd-doc__head">
          <h2 className="hd-doc__title" data-testid="help-doc-title">
            {tabs.length > 1 || label === screen ? screen : `${screen} · ${label}`}
          </h2>
          {subject?.desc && <p className="hd-doc__desc">{subject.desc}</p>}
          {subject && subject.keywords.length > 0 && <p className="hd-doc__keys">찾는 말: {subject.keywords.join(", ")}</p>}
        </div>
        {tabs.length > 1 && (
          <div className="hd-doc__tabs">
            <Tabs items={tabs} activeKey={doc.ref} onChange={onTab} />
          </div>
        )}
        <div className="hd-doc__body" ref={rootRef}>
          <HelpLinkArea onOpen={onLink}>
            <MarkdownDocViewer key={doc.ref} markdown={markdown} testId={VIEW_TEST_ID} tocWidth={180} ariaLabel={label} />
          </HelpLinkArea>
        </div>
      </div>
    );
  }

  return (
    <>
      {(p.canSwitch || openId !== null) && (
        <div className="hd-bar">
          {p.canSwitch && (
            <SegmentedControl
              value={p.audience}
              onChange={(v) => p.onAudience(v as HelpAudience)}
              options={AUDIENCE_OPTIONS}
              ariaLabel="도움말 종류"
              testId="help-audience"
            />
          )}
          {openId !== null && (
            <Button size="sm" className="hd-bar__open" data-testid="help-open-page" disabled={loading} onClick={() => openPortalPage(openId)}>
              화면 열기
            </Button>
          )}
        </div>
      )}
      {content}
    </>
  );
}
