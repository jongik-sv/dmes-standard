"use client";

/**
 * codeRegPop — 새 마스터 코드 팝업(D-168). 컬럼 사전 상세의 마스터 코드 칸에서 맞는 코드가 없을 때 연다.
 *
 * 1단 "비슷한 마스터 코드 먼저 확인": ID·이름(밑줄 꼬리 포함)으로 찾은 기존 코드. 고르면 서버 호출 없이 돌려준다.
 * 2단 "머리": 마스터 코드 ID·이름·설명(원천 MDM·계층 0 고정). 3단 "코드값": 코드값·이름·약칭과 코드 길이(비우면 가장 긴 코드값).
 * 카테고리는 BASE 만 — 추가 컬럼·계층·다른 카테고리는 마스터 코드 관리에서 한다.
 *
 * 단추는 권한에 맞는 것 하나만 보인다: `confirm` 이 있으면 [만들고 확정·연결](검사가 모두 통과하면 바로 확정, 아니면 DRAFT 로 남기고
 * 검사 결과를 보인다), 없고 `reg` 만 있으면 [만들고 확정 요청](DRAFT 로 등록 — 컬럼에는 「확정 대기」로 연결된다).
 * RBAC 는 자기 OBJ_ID × 실제 액션명으로 판정한다(팝업 RBAC 공통 규칙).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { AgDataGrid, GridPanel, getRowIdentifier, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import {
  DETAIL_LABEL_CELL,
  DETAIL_TABLE_STYLE,
  DETAIL_VALUE_CELL,
  canDoButton,
  useUserButtonRbac,
} from "@dk-oasis/shared/layout";

import {
  regCode,
  searchSimilarCodes,
  type CheckRow,
  type CodeItemInput,
  type CodeRegResult,
  type PickedCode,
  type SimilarCodeRow,
} from "./api";

export const OBJ_ID = "codeRegPop";

const ITEM_ROW_KEY = "__rowId";

export interface CodeRegPopModalProps {
  open: boolean;
  /** 마스터 코드 ID 칸에 미리 채울 값(컬럼 물리명 등). */
  initialId: string;
  /** 이름 칸에 미리 채울 값(컬럼 논리명 등). */
  initialName: string;
  /** 고르거나 만든 코드를 돌려준다 — `pending` 이면 컬럼에 「확정 대기」로 연결한다. */
  onSelect: (code: PickedCode) => void;
  onClose: () => void;
}

type ItemRow = Record<string, unknown> & { code: string; name: string; alterName: string };

let rowSeq = 0;
function newItemRow(): ItemRow {
  rowSeq += 1;
  return { [ITEM_ROW_KEY]: `n-${rowSeq}`, code: "", name: "", alterName: "" };
}

/** 빈 줄을 뺀 코드값 목록과 가장 긴 코드값 길이. */
export function itemsToSend(rows: readonly ItemRow[]): { items: CodeItemInput[]; longest: number } {
  const items = rows
    .map((r) => ({ code: String(r.code ?? "").trim(), name: String(r.name ?? "").trim(), alterName: String(r.alterName ?? "").trim() }))
    .filter((r) => r.code !== "" || r.name !== "");
  const longest = items.reduce((m, r) => Math.max(m, r.code.length), 0);
  return { items, longest };
}

const sectionTitleStyle = {
  margin: "var(--spacing-sm) 0 var(--spacing-xs)",
  fontWeight: 600,
  color: "var(--color-text-secondary)",
} as const;

