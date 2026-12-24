"use client";

/**
 * photoMng — 사진 관리(품질관리 qca). componentPath = qca/photoMng.
 *
 * 부적합 사진, 샘플 사진처럼 용도마다 다른 업무 정보를 붙여 올리고 찾는다. 사진은 용도에 정한 항목(코일 번호, 샘플 번호)으로 묶어 보인다.
 * 저장하는 곳은 미디어 관리 서버(MMS)다. 용도와 입력 항목은 그 서버의 등록 정보를 따른다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentBody, ContentPanel, PageLayout, PanelFrame, SearchArea, SearchField } from "@dk-oasis/shared/layout";
import { Button, LoadingOverlay, NoticeBox, SegmentedControl, Spinner, useBusy } from "@dk-oasis/shared/form";
import { Pagination } from "@dk-oasis/shared/grid";
import { ImageGallery, ImageGroupList, ImageViewer } from "@dk-oasis/shared/image-gallery";
import { useConfirm, useMessage } from "@dk-oasis/shared/message-provider";
import { SCREEN_TOOL_AREA, useScreenLimited, useScreenList } from "@dk-oasis/shared/screen-ops";
import { canDoButton, useCarryRestored, useCarryState, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { FolderView } from "./FolderView";
import { HistoryModal } from "./HistoryModal";
import { PhotoDetail } from "./PhotoDetail";
import { useLines } from "./PhotoFields";
import { RegisterModal, type RegisterStart } from "./RegisterModal";
import { nodeId } from "./folder-model";
import {
  changePhoto, changeTags, findGroups, findPhotos, loadPurposes, loadTags, originalUrl, restorePhoto, thumbnailUrl, trashPhoto,
  type Photo, type PhotoGroups, type PhotoPage, type Purpose, type Tag,
} from "./photo-api";
import {
  DEFECT_GROUP, GROUP_ALL, GROUP_PAGE_SIZE, GROUP_TOP, LINE_ITEM, NO_DEFECT_TAG, PHOTO_PAGE_SIZE,
  changesOf, checkDraft, emptyFilters, groupItemOf, groupNounOf, has, hasOriginal, isVideo, listTable, tagText, takenLabel, toDraft, toGalleryItem, toQuery, toStripItem,
  type Draft, type Filters, type View,
} from "./photo-model";

const SCREEN_ID = "photoMng";
const TITLE = "사진 관리";
const BREADCRUMB = "품질관리 > 사진 관리";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Result = { view: View; purpose: Purpose; groups?: PhotoGroups; photos?: PhotoPage };

/** 용도와 태그를 받은 뒤에 화면을 연다. 조회 조건의 이름과 입력 칸이 용도에서 나오기 때문이다. */
export default function PhotoMngPage() {
  const [meta, setMeta] = useState<{ purposes: Purpose[]; tags: Tag[] } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [purposes, tags] = await Promise.all([loadPurposes(), loadTags()]);
      setMeta({ purposes, tags });
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (meta && meta.purposes.length > 0) return <PhotoMng purposes={meta.purposes} initialTags={meta.tags} />;
  return (
    <PageLayout title={TITLE} breadcrumb={BREADCRUMB} screenId={SCREEN_ID}>
      <div style={{ padding: "var(--spacing-xl)" }}>
        {error ? (
          <NoticeBox tone="danger" alert testId="photo-meta-error">
            사진 서버에서 화면 정보를 받지 못했습니다. {error}{" "}
            <Button size="sm" onClick={() => void load()}>
              다시 시도
            </Button>
          </NoticeBox>
        ) : meta ? (
          <NoticeBox tone="warning">등록된 용도가 없습니다. 사진 서버 관리자에게 이 시스템의 용도 등록을 요청하세요.</NoticeBox>
        ) : (
          <Spinner label="조회 중..." />
        )}
      </div>
    </PageLayout>
  );
}

