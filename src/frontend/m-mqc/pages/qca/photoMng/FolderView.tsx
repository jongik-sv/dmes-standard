"use client";

/**
 * 폴더 보기 — 왼쪽 나무에서 폴더를 고르면 오른쪽에 그 안의 사진이 나온다.
 *
 * 자동 폴더는 사진 정보로 나뉜 것이라 만들거나 지울 수 없다. 「내 폴더」는 사람이 만들어 골라 담은 것이며, 빼거나 지워도 사진은 남는다.
 * 코일 이력은 앞뒤 공정의 번호를 이어 원재료부터 마지막 코일까지 한 번에 보인다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconFolder, IconPlus } from "@tabler/icons-react";
import { Button, Checkbox, LinkButton, LoadingOverlay, NoticeBox } from "@dk-oasis/shared/form";
import { Pagination } from "@dk-oasis/shared/grid";
import { ImageGallery } from "@dk-oasis/shared/image-gallery";
import { useConfirm, useMessage } from "@dk-oasis/shared/message-provider";
import { Tree } from "@dk-oasis/shared/tree";
import "@dk-oasis/shared/tree.css";
import { CoilTrail } from "./CoilTrail";
import { CollectionModal, NameModal, PickModal, type CollectScope, type NameTarget } from "./CollectionModal";
import { LinkForm } from "./LinkForm";
import {
  changeCollection, deleteCollection, findAllPhotos, findFolders, findGroups, findPhotos, loadCoilHistory, loadCollections, loadLastCoils, sumPhotos, thumbnailUrl, zipUrl,
  type CoilHistory, type Collection, type Photo, type PhotoGroup, type Purpose,
} from "./photo-api";
import {
  AUTO_FOLDERS, COIL_ITEM, MORE_COILS, ZIP_MAX_BYTES, ZIP_MAX_FILES,
  autoTree, childrenQuery, coilQuery, collectionTree, common, crumbs, groupItemIn, groupNameIn, isWaiting, nodeId, parseNode, photosQuery, trailRows, trailSummary, treeNodeOf, withId,
  type Loaded,
} from "./folder-model";
import { PHOTO_PAGE_SIZE, tagText, toGalleryItem, type Filters } from "./photo-model";

const CARD_PAGE_SIZE = 24;
/** 카드 하나에 보이는 사진 수. */
const CARD_TOP = 3;
/** 코일 이력 하나에서 한 번에 펴는 사진 수. 더 많으면 앞의 것만 보인다. */
const TRAIL_MAX = 1000;
const STYLE_HREF = "mqc-photo-folder";
const CSS = `
.mqc-fold { display: grid; grid-template-columns: 252px minmax(0, 1fr); height: 100%; min-height: 0; }
.mqc-fold-nav { box-sizing: border-box; min-height: 0; padding: var(--spacing-md) var(--spacing-xs); overflow: auto; border-right: 1px solid var(--color-border-light); }
.mqc-fold-nav h3 { margin: 0 var(--spacing-sm); font-size: var(--font-size-md); font-weight: 700; }
.mqc-fold-nav p { margin: 0 var(--spacing-sm) var(--spacing-xs); font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.mqc-fold-nav section + section { margin-top: var(--spacing-xl); }
.mqc-fold-new { display: flex; color: var(--color-primary); align-items: center; gap: var(--spacing-xs); padding: var(--spacing-xs) var(--spacing-sm); }
.mqc-fold-main { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.mqc-fold-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--spacing-sm) var(--spacing-lg); padding: var(--spacing-md) var(--spacing-lg); border-bottom: 1px solid var(--color-border-light); }
.mqc-fold-head h2 { display: inline; margin: 0 var(--spacing-md) 0 0; font-size: var(--font-size-title); font-weight: 700; overflow-wrap: anywhere; }
.mqc-fold-up { color: var(--color-text-secondary); }
.mqc-fold-sum { font-size: var(--font-size-md); color: var(--color-text-secondary); }
.mqc-fold-act { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-sm); }
.mqc-fold-body { flex: 1; min-height: 0; overflow: auto; }
.mqc-fold-split { display: flex; flex-wrap: wrap; align-items: flex-start; }
.mqc-fold-split > :first-child { flex: 1.4 1 480px; min-width: 0; }
.mqc-fold-split > :last-child:not(:first-child) { flex: 1 1 420px; min-width: 0; border-left: 1px solid var(--color-border-light); }
.mqc-fold-note { margin: var(--spacing-md) var(--spacing-lg); font-size: var(--font-size-md); color: var(--color-text-secondary); }
.mqc-fold-rows { list-style: none; margin: 0; padding: var(--spacing-sm) var(--spacing-md); }
.mqc-fold-row { display: flex; align-items: center; gap: var(--spacing-sm); width: 100%; box-sizing: border-box; min-height: 40px; padding: 0 var(--spacing-sm); border: 0; border-bottom: 1px solid var(--color-border-light); background: none; color: var(--color-text); font: inherit; font-size: var(--font-size-md); text-align: left; cursor: pointer; }
.mqc-fold-row:hover { background: var(--color-bg-hover); }
.mqc-fold-row strong { flex: 0 1 220px; font-weight: 600; overflow-wrap: anywhere; }
.mqc-fold-row svg, .mqc-fold-card svg { flex: none; color: var(--color-primary); }
.mqc-fold-num { margin-left: auto; font-variant-numeric: tabular-nums; color: var(--color-text-secondary); }
.mqc-fold-cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); gap: var(--spacing-md); margin: 0; padding: var(--spacing-xs) var(--spacing-lg) var(--spacing-lg); }
.mqc-fold-card { display: flex; flex-direction: column; gap: var(--spacing-sm); box-sizing: border-box; width: 100%; height: 100%; padding: var(--spacing-sm); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; text-align: left; cursor: pointer; }
.mqc-fold-card:hover { border-color: var(--color-border-hover); background: var(--color-bg-hover); }
.mqc-fold-row:focus-visible, .mqc-fold-card:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.mqc-fold-pics { display: grid; grid-template-columns: 2.1fr 1fr; grid-template-rows: 58px 58px; gap: 3px; }
.mqc-fold-pics img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: var(--radius-sm); background: var(--color-bg-light); }
.mqc-fold-pics img:first-child { grid-row: 1 / 3; }
.mqc-fold-pics img:only-child { grid-column: 1 / 3; }
.mqc-fold-pics img:nth-child(2):last-child { grid-row: 1 / 3; }
.mqc-fold-name { display: flex; align-items: center; gap: var(--spacing-sm); font-size: var(--font-size-md); }
.mqc-fold-name strong { flex: 1; min-width: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mqc-fold-tags { font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.mqc-fold-pick { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-sm) var(--spacing-md); min-height: 34px; padding: var(--spacing-sm) var(--spacing-lg); border-bottom: 1px solid var(--color-border-light); font-size: var(--font-size-md); }
@media (max-width: 720px) {
  .mqc-fold { display: block; height: auto; }
  .mqc-fold-nav { border-right: 0; border-bottom: 1px solid var(--color-border-light); }
}
`;

