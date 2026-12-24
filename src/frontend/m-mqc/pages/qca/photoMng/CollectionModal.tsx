"use client";

/** 「내 폴더」에 쓰는 창 — 사진을 폴더에 담는 창, 이름을 정하는 창, 담을 사진을 찾는 창. 사진 파일은 그대로 있고 묶음만 생긴다. */
import { useEffect, useState } from "react";
import { Button, Input, NoticeBox, Radio, Select } from "@dk-oasis/shared/form";
import { ImageGallery } from "@dk-oasis/shared/image-gallery";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { changeCollection, createCollection, findPhotos, loadCollections, renameCollection, type Collection, type PhotoPage } from "./photo-api";
import { COIL_ITEM, collectionPath, withId } from "./folder-model";
import { toGalleryItem } from "./photo-model";

const NEW = "";
const NAME_MAX = 50;

/** 담을 사진의 범위. 처음 것이 골라져 있다. */
export interface CollectScope {
  label: string;
  fileIds: string[];
}

/** 폴더가 없으면 여기서 새로 만든다. */
export function CollectionModal({ scopes, onClose, onDone }: { scopes: CollectScope[] | null; onClose: () => void; onDone: () => void }) {
  const { showMessage } = useMessage();
  const [sets, setSets] = useState<Collection[] | null>(null);
  const [folderId, setFolderId] = useState(NEW);
  const [name, setName] = useState("");
  const [scope, setScope] = useState("0");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const open = scopes !== null;

  useEffect(() => {
    if (!open) return;
    setError("");
    setName("");
    setScope("0");
    loadCollections().then(
      (found) => {
        setSets(found);
        setFolderId(found[0]?.folderId ?? NEW);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, [open]);

  const save = async () => {
    const files = scopes?.[Number(scope)]?.fileIds ?? [];
    setBusy(true);
    setError("");
    try {
      const target = folderId === NEW ? await createCollection(name, null) : sets!.find((s) => s.folderId === folderId)!;
      const { added } = await changeCollection(target.folderId, files, []);
      showMessage({ message: added > 0 ? `「${target.name}」에 ${added}장을 담았습니다.` : `이미 「${target.name}」에 담긴 사진입니다.`, alertType: "success", toast: true });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="내 폴더에 담기"
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={busy || !sets || (folderId === NEW && !name.trim())} onClick={() => void save()}>담기</Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-md)" }}>
        {scopes && scopes.length > 1 ? (
          <Radio aria-label="담을 사진" value={scope} onChange={setScope} options={scopes.map((s, i) => ({ value: String(i), label: s.label }))} />
        ) : null}
        <Select
          aria-label="폴더"
          value={folderId}
          onChange={setFolderId}
          options={[...(sets ?? []).map((s) => ({ value: s.folderId, label: collectionPath(sets!, s.folderId).join(" / ") })), { value: NEW, label: "새 폴더 만들기" }]}
        />
        {folderId === NEW ? <Input aria-label="새 폴더 이름" placeholder="새 폴더 이름" maxLength={NAME_MAX} value={name} onChange={setName} /> : null}
        {error ? <NoticeBox tone="danger" alert>{error}</NoticeBox> : null}
      </div>
    </Modal>
  );
}

/** 새 폴더를 만들거나 이름을 바꾼다. */
export interface NameTarget {
  /** 바꿀 폴더. 비면 새로 만든다. */
  folder?: Collection;
  parentId: string | null;
  /** 새 폴더가 들어갈 자리의 이름. */
  parentName?: string;
}

export function NameModal({ target, onClose, onDone }: { target: NameTarget | null; onClose: () => void; onDone: (saved: Collection) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(target?.folder?.name ?? "");
    setError("");
  }, [target]);

  const save = async () => {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      onDone(target.folder ? await renameCollection(target.folder.folderId, name) : await createCollection(name, target.parentId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={target?.folder ? "폴더 이름 바꾸기" : target?.parentName ? `「${target.parentName}」 안에 새 폴더` : "새 폴더"}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={busy || !name.trim()} onClick={() => void save()}>저장</Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-md)" }}>
        <Input aria-label="폴더 이름" placeholder="예: 12월 품질 회의" maxLength={NAME_MAX} value={name} onChange={setName} />
        {error ? <NoticeBox tone="danger" alert>{error}</NoticeBox> : null}
      </div>
    </Modal>
  );
}

const PICK_SIZE = 60;

/** 코일 번호로 사진을 찾아 지금 폴더에 담는다. */
export function PickModal({ target, onClose, onDone }: { target: Collection | null; onClose: () => void; onDone: () => void }) {
  const { showMessage } = useMessage();
  const [coil, setCoil] = useState("");
  const [found, setFound] = useState<PhotoPage | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCoil("");
    setFound(null);
    setChecked(new Set());
    setError("");
  }, [target]);

  const work = async (job: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const search = () =>
    work(async () => {
      const page = await findPhotos(new URLSearchParams({ [`attr.${COIL_ITEM}`]: `${coil.trim()}*`, size: String(PICK_SIZE) }));
      setFound(page);
      setChecked(new Set());
    });
  const save = () =>
    work(async () => {
      const { added } = await changeCollection(target!.folderId, [...checked], []);
      showMessage({ message: added > 0 ? `${added}장을 담았습니다.` : "이미 담긴 사진입니다.", alertType: "success", toast: true });
      onDone();
    });

  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={`「${target?.name ?? ""}」에 사진 담기`}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={busy || checked.size === 0} onClick={() => void save()}>{checked.size > 0 ? `${checked.size}장 담기` : "담기"}</Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-md)" }}>
        <form
          style={{ display: "flex", gap: "var(--spacing-sm)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (coil.trim() && !busy) void search();
          }}
        >
          <Input aria-label="코일 번호" placeholder="코일 번호 앞부분" maxLength={30} value={coil} onChange={setCoil} />
          <Button type="submit" disabled={busy || !coil.trim()}>찾기</Button>
        </form>
        {error ? <NoticeBox tone="danger" alert>{error}</NoticeBox> : null}
        {found && found.total > found.items.length ? <NoticeBox>{found.total.toLocaleString()}장 가운데 {found.items.length}장만 보입니다. 번호를 더 입력하면 좁혀집니다.</NoticeBox> : null}
        {found ? (
          <ImageGallery
            aria-label="찾은 사진"
            items={found.items.map((p) => toGalleryItem(p, p.attributes[COIL_ITEM]))}
            checkedIds={checked}
            onCheck={(id, on) => setChecked((prev) => withId(prev, id, on))}
            onSelect={(id) => setChecked((prev) => withId(prev, id, !prev.has(id)))}
            emptyMessage="번호에 맞는 사진이 없습니다."
            testId="photo-pick"
          />
        ) : (
          <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>코일 번호로 찾은 뒤 담을 사진을 고르세요. 한 사진을 여러 폴더에 담을 수 있습니다.</p>
        )}
      </div>
    </Modal>
  );
}
