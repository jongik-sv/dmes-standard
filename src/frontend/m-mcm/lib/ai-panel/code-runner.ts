import type { RunInSandboxOptions, SandboxResult } from "@dk-oasis/shared/code-sandbox";
import type { ScreenCellChange, ScreenEntry, ScreenSession } from "@dk-oasis/shared/screen-ops";
import { clipText } from "./agent-loop";
import { RESULT_MAX, type ToolOutcome } from "./types";

/** 이보다 많이 바꾸면 먼저 묻는다. */
export const FILL_CONFIRM_OVER = 20;
/** 코드 글자 수 상한. */
const CODE_MAX = 20_000;

/** 이름별 호출 상한(격리 실행). */
const CALL_LIMITS = { search: 5, open: 2, sort: 10, moveColumns: 20, moveRows: 20, gridMenu: 20, searchMenu: 1, newForm: 3, openRow: 5, checkRows: 20, fillCell: 500, tree: 10, selectNode: 10, expandNode: 30, dropRows: 20, buttons: 10, press: 5, addRow: 20 };

const FUNCTIONS = ["open", "setCond", "search", "rows", "sort", "moveColumns", "moveRows", "gridMenu", "searchMenu", "newForm", "openRow", "checkRows", "fillCell", "tree", "selectNode", "expandNode", "dropRows", "buttons", "press", "addRow"] as const;

/** 확인 카드에 싣는 까닭 글자 수. */
const WHY_MAX = 200;

/** 그리드 설정 메뉴로 한 일을 보이는 글. */
const MENU_STATUS: Record<string, string> = { excel: "엑셀 출력", openSettings: "컬럼 설정 열기", reset: "설정 초기화" };

/** 질문 하나 동안 이어지는 것. */
export interface TurnState {
  /** 「고친 값」 확인을 받은 탭 — 탭마다 한 번만 묻는다. */
  editedConfirmed: Set<string>;
  /** 아직 묻지 않고 바꾼 칸 수 — 나누어 실행해도 합쳐서 센다. */
  filled: number;
}

export function newTurnState(): TurnState {
  return { editedConfirmed: new Set(), filled: 0 };
}

