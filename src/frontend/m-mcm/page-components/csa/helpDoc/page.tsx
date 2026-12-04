"use client";

/**
 * helpDoc — 도움말. 왼쪽에서 찾거나 골라 오른쪽에서 읽는다(설계 2026-12-04-help-docs §8.2).
 * - 사용자 문서는 read, IT 문서는 readIt 이 있을 때만 부른다. 막는 것은 서버다.
 * - 찾기 칸은 조회 조건이 아니라 목록을 바로 바꾸는 칸이라 SearchArea 를 쓰지 않는다(비우면 목록으로 돌아간다).
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { NoticeBox, Spinner } from "@dk-oasis/shared/form";
import { ContentBody, ContentPanel, PageLayout } from "@dk-oasis/shared/layout";
import { useCarryState } from "@dk-oasis/shared/portal-shell";
import { fetchHelpIndex, findHelp, HELP_NOT_FOUND, useHelpAccess, type HelpAccess, type HelpAudience } from "@/lib/help/help-doc";
import type { HelpLinkTarget } from "@/lib/help/help-links";
import { usePortalMenuItems, usePortalMenuPageIds } from "@/lib/portal-menu-store";

import { HELP_DOC_CSS, HELP_DOC_STYLE_HREF } from "./help-doc-styles";
import { HelpDocView } from "./HelpDocView";
import { HelpListPane } from "./HelpListPane";
import {
  ALL_GROUP,
  baseOf,
  docRefOf,
  filterByGroup,
  findRows,
  groupNames,
  indexRows,
  menuNamesOf,
  rowSections,
  subjectsOf,
  type HelpRow,
  type HelpSelection,
} from "./model";
import { useLatest } from "./useLatest";

const SCREEN_ID = "helpDoc";
const FIND_DELAY_MS = 300;

/** 둘 다 볼 수 있으면 고른 쪽, 아니면 볼 수 있는 쪽. 하나도 없으면 null. */
function audienceFor(wanted: HelpAudience, access: HelpAccess): HelpAudience | null {
  if (access.read && access.readIt) return wanted;
  if (access.read) return "user";
  return access.readIt ? "it" : null;
}

export default function HelpDocPage() {
  const access = useHelpAccess();
  return (
    <PageLayout title="도움말" breadcrumb="시스템관리 > 도움말" screenId={SCREEN_ID} objId={SCREEN_ID}>
      <style href={HELP_DOC_STYLE_HREF} precedence="default">
        {HELP_DOC_CSS}
      </style>
      <HelpDocBody access={access} />
    </PageLayout>
  );
}

