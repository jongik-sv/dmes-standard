"use client";

/**
 * 컬럼 상세 마스터 코드 칸의 찾기 팝업(D-168). ID·이름으로 찾아 고르고, 맞는 코드가 없으면 [+ 새 마스터 코드]로 넘어간다.
 * 서버는 columnMng search target=CODE(컬럼 화면 권한)다. 대화 상자 안의 빠른 찾기 칸이라 SearchArea 를 쓰지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input } from "@dk-oasis/shared/form";

import { searchCodes, type CodePickRow } from "./api";

export interface CodePickerModalProps {
  open: boolean;
  initialKeyword: string;
  onPick: (row: CodePickRow) => void;
  /** [+ 새 마스터 코드] — 찾던 글자를 넘긴다. 권한이 없으면 undefined(단추를 숨긴다). */
  onCreate?: (keyword: string) => void;
  onClose: () => void;
}

export function CodePickerModal({ open, initialKeyword, onPick, onCreate, onClose }: CodePickerModalProps) {
  const [keyword, setKeyword] = useState(initialKeyword);
  const [rows, setRows] = useState<CodePickRow[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const run = useCallback(async (kw: string) => {
    const mine = ++seq.current;
    setError(null);
    try {
      const found = await searchCodes(kw);
      if (mine !== seq.current) return;
      setRows(found);
      setSearched(true);
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setKeyword(initialKeyword);
    setRows([]);
    setSearched(false);
    void run(initialKeyword);
    return () => {
      seq.current++;
    };
  }, [open, initialKeyword, run]);

  const columns = useMemo<GridColumn[]>(
    () => [
      { key: "maruCodeId", header: "마스터 코드", width: 140 },
      { key: "maruCodeName", header: "이름", width: 140 },
      { key: "verLabel", header: "현재 버전", meta: false, width: 100 },
      { key: "samples", header: "코드값", meta: false, width: 160 },
    ],
    [],
  );
  const data = useMemo(
    () =>
      rows.map((r) => ({
        ...r,
        verLabel: r.pending ? "확정 대기" : (r.currentVerLabel ?? ""),
        samples: r.sampleCodes.join(" · "),
      })),
    [rows],
  );

  return (
    <Modal
      open={open}
      title="마스터 코드 찾기"
      onClose={onClose}
      size="md"
      footer={
        <>
          {onCreate ? (
            <Button data-testid="code-picker-create" onClick={() => onCreate(keyword.trim())}>
              + 새 마스터 코드
            </Button>
          ) : null}
          <Button onClick={onClose}>닫기</Button>
        </>
      }
    >
      <div
        data-testid="code-picker"
        style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-xs)", padding: "var(--spacing-sm)", flex: 1, minHeight: 0 }}
      >
        <div style={{ display: "flex", gap: "var(--spacing-xs)", alignItems: "center" }}>
          <Input
            data-testid="code-picker-keyword"
            aria-label="마스터 코드 ID·이름"
            value={keyword}
            placeholder="마스터 코드 ID·이름"
            onChange={setKeyword}
            onKeyDown={(e) => {
              if (e.key === "Enter") void run(keyword);
            }}
          />
          <Button size="sm" data-testid="code-picker-search" onClick={() => void run(keyword)}>
            찾기
          </Button>
        </div>
        <div style={{ flex: 1, minHeight: 220, position: "relative" }}>
          <div style={{ position: "absolute", inset: 0 }}>
            <AgDataGrid
              gridId="modal-codePicker"
              title="마스터 코드"
              columnSizing="fit"
              columns={columns}
              data={data}
              rowKey="maruCodeId"
              onRowClick={(row) => onPick(row as unknown as CodePickRow)}
              emptyMessage={searched ? "찾은 마스터 코드가 없습니다. [+ 새 마스터 코드]로 만드세요." : "찾는 중입니다."}
            />
          </div>
        </div>
        {error ? (
          <p className="form-error-message" role="alert" style={{ margin: 0, whiteSpace: "pre-line" }}>
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