export interface CodeRunnerDeps {
  runInSandbox: (code: string, opts: RunInSandboxOptions) => Promise<SandboxResult>;
  createSession: (getEntry: () => ScreenEntry | null) => ScreenSession;
  /** 지금 대상 화면에 등록된 것. */
  getEntry: () => ScreenEntry | null;
  /** 지금 대상 탭 id. */
  targetId: () => string;
  /** 화면을 열고 대상을 바꾼 뒤 화면 설명(JSON)을 준다. 실행이 끝나면 signal 로 멈춘다. */
  open: (pageId: string, signal: AbortSignal) => Promise<string | null>;
  /** 사용자에게 묻는다. [멈춤]·실행 종료 때는 false 로 끝난다. */
  confirm: (text: string, signal: AbortSignal) => Promise<boolean>;
  signal: AbortSignal;
  turn: TurnState;
  onPhase?: (phase: "code" | "search" | "confirm") => void;
  onStatus?: (text: string) => void;
  /** 칸을 바꿨다 — 되돌리기 목록에 올린다. */
  onChanges?: (changes: ScreenCellChange[]) => void;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `screen.open` 의 인자. 그 밖의 모양은 거절한다. */
function pageIdOf(v: unknown): string {
  if (typeof v !== "string" || !v.trim() || v.length > 100) throw new Error("open(pageId) 는 글자 pageId 하나를 받습니다.");
  return v.trim();
}

/**
 * AI 가 쓴 코드를 격리해 실행하고 화면 함수를 이어 준다. 값 넣기는 모아 두었다가 코드가 끝까지 성공했을 때만 넣는다.
 * 실행이 끝나면(시간 초과·멈춤 포함) 남은 화면 함수는 더 진행하지 않는다.
 */
export async function runScreenCode(code: string, deps: CodeRunnerDeps): Promise<ToolOutcome> {
  if (code.length > CODE_MAX) return { content: `코드가 너무 깁니다(최대 ${CODE_MAX}자).`, error: true };
  const ended = new AbortController();
  const stop = () => ended.abort();
  deps.signal.addEventListener("abort", stop, { once: true });
  const session = deps.createSession(() => (ended.signal.aborted ? null : deps.getEntry()));
  // 코드가 끝난 뒤에는 남은 화면 함수를 하나도 하지 않는다 — 확인받은 칸 수와 실제로 넣는 칸이 같다.
  let running = true;
  let screen: string | null | undefined;
  let condCount = 0;
  let searched: string | null = null;
  let sorted = false;
  let moved = false;
  let rowsMoved = false;
  let checked = false;
  let started = false;
  let dropped = false;
  const menus: string[] = [];
  const pressed: string[] = [];
  let rowsAdded = 0;
  let refused = false;

  const askEdited = async () => {
    const tab = deps.targetId();
    if (deps.turn.editedConfirmed.has(tab)) return;
    const n = session.editedCount();
    if (n === 0) return;
    deps.onPhase?.("confirm");
    const yes = await deps.confirm(`저장하지 않은 칸이 ${n}개 있습니다. 조회하면 고친 값이 사라질 수 있습니다. 계속할까요?`, ended.signal);
    deps.onPhase?.("code");
    if (!yes) {
      refused = true;
      throw new Error("사용자가 확인 카드에서 [아니요]를 눌러 조회하지 않았습니다(저장하지 않은 값이 있음). 다시 시도하지 말고 그대로 알리세요.");
    }
    deps.turn.editedConfirmed.add(tab);
  };

  /** 다른 건을 열기 전에 — 폼에 고친 것이 남아 있으면 한 번 묻는다. */
  const askTouched = async () => {
    const tab = `${deps.targetId()}:form`;
    if (deps.turn.editedConfirmed.has(tab) || !session.touched()) return;
    deps.onPhase?.("confirm");
    const yes = await deps.confirm("입력 폼에 저장하지 않은 값이 있으면 사라질 수 있습니다. 계속할까요?", ended.signal);
    deps.onPhase?.("code");
    if (!yes) {
      refused = true;
      throw new Error("사용자가 확인 카드에서 [아니요]를 눌렀습니다(저장하지 않은 값이 있을 수 있음). 다시 시도하지 말고 그대로 알리세요.");
    }
    deps.turn.editedConfirmed.add(tab);
  };

  const call = async (name: string, args: unknown[]): Promise<unknown> => {
    if (!running || ended.signal.aborted) throw new Error("멈췄습니다.");
    switch (name) {
      case "open": {
        const pageId = pageIdOf(args[0]);
        // 앞 화면에 예약한 값은 그 화면에만 넣을 수 있다.
        if (session.pending() > 0) throw new Error("값을 예약한 뒤에는 다른 화면을 열 수 없습니다. 코드를 나누어 실행하세요.");
        screen = await deps.open(pageId, ended.signal);
        return screen ? JSON.parse(screen) : "조회 조건이나 목록이 없는 화면입니다.";
      }
      case "setCond": {
        await askEdited();
        const out = await session.setCond(args[0]);
        condCount += Object.keys(args[0] as object).length;
        return out;
      }
      case "search": {
        await askEdited();
        await askTouched();
        deps.onPhase?.("search");
        try {
          const r = await session.search();
          searched = `조회 ${r.grids.map((g) => `${g.count}건`).join("·") || "완료"}${r.state === "완료" ? "" : `(${r.state})`}`;
          return r;
        } finally {
          deps.onPhase?.("code");
        }
      }
      case "rows":
        return session.rows(args[0]);
      case "sort": {
        const out = await session.sort(args[0], args[1]);
        sorted = true;
        return out;
      }
      case "moveColumns": {
        const out = await session.moveColumns(args[0], args[1], args[2]);
        moved = true;
        return out;
      }
      case "moveRows": {
        const out = await session.moveRows(args[0], args[1], args[2]);
        rowsMoved = true;
        return out;
      }
      case "gridMenu": {
        const out = await session.gridMenu(args[0], args[1], args[2]);
        menus.push(MENU_STATUS[String(args[1])] ?? "그리드 설정 변경");
        return out;
      }
      case "searchMenu": {
        const out = await session.searchMenu(args[0]);
        menus.push("조회 설정 열기");
        return out;
      }
      case "newForm": {
        await askTouched();
        const out = await session.newForm(args[0]);
        started = true;
        return out;
      }
      case "openRow":
        await askTouched();
        return session.openRow(args[0], args[1]);
      case "checkRows": {
        const out = await session.checkRows(args[0], args[1], args[2], args[3]);
        checked = true;
        return out;
      }
      case "dropRows": {
        // 화면 값만 바꾼다(저장은 화면의 [저장]) — 묻지 않는다.
        const out = await session.dropRows(args[0], args[1], args[2], args[3]);
        dropped = true;
        // 옮긴 것도 저장 전 변경이다 — 다시 조회하려면 다시 묻는다.
        deps.turn.editedConfirmed.delete(deps.targetId());
        return out;
      }
      case "fillCell":
        return session.fillCell(args[0], args[1], args[2], args[3]);
      case "tree":
        return session.tree(args[0]);
      case "selectNode":
        // 노드를 고르면 목록을 다시 읽는 화면이 있다 — 조회와 같이 묻는다.
        await askEdited();
        await askTouched();
        return session.selectNode(args[0], args[1]);
      case "expandNode":
        return session.expandNode(args[0], args[1], args[2]);
      case "buttons":
        return session.buttons();
      case "press": {
        // 예약한 값은 코드가 끝날 때 넣는다 — 먼저 누르면 값 없이 저장된다.
        if (session.pending() > 0) throw new Error("fillCell 로 예약한 값이 아직 들어가지 않아 누르지 않았고, 예약한 값은 버렸습니다. fillCell 만 하는 코드를 먼저 실행하고, 다음 코드에서 press 를 부르세요.");
        const opts = isRecord(args[1]) ? args[1] : {};
        const tab = deps.targetId();
        const found = session.findButton(args[0], { row: opts.row });
        if (found.kind === "never") throw new Error(`단추 「${found.label}」는 도우미가 누를 수 없습니다. 사용자에게 직접 누르라고 안내하세요.`);
        const confirmed = found.kind === "confirm";
        let button = found;
        if (confirmed) {
          const why = typeof opts.why === "string" ? oneLine(opts.why).slice(0, WHY_MAX) : "";
          deps.onPhase?.("confirm");
          const where = `${found.place ? ` (${found.place})` : ""}${found.row === undefined ? "" : ` (행 ${found.row})`}`;
          const yes = await deps.confirm(`[${found.label}]${where} 단추를 누를까요?${why ? `\n까닭: ${why}` : ""}`, ended.signal);
          deps.onPhase?.("code");
          if (!yes) {
            refused = true;
            throw new Error("사용자가 확인 카드에서 [아니요]를 눌렀습니다. 다시 시도하지 말고 그대로 알리세요.");
          }
          // 카드를 보는 사이 탭이 바뀌었거나 단추가 막혔으면 누르지 않는다.
          if (!running || ended.signal.aborted || deps.targetId() !== tab) throw new Error("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
          try {
            button = session.findButton(found.id, { row: opts.row });
          } catch (e) {
            throw new Error(`화면이 바뀌어 멈췄습니다. 누르지 않았습니다(${e instanceof Error ? e.message : String(e)}).`);
          }
          // 사용자가 확인한 단추와 같은 단추여야 한다.
          if (button.label !== found.label || button.place !== found.place || button.row !== found.row || button.kind !== found.kind) {
            throw new Error("화면이 바뀌어 멈췄습니다. 누르지 않았습니다.");
          }
        }
        const out = await session.pressButton(button, { confirmed, stillValid: () => running && deps.targetId() === tab });
        pressed.push(`[${button.label}]`);
        return out;
      }
      case "addRow": {
        const out = await session.addRow(args[0]);
        if (out.added) rowsAdded += 1;
        return out;
      }
      default:
        throw new Error("쓸 수 없는 함수입니다.");
    }
  };

  // 코드가 여러 함수를 한꺼번에 불러도 화면은 한 번에 하나씩 만진다.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = (name: string, args: unknown[]) => {
    const next = queue.then(() => call(name, args));
    queue = next.catch(() => undefined);
    return next;
  };

  const startedAt = Date.now();
  try {
    const r = await deps.runInSandbox(code, { functions: FUNCTIONS, call: inOrder, signal: deps.signal, limits: { maxCallsByName: CALL_LIMITS } });
    running = false;
    if (!r.ok) {
      session.discard();
      ended.abort();
      // 멈춤은 질문이 끝날 때 한 번만 보인다.
      if (r.kind !== "aborted") deps.onStatus?.(refused ? "[아니요]를 눌러 하지 않았습니다" : "코드 오류 — 다시 시도");
      return { content: clipText(`${refused ? "사용자 거절" : r.kind === "error" ? "코드 오류" : "실행 중단"}: ${oneLine(r.error)}`, RESULT_MAX), error: true, screen };
    }
    const note: string[] = [];
    if (session.pending() > 0) {
      const n = session.pending();
      let allowed = true;
      const total = deps.turn.filled + n;
      const ask = total > FILL_CONFIRM_OVER;
      if (ask) {
        deps.onPhase?.("confirm");
        allowed = await deps.confirm(`칸 ${n}개의 값을 바꿉니다${total > n ? `(묻지 않고 바꾼 ${total - n}개에 더해)` : ""}. 계속할까요?`, ended.signal);
      }
      if (deps.signal.aborted || !allowed) {
        session.discard();
        note.push("사용자가 확인 카드에서 [아니요]를 눌러 하나도 넣지 않았습니다. 다시 시도하지 말고 그대로 알리세요.");
      } else {
        const { applied, skipped } = session.commit();
        deps.turn.filled = ask ? 0 : deps.turn.filled + applied.length;
        if (applied.length > 0) {
          // 방금 넣은 값도 저장 전 값이다 — 다시 조회하려면 다시 묻는다.
          deps.turn.editedConfirmed.delete(deps.targetId());
          deps.onChanges?.(applied);
        }
        note.push(`칸 ${applied.length}개를 바꿨습니다(저장 안 됨).`);
        if (skipped.length > 0) {
          const list = skipped.slice(0, 5).map((s) => `${s.rowKey} ${s.column}: ${s.reason}`);
          note.push(`넣지 못한 칸 ${skipped.length}개 — ${list.join("; ")}`);
        }
      }
    }
    const did = [condCount > 0 ? `조건 ${condCount}개` : null, searched, sorted ? "정렬" : null, moved ? "열 이동" : null, rowsMoved ? "행 순서" : null, checked ? "행 체크" : null, ...new Set(menus), started ? "신규 작성" : null, dropped ? "폴더 이동" : null, rowsAdded > 0 ? `행 추가 ${rowsAdded}` : null, ...pressed.map((b) => `${b} 누름`)].filter(Boolean);
    if (did.length > 0) deps.onStatus?.(`✓ ${did.join(" · ")} (${Math.max(1, Math.round((Date.now() - startedAt) / 1000))}초)`);
    // JSON 글자로 넘긴다 — 데이터에 든 줄바꿈이 화면 설명 표시로 보이지 않는다.
    const value = r.value === undefined ? "(return 없음)" : JSON.stringify(r.value);
    const extra = note.map(oneLine).join("\n");
    const body = clipText(value, RESULT_MAX - (extra ? Math.min(extra.length, 1_000) + 100 : 100));
    return { content: extra ? `${body}\n${clipText(extra, 1_000)}` : body, error: false, screen };
  } finally {
    running = false;
    ended.abort();
    deps.signal.removeEventListener("abort", stop);
  }
}
