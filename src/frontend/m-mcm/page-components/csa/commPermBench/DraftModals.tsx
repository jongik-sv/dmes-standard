"use client";

/**
 * 초안 적용 창·권한 이력 창(2단계 f3).
 * - ApplyModal: 메모를 받아 적용한다. 서버가 PERM_NEED_CONFIRM(버튼을 잃는 사람 있음)으로 막으면 잃는 사람 수와 앞 몇 명을 보이고
 *   「잃는 사람이 있어도 적용」(confirmLoss = Y)으로 다시 보낸다.
 * - HistoryModal: searchHistory 목록(기간 기본 오늘 − 30일 ~ 오늘, 최대 366일·500줄) + 고른 적용의 searchHistoryDtl 줄.
 *   시안에 자리가 없어 초안 막대 「이력」 단추로 연다.
 * 창 안 입력(메모)은 창 안 상태 — 한 글자마다 화면 루트를 다시 그리지 않는다.
 */
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BenchContext } from "./parts";
import { Modal, ModalFill } from "@dk-oasis/shared/modal";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, DateRangePicker, Textarea } from "@dk-oasis/shared/form";
import type { HistoryDtlRow, HistoryRow, ImpactResult, PermBenchApi, YN } from "./types";
import { fmtNum, type BenchIndex } from "./model";
import { HISTORY_MAX_DAYS, HISTORY_MAX_ROWS, applyModalNext, benchErrorText, defaultHistoryRange, historyRangeError, historyTpLabel, historyUserCnt, historyValText, impactPeople, type ApplyOutcome } from "./draft";
import { fmtTime } from "./DraftParts";
import { SIM_MEMO_MAX, SIM_REASON_MIN, applyGate, exceptionTexts, retireBlocked, similarRows, simPrefixRoom, verdictText } from "./similar";
import { retireText } from "./clean";

/** onApply 결과 — draft.ts 정의. done·error 는 창을 닫고(error 는 화면이 메시지를 보였다, 초안은 남는다) confirm 만 창을 남긴다. */
export type { ApplyOutcome };

const LOSS_PREVIEW = 8;