type Content =
  | { kind: "folders" }
  | { kind: "groups"; groups: PhotoGroup[]; total: number; ungrouped: number }
  | { kind: "photos"; photos: Photo[]; total: number }
  | { kind: "trail"; history: CoilHistory; photos: Photo[] };

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface FolderViewProps {
  /** 지금 연 폴더의 자리(`nodeId`). */
  node: string;
  onNode: (node: string) => void;
  /** 조회 단추를 누른 조건. 코일 번호는 폴더를 고르는 데만 쓰므로 여기서는 보지 않는다. */
  filters: Filters;
  /** 조회·저장·삭제할 때마다 늘어난다. 지금 폴더를 다시 읽는다. */
  rev: number;
  purposes: readonly Purpose[];
  lineName: (code: string) => string;
  selected: Photo | null;
  canSave: boolean;
  canDelete: boolean;
  onSelect: (photo: Photo) => void;
  onOpen: (photo: Photo) => void;
  /** 고른 사진을 놓는다. 저장하지 않은 변경이 있어 그대로 있기로 하면 거짓이다. */
  leave: () => Promise<boolean>;
  onRegister: (attributes: Record<string, string>, purpose?: string) => void;
}

export function FolderView({ node, onNode, filters, rev, purposes, lineName, selected, canSave, canDelete, onSelect, onOpen, leave, onRegister }: FolderViewProps) {
  const { showMessage } = useMessage();
  const confirm = useConfirm();
  const ref = useMemo(() => parseNode(node), [node]);
  const [loaded, setLoaded] = useState<Loaded>({ children: {}, coils: null, hasMoreCoils: false });
  const [sets, setSets] = useState<Collection[]>([]);
  const [expanded, setExpanded] = useState<string[]>(() => [node.split("/")[0]]);
  // 트리는 자기에게 없는 자리를 펼친 목록에서 빼고 알린다. 두 트리가 한 목록을 쓰면 서로 접는다.
  const [expandedSets, setExpandedSets] = useState<string[]>([]);
  const [content, setContent] = useState<Content | null>(null);
  const [sum, setSum] = useState<{ files: number; bytes: number } | null>(null);
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState("");
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [onlyPhotos, setOnlyPhotos] = useState(false);
  const [linking, setLinking] = useState<string | null>(null);
  const [scopes, setScopes] = useState<CollectScope[] | null>(null);
  const [naming, setNaming] = useState<NameTarget | null>(null);
  const [picking, setPicking] = useState<Collection | null>(null);
  const [again, setAgain] = useState(0);
  const seq = useRef(0);
  const branchSeq = useRef(0);

  const showError = useCallback((e: unknown) => showMessage({ title: "오류", message: messageOf(e), alertType: "error" }), [showMessage]);

  /** 아래 폴더를 읽는다. 조건이 바뀐 뒤에 온 옛 응답은 버린다. */
  const loadBranch = useCallback(
    async (id: string) => {
      const mine = branchSeq.current;
      try {
        if (id === "coil") {
          const { items, next } = await loadLastCoils(0);
          if (mine === branchSeq.current) setLoaded((prev) => ({ ...prev, coils: items, hasMoreCoils: next !== null }));
          return;
        }
        const query = childrenQuery(parseNode(id), filters);
        if (!query) return;
        const { items } = await findFolders(query);
        if (mine === branchSeq.current) setLoaded((prev) => ({ ...prev, children: { ...prev.children, [id]: items } }));
      } catch (e) {
        if (mine === branchSeq.current) showError(e);
      }
    },
    [filters, showError],
  );

  // 조건이 바뀌거나 사진이 늘고 줄면 펼쳐 둔 폴더의 장수도 달라진다.
  useEffect(() => {
    branchSeq.current++;
    for (const id of expanded) void loadBranch(id);
    loadCollections().then(setSets, showError);
    // 펼치는 순간의 읽기는 expand 가 한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadBranch, rev, again]);

  useEffect(() => {
    const mine = ++seq.current;
    const query =
      ref.kind === "photos" ? photosQuery(ref, filters, purposes) : ref.kind === "coil" ? coilQuery(ref.coilId, ref.at) : common(filters);
    if (ref.kind === "set") query.set("folderId", ref.folderId);
    const paged = (size: number) => {
      const q = new URLSearchParams(query);
      q.set("page", String(page));
      q.set("size", String(size));
      return q;
    };
    const read = async (): Promise<Content> => {
      if (ref.kind === "root") return { kind: "folders" };
      if (ref.kind === "coil") {
        const [history, photos] = await Promise.all([loadCoilHistory(ref.coilId, ref.at), findAllPhotos(query, TRAIL_MAX)]);
        return { kind: "trail", history, photos };
      }
      if (ref.kind === "photos" && !ref.group) {
        const q = paged(CARD_PAGE_SIZE);
        q.set("by", groupItemIn(ref, purposes));
        q.set("top", String(CARD_TOP));
        const { items, total, ungroupedFiles } = await findGroups(q);
        return { kind: "groups", groups: items, total, ungrouped: ungroupedFiles };
      }
      const { items, total } = await findPhotos(paged(PHOTO_PAGE_SIZE));
      return { kind: "photos", photos: items, total };
    };
    setLoading(true);
    Promise.all([read(), ref.kind === "root" ? null : sumPhotos(query)])
      .then(
        ([next, total]) => {
          if (mine !== seq.current) return;
          setFailed("");
          setContent(next);
          setSum(total);
        },
        (e: unknown) => {
          if (mine !== seq.current) return;
          // 이전 폴더의 사진을 남기면 지금 폴더의 것으로 잘못 읽는다.
          setContent(null);
          setSum(null);
          setFailed(messageOf(e));
        },
      )
      .finally(() => mine === seq.current && setLoading(false));
  }, [ref, filters, purposes, page, rev, again]);

  const expand = (next: string[]) => {
    for (const id of next) if (!expanded.includes(id)) void loadBranch(id);
    setExpanded(next);
  };

  const go = async (next: string) => {
    if (isWaiting(next)) return;
    if (next === MORE_COILS) {
      try {
        const { items, next: rest } = await loadLastCoils(loaded.coils?.length ?? 0);
        setLoaded((prev) => ({ ...prev, coils: [...(prev.coils ?? []), ...items], hasMoreCoils: rest !== null }));
      } catch (e) {
        showError(e);
      }
      return;
    }
    if (next === node || !(await leave())) return;
    setPage(0);
    setChecked(new Set());
    setLinking(null);
    // 처음 여는 폴더는 아래 폴더도 함께 편다.
    const parts = parseNode(next).kind === "set" ? [] : next.split("/");
    const ups = parts.map((_, i) => parts.slice(0, i + 1).join("/")).filter((id) => childrenQuery(parseNode(id), filters) !== null || id === "coil");
    expand([...new Set([...expanded, ...ups])]);
    onNode(next);
  };
  // 화면 위의 코일 번호로 찾으면 바깥에서 자리가 바뀐다.
  const shown = useRef(node);
  useEffect(() => {
    if (shown.current === node) return;
    shown.current = node;
    setPage(0);
    setChecked(new Set());
    setLinking(null);
  }, [node]);

  const reload = () => setAgain((n) => n + 1);

  const zip = async () => {
    if (!sum || ref.kind === "root") return;
    if (sum.files > ZIP_MAX_FILES || sum.bytes > ZIP_MAX_BYTES) {
      showMessage({ message: `ZIP 하나에는 ${ZIP_MAX_FILES}장, 2GB 까지 담을 수 있습니다. 기간이나 폴더를 좁히세요. 더 많은 사진은 사진 서버 관리자에게 내보내기를 요청하세요.`, alertType: "warning" });
      return;
    }
    const query = ref.kind === "photos" ? photosQuery(ref, filters, purposes) : ref.kind === "coil" ? coilQuery(ref.coilId, ref.at) : common(filters);
    if (ref.kind === "set") query.set("folderId", ref.folderId);
    const a = document.createElement("a");
    a.href = zipUrl(query);
    a.download = "";
    a.click();
  };

  const set = ref.kind === "set" ? sets.find((s) => s.folderId === ref.folderId) : undefined;
  const takeOut = async () => {
    if (!set) return;
    try {
      const { removed } = await changeCollection(set.folderId, [], [...checked]);
      showMessage({ message: `${removed}장을 폴더에서 뺐습니다. 사진은 그대로 있습니다.`, alertType: "success", toast: true });
      setChecked(new Set());
      reload();
    } catch (e) {
      showError(e);
    }
  };
  const removeSet = async () => {
    if (!set || !(await confirm(`「${set.name}」 폴더를 지우시겠습니까? 안에 있는 폴더도 함께 지워집니다. 사진은 지워지지 않습니다.`))) return;
    if (!(await leave())) return;
    try {
      await deleteCollection(set.folderId);
      onNode(set.parentId ? nodeId("set", set.parentId) : "month");
      reload();
    } catch (e) {
      showError(e);
    }
  };

  const photos = content?.kind === "photos" || content?.kind === "trail" ? content.photos : [];
  const use = (id: string, how: (photo: Photo) => void) => {
    const photo = photos.find((p) => p.fileId === id);
    if (photo) how(photo);
  };
  const auto = useMemo(() => autoTree(loaded, lineName), [loaded, lineName]);
  const setItems = useMemo(() => collectionTree(sets), [sets]);
  const names = crumbs(node, loaded, sets, lineName);
  const selectedNode = [treeNodeOf(node)];
  const trail = content?.kind === "trail" ? trailRows(content.history, content.photos) : [];
  const pages = content?.kind === "groups" ? Math.ceil(content.total / CARD_PAGE_SIZE) : content?.kind === "photos" ? Math.ceil(content.total / PHOTO_PAGE_SIZE) : 0;
  const summary = [
    content?.kind === "groups" && ref.kind === "photos" ? `${groupNameIn(ref, purposes)} ${content.total.toLocaleString()}개` : "",
    content?.kind === "trail" ? trailSummary(content.history) : sum ? `사진 ${sum.files.toLocaleString()}장` : "",
    set ? `만든 사람 ${set.createdBy}` : "",
  ].filter(Boolean).join(", ");
  const collect = (): CollectScope[] => {
    if (checked.size > 0) return [{ label: `고른 사진 ${checked.size}장`, fileIds: [...checked] }];
    const all = { label: `이 이력의 사진 ${photos.length}장`, fileIds: photos.map((p) => p.fileId).slice(0, ZIP_MAX_FILES) };
    return selected ? [{ label: "고른 사진 1장", fileIds: [selected.fileId] }, all] : [all];
  };

  return (
    <div className="mqc-fold" data-testid="photo-folder">
      <style href={STYLE_HREF} precedence="default">{CSS}</style>
      <nav className="mqc-fold-nav" aria-label="사진 폴더">
        <section>
          <h3>자동 폴더</h3>
          <p>사진 정보로 저절로 나뉩니다</p>
          <Tree
            treeId="auto"
            title="자동 폴더"
            items={auto}
            expandedItems={expanded}
            selectedItems={selectedNode}
            onExpandedItemsChange={(_, next) => expand(next.map(String))}
            onSelectedItemsChange={(_, id) => void go(id)}
          />
        </section>
        <section>
          <h3>내 폴더</h3>
          <p>직접 만들어 담습니다. 모두 함께 사용합니다</p>
          <Tree
            treeId="collection"
            title="내 폴더"
            items={setItems}
            expandedItems={expandedSets}
            selectedItems={selectedNode}
            onExpandedItemsChange={(_, next) => setExpandedSets(next.map(String))}
            onSelectedItemsChange={(_, id) => void go(id)}
          />
          {canSave ? (
            <div className="mqc-fold-new">
              <IconPlus size={14} /><LinkButton onClick={() => setNaming({ parentId: null })}>새 폴더</LinkButton>
            </div>
          ) : null}
        </section>
      </nav>

      <div className="mqc-fold-main">
        <LoadingOverlay visible={loading} />
        <header className="mqc-fold-head">
          <div>
            <h2 data-testid="photo-folder-title">
              {names.length > 1 ? <span className="mqc-fold-up">{names.slice(0, -1).join(" / ")} / </span> : null}
              {names.at(-1)}
            </h2>
            <span className="mqc-fold-sum" data-testid="photo-folder-sum">{summary}</span>
          </div>
          <div className="mqc-fold-act">
            {content?.kind === "trail" ? <Checkbox label="사진 있는 공정만" checked={onlyPhotos} onChange={setOnlyPhotos} /> : null}
            {ref.kind === "photos" && canSave ? (
              <Button size="sm" onClick={() => onRegister(ref.group ? { [groupItemIn(ref, purposes)]: ref.group } : {}, ref.by === "month" ? ref.value : undefined)}>사진 등록</Button>
            ) : null}
            {content?.kind === "trail" && canSave && photos.length > 0 ? <Button size="sm" onClick={() => setScopes(collect())}>내 폴더에 담기</Button> : null}
            {set && canSave ? (
              <>
                <Button size="sm" variant="primary" onClick={() => setPicking(set)}>사진 담기</Button>
                <Button size="sm" onClick={() => setNaming({ parentId: set.folderId, parentName: set.name })}>안에 새 폴더</Button>
                <Button size="sm" onClick={() => setNaming({ folder: set, parentId: set.parentId })}>이름 바꾸기</Button>
              </>
            ) : null}
            {set && canDelete ? <Button size="sm" onClick={() => void removeSet()}>폴더 지우기</Button> : null}
            {ref.kind !== "root" ? <Button size="sm" disabled={!sum || sum.files === 0} onClick={() => void zip()}>ZIP 으로 내려받기</Button> : null}
          </div>
        </header>

        {content?.kind === "photos" && canSave && content.total > 0 ? (
          <div className="mqc-fold-pick" data-testid="photo-folder-pick">
            {checked.size > 0 ? (
              <>
                <strong>{checked.size}장 선택</strong>
                {set ? <Button size="sm" onClick={() => void takeOut()}>폴더에서 빼기</Button> : null}
                <Button size="sm" onClick={() => setScopes(collect())}>{set ? "다른 폴더에도 담기" : "내 폴더에 담기"}</Button>
                <Button size="sm" onClick={() => setChecked(new Set())}>선택 풀기</Button>
              </>
            ) : (
              <span style={{ color: "var(--color-text-secondary)" }}>
                {set ? "사진 오른쪽 위를 체크하면 이 폴더에서 빼거나 다른 폴더에 담을 수 있습니다. 폴더에서 빼도 사진은 지워지지 않습니다." : "사진 오른쪽 위를 체크하면 「내 폴더」에 담을 수 있습니다."}
              </span>
            )}
          </div>
        ) : null}

        <div className="mqc-fold-body">
          {failed ? (
            <div className="mqc-fold-note"><NoticeBox tone="danger" alert>{failed}</NoticeBox></div>
          ) : ref.kind === "root" ? (
            <RootFolder by={ref.by} loaded={loaded} lineName={lineName} onOpen={(id) => void go(id)} />
          ) : content?.kind === "groups" && ref.kind === "photos" ? (
            <>
              {groupItemIn(ref, purposes) === COIL_ITEM ? (
                <p className="mqc-fold-note">
                  공정마다 코일 번호가 바뀌어 같은 물건의 사진이 여러 폴더에 있을 수 있습니다. 한 번에 보려면 <LinkButton onClick={() => void go("coil")}>코일 이력</LinkButton>에서 찾으세요.
                </p>
              ) : null}
              {content.ungrouped > 0 ? (
                <div className="mqc-fold-note"><NoticeBox tone="warning">{groupNameIn(ref, purposes)} 없이 저장된 사진 {content.ungrouped.toLocaleString()}장은 「사진별」에서 볼 수 있습니다.</NoticeBox></div>
              ) : null}
              {content.groups.length === 0 ? <p className="mqc-fold-note">조건에 맞는 사진이 없습니다.</p> : null}
              <ul className="mqc-fold-cards" aria-label={`${groupNameIn(ref, purposes)}별 폴더`}>
                {content.groups.map((g) => (
                  <li key={g.value}>
                    <button type="button" className="mqc-fold-card" data-testid={`photo-folder-card-${g.value}`} onClick={() => void go(nodeId(ref.by, ref.value, ref.month, g.value))}>
                      <span className="mqc-fold-pics">
                        {g.files.slice(0, CARD_TOP).map((p) => <img key={p.fileId} src={thumbnailUrl(p.fileId, "small")} alt="" loading="lazy" draggable={false} />)}
                      </span>
                      <span className="mqc-fold-name"><IconFolder size={16} /><strong>{g.value}</strong>{g.fileCount.toLocaleString()}장</span>
                      <span className="mqc-fold-tags">{[...new Set(g.files.flatMap((p) => [lineOf(p, lineName), tagText(p)]).filter(Boolean))].join(", ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : content?.kind === "photos" ? (
            <>
              {ref.kind === "photos" && groupItemIn(ref, purposes) === COIL_ITEM ? (
                <p className="mqc-fold-note"><LinkButton onClick={() => void go(nodeId("coil", ref.group))}>{ref.group}의 앞뒤 공정 사진까지 보기</LinkButton></p>
              ) : null}
              <ImageGallery
                aria-label={`${names.at(-1)} 사진`}
                items={content.photos.map((p) => toGalleryItem(p, p.attributes[purposes.find((x) => x.code === p.purpose)?.groupBy ?? COIL_ITEM]))}
                selectedId={selected?.fileId}
                checkedIds={checked}
                onCheck={canSave ? (id, on) => setChecked((prev) => withId(prev, id, on)) : undefined}
                onSelect={(id) => use(id, onSelect)}
                onOpen={(id) => use(id, onOpen)}
                emptyMessage={set ? "아직 담은 사진이 없습니다. 「사진 담기」로 넣으세요." : "조건에 맞는 사진이 없습니다."}
                testId="photo-folder-list"
              />
            </>
          ) : content?.kind === "trail" ? (
            <div className="mqc-fold-split">
              <div>
                {content.history.fileCount > content.photos.length ? <div className="mqc-fold-note"><NoticeBox tone="warning">사진이 많아 {content.photos.length.toLocaleString()}장만 보입니다.</NoticeBox></div> : null}
                {content.history.at === null ? <p className="mqc-fold-note">이 번호로 등록된 사진이나 코일 연결이 없습니다. 번호를 끝까지 입력했는지 확인하세요.</p> : null}
                <CoilTrail
                  history={content.history}
                  rows={onlyPhotos ? trail.filter((r) => r.photos.length > 0 || r.position === "SELF" || r.linkMissing) : trail}
                  selectedId={selected?.fileId}
                  lineName={lineName}
                  onSelect={onSelect}
                  onOpen={onOpen}
                  onCoil={(id) => void go(nodeId("coil", id))}
                  onPeriod={(at) => void go(nodeId("coil", content.history.coilId, at))}
                  onLink={canSave ? (id) => void leave().then((ok) => ok && setLinking(id)) : undefined}
                />
                {canSave && linking === null && content.history.links.length > 0 ? (
                  <p className="mqc-fold-note"><LinkButton onClick={() => void leave().then((ok) => ok && setLinking(""))}>코일 연결 등록·취소</LinkButton></p>
                ) : null}
              </div>
              {linking !== null ? (
                <LinkForm
                  key={linking}
                  coilId={linking}
                  links={content.history.links}
                  canDelete={canDelete}
                  onClose={() => setLinking(null)}
                  onChanged={(done) => {
                    if (done) setLinking(null);
                    reload();
                  }}
                />
              ) : null}
            </div>
          ) : null}
        </div>
        {pages > 1 ? <Pagination page={page} totalPages={pages} totalElements={content && "total" in content ? content.total : 0} disabled={loading} onPageChange={setPage} /> : null}
      </div>

      <CollectionModal scopes={scopes} onClose={() => setScopes(null)} onDone={() => { setScopes(null); setChecked(new Set()); reload(); }} />
      <PickModal target={picking} onClose={() => setPicking(null)} onDone={() => { setPicking(null); reload(); }} />
      <NameModal
        target={naming}
        onClose={() => setNaming(null)}
        onDone={(saved) => {
          setNaming(null);
          setSets((prev) => [...prev.filter((s) => s.folderId !== saved.folderId), saved]);
          if (saved.parentId) setExpandedSets((prev) => [...new Set([...prev, nodeId("set", saved.parentId!)])]);
          void go(nodeId("set", saved.folderId));
          reload();
        }}
      />
    </div>
  );
}

const lineOf = (photo: Photo, lineName: (code: string) => string) => (photo.attributes.LINE_CD ? lineName(photo.attributes.LINE_CD) : "");

/** 맨 위 폴더를 열었을 때 — 아래 폴더의 이름과 장수. */
function RootFolder({ by, loaded, lineName, onOpen }: { by: (typeof AUTO_FOLDERS)[number]["by"]; loaded: Loaded; lineName: (code: string) => string; onOpen: (id: string) => void }) {
  if (by === "coil") {
    if (!loaded.coils) return null;
    return (
      <>
        <p className="mqc-fold-note">사진이 있는 코일을 마지막 공정의 번호로 보입니다. 위의 코일 번호 칸에 어느 공정의 번호를 넣어도 찾을 수 있습니다.</p>
        {loaded.coils.length === 0 ? <p className="mqc-fold-note">사진이 있는 코일이 없습니다.</p> : null}
        <ul className="mqc-fold-rows">
          {loaded.coils.map((c) => (
            <li key={c.coilId}>
              <button type="button" className="mqc-fold-row" onClick={() => onOpen(nodeId("coil", c.coilId))}>
                <IconFolder size={16} /><strong>{c.coilId}</strong>
                <span>코일 번호 {c.coilCount}개{c.linkMissing ? ", 앞 공정 연결 없음" : ""}</span>
                <span className="mqc-fold-num">{c.fileCount.toLocaleString()}장</span>
              </button>
            </li>
          ))}
        </ul>
        {loaded.hasMoreCoils ? <p className="mqc-fold-note"><Button size="sm" onClick={() => onOpen(MORE_COILS)}>더 보기</Button></p> : null}
      </>
    );
  }
  const items = loaded.children[by];
  if (!items) return null;
  return (
    <>
      {items.length === 0 ? <p className="mqc-fold-note">조건에 맞는 사진이 없습니다.</p> : null}
      <ul className="mqc-fold-rows">
        {items.map((item) => (
          <li key={item.value}>
            <button type="button" className="mqc-fold-row" onClick={() => onOpen(nodeId(by, item.value))}>
              <IconFolder size={16} /><strong>{by === "line" ? lineName(item.value) : item.name}</strong>
              <span className="mqc-fold-num">{item.fileCount.toLocaleString()}장</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
