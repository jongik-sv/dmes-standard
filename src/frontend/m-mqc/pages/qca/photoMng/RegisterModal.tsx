"use client";

/** 사진 등록 창. 고른 파일 여러 개에 같은 업무 정보를 붙여 하나씩 올린다. 하나가 실패해도 나머지는 저장된다. */
import { useEffect, useRef, useState } from "react";
import { DETAIL_TABLE_STYLE } from "@dk-oasis/shared/layout";
import { Button, DateTimePicker, NoticeBox, Radio, SegmentedControl } from "@dk-oasis/shared/form";
import { ImageFileInput } from "@dk-oasis/shared/image-gallery";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { FieldRow, PhotoFields } from "./PhotoFields";
import { uploadPhoto, type Photo, type Purpose, type Tag } from "./photo-api";
import { PHOTO_RULE, checkDraft } from "./photo-model";
import { localStamp, takenAtOf } from "./taken-at";

const TIME_MODES = [
  { value: "file", label: "파일에 기록된 시각" },
  { value: "manual", label: "직접 입력" },
];

interface FileState {
  percent?: number;
  error?: string;
}

/** 창을 열 때의 값. 「이 코일에 사진 추가」로 열면 코일 번호가 채워진다. */
export interface RegisterStart {
  purpose: string;
  attributes: Record<string, string>;
}

export interface RegisterModalProps {
  /** 비면 닫혀 있다. */
  start: RegisterStart | null;
  purposes: readonly Purpose[];
  tags: readonly Tag[];
  onTagCreated: (tag: Tag) => void;
  onClose: () => void;
  /** 하나라도 저장됐을 때. */
  /** 목록이 새로 채워지면 끝난다. */
  onSaved: (saved: Photo[]) => Promise<void>;
}