export const ApplyModal = memo(function ApplyModal({ count, impact, impactLoading, onClose, onApply }: {
  count: number;
  impact: ImpactResult | null;
  /** 영향을 다시 세는 중(저장 뒤 impact 응답 전) — 앞 초안의 수·명단을 보이지 않는다(f3 리뷰 10). */
  impactLoading: boolean;
  onClose: () => void;
  /** simReason = 비슷한 역할(WARN)·폴더 여러 곳·같은 권한 그룹이 있을 때만 온다. */
  onApply: (memo: string, confirmLoss: YN, simReason?: string) => Promise<ApplyOutcome>;
}) {
  const [memo, setMemo] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = impact?.summary[0];
  const losers = useMemo(() => impactPeople(impact?.impacts ?? []).filter((x) => x.LOSE_CNT > 0), [impact]);

  // 비슷한 역할 판정(role-dedup ②④): BLOCK = 적용 잠금, WARN = 사유 필수. similar 가 없는 서버면 둘 다 비어 그대로다
  const gate = useMemo(() => applyGate(similarRows(impact)), [impact]);
  // 합치기·나누기(3단계): 없앤 역할 검사에 걸리면 서버가 거절하므로 먼저 잠근다(PERM_SPLIT_LOSS 는 확인으로도 못 넘긴다)
  const retired = useMemo(() => retireBlocked(impact), [impact]);
  const blocked = !impactLoading && (gate.blocked.length > 0 || retired.length > 0);
  // 예외(2단계 D22): 권한이 같은 새 그룹도 비슷함 경고와 같은 사유 칸을 쓴다(폴더 2곳 예외는 2026-12-01 없앰)
  const exceptions = useMemo(() => exceptionTexts(impact), [impact]);
  const needReason = !impactLoading && !blocked && (gate.warned.length > 0 || exceptions.length > 0);
  const textMax = SIM_MEMO_MAX - simPrefixRoom(gate.warned, exceptions);
  const tooLong = needReason && memo.trim().length + reason.trim().length > textMax;
  const locked = busy || impactLoading || blocked || (needReason && (reason.trim().length < SIM_REASON_MIN || tooLong));
  const ctx = useContext(BenchContext);
  // 초안에만 있는 새 역할·그룹 이름은 초안을 얹은 색인(bench)에 있다
  const roleText = (id: string | null) => (id ? (ctx?.base.roleById.get(id) ?? ctx?.bench.roleById.get(id))?.ROLE_NM ?? id : "-");
  const groupText = (id: string) => (ctx?.base.groupById.get(id) ?? ctx?.bench.groupById.get(id))?.ROLE_GROUP_NM ?? id;

  const run = async (confirmLoss: YN) => {
    setBusy(true);
    const r = await onApply(memo.trim(), confirmLoss, needReason ? reason.trim() : undefined);
    setBusy(false);
    const next = applyModalNext(r);
    if (next.close) onClose();
    else setConfirm(next.confirm);
  };

  const footer = confirm ? (
    <>
      <Button onClick={onClose} disabled={busy}>
        취소
      </Button>
      <Button variant="danger" onClick={() => void run("Y")} disabled={locked}>
        잃는 사람이 있어도 적용
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={busy}>
        취소
      </Button>
      <Button variant="primary" onClick={() => void run("N")} disabled={locked}>
        적용
      </Button>
    </>
  );

  return (
    <Modal open title="초안 적용" size="md" onClose={busy ? undefined : onClose} footer={footer}>
      <div className="pb-stack">
        {!confirm ? (
          <>
            <p className="pb-small" style={{ margin: 0 }}>
              초안 <b>{fmtNum(count)}</b>건을 현재 값으로 적용합니다. 한 번에 적용하고, 다른 관리자가 먼저 바꾼 범위가 있으면 적용하지 않습니다.
            </p>
            {impactLoading ? (
              <p className="pb-small pb-muted" style={{ margin: 0 }} role="status">
                얻는 사람·잃는 사람을 계산 중입니다.
              </p>
            ) : sum && (
              <p className="pb-small" style={{ margin: 0 }}>
                얻는 사람 <b className="pb-p">{fmtNum(sum.GAIN_USER_CNT)}</b>명 · 잃는 사람 <b className="pb-m">{fmtNum(sum.LOSE_USER_CNT)}</b>명 · 바뀌는 화면{" "}
                {fmtNum(sum.SCREEN_CNT)}개
              </p>
            )}
            {!impactLoading && retired.length > 0 && (
              <div className="pb-err" role="alert">
                합치기·나누기를 이대로는 적용할 수 없습니다. 초안을 고치거나 되돌립니다.
                {retired.map((r) => {
                  const t = retireText(r, roleText);
                  return (
                    <div key={r.ROLE_ID}>
                      {t.text} — {t.fail}
                    </div>
                  );
                })}
                {retired.some((r) => r.FAIL_CD === "LOSS") && losers.length > 0 && (
                  // 권한 목록은 띄어쓰기 없이 긴 글이라 아무 데서나 줄을 바꾼다
                  <div style={{ overflowWrap: "anywhere" }}>
                    이 초안으로 잃는 권한: {losers.slice(0, LOSS_PREVIEW).map((x) => `${x.USER_NM} ${x.LOSE_TXT}`).join(" / ")}
                    {losers.length > LOSS_PREVIEW ? ` 외 ${fmtNum(losers.length - LOSS_PREVIEW)}명` : ""}
                  </div>
                )}
              </div>
            )}
            {!impactLoading && gate.blocked.length > 0 && (
              <div className="pb-err" role="alert">
                권한이 같은 역할이 있어 적용할 수 없습니다. 기존 역할을 사용하거나 권한을 고칩니다.
                {gate.blocked.map((r) => (
                  <div key={r.ROLE_ID}>
                    「{roleText(r.ROLE_ID)}」 — {verdictText(r, roleText(r.SIM_ROLE_ID))}
                  </div>
                ))}
              </div>
            )}
            <Textarea value={memo} onChange={setMemo} rows={3} maxLength={1000} placeholder="적용 메모(이력에 남습니다)" aria-label="적용 메모" />
            {needReason && (
              <>
                <div className="pb-notice" role="status">
                  아래 항목이 있습니다. 그래도 적용하는 사유를 {SIM_REASON_MIN}자 이상 넣습니다.
                  {gate.warned.map((r) => (
                    <div key={r.ROLE_ID}>
                      「{roleText(r.ROLE_ID)}」 —{" "}
                      {r.REASON_CD === "PLUS" ? `기존 역할 「${roleText(r.PLUS_BASE_ROLE_ID)}」에 화면만 추가` : verdictText(r, roleText(r.SIM_ROLE_ID))}
                    </div>
                  ))}
                  {(impact?.groupSame ?? []).map((g) => (
                    <div key={`g:${g.ROLE_GROUP_ID}:${g.SAME_GROUP_ID}`}>
                      그룹 「{groupText(g.ROLE_GROUP_ID)}」 — 권한이 동일한 그룹 「{groupText(g.SAME_GROUP_ID)}」이(가) 이미 있습니다
                    </div>
                  ))}
                </div>
                <Textarea value={reason} onChange={setReason} rows={2} maxLength={1000} placeholder="사유(이력에 남습니다)" aria-label="적용 사유" />
                <span className="pb-small pb-muted">
                  {fmtNum(reason.trim().length)}자 / {SIM_REASON_MIN}자 이상
                </span>
                {tooLong && (
                  <span className="pb-err" role="alert">
                    메모와 사유를 합쳐 {fmtNum(textMax)}자까지 넣을 수 있습니다.
                  </span>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <p className="pb-small" style={{ margin: 0 }} role="alert">
              <b className="pb-m">{impactLoading ? "버튼을 잃는 사람이 있습니다." : `버튼을 잃는 사람이 ${fmtNum(sum?.LOSE_USER_CNT ?? losers.length)}명 있습니다.`}</b> 한 번 더 확인합니다.{" "}
              <span className="pb-muted">({confirm})</span>
            </p>
            {impactLoading && <p className="pb-small pb-muted" style={{ margin: 0 }} role="status">잃는 사람 명단을 계산 중입니다.</p>}
            {!impactLoading && losers.length > 0 && (
              <ul className="pb-chlist">
                {losers.slice(0, LOSS_PREVIEW).map((x) => (
                  <li key={x.USER_ID}>
                    <span>
                      <b>{x.USER_NM}</b> <span className="pb-m">{x.LOSE_TXT}</span>
                    </span>
                  </li>
                ))}
                {losers.length > LOSS_PREVIEW && <li className="pb-muted">외 {fmtNum(losers.length - LOSS_PREVIEW)}명</li>}
              </ul>
            )}
          </>
        )}
      </div>
    </Modal>
  );
});

/** 이력 전·뒤 값. 기간이 있는 소속 더하기(`Y|END=…|RSN=…`)도 UPD 값처럼 읽는 글로 보인다. */
const historyCell = (r: Record<string, unknown>, v: unknown): string => {
  const val = v == null ? null : String(v);
  const tp = String(r.TARGET_TP);
  return historyValText(tp, tp === "USER_GRP" && val?.startsWith("Y|") ? "UPD" : String(r.OP_TP), val);
};

const OP_TEXT: Record<string, string> = { ADD: "더함", DEL: "뺌", UPD: "바꿈" };

const HIS_COLUMNS: GridColumn[] = [
  { key: "APPLY_ID", header: "이력 ID", width: 150, meta: false },
  { key: "APPLY_USER_ID", header: "바꾼 사람", width: 100, meta: false },
  { key: "APPLY_AT", header: "바꾼 시각", width: 120, meta: false, render: (v) => fmtTime(v == null ? null : String(v)) },
  { key: "CHANGE_CNT", header: "바꾼 것", width: 70, align: "right", meta: false },
  { key: "GAIN_USER_CNT", header: "얻는 사람", width: 80, align: "right", meta: false, render: historyUserCnt },
  { key: "LOSE_USER_CNT", header: "잃는 사람", width: 80, align: "right", meta: false, render: historyUserCnt },
  { key: "APPLY_MEMO", header: "메모", width: 220, meta: false },
];

export const HistoryModal = memo(function HistoryModal({ api, base, onClose }: { api: PermBenchApi; base: BenchIndex; onClose: () => void }) {
  // 기간(bench-be b5): 기본 = 오늘 − 30일 ~ 오늘. 창 안 상태 — 날짜를 바꿔도 화면 루트를 다시 그리지 않는다
  const [range, setRange] = useState(() => defaultHistoryRange());
  const [his, setHis] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyId, setApplyId] = useState<string | null>(null);
  const [dtl, setDtl] = useState<HistoryDtlRow[]>([]);
  const [dtlLoading, setDtlLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 늦은 응답 버리기(f3 리뷰 11) — 요청마다 번호를 올리고, 응답 번호가 마지막 요청과 같을 때만 반영한다. 창을 닫으면 둘 다 올린다
  const hisSeq = useRef(0);
  const dtlSeq = useRef(0);

  const runSearch = useCallback(
    (fromDt: string, toDt: string) => {
      const seq = ++hisSeq.current;
      ++dtlSeq.current;
      setApplyId(null);
      setDtl([]);
      setDtlLoading(false);
      setError(null);
      setLoading(true);
      api.searchHistory({ fromDt, toDt }).then(
        (r) => {
          if (seq !== hisSeq.current) return;
          setHis(r.his);
          setLoading(false);
        },
        (e: unknown) => {
          if (seq !== hisSeq.current) return;
          setHis([]);
          setError(benchErrorText(e).message);
          setLoading(false);
        },
      );
    },
    [api],
  );

  // 처음 열 때 기본 기간으로 한 번 읽는다(응답 때만 상태를 바꾼다)
  const first = useRef(range);
  useEffect(() => {
    const seq = ++hisSeq.current;
    api.searchHistory(first.current).then(
      (r) => {
        if (seq !== hisSeq.current) return;
        setHis(r.his);
        setLoading(false);
      },
      (e: unknown) => {
        if (seq !== hisSeq.current) return;
        setError(benchErrorText(e).message);
        setLoading(false);
      },
    );
    return () => {
      hisSeq.current += 1;
      dtlSeq.current += 1;
    };
  }, [api]);

  const rangeError = historyRangeError(range.fromDt, range.toDt);
  const onRange = useCallback((fromDt: string, toDt: string) => setRange({ fromDt, toDt }), []);
  const onSearch = useCallback(() => {
    // 보내기 전에 화면에서 먼저 검사한다(형식·시작 ≤ 종료·366일). 서버도 같은 규칙으로 PERM_BAD_VALUE 를 준다
    if (historyRangeError(range.fromDt, range.toDt)) return;
    runSearch(range.fromDt, range.toDt);
  }, [range, runSearch]);

  const onRow = useCallback(
    (r: Record<string, unknown>) => {
      const id = String(r.APPLY_ID);
      const seq = ++dtlSeq.current;
      setApplyId(id);
      setDtlLoading(true);
      api.searchHistoryDtl({ applyId: id }).then(
        (res) => {
          if (seq !== dtlSeq.current) return;
          setDtl(res.dtl);
          setDtlLoading(false);
        },
        (e: unknown) => {
          if (seq !== dtlSeq.current) return;
          setDtl([]);
          setError(benchErrorText(e).message);
          setDtlLoading(false);
        },
      );
    },
    [api],
  );

  const dtlColumns = useMemo<GridColumn[]>(() => {
    const nm = (tp: string, which: 1 | 2, id: string, key2: unknown) => {
      // ROLE·ROLEGROUP 줄은 대상 2 가 비어 있다
      if (!id) return "";
      // 사용자 관리·인사 연동이 남긴 팀 소속 줄 = 사용자 · 부서. 작업대의 「바로 끝내기」는 대상 2 가 비고 대상 1 = 소속 줄 ID
      if (tp === "USER_TEAM" && key2) {
        const n = which === 1 ? base.userById.get(id)?.USER_NM : base.teams?.deptNames.get(id);
        return n ? `${n} (${id})` : id;
      }
      if (tp === "USER_TEAM") {
        const t = base.teams?.rowById.get(id);
        return t ? `${base.userById.get(t.USER_ID)?.USER_NM ?? t.USER_ID} · ${t.DEPT_NM ?? t.DEPT_CD}` : id;
      }
      if (tp === "DEPT_GRP") {
        const n = which === 1 ? base.teams?.deptNames.get(id) : base.groupById.get(id)?.ROLE_GROUP_NM;
        return n ? `${n} (${id})` : id;
      }
      const kind =
        tp === "ROLE" ? "r" : tp === "ROLEGROUP" ? "g" : tp === "USER_GRP" ? (which === 1 ? "u" : "g") : tp === "GRP_ROLE" ? (which === 1 ? "g" : "r") : which === 1 ? "r" : "o";
      const n = kind === "u" ? base.userById.get(id)?.USER_NM : kind === "g" ? base.groupById.get(id)?.ROLE_GROUP_NM : kind === "r" ? base.roleById.get(id)?.ROLE_NM : undefined;
      return n ? `${n} (${id})` : id;
    };
    return [
      { key: "SEQ_NO", header: "순번", width: 56, align: "right", meta: false },
      { key: "TARGET_TP", header: "종류", width: 100, meta: false, render: (v) => historyTpLabel(String(v)) },
      { key: "OP_TP", header: "작업", width: 60, meta: false, render: (v) => OP_TEXT[String(v)] ?? String(v) },
      // Oracle 은 빈 글을 NULL 로 담아 ROLE·ROLEGROUP 줄의 KEY2 가 null 로 온다
      { key: "KEY1", header: "대상 1", width: 160, meta: false, render: (v, r) => nm(String(r.TARGET_TP), 1, v == null ? "" : String(v), r.KEY2) },
      { key: "KEY2", header: "대상 2", width: 160, meta: false, render: (v, r) => nm(String(r.TARGET_TP), 2, v == null ? "" : String(v), r.KEY2) },
      { key: "BEFORE_VAL", header: "전 값", width: 220, meta: false, render: (v, r) => historyCell(r, v) },
      { key: "AFTER_VAL", header: "뒤 값", width: 220, meta: false, render: (v, r) => historyCell(r, v) },
    ];
  }, [base]);

  return (
    <Modal open title="권한 이력" size="xl" onClose={onClose} closeOnClickOutside footer={<Button onClick={onClose}>닫기</Button>}>
      {/* 두 그리드는 높이를 비워 창 본문의 남는 높이를 나눠 채운다 — 창 크기를 조절하면 따라 늘고 준다(shared ModalFill) */}
      <ModalFill>
        <div className="pb-hisq">
          <span className="pb-small">변경 기간</span>
          <DateRangePicker from={range.fromDt} to={range.toDt} onChange={onRange} fromAriaLabel="변경 기간 시작일" toAriaLabel="변경 기간 종료일" />
          <Button size="mini" variant="primary" onClick={onSearch} disabled={!!rangeError || loading}>
            조회
          </Button>
          <span className="pb-small pb-muted">기간은 {HISTORY_MAX_DAYS}일까지 · 최근 변경부터</span>
        </div>
        {rangeError && (
          <span className="pb-err" role="alert">
            {rangeError}
          </span>
        )}
        {error && (
          <span className="pb-err" role="alert">
            {error}
          </span>
        )}
        {!loading && his.length >= HISTORY_MAX_ROWS && (
          <span className="pb-notice" role="status">
            최근 {HISTORY_MAX_ROWS}건만 보입니다 — 기간을 좁혀 주세요.
          </span>
        )}
        <AgDataGrid title="권한 이력" ariaLabel="권한 이력" columns={HIS_COLUMNS} data={his as unknown as Record<string, unknown>[]} rowKey="APPLY_ID" columnSizing="fit" personalize={false} loading={loading} highlightedRowKey={applyId} onRowClick={onRow} publishScreenContext={false} />
        <AgDataGrid
          title={applyId ? `바꾼 것 — ${applyId}` : "바꾼 것"}
          ariaLabel="권한 이력 줄"
          columns={dtlColumns}
          data={dtl as unknown as Record<string, unknown>[]}
          rowKey="SEQ_NO"
          columnSizing="fit"
          personalize={false}
          loading={dtlLoading}
          publishScreenContext={false}
        />
      </ModalFill>
    </Modal>
  );
});
