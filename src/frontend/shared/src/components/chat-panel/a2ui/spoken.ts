/**
 * 말·글로 한 답을 열린 작은 화면(A2UI)에 맞춘다 — 단추 누르기, 고르기, 값 넣기.
 * 순수 함수다. 화면(A2uiSurfaceView)이 결과의 새 데이터 모델을 받아 넣고, press 가 있으면 그 단추를 누른다.
 * 맞는 것이 없으면 null — 채팅창은 글을 AI 에 보낸다.
 */
import {
  absolutePath,
  componentErrors,
  compositePath,
  firstFailedCheck,
  getAtPath,
  isA2uiInput,
  resolveText,
  setAtPath,
  visitSurface,
  type A2uiComponent,
  type A2uiSurface,
} from "./surface";

/** 누를 단추 — 보통 단추(Button) 또는 큰 부품(PickList·FormCard)의 단추. */
export type SpokenPress = { kind: "button"; id: string; scope: string; label: string } | { kind: "composite"; id: string; scope: string };

export interface SpokenMatch {
  /** 값을 넣은 뒤의 데이터 모델(바뀐 것이 없으면 받은 그대로). */
  model: unknown;
  /** 값을 바꾼 경로 — 잠깐 강조한다. */
  changed: string[];
  /** 이어서 누를 단추. 없으면 값만 넣는다. */
  press?: SpokenPress;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const bindingPath = (v: unknown, scope: string): string | null => (isRecord(v) && typeof v["@path"] === "string" ? absolutePath(v["@path"], scope) : null);

/** 비교용 — 소문자, 빈칸·문장 부호·별표를 뺀다. */
export const squash = (t: string) => t.toLowerCase().replace(/[\s.,!?~·:;"'`「」『』()[\]{}*<>/\\|+=_-]/g, "");

/** 끝의 말투·조사(「고장이요」「두 번째로 해줘」「이걸로 할게요」)를 뗀다. */
const TAIL = /(으로해주세요|로해주세요|으로해줘|로해줘|해주세요|해줘|해주라|할게요|할게|해요|하자|해|골라줘|골라|선택해줘|선택|눌러줘|눌러|부탁해|입니다|이에요|예요|이요|요|거|것|으로|로|을|를)$/;
export function core(t: string): string {
  let s = squash(t);
  for (let i = 0; i < 4; i++) {
    const next = s.replace(TAIL, "");
    if (next === s || next === "") break;
    s = next;
  }
  return s;
}

/** 확인 카드 답 — 「계속」 쪽이면 yes, 「아니요」 쪽이면 no, 아니면 null. */
const YES = new Set(["계속", "계속해", "네", "넵", "예", "응", "그래", "진행", "진행해", "확인", "좋아", "좋아요", "ok", "okay", "yes", "오케이"]);
const NO = new Set(["아니요", "아니오", "아니", "아뇨", "취소", "그만", "멈춰", "하지마", "안해", "no"]);
export function confirmAnswer(text: string): "yes" | "no" | null {
  // 「네?」 는 되묻는 말이다 — 답으로 보지 않는다.
  if (/[?？]/.test(text)) return null;
  const s = squash(text);
  const c = core(text);
  if (NO.has(s) || NO.has(c)) return "no";
  if (YES.has(s) || YES.has(c)) return "yes";
  // 「네 계속해」「아니 취소」 — 낱말이 모두 한쪽이면 그쪽.
  const words = text.split(/[\s,.!]+/).map(core).filter(Boolean);
  if (words.length > 1 && words.every((w) => NO.has(w))) return "no";
  if (words.length > 1 && words.every((w) => YES.has(w))) return "yes";
  return null;
}

/** 묻는 말 — 작은 화면 값이 아니라 AI 에 보낼 질문이다. */
/** 아니라는 말(「고장 말고」「지우기 하지마」) — 맞추면 거꾸로 누르므로 AI 에 보낸다. */
const isNegation = (t: string) => /(말고|말구|아니|하지\s*마|빼고|안\s*해|안\s*할|싫어)/.test(t);
const isQuestion = (t: string) => /[?？]\s*$/.test(t) || /(뭐야|뭔가요|뭐예요|무엇|왜|어떻게|알려\s*줘|알려\s*주세요|설명)/.test(t);

/** 보내기 말 — 값을 넣고 바로 단추까지 누르라는 뜻. 저장은 없다(작은 화면 단추는 값을 AI 에 돌려줄 뿐이다). */
const SUBMIT_RE = /(보내기|보내줘|보내|등록해줘|등록|확인|완료|적용|이것으로|이걸로|그걸로)\s*[.!]?\s*$/;
const hasSubmitWord = (t: string) => SUBMIT_RE.test(t.trim());
const withoutSubmitWord = (t: string) => t.trim().replace(SUBMIT_RE, "").trim();

const ORDINAL_WORDS: Record<string, number> = { 첫: 0, 한: 0, 하나: 0, 일: 0, 두: 1, 둘: 1, 이: 1, 세: 2, 셋: 2, 삼: 2, 네: 3, 넷: 3, 사: 3, 다섯: 4, 오: 4, 여섯: 5, 육: 5, 일곱: 6, 칠: 6, 여덟: 7, 팔: 7, 아홉: 8, 구: 8, 열: 9, 십: 9 };
/** 「첫 번째」「두번째」「2번」「3번째 거」「마지막」 → 0부터 센 자리(마지막은 -1). 아니면 null. */
export function ordinalOf(text: string): number | null {
  const s = core(text).replace(/(사람|분|항목|줄|행|칸|것|거)$/, "");
  if (/^(마지막|맨끝|끝에것|끝)(번째|번)?$/.test(s)) return -1;
  const d = /^(\d{1,2})(번째|번|째)$/.exec(s);
  if (d) return Number(d[1]) - 1;
  const w = /^(첫|한|하나|일|두|둘|이|세|셋|삼|네|넷|사|다섯|오|여섯|육|일곱|칠|여덟|팔|아홉|구|열|십)(번째|번|째)$/.exec(s);
  if (w && (w[2] !== "번" || /^[일이삼사오육칠팔구십]$/.test(w[1]))) return ORDINAL_WORDS[w[1]];
  return null;
}

const KOR_DIGIT: Record<string, number> = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
/** 글의 첫 숫자 — 「1,200」「5개」「삼십오」「열」. 없으면 null. */
export function numberOf(text: string): number | null {
  const m = /-?\d[\d,]*(\.\d+)?/.exec(text);
  if (m) {
    const n = Number(m[0].replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  const s = squash(text).replace(/(개|명|건|kg|톤|번|장|대|원)$/i, "");
  if (s in KOR_DIGIT) return KOR_DIGIT[s];
  const k = /^([일이삼사오육칠팔구]?천)?([일이삼사오육칠팔구]?백)?([일이삼사오육칠팔구]?십)?([일이삼사오육칠팔구])?$/.exec(s);
  if (!k || !s) return null;
  const part = (p: string | undefined, unit: number) => (p ? (p.length > 1 ? KOR_DIGIT[p[0]] : 1) * unit : 0);
  return part(k[1], 1000) + part(k[2], 100) + part(k[3], 10) + (k[4] ? KOR_DIGIT[k[4]] : 0);
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 날짜 말 — 「오늘」「내일」「어제」「모레」「12월 9일」「9일」「2026-12-09」 → YYYY-MM-DD. 아니면 null. */
export function dateOf(text: string, today: Date = new Date()): string | null {
  const s = squash(text);
  const rel: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 어제: -1, 그제: -2, 그저께: -2 };
  for (const [w, add] of Object.entries(rel)) {
    if (s.startsWith(w)) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + add);
      return iso(d);
    }
  }
  const full = /(\d{4})[-./년]\s*(\d{1,2})[-./월]\s*(\d{1,2})/.exec(text);
  if (full) return `${full[1]}-${pad(Number(full[2]))}-${pad(Number(full[3]))}`;
  const md = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(text);
  if (md) return `${today.getFullYear()}-${pad(Number(md[1]))}-${pad(Number(md[2]))}`;
  const dOnly = /^(\d{1,2})일$/.exec(s);
  if (dOnly) return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(Number(dOnly[1]))}`;
  return null;
}

/** 시각 말 — 「15:30」「3시 반」「오후 2시 10분」 → HH:MM. 아니면 null. */
export function timeOf(text: string): string | null {
  const m = /(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*(?::|시)\s*(반|\d{1,2})?\s*분?/.exec(text);
  if (!m) return null;
  let h = Number(m[2]);
  const min = m[3] === "반" ? 30 : m[3] ? Number(m[3]) : 0;
  if ((m[1] === "오후" || m[1] === "저녁" || m[1] === "밤") && h < 12) h += 12;
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

// ── 화면에서 고를 것·넣을 칸·단추 모으기 ─────────────────────

interface Option {
  value: string;
  label: string;
}
/** 고르는 자리 — ChoicePicker, PickList, FormCard 의 select 칸. */
interface Group {
  path: string;
  multiple: boolean;
  options: Option[];
  /** 값 꼴 — choice 는 배열, pick 은 배열, select 는 글 하나. */
  shape: "array" | "single";
  owner?: { id: string; scope: string; component: "PickList" | "FormCard" };
}
/** 넣는 칸 — TextField·DateTimeInput·CheckBox, FormCard 의 칸(select 밖). */
interface Slot {
  label: string;
  path: string;
  type: "text" | "longText" | "number" | "date" | "time" | "datetime" | "checkbox" | "select";
  required: boolean;
  options?: Option[];
  owner?: { id: string; scope: string; component: "FormCard" };
}
interface Btn {
  press: SpokenPress;
  label: string;
}

function collect(s: A2uiSurface, model: unknown) {
  const groups: Group[] = [];
  const slots: Slot[] = [];
  const buttons: Btn[] = [];
  const composites: { c: A2uiComponent; scope: string }[] = [];
  const inputs: { c: A2uiComponent; scope: string }[] = [];
  visitSurface(s, model, (c, scope) => {
    const text = (v: unknown) => resolveText(v, model, scope);
    switch (c.component) {
      case "Button": {
        const child = typeof c.child === "string" ? s.components[c.child] : undefined;
        const label = child ? text(child.text) : "";
        buttons.push({ press: { kind: "button", id: c.id, scope, label }, label });
        return;
      }
      case "ChoicePicker": {
        const path = bindingPath(c.value, scope);
        if (!path) return;
        inputs.push({ c, scope });
        const options = (Array.isArray(c.options) ? c.options : []).filter(isRecord).map((o) => ({ value: String(o.value), label: text(o.label) }));
        groups.push({ path, multiple: c.variant === "multipleSelection", options, shape: "array" });
        return;
      }
      case "TextField":
      case "DateTimeInput":
      case "CheckBox": {
        const path = bindingPath(c.value, scope);
        if (!path) return;
        inputs.push({ c, scope });
        const type =
          c.component === "CheckBox" ? "checkbox" : c.component === "DateTimeInput" ? (c.enableTime !== true ? "date" : c.enableDate === true ? "datetime" : "time") : c.variant === "number" ? "number" : c.variant === "longText" ? "longText" : "text";
        const required = Array.isArray(c["@checks"]) && c["@checks"].some((k) => isRecord(k) && isRecord(k.condition) && k.condition["@call"] === "required");
        slots.push({ label: c.label === undefined ? "" : text(c.label), path, type, required });
        return;
      }
      case "PickList": {
        composites.push({ c, scope });
        const options = (Array.isArray(c.options) ? c.options : []).filter(isRecord).map((o) => ({ value: String(o.value), label: text(o.title) }));
        const owner = { id: c.id, scope, component: "PickList" as const };
        groups.push({ path: compositePath(c), multiple: c.multiple === true, options, shape: "array", owner });
        buttons.push({ press: { kind: "composite", id: c.id, scope }, label: typeof c.actionLabel === "string" && c.actionLabel ? c.actionLabel : "이것으로" });
        return;
      }
      case "FormCard": {
        composites.push({ c, scope });
        const owner = { id: c.id, scope, component: "FormCard" as const };
        for (const f of (Array.isArray(c.fields) ? c.fields : []).filter(isRecord)) {
          const path = compositePath(c, String(f.key));
          const type = (typeof f.type === "string" ? f.type : "text") as Slot["type"];
          const options = (Array.isArray(f.options) ? f.options : []).map((o) => (isRecord(o) ? { value: String(o.value), label: String(o.label ?? o.value) } : { value: String(o), label: String(o) }));
          slots.push({ label: text(f.label), path, type, required: f.required === true, options: type === "select" ? options : undefined, owner });
          if (type === "select") groups.push({ path, multiple: false, options, shape: "single", owner });
        }
        buttons.push({ press: { kind: "composite", id: c.id, scope }, label: typeof c.actionLabel === "string" && c.actionLabel ? c.actionLabel : "적용" });
        return;
      }
      default:
        return;
    }
  });
  return { groups, slots, buttons, composites, inputs };
}

const isEmptyValue = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** 모든 입력 칸·큰 부품이 검사를 통과하는가. */
function allValid(s: A2uiSurface, model: unknown): boolean {
  let ok = true;
  visitSurface(s, model, (c, scope) => {
    if (isA2uiInput(c) && firstFailedCheck(c, model, scope)) ok = false;
  });
  return ok;
}

/** 옵션 하나 고르기 — 글 그대로, 자리(첫 번째…), 하나만 겹치는 글 순서로 찾는다. */
function pickOption(options: Option[], text: string): Option | null {
  const t = core(text);
  if (!t) return null;
  const exact = options.filter((o) => core(o.label) === t || squash(o.value) === t);
  if (exact.length === 1) return exact[0];
  const n = ordinalOf(text);
  if (n !== null) return options[n < 0 ? options.length - 1 : n] ?? null;
  const contains = options.filter((o) => {
    const l = core(o.label);
    return l.length >= 2 && (t.includes(l) || (t.length >= 2 && l.includes(t)));
  });
  return contains.length === 1 ? contains[0] : null;
}

function setGroup(model: unknown, g: Group, value: string): unknown {
  if (g.shape === "single") return setAtPath(model, g.path, value);
  const cur = getAtPath(model, g.path);
  const list = Array.isArray(cur) ? cur.map(String) : [];
  return setAtPath(model, g.path, g.multiple ? [...list.filter((v) => v !== value), value] : [value]);
}

/** 칸 값 꼴로 바꾼다. 못 바꾸면 undefined. */
function slotValue(slot: Slot, raw: string, today?: Date): unknown {
  const text = raw.trim();
  if (!text) return undefined;
  switch (slot.type) {
    case "number":
      return numberOf(text) ?? undefined;
    case "date":
      return dateOf(text, today) ?? undefined;
    case "time":
      return timeOf(text) ?? undefined;
    case "datetime": {
      const d = dateOf(text, today);
      return d ? `${d}T${timeOf(text.replace(/^.*?(?:일|오늘|내일|모레|어제|\d{4}-\d{2}-\d{2})/, "")) ?? "00:00"}` : undefined;
    }
    case "checkbox": {
      const a = confirmAnswer(text);
      if (a) return a === "yes";
      if (/(체크|켜|켜줘|사용)/.test(text)) return true;
      if (/(해제|꺼|꺼줘|안\s*함|미사용)/.test(text)) return false;
      return undefined;
    }
    case "select": {
      const o = pickOption(slot.options ?? [], text);
      return o ? o.value : undefined;
    }
    default:
      // 끝의 말투만 뗀다(「고장이요」→「고장」). 값의 일부일 수 있는 조사(로·고·요)는 둔다.
      return text.replace(/\s*(입니다|이에요|예요|이요)\s*[.]?$/, "").replace(/[,.]$/, "").trim() || undefined;
  }
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 칸 이름을 글에서 찾는 식 — 글자 사이 빈칸을 허용한다. */
const labelRe = (label: string) => new RegExp(squash(label.replace(/\(.*?\)|\[.*?\]/g, "")).split("").map(esc).join("\\s*"), "gi");
/** 칸 이름 바로 뒤의 조사·기호(빈칸 없이 붙은 것만 — 「이름 이순신」 의 「이」 는 값이다). */
const PARTICLE = /^(?:은|는|이|가|을|를|:|=)?\s*[:=]?\s*/;

/** 「수량 5 사유 고장」 꼴 — 칸 이름 뒤의 글을 그 칸 값으로 본다. 찾은 칸만 준다. */
function labelValues(slots: Slot[], text: string): { slot: Slot; raw: string }[] {
  const hits: { slot: Slot; start: number; end: number }[] = [];
  for (const slot of slots) {
    if (squash(slot.label.replace(/\(.*?\)|\[.*?\]/g, "")).length < 1) continue;
    const re = labelRe(slot.label);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      hits.push({ slot, start: m.index, end: m.index + m[0].length });
      if (m[0].length === 0) break;
    }
  }
  // 긴 이름을 먼저 — 「수량」 과 「요청 수량」 이 겹치면 긴 쪽.
  hits.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept: typeof hits = [];
  for (const h of hits) if (!kept.some((k) => h.start < k.end && h.end > k.start)) kept.push(h);
  kept.sort((a, b) => a.start - b.start);
  const out: { slot: Slot; raw: string }[] = [];
  kept.forEach((h, i) => {
    const raw = text.slice(h.end, i + 1 < kept.length ? kept[i + 1].start : text.length).replace(PARTICLE, "").replace(/[,，]\s*$/, "").trim();
    if (raw && !out.some((o) => o.slot.path === h.slot.path)) out.push({ slot: h.slot, raw });
  });
  return out;
}

/**
 * 말·글을 작은 화면에 맞춘다. 맞으면 새 모델·바뀐 경로·누를 단추를, 아니면 null 을 준다.
 * 1) 단추 글 → 누름  2) 고르기(글·자리) → 고르고, 단추가 하나뿐이고 검사를 통과하면 누름
 * 3) 「칸 이름 값」 → 넣음, 빈 칸이 하나뿐이면 글 전체를 그 칸에 → 보내기 말이 있거나 칸이 하나뿐이면 누름
 */
export function matchSpoken(surface: A2uiSurface, model: unknown, text: string, today?: Date): SpokenMatch | null {
  const raw = text.trim();
  if (!raw || isQuestion(raw)) return null;
  const { groups, slots, buttons, composites } = collect(surface, model);
  const t = core(raw);
  const submit = hasSubmitWord(raw);
  const body = withoutSubmitWord(raw);

  // 누를 단추가 하나뿐일 때의 그 단추(큰 부품은 자기 단추).
  const soleButton = (owner?: { id: string; scope: string }): SpokenPress | undefined => {
    if (owner) return { kind: "composite", id: owner.id, scope: owner.scope };
    return buttons.length === 1 ? buttons[0].press : undefined;
  };
  const ownerReady = (m: unknown, owner?: { id: string; scope: string }) => {
    if (!owner) return allValid(surface, m);
    const c = composites.find((x) => x.c.id === owner.id && x.scope === owner.scope);
    return c ? Object.keys(componentErrors(c.c, m, c.scope)).length === 0 : false;
  };

  // 1) 단추 글
  const byLabel = buttons.filter((b) => b.label && core(b.label) === t);
  const btnHit = byLabel.length === 1 ? byLabel[0] : null;
  if (btnHit && !groups.some((g) => g.options.some((o) => core(o.label) === t))) return { model, changed: [], press: btnHit.press };
  // 단추 글 그대로(「아니요」 단추)가 아니면서 아니라는 말이면 AI 로.
  if (isNegation(raw)) return null;

  // 2) 고르기 — 고르는 자리가 하나면 자리(첫 번째…)도 받는다.
  const target = body || raw;
  const candidates: { g: Group; o: Option }[] = [];
  for (const g of groups) {
    const exact = g.options.filter((o) => core(o.label) === core(target) || squash(o.value) === core(target));
    if (exact.length === 1) candidates.push({ g, o: exact[0] });
  }
  const labelled = labelValues(slots, target).length > 0;
  if (candidates.length === 0 && groups.length === 1 && !labelled) {
    const o = pickOption(groups[0].options, target);
    if (o) candidates.push({ g: groups[0], o });
  }
  if (candidates.length === 0 && groups.length > 1 && !labelled) {
    const hits = groups.flatMap((g) => {
      const o = pickOption(g.options, target);
      return o && ordinalOf(target) === null ? [{ g, o }] : [];
    });
    if (hits.length === 1) candidates.push(hits[0]);
  }
  if (candidates.length === 1) {
    const { g, o } = candidates[0];
    const next = setGroup(model, g, o.value);
    const owner = g.owner;
    const others = owner?.component === "FormCard" ? slots.filter((s) => s.owner?.id === owner.id && s.path !== g.path) : [];
    // 고르는 것 하나로 끝나는 화면 — 고르면 바로 보낸다(「고장」 한마디로 사유 답).
    const lone = owner?.component === "PickList" ? !g.multiple : owner?.component === "FormCard" ? others.length === 0 : !g.multiple;
    const press = (submit || lone) && ownerReady(next, owner) ? soleButton(owner) : undefined;
    return { model: next, changed: [g.path], press };
  }

  // 3) 칸에 값 넣기
  const fill = slots.filter((s) => s.type !== "select" || s.options?.length);
  const pairs = labelValues(fill, body || raw);
  let next = model;
  const changed: string[] = [];
  for (const { slot, raw: v } of pairs) {
    const value = slotValue(slot, v, today);
    if (value === undefined) continue;
    next = setAtPath(next, slot.path, value);
    changed.push(slot.path);
  }
  if (changed.length === 0 && pairs.length === 0) {
    // 이름 없이 값만 말했다 — 칸이 하나뿐이거나, 빈 필수 칸이 하나뿐이면 그 칸에.
    const empty = fill.filter((s) => s.type !== "checkbox" && isEmptyValue(getAtPath(model, s.path)));
    const emptyRequired = empty.filter((s) => s.required);
    const only = fill.length === 1 ? fill[0] : emptyRequired.length === 1 ? emptyRequired[0] : null;
    if (only) {
      const value = slotValue(only, body || raw, today);
      if (value !== undefined) {
        next = setAtPath(next, only.path, value);
        changed.push(only.path);
      }
    }
  }
  if (changed.length > 0) {
    const owners = [...new Set(changed.map((p) => slots.find((s) => s.path === p)?.owner?.id ?? ""))];
    const ownerId = owners.length === 1 ? owners[0] : null;
    const owner = ownerId ? slots.find((s) => s.owner?.id === ownerId)?.owner : undefined;
    const fieldCount = owner ? slots.filter((s) => s.owner?.id === owner.id).length : slots.filter((s) => !s.owner).length;
    const press = (submit || fieldCount === 1) && (ownerId !== null) && ownerReady(next, owner) ? soleButton(owner) : undefined;
    return { model: next, changed, press };
  }

  // 보내기 말만 — 단추가 하나뿐이면 누른다.
  if (submit && !body) {
    const only = buttons.length === 1 ? buttons[0] : null;
    if (only) return { model, changed: [], press: only.press };
  }
  // 단추 글을 품은 말(「확인 누를게」).
  const contains = buttons.filter((b) => core(b.label).length >= 2 && t.includes(core(b.label)) && t.length <= core(b.label).length + 6);
  if (contains.length === 1) return { model, changed: [], press: contains[0].press };
  return null;
}