export function RegisterModal({ start, purposes, tags, onTagCreated, onClose, onSaved }: RegisterModalProps) {
  const { showMessage } = useMessage();
  const [files, setFiles] = useState<File[]>([]);
  const [times, setTimes] = useState<ReadonlyMap<File, string>>(new Map());
  const [states, setStates] = useState<ReadonlyMap<File, FileState>>(new Map());
  const [purposeCd, setPurposeCd] = useState("");
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [timeMode, setTimeMode] = useState("file");
  const [manualAt, setManualAt] = useState("");
  const [summary, setSummary] = useState("");
  const [upload, setUpload] = useState<AbortController | null>(null);
  const uploadRef = useRef<AbortController | null>(null);
  const purpose = purposes.find((p) => p.code === purposeCd);

  // 열 때마다 빈 창으로 시작한다.
  useEffect(() => {
    if (!start) return;
    setFiles([]);
    setTimes(new Map());
    setStates(new Map());
    setPurposeCd(start.purpose);
    setAttributes(start.attributes);
    setTagIds([]);
    setTimeMode("file");
    setManualAt(localStamp(new Date()));
    setSummary("");
  }, [start]);
  // 올리는 중에 화면이 닫히면 멈춘다.
  useEffect(() => () => uploadRef.current?.abort(), []);

  const pick = (next: File[]) => {
    setFiles(next);
    setSummary("");
    for (const file of next.filter((f) => !times.has(f))) {
      void takenAtOf(file).then((at) => setTimes((prev) => new Map(prev).set(file, at)));
    }
  };

  const setState = (file: File, state: FileState) => setStates((prev) => new Map(prev).set(file, state));

  const save = async () => {
    if (!purpose) return;
    const problem = files.length === 0 ? "사진을 선택하세요." : checkDraft(purpose, { attributes }) ?? (timeMode === "manual" && !manualAt ? "촬영 일시를 입력하세요." : null);
    if (problem) {
      showMessage({ message: problem, alertType: "warning" });
      return;
    }
    const controller = new AbortController();
    uploadRef.current = controller;
    setUpload(controller);
    setSummary("");
    setStates(new Map());
    const saved: Photo[] = [];
    const done = new Set<File>();
    const same: string[] = [];
    for (const file of files) {
      setState(file, { percent: 0 });
      try {
        const takenAt = (timeMode === "manual" ? manualAt : times.get(file) ?? (await takenAtOf(file))).replace(" ", "T");
        const result = await uploadPhoto(
          file, { purpose: purpose.code, takenAt, attributes, tagIds }, (percent) => setState(file, { percent }), controller.signal,
        );
        saved.push(result.file);
        done.add(file);
        setState(file, { percent: 100 });
        if (result.sameContentFileIds.length > 0) same.push(file.name);
      } catch (e) {
        if (controller.signal.aborted) {
          setState(file, {});
          break;
        }
        setState(file, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    uploadRef.current = null;
    setUpload(null);
    const rest = files.filter((f) => !done.has(f));
    if (rest.length === 0) onClose();
    else {
      setFiles(rest);
      setSummary(`${files.length}개 가운데 ${saved.length}개를 저장했습니다. 남은 파일을 확인하고 다시 저장하세요.`);
    }
    // 목록이 바뀐 뒤에 결과를 알린다. 먼저 알리면 AI 도우미가 옛 목록을 읽고 저장되지 않은 것으로 답한다.
    if (saved.length > 0) await onSaved(saved);
    if (same.length > 0) {
      showMessage({ message: `저장했습니다. 다음 파일은 이미 등록된 사진과 내용이 같습니다.\n${same.join("\n")}`, alertType: "info" });
    } else if (rest.length === 0) {
      showMessage({ message: "저장되었습니다.", alertType: "success", toast: true });
    }
  };

  const detailOf = (file: File) => {
    const state = states.get(file);
    if (state?.error) return state.error;
    if (state?.percent !== undefined) return state.percent < 100 ? `${state.percent}%` : "확인 중";
    return (timeMode === "manual" ? manualAt : times.get(file))?.slice(0, 16) ?? "";
  };

  return (
    <Modal
      open={start !== null}
      title="사진 등록"
      size="lg"
      resizeStorageKey="mqc.qca.photoMng.register"
      onClose={() => !upload && onClose()}
      footer={
        <>
          {upload ? <Button onClick={() => upload.abort()}>중지</Button> : <Button onClick={onClose}>취소</Button>}
          <Button variant="primary" disabled={upload !== null} onClick={() => void save()}>
            {files.length > 1 ? `${files.length}개 저장` : "저장"}
          </Button>
        </>
      }
    >
      {summary ? (
        <div style={{ marginBottom: "var(--spacing-sm)" }}>
          <NoticeBox tone="warning" alert testId="photo-register-summary">
            {summary}
          </NoticeBox>
        </div>
      ) : null}
      <ImageFileInput
        aria-label="사진 파일"
        buttonLabel="파일 선택"
        value={files}
        onChange={pick}
        rule={PHOTO_RULE}
        disabled={upload !== null}
        detailOf={detailOf}
        stateOf={(file) => {
          const state = states.get(file);
          return state && { percent: state.percent, failed: Boolean(state.error) };
        }}
        testId="photo-files"
      />
      <table style={{ ...DETAIL_TABLE_STYLE, marginTop: "var(--spacing-md)" }}>
        <tbody>
          {purposes.length > 1 ? (
            <FieldRow label="용도" required>
              <SegmentedControl
                ariaLabel="용도"
                options={purposes.map((p) => ({ value: p.code, label: p.name }))}
                value={purposeCd}
                disabled={upload !== null}
                onChange={setPurposeCd}
              />
            </FieldRow>
          ) : null}
          {purpose ? (
            <PhotoFields
              purpose={purpose}
              attributes={Object.fromEntries(purpose.attributes.map((a) => [a.code, attributes[a.code] ?? ""]))}
              onAttributes={(next) => setAttributes((prev) => ({ ...prev, ...next }))}
              tags={tags}
              tagIds={tagIds}
              onTagIds={setTagIds}
              onTagCreated={onTagCreated}
              disabled={upload !== null}
            />
          ) : null}
          <FieldRow label="촬영 일시" required>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--spacing-sm)" }}>
              <Radio aria-label="촬영 일시" options={TIME_MODES} value={timeMode} disabled={upload !== null} onChange={setTimeMode} />
              {timeMode === "manual" ? (
                <DateTimePicker aria-label="촬영 일시 입력" value={manualAt} disabled={upload !== null} onChange={setManualAt} style={{ width: 180 }} />
              ) : null}
            </div>
          </FieldRow>
        </tbody>
      </table>
    </Modal>
  );
}
