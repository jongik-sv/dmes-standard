"use client";

/**
 * 룰 화면 상태(TSK-08-02 design §2.1-FE) — view 로드·선택 버전·새로 고침·쓰기 뒤 다시 불러오기·오류 처리를 한 곳에 둔다.
 *
 * 쓰기(save·delete·copy·lock·unlock·handover)는 `runWrite` 로만 한다. 성공하면 view 를 다시 불러 row_version 을 서버 값으로 맞추고,
 * 실패가 MDM001(row_version 충돌)이면 "다른 창에서 바뀌었습니다" 와 다시 불러오기를 준다(§6.2).
 *
 * 다른 룰·버전을 열면 응답을 기다리지 않고 `opening` 을 먼저 세운다(2026-12-04) — 화면은 이 동안 앞 룰을 감추고 "불러오는 중" 을 보인다.
 * 앞 룰의 view 는 지우지 않으므로 실패하면 그대로 돌아온다. 같은 룰·버전을 다시 불러올 때(저장 뒤·조회)는 세우지 않는다.
 * 요청은 순번으로 가려 가장 나중 것만 반영한다.
 */
import { useCallback, useRef, useState } from "react";

import { useConfirm } from "@dk-oasis/shared/message-provider";
import { writeFailure } from "@/dme/oasis-call";
import { sameVer } from "@/shell/version-format";

import { viewRule } from "../api";
import type { RuleEditNotice, RuleEditView } from "../types";

const DIRTY_CONFIRM = "저장하지 않은 변경이 있습니다. 버리고 이동할까요?";

/** 쓰기 뒤 다시 불러올 버전 — undefined 면 지금 선택한 버전, null 이면 서버 기본 고르기. */
export type NextVer = string | null | undefined;

export interface OpeningRule {
  ruleId: string;
  ver: string | null;
}

export interface RuleEditState {
  ruleId: string | null;
  view: RuleEditView | null;
  loading: boolean;
  /** 지금 여는 중인 룰·버전 — 보이는 view 와 다를 때만 있다(`ver` null = 서버 기본 고르기). */
  opening: OpeningRule | null;
  error: string | null;
  conflict: boolean;
  notice: RuleEditNotice | null;
  /** 룰(과 버전)을 연다. 저장 안 한 변경이 있으면 확인을 받는다. */
  open: (ruleId: string, ver?: string | null) => Promise<void>;
  selectVer: (ver: string) => Promise<void>;
  reload: (ver?: NextVer) => Promise<void>;
  runWrite: <T>(fn: () => Promise<T>, next?: (result: T) => NextVer) => Promise<T | undefined>;
  notify: (notice: RuleEditNotice | null) => void;
  setDirty: (cardId: string, dirty: boolean) => void;
  clearError: () => void;
}

export function useRuleEdit(): RuleEditState {
  const [ruleId, setRuleId] = useState<string | null>(null);
  const [view, setView] = useState<RuleEditView | null>(null);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState<OpeningRule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<RuleEditNotice | null>(null);
  const dirtyCards = useRef(new Set<string>());
  const ruleIdRef = useRef<string | null>(null);
  const viewRef = useRef<RuleEditView | null>(null);
  const loadSeq = useRef(0);
  const openingRef = useRef(false);

  // 충돌 판정·문구는 룰 상세(ruleMng RuleDetailPanel)와 같은 함수를 쓴다(@/dme/oasis-call writeFailure).
  const fail = useCallback((e: unknown) => {
    const f = writeFailure(e);
    if (f.conflict) setConflict(true);
    setError(f.message);
  }, []);

  const load = useCallback(
    async (id: string, ver?: string | null) => {
      const seq = ++loadSeq.current;
      const shown = viewRef.current;
      const other = !shown || ruleIdRef.current !== id || (ver != null && !sameVer(shown.selectedVer, ver));
      openingRef.current = other;
      setOpening(other ? { ruleId: id, ver: ver ?? null } : null);
      setLoading(true);
      try {
        const next = await viewRule(id, ver);
        if (seq !== loadSeq.current) return;
        ruleIdRef.current = id;
        viewRef.current = next;
        dirtyCards.current.clear();
        setRuleId(id);
        setView(next);
        setConflict(false);
      } catch (e) {
        if (seq === loadSeq.current) fail(e);
      } finally {
        if (seq === loadSeq.current) {
          openingRef.current = false;
          setOpening(null);
          setLoading(false);
        }
      }
    },
    [fail],
  );

  const confirm = useConfirm();
  /**
   * 저장 안 한 카드가 있으면 공통 확인 창으로 묻고 답을 기다린다(취소면 false). 없으면 묻지 않고 곧바로 true —
   * 이때는 기다림(await) 없이 이어 가도록 boolean 을 그대로 돌려준다. 문구의 「버리고」 때문에 AI 도우미가 대신 답하지 않는다.
   */
  const confirmLeave = useCallback((): boolean | Promise<boolean> => (dirtyCards.current.size === 0 ? true : confirm(DIRTY_CONFIRM)), [confirm]);

  const open = useCallback(
    async (id: string, ver?: string | null) => {
      const leave = confirmLeave();
      if (!(leave === true || (await leave))) return;
      setNotice(null);
      await load(id, ver);
    },
    [confirmLeave, load],
  );

  const selectVer = useCallback(
    async (ver: string) => {
      const id = ruleIdRef.current;
      if (!id) return;
      const leave = confirmLeave();
      if (!(leave === true || (await leave))) return;
      if (ruleIdRef.current !== id) return; // 답하는 사이 다른 룰을 열었다
      await load(id, ver);
    },
    [confirmLeave, load],
  );

  const reload = useCallback(
    async (ver?: NextVer) => {
      const id = ruleIdRef.current;
      if (!id) return;
      const target = ver === undefined ? (viewRef.current?.selectedVer ?? null) : ver;
      await load(id, target);
    },
    [load],
  );

  const runWrite = useCallback(
    async <T,>(fn: () => Promise<T>, next?: (result: T) => NextVer): Promise<T | undefined> => {
      setLoading(true);
      let result: T;
      try {
        result = await fn();
      } catch (e) {
        fail(e);
        if (!openingRef.current) setLoading(false);
        return undefined;
      }
      // 쓰는 동안 다른 룰·버전을 열었으면 앞 룰을 다시 불러오지 않는다 — 여는 중인 룰을 덮는다.
      if (openingRef.current) return result;
      setLoading(false);
      await reload(next ? next(result) : undefined);
      return result;
    },
    [fail, reload],
  );

  const setDirty = useCallback((cardId: string, dirty: boolean) => {
    if (dirty) dirtyCards.current.add(cardId);
    else dirtyCards.current.delete(cardId);
  }, []);

  return {
    ruleId,
    view,
    loading,
    opening,
    error,
    conflict,
    notice,
    open,
    selectVer,
    reload,
    runWrite,
    notify: setNotice,
    setDirty,
    clearError: () => setError(null),
  };
}
