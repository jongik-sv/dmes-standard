"use client";

/**
 * columnMng 「컬럼명 자동 생성」 영역 — 한국어 ↔ 물리명 분해, 토큰 표, 추천 도메인·중복 검사, [상세에 적용].
 *
 * 입력·분해 결과 state 는 이 컴포넌트에만 둔다(Screen-Performance-Guide R12). 분해 입력 한 글자마다 화면 루트가 다시 그려지지 않게 한다.
 * 루트와는 콜백 props(`onApply`·`onOpenColumn`·`onError`)와 `ref` 핸들(`reset`)로만 대화한다.
 * 분해 호출(compare)의 진행 표시는 루트의 `useBusy` 키 "compare" 를 쓴다(`run`) — 분해 중에는 루트 머리 버튼도 잠긴다(기존 동작).
 */
import { memo, useCallback, useImperativeHandle, useMemo, useState, type Ref } from "react";

import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Input, Select } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { SCREEN_TOOL_AREA } from "@dk-oasis/shared/screen-ops";
import { badgeStyle } from "@/shell";
import { uiCols } from "@/ui-meta";

import { compareName } from "./api";
import { mutedText, panelScrollStyle, panelTitleStyle, rowStyle } from "./styles";
import {
  PLACEHOLDER,
  bareSurface,
  bareText,
  composeLogicalName,
  composePhysName,
  contiguousRange,
  hasPlaceholder,
  inputFromTokens,
  isMainWord,
  mergeTokensInInput,
  parseWordValue,
  repeatedTerms,
  replaceToken,
  splitTokenInInput,
  tokenWord,
  TOKEN_COLUMN_SIZES,
  withTokenNumber,
  wordOptions,
  wordValue,
} from "./tokens";
import { suggestLabels } from "./labels";
import type { ColumnForm, CompareResult, Direction, NameToken, PickedTerm } from "./types";
import { TermRegPopModal } from "../termRegPop";
import { DomainRegPopModal, type RegDomainRow } from "../domainRegPop";

const STATUS_TEXT: Record<NameToken["status"], string> = {
  MATCHED: "등록됨",
  SYNONYM: "별칭",
  AMBIGUOUS: "동음이의어",
  NO_ABBR: "약어 없음",
  UNKNOWN: "미등록",
};

/** 사용자가 고른 용어·낱말(「사용할 말」) — compare 를 다시 불러도 seq·surface 가 같고 그 용어가 후보에 있으면 되살린다. */
type Picks = Record<number, { surface: string; term: PickedTerm; word: string }>;

/** [상세에 적용] 으로 루트에 넘기는 값 — 루트가 상세 폼 핸들(`apply`)과 구성 용어(`formTerms`)에 그대로 반영한다. */
export type NameGenApply = {
  patch: Partial<ColumnForm>;
  domainLabel?: string;
  appliedPhys: string | null;
  /** 구성 용어 ID(미등록·약어 없음 자리는 null). */
  terms: (number | null)[];
};

/** 루트가 이 영역과 대화하는 핸들. */
export type NameGenHandle = {
  /** [신규] — 분해 결과·입력·추천 도메인·동음이의어 선택을 비운다(방향 선택은 그대로). */
  reset(): void;
};

type Props = {
  ref: Ref<NameGenHandle>;
  /** columnMng × "compare" 권한. */
  canCompare: boolean;
  /** 루트의 어느 작업이든 진행 중인지 — 분해·적용 단추를 잠근다. */
  busy: boolean;
  /** 루트 `useBusy().run` — compare 호출을 키 "compare" 로 감싼다. */
  run: <T>(key: string, fn: () => Promise<T>) => Promise<T>;
  onApply: (next: NameGenApply) => void;
  onOpenColumn: (columnId: number) => void;
  onError: (e: unknown) => void;
  /** 추천 도메인이 없을 때 [+ 새 도메인] 을 보일지 — domainRegPop reg 권한(D-168). */
  canNewDomain: boolean;
};