function HelpDocBody({ access }: { access: HelpAccess }) {
  const { read, readIt, userId } = access;
  const menuItems = usePortalMenuItems();
  const menuPageIds = usePortalMenuPageIds();
  const [wanted, setWanted] = useCarryState<HelpAudience>("audience", "user");
  const [query, setQuery] = useCarryState<string>("query", "");
  const [group, setGroup] = useCarryState<string>("group", ALL_GROUP);
  const [selection, setSelection] = useCarryState<HelpSelection | null>("selection", null);
  /** 실제로 찾은 말 — 입력이 잠시 멈추거나 Enter 를 누르면 따라온다. */
  const [asked, setAsked] = useState(query.trim());
  const [loadedRef, setLoadedRef] = useState<string | null>(null);
  const audience = access.ready ? audienceFor(wanted, access) : null;

  const typed = query.trim();
  useEffect(() => {
    if (!typed) return;
    const timer = setTimeout(() => setAsked(typed), FIND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const changeQuery = useCallback(
    (q: string) => {
      setQuery(q);
      if (!q.trim()) setAsked("");
    },
    [setQuery]
  );

  // 화면 이름·설명은 사용자 목록에 있어, IT 목록을 볼 때도 read 가 있으면 함께 받는다. userId 는 사용자가 바뀌면 다시 받게 한다.
  const loadIndex = useCallback(
    async (signal: AbortSignal) => {
      const [user, it] = await Promise.all([
        read ? fetchHelpIndex("user", signal).catch((e: unknown) => (audience === "it" ? [] : Promise.reject(e))) : [],
        audience === "it" ? fetchHelpIndex("it", signal) : [],
      ]);
      return { audience, userId, user, it };
    },
    [audience, read, userId]
  );
  const index = useLatest(audience ? loadIndex : null);
  // 「사용자/IT 담당자」를 바꾼 직후 앞 목록이 잠깐 보이지 않게 한다.
  const indexData = index.data && index.data.audience === audience && index.data.userId === userId ? index.data : null;

  const loadFind = useCallback(
    async (signal: AbortSignal) => ({ audience, items: audience ? await findHelp(asked, audience, signal) : [] }),
    [asked, audience]
  );
  const find = useLatest(audience && asked ? loadFind : null);
  const findData = find.data && find.data.audience === audience ? find.data : null;

  const menuNames = useMemo(() => menuNamesOf(menuItems), [menuItems]);
  const subjects = useMemo(() => subjectsOf(indexData?.user ?? [], indexData?.it ?? [], menuNames), [indexData, menuNames]);
  const items = useMemo(() => (audience === "it" ? indexData?.it : indexData?.user) ?? [], [audience, indexData]);
  const groups = useMemo(() => groupNames(items), [items]);
  const shownGroup = groups.includes(group) ? group : ALL_GROUP;
  const finding = typed !== "";
  const waiting = finding && (find.loading || asked !== typed);

  const sections = useMemo(() => {
    if (!audience) return [];
    if (finding && findData) {
      const rows = filterByGroup(findRows(findData.items, audience, subjects), shownGroup);
      return rows.length > 0 ? [{ key: "find", title: "", rows }] : [];
    }
    // 첫 찾기를 기다리는 동안은 목록을 그대로 둔다.
    return rowSections(filterByGroup(indexRows(items, audience, subjects), shownGroup), audience, subjects);
  }, [audience, finding, findData, items, shownGroup, subjects]);

  const open = useCallback(
    (ref: string, to: HelpAudience, follow = false) => setSelection((p) => ({ ref, audience: to, n: (p?.n ?? 0) + 1, follow })),
    [setSelection]
  );
  const openRow = useCallback((row: HelpRow) => audience && open(row.openRef, audience), [audience, open]);
  const openTab = useCallback((ref: string) => setSelection((p) => (p ? { ...p, ref, n: p.n + 1, follow: false } : p)), [setSelection]);
  const openLink = useCallback(
    (t: HelpLinkTarget) => {
      open(t.slug ? `${t.ref}#${t.slug}` : t.ref, t.audience);
      // 볼 수 있는 쪽이면 목록도 그쪽으로 바꾼다.
      if (t.audience === "it" ? readIt : read) setWanted(t.audience);
    },
    [open, read, readIt, setWanted]
  );
  const changeAudience = useCallback(
    (to: HelpAudience) => {
      setWanted(to);
      // 보던 화면의 반대쪽 문서로 따라간다.
      if (selection && selection.audience !== to) open(baseOf(selection.ref), to, true);
    },
    [open, selection, setWanted]
  );

  if (!access.ready) return <Spinner label="불러오는 중..." />;
  if (!audience) {
    return (
      <ContentBody root>
        <ContentPanel>
          <div className="hd-state">
            <NoticeBox tone="warning" testId="help-denied">
              도움말을 볼 권한이 없습니다. IT 담당자에게 문의하세요.
            </NoticeBox>
          </div>
        </ContentPanel>
      </ContentBody>
    );
  }

  // 목록을 못 받았으면 찾기도 이름·묶음을 모르므로 목록 오류를 먼저 보인다.
  const error = index.error ?? (finding ? find.error : null);
  const otherGroup = finding && (findData?.items.length ?? 0) > 0 && shownGroup !== ALL_GROUP;
  const emptyText = otherGroup ? `「${shownGroup}」에는 없습니다. 「${ALL_GROUP}」에서 확인하세요.` : finding ? HELP_NOT_FOUND : "볼 수 있는 도움말이 없습니다.";
  const selectedHere = selection !== null && selection.audience === audience;
  const selectedDoc = selectedHere ? docRefOf(selection.ref) : null;
  // IT 문서는 생략한 주소(화면만)로도 열리므로, 받은 문서의 정식 주소로 줄을 맞춘다.
  const selectedRef = selectedDoc !== null && loadedRef !== null && baseOf(loadedRef) === baseOf(selectedDoc) && !selectedDoc.includes("/") ? loadedRef : selectedDoc;

  return (
    <ContentBody root resizable storageKey="mcm.csa.helpDoc">
      <ContentPanel width={380} minSize={240}>
        <HelpListPane
          audience={audience}
          query={query}
          onQuery={changeQuery}
          onFindNow={() => setAsked(typed)}
          groups={groups}
          group={shownGroup}
          onGroup={setGroup}
          sections={sections}
          finding={finding}
          loading={indexData === null || waiting}
          error={error}
          emptyText={emptyText}
          onRetry={index.error !== null ? index.retry : find.retry}
          selectedRef={selectedRef}
          onOpen={openRow}
        />
      </ContentPanel>
      <ContentPanel minSize={320}>
        <HelpDocView
          audience={audience}
          canSwitch={read && readIt}
          onAudience={changeAudience}
          selection={selection}
          allowed={selection !== null && (selection.audience === "it" ? readIt : read)}
          userId={userId}
          subjects={subjects}
          menuNames={menuNames}
          menuPageIds={menuPageIds}
          onTab={openTab}
          onLink={openLink}
          onLoaded={setLoadedRef}
        />
      </ContentPanel>
    </ContentBody>
  );
}
