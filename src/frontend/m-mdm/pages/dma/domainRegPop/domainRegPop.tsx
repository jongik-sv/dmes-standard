"use client";

/**
 * domainRegPop — 새 도메인 팝업(D-168). 컬럼 사전 상세의 도메인 칸에서 맞는 도메인이 없을 때 연다.
 *
 * 1단 "비슷한 도메인 먼저 확인": 표준명 꼬리 약어·도메인명으로 찾은 기존 도메인. 고르면 서버 호출 없이 돌려준다.
 * 2단 "새로 만들기": 도메인명·표준명·부모(꼬리 약어로 추천)·종류·타입·길이·소수·단위·표준 검증식·정의. 부모가 있으면 종류·타입·단위는
 * 부모를 따른다. 저장 검사는 도메인 관리와 같다. 비즈니스식·예시 값·테스트 케이스는 저장 뒤 도메인 관리에서 채운다.
 *
 * RBAC: 팝업은 자기 serviceId(domainRegPop)로 OASIS 를 호출하므로 자기 OBJ_ID × 실제 액션명으로 판정한다(팝업 RBAC 공통 규칙).
 * [만들고 연결]은 `reg`, [다시 찾기]는 `search`. 열릴 때 자동 조회는 사용자 조작이 아니라 가드를 태우지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input, Select, Textarea } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import {
  DETAIL_LABEL_CELL,
  DETAIL_TABLE_STYLE,
  DETAIL_VALUE_CELL,
  canDoButton,
  useUserButtonRbac,
} from "@dk-oasis/shared/layout";

import { KIND_OPTIONS, TYPE_OPTIONS } from "../domainMng/components/DomainBasicForm";
import { regDomain, searchSimilarDomains, type RegDomainRow, type SimilarDomainRow } from "./api";

export const OBJ_ID = "domainRegPop";

const REASON_LABEL: Record<SimilarDomainRow["reason"], string> = {
  SAME_STD: "같은 표준명",
  SAME_NAME: "같은 도메인명",
  STD_TAIL: "꼬리 약어",
  NAME_PARTIAL: "이름 부분 일치",
};

const TYPE_LABEL: Record<string, string> = { NUMBER: "숫자", STRING: "문자", BOOLEAN: "불린", DATE: "일자" };

export interface DomainRegPopModalProps {
  open: boolean;
  /** 도메인명 칸에 미리 채울 값(컬럼 논리명의 꼬리 용어 등). */
  initialName: string;
  /** 표준명 칸에 미리 채울 값(컬럼 물리명의 꼬리 약어 등). */
  initialStdName: string;
  /** 제목 줄에 보일 컬럼 이름(없으면 빈 글자). */
  columnLabel?: string;
  onSelect: (row: RegDomainRow) => void;
  onClose: () => void;
}

interface RegForm {
  domainName: string;
  stdName: string;
  parentId: string;
  domainKind: string;
  dataType: string;
  length: string;
  scale: string;
  unitCode: string;
  stdRule: string;
  description: string;
}

function emptyForm(name: string, std: string): RegForm {
  return {
    domainName: name,
    stdName: std.toUpperCase(),
    parentId: "",
    domainKind: "",
    dataType: "",
    length: "",
    scale: "",
    unitCode: "",
    stdRule: "",
    description: "",
  };
}

/** 길이·소수 글자. */
export function sizeLabel(row: Pick<RegDomainRow, "dataType" | "length" | "scale">): string {
  const type = TYPE_LABEL[row.dataType] ?? row.dataType;
  if (row.length == null) return type;
  return `${type} ${row.length}${row.scale != null ? `,${row.scale}` : ""}`;
}

/** 부모를 고르면 종류·타입·단위는 부모 값, 길이·소수는 부모 값을 처음 값으로 넣는다. */
export function applyParent(prev: RegForm, parent: RegDomainRow | null): RegForm {
  if (!parent) return { ...prev, parentId: "" };
  return {
    ...prev,
    parentId: String(parent.domainId),
    domainKind: parent.domainKind ?? "",
    dataType: parent.dataType,
    length: parent.length == null ? "" : String(parent.length),
    scale: parent.scale == null ? "" : String(parent.scale),
    unitCode: parent.unitCode ?? "",
  };
}

const sectionTitleStyle = {
  margin: "var(--spacing-sm) 0 var(--spacing-xs)",
  fontWeight: 600,
  color: "var(--color-text-secondary)",
} as const;

const mutedStyle = { fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)" } as const;

const inlineStyle = { display: "flex", gap: "var(--spacing-xs)", alignItems: "center" } as const;

function toNumber(v: string): number | null {
  const t = v.trim();
  return t === "" ? null : Number(t);
}