function PhotoMng({ purposes, initialTags }: { purposes: Purpose[]; initialTags: Tag[] }) {
  const { showMessage } = useMessage();
  const confirm = useConfirm();
  const { isBusy, run } = useBusy();
  const lines = useLines();
  // 「신규」 단추 밖에서 등록 창을 여는 곳(빈 목록, 상세의 사진 추가)도 같은 권한을 따른다.
  const rbac = useUserButtonRbac();
  const canSave = canDoButton(rbac, SCREEN_ID, "save");
  const canDelete = canDoButton(rbac, SCREEN_ID, "delete");
  const [tags, setTags] = useState(initialTags);
  const [filters, setFilters] = useCarryState<Filters>("filters", () => emptyFilters(purposes[0].code));
  const [applied, setApplied] = useCarryState<Filters>("applied", () => emptyFilters(purposes[0].code));
  const [view, setView] = useCarryState<View>("view", "group");
  const [folder, setFolder] = useCarryState<string>("folder", "month");
  /** 폴더 보기를 다시 읽게 하는 번호. */
  const [folderRev, setFolderRev] = useState(0);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState("");
  const [selected, setSelected] = useState<Photo | null>(null);
  const [siblings, setSiblings] = useState<Photo[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [historyOf, setHistoryOf] = useState<Photo | null>(null);
  const [register, setRegister] = useState<RegisterStart | null>(null);
  const searchSeq = useRef(0);
  const siblingSeq = useRef(0);

  const purposeOf = useCallback((code: string) => purposes.find((p) => p.code === code) ?? purposes[0], [purposes]);
  const filterPurpose = purposeOf(filters.purpose);
  const photoPurpose = selected ? purposeOf(selected.purpose) : null;
  const changes = selected && draft && photoPurpose ? changesOf(selected, draft, photoPurpose) : null;
  const dirty = Boolean(changes && (changes.info || changes.tags));
  const defects = tags.filter((t) => t.groupCode === DEFECT_GROUP);

  const showError = useCallback((e: unknown) => showMessage({ title: "오류", message: messageOf(e), alertType: "error" }), [showMessage]);
  const setFilter = (key: keyof Filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const show = useCallback((photo: Photo | null) => {
    setSelected(photo);
    setDraft(photo && toDraft(photo));
    if (!photo) setViewerOpen(false);
  }, []);

  /** 고치던 것이 있으면 버릴지 묻는다. 거듭 부르면 확인 창이 앞 질문을 취소로 끝낸다. */
  const mayLeave = async () => !dirty || (await confirm("저장하지 않은 변경이 있습니다. 버리고 옮기시겠습니까?"));

  const search = useCallback(
    (next: Filters, nextView: View, nextPage: number): Promise<void> =>
      run("list", async () => {
        const seq = ++searchSeq.current;
        const purpose = purposeOf(next.purpose);
        const query = toQuery(next, purpose, nextView);
        query.set("page", String(nextPage));
        setApplied(next);
        setView(nextView);
        setPage(nextPage);
        if (nextView === "folder") {
          // 폴더 보기는 폴더마다 찾는 것이 달라 스스로 읽는다.
          setResult(null);
          setFailed("");
          setFolderRev((n) => n + 1);
          return;
        }
        try {
          let found: Result;
          if (nextView === "group") {
            query.set("size", String(GROUP_PAGE_SIZE));
            query.set("top", String(GROUP_TOP));
            found = { view: nextView, purpose, groups: await findGroups(query) };
          } else {
            query.set("size", String(PHOTO_PAGE_SIZE));
            found = { view: nextView, purpose, photos: await findPhotos(query) };
          }
          if (seq !== searchSeq.current) return;
          // 마지막 쪽의 마지막 하나를 지우면 그 쪽이 없어진다. 남은 마지막 쪽을 보인다.
          const { items, total } = found.groups ?? found.photos!;
          if (items.length === 0 && total > 0) return search(next, nextView, Math.ceil(total / Number(query.get("size"))) - 1);
          setFailed("");
          setResult(found);
        } catch (e) {
          if (seq !== searchSeq.current) return;
          // 이전 결과를 남기면 새 조건의 결과로 잘못 읽는다.
          setResult(null);
          setFailed(messageOf(e));
        }
      }),
    [purposeOf, run, setApplied, setView],
  );

  // 새 창으로 분리하면 조건만 이어받고, 이때는 SearchArea 가 자동으로 조회하지 않는다.
  const restored = useCarryRestored();
  useEffect(() => {
    if (restored) void search(applied, view, 0);
    // 화면을 열 때 한 번만 조회한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 같은 묶음의 사진을 모두 받는다. 휴지통에서는 목록에 있는 것만 넘겨 본다. */
  const loadSiblings = useCallback(
    async (photo: Photo) => {
      const seq = ++siblingSeq.current;
      const purpose = purposeOf(photo.purpose);
      const group = photo.attributes[purpose.groupBy];
      if (photo.trashedAt !== null || !group) {
        setSiblings([]);
        return;
      }
      try {
        const query = new URLSearchParams({ purpose: purpose.code, [`attr.${purpose.groupBy}`]: group, size: String(GROUP_ALL) });
        const { items } = await findPhotos(query);
        if (seq === siblingSeq.current) setSiblings(items);
      } catch (e) {
        if (seq === siblingSeq.current) showError(e);
      }
    },
    [purposeOf, showError],
  );

  /** @returns 그 사진이 골라졌는지 */
  const select = async (photo: Photo): Promise<boolean> => {
    if (photo.fileId === selected?.fileId) return true;
    if (!(await mayLeave())) return false;
    show(photo);
    if (!siblings.some((p) => p.fileId === photo.fileId)) {
      setSiblings([]);
      void loadSiblings(photo);
    }
    return true;
  };

  const leaveThen = async (next: Filters, nextView: View, nextPage: number) => {
    if (!(await mayLeave())) return;
    show(null);
    setSiblings([]);
    void search(next, nextView, nextPage);
  };

  /** 사진을 놓고 다른 폴더로 간다. */
  const leave = async () => {
    if (!(await mayLeave())) return false;
    show(null);
    setSiblings([]);
    return true;
  };

  const changeView = (next: View) => {
    // 「아직 정하지 않음」은 용도를 정해야 찾을 수 있어 폴더 보기에는 없다.
    const to = next === "folder" && applied.defect === NO_DEFECT_TAG ? { ...applied, defect: "" } : applied;
    if (to !== applied) setFilters((prev) => ({ ...prev, defect: "" }));
    void leaveThen(to, next, 0);
  };

  const handleSearch = async () => {
    if (filters.fromDt && filters.toDt && filters.fromDt > filters.toDt) {
      showMessage({ message: "시작일이 종료일보다 늦을 수 없습니다.", alertType: "warning" });
      return;
    }
    if (view !== "folder") return leaveThen(filters, view, 0);
    if (!(await leave())) return;
    // 폴더 보기에서 코일 번호는 거르는 조건이 아니라 찾아갈 폴더다.
    const coil = filters.group.trim().replace(/\*$/, "").toUpperCase();
    if (coil) setFolder(nodeId("coil", coil));
    void search(filters, view, 0);
  };

  /** 저장·삭제 뒤. 태그마다 붙은 사진 수가 달라지지만 이름은 그대로라 태그 목록은 다시 받지 않는다. */
  const refresh = (photo: Photo | null) => {
    show(photo);
    if (photo) void loadSiblings(photo);
    else setSiblings([]);
    void search(applied, view, page);
  };

  const handleSave = () =>
    run("save", async () => {
      if (!selected || !draft || !photoPurpose || !changes) return;
      const problem = checkDraft(photoPurpose, draft);
      if (problem) {
        showMessage({ message: problem, alertType: "warning" });
        return;
      }
      try {
        let saved = selected;
        if (changes.info) {
          const { attributes, takenAt } = changes;
          saved = await changePhoto(selected.fileId, { version: selected.version, attributes, takenAt });
          // 태그 저장이 실패해도 여기까지는 저장됐다. 다시 저장할 때 옛 version 을 보내지 않게 한다.
          setSelected(saved);
        }
        if (changes.tags) {
          await changeTags(saved.fileId, changes.add, changes.remove);
          const names = new Map([...tags, ...saved.tags].map((t) => [t.tagId, t]));
          saved = { ...saved, tags: draft.tagIds.map((id) => names.get(id)).filter((t) => t !== undefined) };
        }
        showMessage({ message: "저장되었습니다.", alertType: "success", toast: true });
        refresh(saved);
      } catch (e) {
        showError(e);
      }
    });

  const handleTrash = async () => {
    if (!selected || !(await confirm("이 사진을 휴지통에 넣으시겠습니까? 휴지통에서 되돌릴 수 있습니다."))) return;
    await run("save", async () => {
      try {
        await trashPhoto(selected.fileId);
        showMessage({ message: "휴지통에 넣었습니다.", alertType: "success", toast: true });
        // 같은 묶음의 다음 사진을 이어서 본다.
        const at = siblings.findIndex((p) => p.fileId === selected.fileId);
        refresh(siblings[at + 1] ?? siblings[at - 1] ?? null);
      } catch (e) {
        showError(e);
      }
    });
  };

  const handleRestore = () =>
    run("save", async () => {
      if (!selected) return;
      try {
        await restorePhoto(selected.fileId);
        showMessage({ message: "되돌렸습니다.", alertType: "success", toast: true });
        refresh(null);
      } catch (e) {
        showError(e);
      }
    });

  /** 저장한 사진이 반드시 보이게, 조건을 비우고 그 용도의 묶음 목록 첫 쪽으로 간다. */
  const handleRegistered = (saved: Photo[]) => {
    const last = saved[saved.length - 1];
    const next = emptyFilters(last.purpose);
    setFilters(next);
    show(last);
    void loadSiblings(last);
    return search(next, "group", 0);
  };

  const openRegister = async (attributes: Record<string, string> = {}, purpose = filters.purpose) => {
    if (await mayLeave()) {
      if (selected) setDraft(toDraft(selected));
      setRegister({ purpose, attributes });
    }
  };

  const expand = (group: string) =>
    run("list", async () => {
      if (!result?.groups) return;
      const seq = searchSeq.current;
      const query = toQuery(applied, result.purpose, "group");
      query.set(`attr.${result.purpose.groupBy}`, group);
      query.set("size", String(GROUP_ALL));
      try {
        const { items } = await findPhotos(query);
        if (seq !== searchSeq.current) return;
        setResult((prev) =>
          prev?.groups
            ? { ...prev, groups: { ...prev.groups, items: prev.groups.items.map((g) => (g.value === group ? { ...g, files: items } : g)) } }
            : prev,
        );
      } catch (e) {
        showError(e);
      }
    });

  const groupNoun = groupNounOf(result?.purpose ?? filterPurpose);
  const listed = result?.groups ? result.groups.items.flatMap((g) => g.files) : (result?.photos?.items ?? []);
  const pick = async (id: string) => {
    const photo = listed.find((p) => p.fileId === id);
    return photo !== undefined && (await select(photo));
  };
  const open = async (id: string) => {
    if (await pick(id)) setViewerOpen(true);
  };
  const strip = siblings.length > 0 ? siblings : view === "trash" ? listed : selected ? [selected] : [];
  const at = strip.findIndex((p) => p.fileId === selected?.fileId);
  const step = (n: number) => (at >= 0 && strip[at + n] ? () => void select(strip[at + n]) : undefined);
  const total = result?.groups?.total ?? result?.photos?.total ?? 0;
  const pageSize = view === "group" ? GROUP_PAGE_SIZE : PHOTO_PAGE_SIZE;
  const conditions = Object.entries(applied).some(([key, value]) => key !== "purpose" && value !== "");
  const busy = isBusy("save");

  // 그림 목록은 표가 아니라서 AI 도우미가 읽을 수 있게 따로 올린다.
  const table = useMemo(() => listTable(result, lines.labelOf), [result, lines.labelOf]);
  useScreenList({
    gridId: "photos",
    title: `${view === "group" ? groupNoun : view === "trash" ? "휴지통 사진" : "사진"} 목록, 전체 ${total}건`,
    columns: table.columns,
    rows: table.rows,
    loading: isBusy("list"),
    onOpen: (key) => void pick(result?.groups?.items.find((g) => g.value === key)?.files[0]?.fileId ?? key),
  });
  useScreenLimited(total > pageSize);

  const empty = failed ? (
    <NoticeBox tone="danger" alert>{failed}</NoticeBox>
  ) : !result ? null : view === "trash" ? (
    "휴지통이 비어 있습니다."
  ) : conditions ? (
    "조건에 맞는 사진이 없습니다. 기간을 넓히거나 번호 앞부분만 입력해 보세요."
  ) : (
    <>
      <p style={{ margin: "0 0 var(--spacing-md)" }}>아직 등록한 {result.purpose.name} 사진이 없습니다.</p>
      {canSave ? <Button variant="primary" onClick={() => void openRegister()}>사진 등록</Button> : null}
    </>
  );

  return (
    <PageLayout
      title={TITLE}
      breadcrumb={BREADCRUMB}
      screenId={SCREEN_ID}
      objId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", action: "search", disabled: isBusy("list"), onClick: () => void handleSearch() },
        { id: "btn_new", label: "신규", action: "save", disabled: busy, onClick: () => void openRegister() },
        { id: "btn_save", label: "저장", type: "save", action: "save", disabled: busy || !dirty, onClick: () => void handleSave() },
        view === "trash"
          ? { id: "btn_restore", label: "되돌리기", action: "delete", disabled: busy || !selected, onClick: () => void handleRestore() }
          : { id: "btn_delete", label: "삭제", action: "delete", disabled: busy || !selected, onClick: () => void handleTrash() },
      ]}
    >
      <SearchArea onSearch={() => void handleSearch()} autoSearch>
        {view === "folder" ? null : <SearchField label="용도" defaultKey="purpose" type="select" options={purposes.map((p) => ({ value: p.code, label: p.name }))} value={filters.purpose} onChange={(v) => setFilter("purpose", v)} />}
        <SearchField label={view === "folder" ? "코일 번호" : (groupItemOf(filterPurpose)?.name ?? "번호")} defaultKey="group" historyKey="photoGroup" placeholder={view === "folder" ? "어느 공정의 번호든 됩니다" : "앞부분만 입력해도 됩니다"} value={filters.group} onChange={(v) => setFilter("group", v)} />
        <SearchField label="촬영일" defaultKey="fromDt" type="date" value={filters.fromDt} onChange={(v) => setFilter("fromDt", v)} />
        <SearchField label="~" type="date" value={filters.toDt} onChange={(v) => setFilter("toDt", v)} />
        <SearchField
          label="불량 유형"
          defaultKey="defect"
          type="select"
          options={[{ value: "", label: "전체" }, ...(view === "folder" ? [] : [{ value: NO_DEFECT_TAG, label: "아직 정하지 않음" }]), ...defects.map((t) => ({ value: t.tagId, label: t.name }))]}
          value={filters.defect}
          onChange={(v) => setFilter("defect", v)}
        />
        {view === "folder" || has(filterPurpose, LINE_ITEM) ? (
          <SearchField label="라인" defaultKey="lineCd" type="select" options={[{ value: "", label: "전체" }, ...lines.options]} value={filters.lineCd} onChange={(v) => setFilter("lineCd", v)} />
        ) : null}
      </SearchArea>

      <ContentBody root resizable storageKey="mqc.qca.photoMng">
        <ContentPanel>
          <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
            <LoadingOverlay visible={isBusy("list")} />
            <div style={{ flex: 1, minHeight: 0 }}>
              <PanelFrame
                title={view === "group" ? groupNoun : view === "folder" ? "폴더" : view === "trash" ? "휴지통 사진" : "사진"}
                count={view === "folder" ? undefined : total}
                right={
                  // 저장할 값이 아니다. 표시하지 않으면 AI 도우미가 저장하지 않은 입력으로 보고 조회할 때마다 묻는다.
                  <div {...SCREEN_TOOL_AREA}>
                    <SegmentedControl
                      ariaLabel="보는 방법"
                      options={[{ value: "group", label: `${groupNoun}별` }, { value: "list", label: "사진별" }, { value: "folder", label: "폴더" }, { value: "trash", label: "휴지통" }]}
                      value={view}
                      onChange={(v) => changeView(v as View)}
                      testId="photo-view"
                    />
                  </div>
                }
              >
                {view === "folder" ? (
                  <FolderView
                    node={folder}
                    onNode={setFolder}
                    filters={applied}
                    rev={folderRev}
                    purposes={purposes}
                    lineName={lines.labelOf}
                    selected={selected}
                    canSave={canSave}
                    canDelete={canDelete}
                    onSelect={(p) => void select(p)}
                    onOpen={(p) => void select(p).then((ok) => ok && setViewerOpen(true))}
                    leave={leave}
                    onRegister={(attributes, purpose) => void openRegister(attributes, purpose)}
                  />
                ) : total === 0 || !result ? (
                  <ImageGroupList groups={[]} onSelect={() => {}} emptyMessage={empty} testId="photo-groups" />
                ) : result.groups ? (
                  <>
                    {result.groups.ungroupedFiles > 0 ? (
                      <div style={{ padding: "var(--spacing-sm)" }}>
                        <NoticeBox tone="warning">{groupItemOf(result.purpose)?.name} 없이 저장된 사진 {result.groups.ungroupedFiles}장은 「사진별」에서 볼 수 있습니다.</NoticeBox>
                      </div>
                    ) : null}
                    <ImageGroupList
                      aria-label={`${groupNoun}별 사진`}
                      groups={result.groups.items.map((g) => ({
                        id: g.value,
                        title: g.value,
                        count: g.fileCount,
                        caption: g.files[0] ? `${g.files[0].createdAt.slice(0, 10)} 등록` : undefined,
                        items: g.files.map(toStripItem),
                      }))}
                      selectedId={selected?.fileId}
                      onSelect={(id) => void pick(id)}
                      onOpen={(id) => void open(id)}
                      onMore={(group) => void expand(group)}
                      testId="photo-groups"
                    />
                  </>
                ) : (
                  <ImageGallery
                    aria-label="사진"
                    items={listed.map((p) => toGalleryItem(p, p.attributes[result.purpose.groupBy]))}
                    selectedId={selected?.fileId}
                    onSelect={(id) => void pick(id)}
                    onOpen={(id) => void open(id)}
                    testId="photo-list"
                  />
                )}
              </PanelFrame>
            </div>
            {total > pageSize ? (
              <Pagination page={page} totalPages={Math.ceil(total / pageSize)} totalElements={total} disabled={isBusy("list")} onPageChange={(p) => void leaveThen(applied, view, p)} />
            ) : null}
          </div>
        </ContentPanel>
        {view === "folder" && !selected ? null : <ContentPanel width={460}>
          {selected && draft && photoPurpose ? (
            <PhotoDetail
              photo={selected}
              siblings={strip}
              purpose={photoPurpose}
              tags={tags}
              draft={draft}
              busy={busy}
              onDraft={setDraft}
              onSelect={(p) => void select(p)}
              onOpen={() => setViewerOpen(true)}
              onAdd={!canSave ? undefined : () => void openRegister({ [photoPurpose.groupBy]: selected.attributes[photoPurpose.groupBy] ?? "" }, selected.purpose)}
              onHistory={() => setHistoryOf(selected)}
              onTagCreated={(tag) => setTags((prev) => [...prev, tag])}
            />
          ) : (
            <PanelFrame title="사진 정보">
              <ImageGroupList groups={[]} onSelect={() => {}} emptyMessage="왼쪽 목록에서 사진을 선택하세요." testId="photo-none" />
            </PanelFrame>
          )}
        </ContentPanel>}
      </ContentBody>

      <ImageViewer
        open={viewerOpen && selected !== null}
        src={selected ? (isVideo(selected) || !hasOriginal(selected) ? thumbnailUrl(selected.fileId, "large") : originalUrl(selected.fileId)) : null}
        video={selected && isVideo(selected) && hasOriginal(selected) ? originalUrl(selected.fileId) : undefined}
        title={selected && photoPurpose ? [selected.attributes[photoPurpose.groupBy], tagText(selected), takenLabel(selected.takenAt)].filter(Boolean).join("  ") : ""}
        position={strip.length > 1 && at >= 0 ? `${at + 1} / ${strip.length}` : undefined}
        onPrev={step(-1)}
        onNext={step(1)}
        onClose={() => setViewerOpen(false)}
        testId="photo-viewer"
      />
      <HistoryModal photo={historyOf} purposes={purposes} onClose={() => setHistoryOf(null)} />
      <RegisterModal
        start={register}
        purposes={purposes}
        tags={tags}
        onTagCreated={(tag) => setTags((prev) => [...prev, tag])}
        onClose={() => setRegister(null)}
        onSaved={handleRegistered}
      />
    </PageLayout>
  );
}