const mutedStyle = { fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" } as const;

const STATUS_LABEL: Record<string, string> = { PASSED: "통과", WARNED: "경고", REJECTED: "거부", SKIPPED: "건너뜀", DELEGATED: "위임" };

export function CodeRegPopModal({ open, initialId, initialName, onSelect, onClose }: CodeRegPopModalProps) {
  const rbac = useUserButtonRbac(true);
  const canReg = canDoButton(rbac, OBJ_ID, "reg");
  const canConfirm = canDoButton(rbac, OBJ_ID, "confirm");
  const canSearch = canDoButton(rbac, OBJ_ID, "search");

  const [similar, setSimilar] = useState<SimilarCodeRow[]>([]);
  const [maruCodeId, setMaruCodeId] = useState(initialId);
  const [maruCodeName, setMaruCodeName] = useState(initialName);
  const [description, setDescription] = useState("");
  const [codeLen, setCodeLen] = useState("");
  const [rows, setRows] = useState<ItemRow[]>(() => [newItemRow()]);
  const [selectedKey, setSelectedKey] = useState<string | number | null>(null);
  const [result, setResult] = useState<CodeRegResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const runSearch = useCallback(async (id: string, name: string) => {
    const mine = ++seq.current;
    setError(null);
    try {
      const found = await searchSimilarCodes(id, name);
      if (mine === seq.current) setSimilar(found);
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // 열릴 때 비슷한 코드 자동 조회(사용자 조작이 아니라 권한 가드 없음).
  useEffect(() => {
    if (!open) return;
    setMaruCodeId(initialId.toUpperCase());
    setMaruCodeName(initialName);
    setDescription("");
    setCodeLen("");
    setRows([newItemRow()]);
    setSelectedKey(null);
    setResult(null);
    setSimilar([]);
    void runSearch(initialId, initialName);
    return () => {
      seq.current++;
    };
  }, [open, initialId, initialName, runSearch]);

  const { items, longest } = useMemo(() => itemsToSend(rows), [rows]);

  const handleReg = useCallback(
    async (action: "reg" | "confirm") => {
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const res = await regCode(
          action,
          {
            maruCodeId: maruCodeId.trim(),
            maruCodeName: maruCodeName.trim(),
            description: description.trim() === "" ? null : description,
            codeLen: codeLen.trim() === "" ? null : Number(codeLen),
          },
          items,
        );
        setResult(res);
        // 확정했거나 DRAFT 로 등록만 했으면 바로 연결한다. 검사·권한 때문에 DRAFT 로 남았으면 결과를 보인 뒤 사용자가 연결한다.
        if (res.outcome === "CONFIRMED" || res.outcome === "DRAFT") {
          onSelect({ maruCodeId: res.code.maruCodeId, maruCodeName: res.code.maruCodeName, pending: res.code.pending });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [maruCodeId, maruCodeName, description, codeLen, items, onSelect],
  );

  const similarColumns = useMemo<GridColumn[]>(
    () => [
      { key: "maruCodeId", header: "마스터 코드", width: 130 },
      { key: "maruCodeName", header: "이름", width: 130 },
      { key: "verLabel", header: "현재 버전", meta: false, width: 100 },
      { key: "samples", header: "코드값", meta: false, width: 140 },
      {
        key: "use",
        header: "선택",
        meta: false,
        width: 110,
        align: "center",
        render: (_value, row) => (
          <Button
            size="mini"
            data-testid={`code-pop-use-${String(row.maruCodeId)}`}
            onClick={() =>
              onSelect({
                maruCodeId: String(row.maruCodeId),
                maruCodeName: (row.maruCodeName as string | null) ?? null,
                pending: Boolean(row.pending),
              })
            }
          >
            이 코드 사용
          </Button>
        ),
      },
    ],
    [onSelect],
  );
  const similarRows = useMemo(
    () =>
      similar.map((s) => ({
        ...s,
        verLabel: s.pending ? "확정 대기" : (s.currentVerLabel ?? ""),
        samples: s.sampleCodes.join(" · "),
      })),
    [similar],
  );

  const itemColumns = useMemo<GridColumn[]>(
    () => [
      { key: "code", header: "코드값", width: 100, editable: true },
      { key: "name", header: "이름", width: 140, editable: true },
      { key: "alterName", header: "약칭", width: 100, editable: true },
    ],
    [],
  );
  const handleCellChange = useCallback((p: { rowKey: string | number; field: string; newValue: unknown }) => {
    setRows((prev) =>
      prev.map((r) => (getRowIdentifier(r, ITEM_ROW_KEY) === p.rowKey ? { ...r, [p.field]: p.newValue ?? "" } : r)),
    );
  }, []);
  const defaultRowValues = useMemo(() => ({ code: "", name: "", alterName: "" }), []);

  const action: "reg" | "confirm" | null = canConfirm ? "confirm" : canReg ? "reg" : null;
  const rejected = result?.checks?.rows.filter((r: CheckRow) => r.status === "REJECTED" || r.status === "WARNED") ?? [];
  const leftDraft = result != null && (result.outcome === "CHECK_FAILED" || result.outcome === "NOT_CONFIRMER");

  return (
    <Modal
      open={open}
      title={`새 마스터 코드${initialName ? ` — ${initialName}` : ""}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {leftDraft && result ? (
            <Button
              variant="primary"
              data-testid="code-pop-link-draft"
              onClick={() =>
                onSelect({ maruCodeId: result.code.maruCodeId, maruCodeName: result.code.maruCodeName, pending: true })
              }
            >
              확정 대기로 연결
            </Button>
          ) : action ? (
            <Button
              variant="primary"
              data-testid={`code-pop-${action}`}
              onClick={() => void handleReg(action)}
              disabled={busy || items.length === 0}
            >
              {action === "confirm" ? "만들고 확정·연결" : "만들고 확정 요청"}
            </Button>
          ) : null}
          <Button onClick={onClose}>닫기</Button>
        </>
      }
    >
      <div
        data-testid="code-pop"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--spacing-xs)",
          padding: "var(--spacing-sm)",
          flex: 1,
          minHeight: 0,
        }}
      >
        <div data-testid="code-pop-similar" style={{ height: 150, position: "relative" }}>
          <div style={{ position: "absolute", inset: 0 }}>
            <AgDataGrid
              gridId="modal-similarCodes"
              title="1. 비슷한 마스터 코드 먼저 확인"
              columnSizing="fit"
              columns={similarColumns}
              data={similarRows}
              rowKey="maruCodeId"
              emptyMessage="비슷한 마스터 코드가 없습니다. 아래에서 새로 만드세요."
            />
          </div>
        </div>

        <p style={sectionTitleStyle}>2. 머리 — 원천 MDM · 계층 칸 0</p>
        <table style={DETAIL_TABLE_STYLE}>
          <tbody>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="maruCodeId" label="마스터 코드 ID" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={{ display: "flex", gap: "var(--spacing-xs)", alignItems: "center" }}>
                  <Input
                    data-testid="code-pop-id"
                    value={maruCodeId}
                    maxLength={50}
                    disabled={result != null}
                    onChange={(v) => setMaruCodeId(v.toUpperCase())}
                  />
                  <Button
                    size="sm"
                    data-testid="code-pop-search"
                    disabled={busy || !canSearch}
                    onClick={() => void runSearch(maruCodeId, maruCodeName)}
                  >
                    다시 찾기
                  </Button>
                </div>
              </td>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="maruCodeName" label="이름" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <Input
                  data-testid="code-pop-name"
                  value={maruCodeName}
                  maxLength={100}
                  disabled={result != null}
                  onChange={setMaruCodeName}
                />
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="description" label="설명" /></th>
              <td style={DETAIL_VALUE_CELL} colSpan={3}>
                <Input
                  data-testid="code-pop-description"
                  value={description}
                  maxLength={500}
                  disabled={result != null}
                  onChange={setDescription}
                />
              </td>
            </tr>
          </tbody>
        </table>

        <p style={sectionTitleStyle}>3. 코드값 — 카테고리는 BASE 만(나머지는 마스터 코드 관리에서)</p>
        <div data-testid="code-pop-items" style={{ height: 200 }}>
          <GridPanel
            title="코드값"
            count={items.length}
            showAddButton={result == null}
            showDeleteButton={result == null}
            data={rows}
            columns={itemColumns}
            rowKey={ITEM_ROW_KEY}
            selectedRowKey={selectedKey}
            defaultRowValues={defaultRowValues}
            onDataChange={(next) => {
              setRows(next as ItemRow[]);
              setSelectedKey(null);
            }}
          >
            <AgDataGrid
              gridId="modal-codeItems"
              columnSizing="fit"
              columns={itemColumns}
              data={rows}
              rowKey={ITEM_ROW_KEY}
              singleClickEdit
              stopEditingWhenCellsLoseFocus
              highlightedRowKey={selectedKey}
              onRowClick={(row) => setSelectedKey(getRowIdentifier(row, ITEM_ROW_KEY))}
              onCellValueChanged={handleCellChange}
              emptyMessage="코드값이 없습니다. [행추가]로 넣으세요."
            />
          </GridPanel>
        </div>
        <table style={DETAIL_TABLE_STYLE}>
          <tbody>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="codeLen" label="코드 길이" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={{ display: "flex", gap: "var(--spacing-xs)", alignItems: "center" }}>
                  <Input
                    data-testid="code-pop-code-len"
                    type="number"
                    value={codeLen}
                    placeholder={longest > 0 ? String(longest) : undefined}
                    disabled={result != null}
                    onChange={setCodeLen}
                    style={{ width: 80 }}
                  />
                  <span style={mutedStyle}>
                    비우면 가장 긴 코드값 {longest}자. 여유를 두려면 늘립니다 — 컬럼 물리 길이가 됩니다.
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {action === "reg" ? (
          <p data-testid="code-pop-draft-note" style={{ ...mutedStyle, margin: 0 }}>
            확정 권한이 없어 v1.000 DRAFT 로 만듭니다. 컬럼에는 「확정 대기」로 연결되고, 확정되면 저절로 유효해집니다.
          </p>
        ) : null}
        {action === null && !rbac.isLoading ? (
          <p data-testid="code-pop-no-permission" style={{ color: "var(--color-text-secondary)", margin: 0 }}>
            새 마스터 코드를 만들 권한이 없습니다. 권한 관리자에게 요청하세요
          </p>
        ) : null}
        {leftDraft && result ? (
          <div data-testid="code-pop-left-draft" role="status" style={{ margin: 0 }}>
            <p style={{ margin: 0, color: "var(--color-warning)" }}>
              {result.outcome === "NOT_CONFIRMER"
                ? `${result.code.maruCodeId} 를 DRAFT 로 만들었습니다. 확정 권한이 없어 확정하지 않았습니다.`
                : `${result.code.maruCodeId} 를 DRAFT 로 만들었습니다. 확정 검사에서 거부 ${result.checks?.rejectedCount ?? 0}건 · 경고 ${result.checks?.warnedCount ?? 0}건이 나와 확정하지 않았습니다.`}
            </p>
            {rejected.map((r) => (
              <p key={r.no} style={{ ...mutedStyle, margin: 0 }}>
                {r.no}. {r.item} — {STATUS_LABEL[r.status] ?? r.status}
                {r.issues.length > 0 ? `: ${r.issues.map((i) => i.message ?? "").filter(Boolean).join(" / ")}` : ""}
              </p>
            ))}
            <p style={{ ...mutedStyle, margin: 0 }}>[확정 대기로 연결]을 누르면 컬럼에 연결합니다. 확정은 코드 확정 화면에서 합니다.</p>
          </div>
        ) : null}
        {error ? (
          <p
            className="form-error-message"
            role="alert"
            data-testid="code-pop-error"
            style={{ margin: 0, whiteSpace: "pre-line" }}
          >
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