export function DomainRegPopModal({ open, initialName, initialStdName, columnLabel, onSelect, onClose }: DomainRegPopModalProps) {
  const rbac = useUserButtonRbac(true);
  const canReg = canDoButton(rbac, OBJ_ID, "reg");
  const canSearch = canDoButton(rbac, OBJ_ID, "search");

  const [similar, setSimilar] = useState<SimilarDomainRow[]>([]);
  const [suggested, setSuggested] = useState<RegDomainRow | null>(null);
  const [form, setForm] = useState<RegForm>(() => emptyForm(initialName, initialStdName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 찾기 순번 — 늦게 온 앞 응답은 버린다(Local-Rules §11). */
  const seq = useRef(0);

  const runSearch = useCallback(async (name: string, std: string, takeParent: boolean) => {
    const mine = ++seq.current;
    setError(null);
    try {
      const result = await searchSimilarDomains(name, std);
      if (mine !== seq.current) return;
      setSimilar(result.similar ?? []);
      setSuggested(result.parent ?? null);
      if (takeParent && result.parent) {
        const parent = result.parent;
        setForm((prev) => (prev.parentId === "" ? applyParent(prev, parent) : prev));
      }
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // 열릴 때 비슷한 도메인·부모 추천 자동 조회(사용자 조작이 아니라 권한 가드 없음).
  useEffect(() => {
    if (!open) return;
    setForm(emptyForm(initialName, initialStdName));
    setSimilar([]);
    setSuggested(null);
    void runSearch(initialName, initialStdName, true);
    return () => {
      seq.current++;
    };
  }, [open, initialName, initialStdName, runSearch]);

  const change = useCallback((key: keyof RegForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: key === "stdName" ? value.toUpperCase() : value }));
  }, []);

  /** 부모 후보 = 추천 부모 + 비슷한 도메인(같은 ID 는 한 번). */
  const parentCandidates = useMemo(() => {
    const out: RegDomainRow[] = [];
    const seen = new Set<number>();
    for (const r of [suggested, ...similar]) {
      if (r && !seen.has(r.domainId)) {
        seen.add(r.domainId);
        out.push(r);
      }
    }
    return out;
  }, [suggested, similar]);
  const parent = parentCandidates.find((r) => String(r.domainId) === form.parentId) ?? null;
  const parentOptions = useMemo(
    () => [
      { value: "", label: "없음(최상위)" },
      ...parentCandidates.map((r) => ({
        value: String(r.domainId),
        label: `${r.domainName ?? r.stdName} (${r.stdName})${suggested?.domainId === r.domainId ? " — 추천" : ""}`,
      })),
    ],
    [parentCandidates, suggested],
  );

  const handleParent = useCallback(
    (id: string) => {
      const next = parentCandidates.find((r) => String(r.domainId) === id) ?? null;
      setForm((prev) => applyParent(prev, next));
    },
    [parentCandidates],
  );

  const handleReg = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const row = await regDomain({
        domainName: form.domainName.trim(),
        stdName: form.stdName.trim(),
        parentDomainId: form.parentId === "" ? null : Number(form.parentId),
        domainKind: form.domainKind,
        dataType: form.dataType,
        length: toNumber(form.length),
        scale: toNumber(form.scale),
        // 부모가 있으면 단위는 비워 부모에서 받는다
        unitCode: parent || form.unitCode.trim() === "" ? null : form.unitCode.trim(),
        stdRule: form.stdRule.trim() === "" ? null : form.stdRule,
        description: form.description.trim() === "" ? null : form.description,
      });
      onSelect(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [form, parent, onSelect]);

  const similarColumns = useMemo<GridColumn[]>(
    () => [
      { key: "domainName", header: "도메인", width: 120 },
      { key: "stdName", header: "표준명", width: 110 },
      { key: "sizeLabel", header: "타입", meta: false, width: 90 },
      { key: "unitCode", header: "단위", width: 60 },
      { key: "reasonLabel", header: "근거", meta: false, width: 100 },
      {
        key: "use",
        header: "선택",
        meta: false,
        width: 120,
        align: "center",
        render: (_value, row) => (
          <Button
            size="mini"
            data-testid={`domain-pop-use-${String(row.domainId)}`}
            onClick={() => onSelect(row as unknown as RegDomainRow)}
          >
            이 도메인 사용
          </Button>
        ),
      },
    ],
    [onSelect],
  );
  const similarRows = useMemo(
    () => similar.map((s) => ({ ...s, sizeLabel: sizeLabel(s), reasonLabel: REASON_LABEL[s.reason] ?? s.reason })),
    [similar],
  );

  const locked = parent != null;
  const fixedNote = locked ? <span style={mutedStyle}>(부모 고정)</span> : null;

  return (
    <Modal
      open={open}
      title={`새 도메인${columnLabel ? ` — ${columnLabel}` : ""}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button
            variant="primary"
            data-testid="domain-pop-reg"
            onClick={() => void handleReg()}
            disabled={busy || !canReg}
          >
            만들고 연결
          </Button>
          <Button onClick={onClose}>닫기</Button>
        </>
      }
    >
      <div
        data-testid="domain-pop"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "var(--spacing-xs)",
          padding: "var(--spacing-sm)",
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* flex 로 늘어난 칸의 높이는 자식 height:100% 의 기준이 되지 못하므로, 그리드는 absolute 칸으로 그 높이를 받는다. */}
        <div data-testid="domain-pop-similar" style={{ flex: 1, minHeight: 160, position: "relative" }}>
          <div style={{ position: "absolute", inset: 0 }}>
            <AgDataGrid
              gridId="modal-similarDomains"
              title="1. 비슷한 도메인 먼저 확인"
              columnSizing="fit"
              columns={similarColumns}
              data={similarRows}
              rowKey="domainId"
              emptyMessage="비슷한 도메인이 없습니다. 아래에서 새로 만드세요."
            />
          </div>
        </div>

        <p style={sectionTitleStyle}>2. 새로 만들기 — 채운 값은 고칠 수 있습니다</p>
        <table style={DETAIL_TABLE_STYLE}>
          <tbody>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="domainName" label="도메인명" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <Input
                  data-testid="domain-pop-name"
                  value={form.domainName}
                  maxLength={100}
                  onChange={(v) => change("domainName", v)}
                />
              </td>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="stdName" label="표준명" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={inlineStyle}>
                  <Input
                    data-testid="domain-pop-std"
                    value={form.stdName}
                    maxLength={50}
                    onChange={(v) => change("stdName", v)}
                  />
                  <Button
                    size="sm"
                    data-testid="domain-pop-search"
                    disabled={busy || !canSearch}
                    onClick={() => void runSearch(form.domainName, form.stdName, false)}
                  >
                    다시 찾기
                  </Button>
                </div>
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="parentDomainId" meta={false} label="부모 도메인" /></th>
              <td style={DETAIL_VALUE_CELL} colSpan={3}>
                <div style={inlineStyle}>
                  <Select
                    data-testid="domain-pop-parent"
                    aria-label="부모 도메인"
                    value={form.parentId}
                    options={parentOptions}
                    onChange={handleParent}
                  />
                  {parent ? <span style={mutedStyle}>부모 {sizeLabel(parent)} 이하로만 좁힙니다.</span> : null}
                </div>
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="domainKind" label="종류" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={inlineStyle}>
                  <Select
                    data-testid="domain-pop-kind"
                    aria-label="종류"
                    value={form.domainKind}
                    placeholder="선택"
                    options={KIND_OPTIONS}
                    disabled={locked}
                    onChange={(v) => change("domainKind", v)}
                  />
                  {fixedNote}
                </div>
              </td>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="dataType" label="데이터 타입" required /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={inlineStyle}>
                  <Select
                    data-testid="domain-pop-type"
                    aria-label="데이터 타입"
                    value={form.dataType}
                    placeholder="선택"
                    options={TYPE_OPTIONS}
                    disabled={locked}
                    onChange={(v) => change("dataType", v)}
                  />
                  {fixedNote}
                </div>
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="length" meta={false} label="길이 / 소수 자리" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={inlineStyle}>
                  <Input
                    data-testid="domain-pop-length"
                    type="number"
                    value={form.length}
                    onChange={(v) => change("length", v)}
                    style={{ width: 80 }}
                  />
                  <Input
                    data-testid="domain-pop-scale"
                    type="number"
                    value={form.scale}
                    onChange={(v) => change("scale", v)}
                    style={{ width: 80 }}
                  />
                </div>
              </td>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="unitCode" label="단위" /></th>
              <td style={DETAIL_VALUE_CELL}>
                <div style={inlineStyle}>
                  <Input
                    data-testid="domain-pop-unit"
                    value={form.unitCode}
                    maxLength={20}
                    disabled={locked}
                    onChange={(v) => change("unitCode", v)}
                  />
                  {fixedNote}
                </div>
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="stdRule" label="표준 검증식" /></th>
              <td style={DETAIL_VALUE_CELL} colSpan={3}>
                <Input
                  data-testid="domain-pop-std-rule"
                  value={form.stdRule}
                  placeholder="(선택) 예: value >= 0"
                  onChange={(v) => change("stdRule", v)}
                />
              </td>
            </tr>
            <tr>
              <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="description" label="정의" /></th>
              <td style={DETAIL_VALUE_CELL} colSpan={3}>
                <Textarea
                  data-testid="domain-pop-description"
                  value={form.description}
                  rows={2}
                  onChange={(v) => change("description", v)}
                />
              </td>
            </tr>
          </tbody>
        </table>
        <p style={{ ...mutedStyle, margin: 0 }}>
          비즈니스식·예시 값·테스트 케이스는 저장한 뒤 도메인 관리에서 채웁니다. 저장 검사는 도메인 관리와 같습니다.
        </p>

        {!canReg && !rbac.isLoading ? (
          <p data-testid="domain-pop-no-permission" style={{ color: "var(--color-text-secondary)", margin: 0 }}>
            새 도메인을 만들 권한이 없습니다. 권한 관리자에게 요청하세요
          </p>
        ) : null}
        {error ? (
          <p
            className="form-error-message"
            role="alert"
            data-testid="domain-pop-error"
            style={{ margin: 0, whiteSpace: "pre-line" }}
          >
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