export const NameGenPanel = memo(function NameGenPanel({ ref, canCompare, busy, run, onApply, onOpenColumn, onError, canNewDomain }: Props) {
  const [direction, setDirection] = useState<Direction>("FORWARD");
  const [genInput, setGenInput] = useState("");
  const [gen, setGen] = useState<CompareResult | null>(null);
  const [genTokens, setGenTokens] = useState<NameToken[]>([]);
  const [genDomain, setGenDomain] = useState("");
  const [picks, setPicks] = useState<Picks>({});
  const [popToken, setPopToken] = useState<NameToken | null>(null);
  /** 분해 토큰 표에서 체크한 순번 — [합치기]·[나누기] 가 쓴다. */
  const [tokenChecked, setTokenChecked] = useState<number[]>([]);
  /** [나누기] 자리 — 앞쪽 글자 수(문자열). */
  const [splitAt, setSplitAt] = useState("1");
  /** D-168 — 추천 도메인이 없을 때 꼬리 용어로 여는 새 도메인 팝업. */
  const [domainPop, setDomainPop] = useState(false);
  const closeDomainPop = useCallback(() => setDomainPop(false), []);
  /** 만든 도메인을 추천 목록 맨 앞에 넣고 고른다 — [상세에 적용] 이 도메인 칸에 넣는다. */
  const handleDomainMade = useCallback((row: RegDomainRow) => {
    setGen((prev) =>
      prev
        ? {
            ...prev,
            domains: [
              { domainId: row.domainId, domainName: row.domainName ?? row.stdName, stdName: row.stdName, matchLength: 0 },
              ...prev.domains.filter((d) => d.domainId !== row.domainId),
            ],
          }
        : prev,
    );
    setGenDomain(String(row.domainId));
    setDomainPop(false);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        setGen(null);
        setGenTokens([]);
        setGenInput("");
        setGenDomain("");
        setPicks({});
        setTokenChecked([]);
      },
    }),
    [],
  );

  const runCompare = useCallback(
    (dir: Direction, input: string, keep: Picks) =>
      run("compare", async () => {
        try {
          const result = await compareName(dir, input);
          let tokens = result.tokens ?? [];
          for (const [seq, pick] of Object.entries(keep)) {
            const t = tokens.find((x) => x.seq === Number(seq));
            if (t && t.surface === pick.surface && t.candidates.some((c) => c.termId === pick.term.termId)) {
              tokens = replaceToken(tokens, t.seq, pick.term, pick.word);
            }
          }
          setGen(result);
          setGenTokens(tokens);
          setTokenChecked([]);
          setGenDomain(
            result.recommendedDomainId != null
              ? String(result.recommendedDomainId)
              : "",
          );
        } catch (e) {
          onError(e);
        }
      }),
    [onError, run],
  );

  const handleDecompose = useCallback(() => {
    setPicks({});
    void runCompare(direction, genInput, {});
  }, [direction, genInput, runCompare]);

  /** 「사용할 말」 선택 — 값은 `{termId}|{낱말}`. 같은 용어 안에서 낱말만 바꾸면 물리명은 그대로다(D-170). */
  const handlePickWord = useCallback(
    (token: NameToken, value: string) => {
      const picked = parseWordValue(value);
      const cand = picked ? token.candidates.find((c) => c.termId === picked.termId) : undefined;
      if (!picked || !cand) return;
      const term: PickedTerm = {
        termId: cand.termId,
        termName: cand.termName,
        senseNo: cand.senseNo,
        engAbbr: cand.engAbbr ?? null,
      };
      setPicks((prev) => ({
        ...prev,
        [token.seq]: { surface: token.surface, term, word: picked.word },
      }));
      setGenTokens((prev) => replaceToken(prev, token.seq, term, picked.word));
    },
    [],
  );

  /** 팝업에서 용어를 고르면(새로 등록했든 기존 유사어든) 그 자리를 바꾸고 compare 를 다시 불러 추천·중복·표시명을 새로 받는다. */
  const handleTermPicked = useCallback(
    (term: PickedTerm) => {
      if (!popToken) return;
      const replaced = replaceToken(genTokens, popToken.seq, withTokenNumber(term, popToken));
      const logical = inputFromTokens(replaced);
      setPopToken(null);
      setGenInput(logical);
      void runCompare("FORWARD", logical, picks);
    },
    [genTokens, picks, popToken, runCompare],
  );

  // ── 토큰 합치기·나누기(I3c) — 입력 글자를 따옴표·띄어쓰기로 고쳐 다시 분해한다. 고친 입력이 칸에 남아 쓰는 법이 보인다.
  const mergeRange = gen?.direction === "FORWARD" ? contiguousRange(genTokens, tokenChecked) : null;
  const splitToken =
    gen?.direction === "FORWARD" && tokenChecked.length === 1
      ? (genTokens.find((t) => t.seq === tokenChecked[0]) ?? null)
      : null;
  const splitOptions = useMemo(() => {
    const word = splitToken ? bareSurface(splitToken) : "";
    return Array.from({ length: Math.max(word.length - 1, 0) }, (_, k) => ({
      value: String(k + 1),
      label: `${word.slice(0, k + 1)}|${word.slice(k + 1)}`,
    }));
  }, [splitToken]);
  const splitValue = splitOptions.some((o) => o.value === splitAt) ? splitAt : (splitOptions[0]?.value ?? "");

  const rerunWith = useCallback(
    (next: string | null) => {
      if (next == null) return;
      setGenInput(next);
      void runCompare("FORWARD", next, picks);
    },
    [picks, runCompare],
  );
  const handleMerge = useCallback(() => {
    if (!gen || !mergeRange) return;
    rerunWith(mergeTokensInInput(gen.input ?? genInput, genTokens, mergeRange[0], mergeRange[1]));
  }, [gen, genInput, genTokens, mergeRange, rerunWith]);
  const handleSplit = useCallback(() => {
    if (!gen || !splitToken || !splitValue) return;
    const index = genTokens.findIndex((t) => t.seq === splitToken.seq);
    rerunWith(splitTokenInInput(gen.input ?? genInput, genTokens, index, Number(splitValue)));
  }, [gen, genInput, genTokens, rerunWith, splitToken, splitValue]);
  const handleTokenSelect = useCallback((ids: (string | number)[]) => {
    setTokenChecked(ids.map(Number));
  }, []);

  /** 꼬리 용어 — 새 도메인 팝업의 처음 이름·표준명(D-168). */
  const tailToken = genTokens.length > 0 ? genTokens[genTokens.length - 1] : null;
  /** 꼬리 용어의 이름·약어 — 뒤에 붙은 숫자는 뺀다(도메인은 용어로 만든다). */
  const tailName = tailToken ? bareText(tailToken.termName ?? tailToken.surface, tailToken.number) : "";
  const tailAbbr = tailToken?.abbr && !tailToken.abbr.includes("*") ? bareText(tailToken.abbr, tailToken.number) : "";
  const previewPhys = gen
    ? gen.direction === "FORWARD"
      ? composePhysName(genTokens)
      : gen.physName
    : "";
  /** 지금 고른 낱말로 만든 논리명 — 「사용할 말」을 바꾸면 compare 없이 바로 바뀐다. */
  const currentLogical = gen ? (gen.direction === "FORWARD" ? composeLogicalName(genTokens) : gen.logicalName) : "";
  /** 같은 용어가 두 번 — 경고만 한다(D-170 결정 3). */
  const repeated = gen?.direction === "FORWARD" ? repeatedTerms(genTokens) : [];

  const handleApply = useCallback(() => {
    if (!gen) return;
    const forward = gen.direction === "FORWARD";
    const phys = forward ? composePhysName(genTokens) : gen.physName;
    const logical = forward ? composeLogicalName(genTokens) : gen.logicalName;
    const rec = genDomain
      ? gen.domains.find((d) => String(d.domainId) === genDomain)
      : undefined;
    onApply({
      patch: {
        columnName: logical,
        physName: phys,
        // 「사용할 말」을 바꿔 논리명이 서버 분해 결과와 다르면 표시명을 화면에서 다시 계산한다(D-170).
        ...(forward && gen.labels
          ? logical === gen.logicalName
            ? {
                labelLong: gen.labels.labelLong,
                labelMid: gen.labels.labelMid,
                labelShort: gen.labels.labelShort,
              }
            : suggestLabels(logical)
          : {}),
        ...(genDomain ? { domainId: genDomain } : {}),
      },
      // 후보에서 이름을 못 찾으면 빈 글자로 둔다 — 「도메인 N」 같은 꾸민 문구를 넣으면 뒤에서 진짜 이름을 덮는다(13g 고침 1).
      domainLabel: genDomain ? (rec?.domainName ?? "") : undefined,
      appliedPhys: hasPlaceholder(genTokens) ? null : phys,
      terms: genTokens.map((t) =>
        t.status === "UNKNOWN" || t.status === "NO_ABBR" ? null : t.termId,
      ),
    });
  }, [gen, genDomain, genTokens, onApply]);

  // ── 분해 토큰 그리드 ──────────────────────────────────────────────────
  // 처리 칸은 ACTION 값으로 그린다 — 행 키로 갱신하는 그리드는 값이 바뀐 칸만 다시 그리므로, 보이는 내용(상태·용어·방향)이
  // 바뀌면 값도 바뀌게 한다. 동음이의(AMBIGUOUS) 행은 칸을 눌러 후보를 고르며 값은 고른 termId 다.
  const genDirection = gen?.direction;
  const tokenRows = useMemo(
    () =>
      genTokens.map((t) => ({
        seq: t.seq,
        surface: t.surface,
        status: t.status,
        // 사용할 말 — 값은 `{termId}|{낱말}`(선택 편집기 값과 같다). 용어가 없으면 입력한 말.
        WORD: t.termId != null ? wordValue(t) : t.surface,
        ABBR_TEXT:
          t.status === "UNKNOWN" || t.status === "NO_ABBR" ? PLACEHOLDER : t.abbr,
        ACTION: `${t.status}|${t.termId ?? ""}|${t.termName ?? ""}|${genDirection ?? ""}`,
      })),
    [genTokens, genDirection],
  );
  const tokenColumns = useMemo<GridColumn[]>(
    () => uiCols([
      {
        key: "seq",
        header: "순서",
        ...TOKEN_COLUMN_SIZES.seq,
        align: "right",
        render: (v) => <span data-testid={`token-row-${v}`}>{String(v)}</span>,
      },
      { key: "surface", header: "토큰", ...TOKEN_COLUMN_SIZES.surface },
      {
        key: "WORD",
        header: "사용할 말",
        ...TOKEN_COLUMN_SIZES.WORD,
        tooltip: false,
        // 고를 낱말이 둘 이상일 때만(대표 이름 + 별칭, 또는 동음이의어) 칸을 눌러 고른다(D-170).
        editable: (row) => {
          const t = genTokens.find((x) => x.seq === row.seq);
          return genDirection === "FORWARD" && !!t && wordOptions(t).length > 1;
        },
        cellEditor: "select",
        cellEditorOptionsGetter: (row) => {
          const t = genTokens.find((x) => x.seq === row.seq);
          return t ? wordOptions(t).map((o) => ({ value: o.value, label: o.label })) : [];
        },
        render: (_v, row) => {
          const t = genTokens.find((x) => x.seq === row.seq);
          return t ? renderWord(t) : null;
        },
      },
      { key: "ABBR_TEXT", header: "약어", ...TOKEN_COLUMN_SIZES.ABBR_TEXT },
      {
        key: "ACTION",
        header: "처리",
        ...TOKEN_COLUMN_SIZES.ACTION,
        tooltip: false,
        // 표시만 한다 — 용어·낱말 선택은 「사용할 말」 칸(D-170)
        render: (_v, row) => {
          const t = genTokens.find((x) => x.seq === row.seq);
          return t ? renderAction(t) : null;
        },
      },
    ]),
    // renderAction 은 gen 방향·후보 선택 처리기를 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [genTokens, genDirection, handlePickWord],
  );
  const handleTokenCellChange = useCallback(
    (p: { rowKey: string | number; field: string; newValue: unknown }) => {
      if (p.field !== "WORD") return;
      const t = genTokens.find((x) => String(x.seq) === String(p.rowKey));
      if (t && p.newValue != null && p.newValue !== "") handlePickWord(t, String(p.newValue));
    },
    [genTokens, handlePickWord],
  );

  return (
    // AI 도우미: 이 자리의 칸은 [분해]·[상세에 적용] 이 쓰는 도구 입력이다 — 화면 [저장] 확인 카드에 싣지 않는다(13e W4).
    <div style={panelScrollStyle} {...SCREEN_TOOL_AREA}>
      <p style={panelTitleStyle}>컬럼명 자동 생성</p>
      <div style={rowStyle}>
        {/* AI 도우미가 칸을 부르는 이름 — 안내 글은 방향마다 바뀌므로 이름으로 쓰지 않는다. */}
        <Select
          data-testid="gen-direction"
          aria-label="생성 방향"
          value={direction}
          options={[
            { value: "FORWARD", label: "한국어 → 물리명" },
            { value: "REVERSE", label: "물리명 → 논리명" },
          ]}
          onChange={(v) => setDirection(v as Direction)}
          style={{ width: 160 }}
        />
        <Input
          data-testid="gen-input"
          aria-label="바꿀 이름"
          value={genInput}
          placeholder={
            direction === "FORWARD"
              ? "예: 원재료 코일두께"
              : "예: RMTL_COIL_THK"
          }
          onChange={setGenInput}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canCompare && genInput.trim())
              handleDecompose();
          }}
          style={{ width: 240 }}
        />
        {/* AI 도우미: 분해는 조회(compare)만 하고 저장하지 않아 바로 누른다. */}
        <Button
          data-testid="gen-decompose"
          variant="primary"
          aiPress="direct"
          onClick={handleDecompose}
          disabled={busy || !canCompare || !genInput.trim()}
        >
          분해
        </Button>
      </div>
      {direction === "FORWARD" ? (
        <p style={{ ...mutedText, margin: "var(--spacing-xs) 0 0" }} data-testid="gen-quote-hint">
          {'"…"로 묶으면 나누지 않고 한 토큰으로 분해합니다. 예: "근접" 조도'}
        </p>
      ) : null}
      {direction === "FORWARD" ? (
        <p style={{ ...mutedText, margin: "var(--spacing-xs) 0 0" }} data-testid="gen-number-hint">
          {"숫자만 다른 컬럼은 용어 뒤에 {N}을 붙여 하나로 등록합니다. 예: 셀{N} 두께"}
        </p>
      ) : null}

      {gen ? (
        <>
          <div style={{ marginTop: "var(--spacing-sm)" }}>
            <AgDataGrid gridId="nameTokens"
              title="분해 토큰"
              columnSizing="fit"
              columns={tokenColumns}
              data={tokenRows}
              rowKey="seq"
              height="auto"
              selectable={gen.direction === "FORWARD"}
              multiSelect
              selectedRows={tokenChecked}
              onRowSelect={handleTokenSelect}
              titleExtra={
                gen.direction === "FORWARD" ? (
                  <div style={rowStyle}>
                    {/* AI 도우미: 입력 글자만 고치고 다시 분해(조회)해 저장하지 않으므로 바로 누른다. */}
                    <Button
                      size="mini"
                      data-testid="token-merge"
                      aiPress="direct"
                      title="체크한 이어진 토큰을 한 토큰으로"
                      onClick={handleMerge}
                      disabled={busy || !canCompare || !mergeRange}
                    >
                      합치기
                    </Button>
                    {splitOptions.length > 0 ? (
                      <Select
                        data-testid="token-split-at"
                        aria-label="나눌 자리"
                        value={splitValue}
                        options={splitOptions}
                        onChange={setSplitAt}
                        style={{ width: 120 }}
                      />
                    ) : null}
                    <Button
                      size="mini"
                      data-testid="token-split"
                      aiPress="direct"
                      title="체크한 토큰 하나를 고른 자리에서 둘로"
                      onClick={handleSplit}
                      disabled={busy || !canCompare || splitOptions.length === 0}
                    >
                      나누기
                    </Button>
                  </div>
                ) : undefined
              }
              singleClickEdit
              stopEditingWhenCellsLoseFocus
              onCellValueChanged={handleTokenCellChange}
            />
          </div>

          <table
            style={{
              ...DETAIL_TABLE_STYLE,
              marginTop: "var(--spacing-sm)",
            }}
          >
            <tbody>
              <tr>
                <th style={DETAIL_LABEL_CELL}>
                  <MdmFieldLabel
                    name="genPreview"
                    meta={false}
                    label={
                      gen.direction === "FORWARD"
                        ? "물리명 미리보기"
                        : "논리명"
                    }
                  />
                </th>
                <td style={DETAIL_VALUE_CELL} data-testid="gen-preview">
                  {gen.direction === "FORWARD"
                    ? previewPhys
                    : gen.logicalName}
                </td>
              </tr>
              <tr>
                <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="genDomain" meta={false} label="추천 도메인" /></th>
                <td style={DETAIL_VALUE_CELL}>
                  <Select
                    data-testid="gen-domain"
                    value={genDomain}
                    options={[
                      {
                        value: "",
                        label:
                          gen.domains.length === 0
                            ? "추천 없음"
                            : "선택 안 함",
                      },
                      ...gen.domains.map((d) => ({
                        value: String(d.domainId),
                        label: `${d.domainName} (${d.stdName})`,
                      })),
                    ]}
                    onChange={setGenDomain}
                  />
                  {gen.direction === "FORWARD" && gen.domains.length === 0 && canNewDomain && tailToken ? (
                    <div style={rowStyle}>
                      <Button size="mini" data-testid="gen-domain-new" disabled={busy} onClick={() => setDomainPop(true)}>
                        + 새 도메인 「{tailName}」
                      </Button>
                      <span style={mutedText}>이름·표준명은 꼬리 용어로 채웁니다. 만들면 추천 도메인에 바로 들어갑니다.</span>
                    </div>
                  ) : null}
                </td>
              </tr>
              <tr>
                <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="genDuplicates" meta={false} label="중복 검사" /></th>
                <td
                  style={DETAIL_VALUE_CELL}
                  data-testid="gen-duplicates"
                >
                  {gen.duplicates.length === 0 ? (
                    <span style={badgeStyle("success")}>신규</span>
                  ) : (
                    gen.duplicates.map((d, i) => (
                      <div
                        key={`${d.columnId}-${d.matchedBy}-${i}`}
                        style={rowStyle}
                      >
                        <span style={badgeStyle("warning")}>
                          {d.matchedBy}
                        </span>
                        <span>
                          {d.systemCode ? `${d.systemCode} · ` : ""}
                          {d.columnName} ({d.physName}) —{" "}
                          {d.domainName ?? "-"}
                        </span>
                        {d.matchedBy === "PHYS_NAME" && gen.direction === "FORWARD" && d.columnName !== currentLogical ? (
                          // D-170 결정 2 — 컬럼 사전은 물리명 하나에 컬럼 하나다. 익숙한 말로 지어도 같은 컬럼이다.
                          <span style={mutedText} data-testid="gen-dup-same-phys">
                            같은 컬럼이 「{d.columnName}」 이름으로 있습니다. 새로 만들지 말고 이 컬럼을 사용하세요.
                          </span>
                        ) : null}
                        <Button
                          size="mini"
                          onClick={() => onOpenColumn(d.columnId)}
                        >
                          열기
                        </Button>
                      </div>
                    ))
                  )}
                </td>
              </tr>
              {repeated.length > 0 ? (
                <tr>
                  <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="genRepeat" meta={false} label="확인" /></th>
                  <td style={DETAIL_VALUE_CELL} data-testid="gen-repeat">
                    <span style={badgeStyle("warning")}>같은 뜻 두 번</span>{" "}
                    「{repeated.join("」, 「")}」과 같은 뜻의 말이 두 번 들어 있습니다. 하나만 사용하세요.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          <div style={{ ...rowStyle, marginTop: "var(--spacing-sm)" }}>
            {/* AI 도우미: 상세 폼 칸만 채우고 저장하지 않아 바로 누른다. */}
            <Button
              data-testid="gen-apply"
              aiPress="direct"
              onClick={handleApply}
              disabled={busy}
            >
              상세에 적용
            </Button>
          </div>
        </>
      ) : (
        <p style={{ ...mutedText, marginTop: "var(--spacing-sm)" }}>
          한국어 논리명을 넣고 [분해]를 누르면 용어로 나눠 표준 물리명을
          만듭니다.
        </p>
      )}

      <DomainRegPopModal
        open={domainPop}
        initialName={tailName}
        initialStdName={tailAbbr}
        columnLabel={gen?.logicalName ?? genInput}
        onSelect={handleDomainMade}
        onClose={closeDomainPop}
      />
      <TermRegPopModal
        open={popToken != null}
        token={popToken ? bareSurface(popToken) : ""}
        onSelect={handleTermPicked}
        onClose={() => setPopToken(null)}
      />
    </div>
  );

  /** 사용할 말 칸 — 고른 낱말, 대표 이름과 다르면 대표 용어를 흐리게, 고를 수 있으면 ▾ 표시. 제목(title)에 전체를 단다. */
  function renderWord(t: NameToken) {
    const word = tokenWord(t);
    // 띄어 쓴 합성어(「작업자 사번」)는 대표 이름과 빈칸만 달라 대표 용어를 따로 붙이지 않는다(D-172).
    const main = t.termName && !isMainWord(word, t.termName) ? t.termName : null;
    const choosable = gen?.direction === "FORWARD" && wordOptions(t).length > 1;
    const title = main ? `${word} (대표 용어 ${main})` : word;
    return (
      <span data-testid={`token-word-${t.seq}`} title={title}>
        {word}
        {main ? <span style={mutedText}> · {main}</span> : null}
        {choosable ? <span style={mutedText} aria-hidden="true"> ▾</span> : null}
      </span>
    );
  }

  // 처리 칸은 render 전용이라 셀 툴팁을 끈다(tooltip:false). 최소 폭(220px)에서 긴 후보 이름·안내가 말줄임돼도 전체를 보도록
  // 글자·버튼마다 제목(title)을 붙인다(Local-Rules §30, 2026-10-03).
  function renderAction(t: NameToken) {
    const titled = (text: string) => <span title={text}>{text}</span>;
    switch (t.status) {
      case "MATCHED":
        return titled("등록됨");
      case "SYNONYM":
        return titled(`별칭 → ${t.termName ?? ""}`);
      case "AMBIGUOUS": {
        // 용어가 둘 이상 걸린 말 — 「사용할 말」 칸에서 고른다(D-170). 여기는 지금 고른 용어만 보인다.
        const picked = t.candidates.find((c) => c.termId === t.termId);
        const text = picked
          ? `동음이의어 → ${picked.termName} (${picked.senseNo}) ${picked.engAbbr ?? ""}`.trim()
          : "사용할 말에서 용어를 고르세요";
        return (
          <span data-testid={`token-candidate-${t.seq}`} title={text}>
            {picked ? text : <span style={mutedText}>{text}</span>}
          </span>
        );
      }
      case "NO_ABBR":
        return titled("약어 없음 — 용어 관리에서 약어 등록");
      case "UNKNOWN":
        return gen?.direction === "FORWARD" ? (
          // 창만 연다 — 저장은 창의 [등록]이 한다. AI 도 확인 카드 없이 누른다(#8).
          <Button
            size="mini"
            data-testid={`token-placeholder-${t.seq}`}
            title={`${PLACEHOLDER} 용어 등록`}
            aiPress="direct"
            onClick={() => setPopToken(t)}
          >
            {PLACEHOLDER} 용어 등록
          </Button>
        ) : (
          <span data-testid={`token-placeholder-${t.seq}`} title={STATUS_TEXT.UNKNOWN}>
            {STATUS_TEXT.UNKNOWN}
          </span>
        );
      default:
        return titled(STATUS_TEXT[t.status]);
    }
  }
});
