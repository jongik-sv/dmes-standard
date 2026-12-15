"use client";

/**
 * AI 가 만든 작은 화면(A2UI 1.0, DMES 채팅 카탈로그)을 공통 입력 부품으로 그린다.
 * 단추는 값을 AI 에 돌려줄 뿐이다(onAction). 저장은 지금처럼 화면 단추·확인 카드로 한다.
 * 보라 점선 테두리와 「AI 작성」 표시로 시스템 화면과 구분한다. 보낸 뒤(locked)에는 흐리게 하고 바꾸지 못한다.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Button } from "../../form/Button";
import { Checkbox } from "../../form/Checkbox";
import { DatePicker } from "../../form/DatePicker";
import { Input } from "../../form/Input";
import { Radio } from "../../form/Radio";
import { Textarea } from "../../form/Textarea";
import { ChatText } from "../ChatText";
import {
  absolutePath,
  componentErrors,
  compositePath,
  placeholderExample,
  firstFailedCheck,
  getAtPath,
  isA2uiInput,
  resolveAction,
  resolveCompositeAction,
  resolveText,
  resolveValue,
  setAtPath,
  visitSurface,
  type A2uiAction,
  type A2uiComponent,
  type A2uiSurface,
} from "./surface";
import { matchSpoken } from "./spoken";

export interface A2uiSurfaceViewProps {
  surface: A2uiSurface;
  /** 보냈거나 지난 화면 — 흐리게 하고 입력·단추를 막는다. */
  locked?: boolean;
  /** 진행 중 — 단추만 막는다. */
  busy?: boolean;
  /** 잠긴 화면 아래 한 줄(예: 「보냄: HONG01」). */
  lockedNote?: string;
  /** 답 글 — 화면 첫 글이 이것과 같으면 다시 보이지 않는다. */
  answerText?: string;
  onAction?: (action: A2uiAction) => void;
  /** 있으면 화면 끝 단추 줄에 [취소] 를 둔다 — AI 에 보내지 않고 이 화면을 그만둔다(2026-12-15 사용자 요청). */
  onCancel?: () => void;
  /** 코드가 만든 화면(확인 카드 안 내용 등) — 「AI 작성」 테두리·표시 없이 그린다. */
  plain?: boolean;
  /** "ask" 면 확인 카드 모양 — 실선 테두리와 「확인 필요」 표시(코드가 만든 화면이라 「AI 작성」 이 아니다). */
  tone?: "ask";
  /** 말·글 답을 이 화면에 넣는 손잡이 — 채팅창이 마지막 열린 화면에 단다. */
  ref?: Ref<A2uiSurfaceHandle>;
}

/** 채팅창이 쓰는 손잡이. */
export interface A2uiSurfaceHandle {
  /** 말·글을 화면에 맞춰 값을 넣거나 단추를 누른다. 맞는 것이 없으면 false(글은 AI 로 간다). */
  applySpoken: (text: string) => boolean;
}

/** 말로 바꾼 칸·누른 단추를 잠깐 밝히는 시간(ms). */
const FLASH_MS = 1200;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const bindingPath = (v: unknown, scope: string): string | null => (isRecord(v) && typeof v["@path"] === "string" ? absolutePath(v["@path"], scope) : null);

const norm = (t: string) => t.replace(/[\s*.。]/g, "");

export function A2uiSurfaceView({ surface, locked = false, busy = false, lockedNote, answerText, onAction, onCancel, plain = false, tone, ref }: A2uiSurfaceViewProps) {
  const [model, setModel] = useState<unknown>(surface.dataModel);
  /** 건드린 입력 칸(경로) — 검사 글은 건드린 뒤에만 보인다. */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);

  const set = (path: string, value: unknown) => {
    setModel((m: unknown) => setAtPath(m, path, value));
    setTouched((t) => (t.has(path) ? t : new Set(t).add(path)));
  };

  const press = (button: A2uiComponent, scope: string, label: string, m: unknown = model) => {
    if (locked || busy || !onAction) return;
    let failed = false;
    visitSurface(surface, m, (c, sc) => {
      if (isA2uiInput(c) && firstFailedCheck(c, m, sc)) failed = true;
    });
    if (failed || firstFailedCheck(button, m, scope)) {
      setShowAll(true);
      return;
    }
    const action = resolveAction(surface, button, m, scope, label);
    if (action) onAction(action);
  };

  /** 큰 부품의 단추 — 그 부품의 칸만 검사한다. */
  const pressComposite = (c: A2uiComponent, scope: string, m: unknown = model) => {
    if (locked || busy || !onAction) return;
    if (Object.keys(componentErrors(c, m, scope)).length > 0) {
      setShowAll(true);
      return;
    }
    const action = resolveCompositeAction(surface, c, m, scope);
    if (action) onAction(action);
  };

  /** 말로 바꾼 칸(경로)·누른 단추(「btn:id@scope」) — 잠깐 밝힌다. */
  const [flash, setFlash] = useState<ReadonlySet<string>>(new Set());
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      applySpoken: (text: string) => {
        if (locked || !onAction) return false;
        const hit = matchSpoken(surface, model, text);
        if (!hit) return false;
        if (hit.changed.length > 0) {
          setModel(hit.model);
          setTouched((t) => new Set([...t, ...hit.changed]));
        }
        const keys = [...hit.changed];
        if (hit.press) {
          const c = surface.components[hit.press.id];
          keys.push(`btn:${hit.press.id}@${hit.press.scope}`);
          if (c && hit.press.kind === "button") press(c, hit.press.scope, hit.press.label, hit.model);
          else if (c) pressComposite(c, hit.press.scope, hit.model);
        }
        setFlash(new Set(keys));
        if (flashTimer.current) clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(new Set()), FLASH_MS);
        return true;
      },
    }),
    [surface, model, locked, busy, onAction],
  );

  /** 화면 첫 글(root Column 의 첫 Text) — 제목 모양으로 그리고, 답 글과 같으면 숨긴다. */
  const root = surface.components.root;
  const firstId = root?.component === "Column" && Array.isArray(root.children) && typeof root.children[0] === "string" ? root.children[0] : null;
  const first = firstId ? surface.components[firstId] : undefined;
  const titleId = first?.component === "Text" && first.variant !== "caption" ? firstId : null;
  const hiddenId = titleId && answerText && norm(resolveText(first?.text, model)) === norm(answerText) ? titleId : null;

  const cancel = onCancel && !locked ? onCancel : undefined;
  // 뿌리가 단추를 모으는 Column 이면 그 단추 줄에, 아니면 화면 맨 아래 따로 [취소] 를 둔다.
  const rootCollects = root?.component === "Column" && Array.isArray(root.children);
  const ctx: Ctx = { surface, model, locked, busy, touched, showAll, set, press, pressComposite, titleId, hiddenId, flash, cancel };
  return (
    <div
      className={plain ? "cm-a2ui cm-a2ui--plain" : tone === "ask" ? "cm-a2ui cm-a2ui--ask" : "cm-a2ui"}
      data-locked={locked || undefined}
      data-testid="chat-ui"
      aria-label={plain || tone === "ask" ? undefined : "AI 작성 화면"}
    >
      {!plain && <span className="cm-a2ui__tag">{tone === "ask" ? "확인 필요" : "AI 작성"}</span>}
      <Node id="root" scope="" ctx={ctx} />
      {cancel && !rootCollects && (
        <div className="cm-a2ui__actions">
          <CancelButton ctx={ctx} />
        </div>
      )}
      {locked && lockedNote && <div className="cm-a2ui__note">{lockedNote}</div>}
    </div>
  );
}

interface Ctx {
  surface: A2uiSurface;
  model: unknown;
  locked: boolean;
  busy: boolean;
  touched: ReadonlySet<string>;
  showAll: boolean;
  set: (path: string, value: unknown) => void;
  press: (button: A2uiComponent, scope: string, label: string) => void;
  pressComposite: (c: A2uiComponent, scope: string) => void;
  titleId: string | null;
  hiddenId: string | null;
  /** 말로 바꾼 칸·누른 단추 — 잠깐 밝힌다. */
  flash: ReadonlySet<string>;
  /** [취소] — 열린 화면에만 있다. */
  cancel?: () => void;
}

/** 화면을 그만두는 단추 — 값을 검사하지 않고 AI 에 보내지 않는다. */
function CancelButton({ ctx }: { ctx: Ctx }) {
  return (
    <Button size="sm" disabled={ctx.busy} onClick={() => ctx.cancel?.()} data-testid="chat-ui-cancel">
      취소
    </Button>
  );
}

function children(c: A2uiComponent, scope: string, ctx: Ctx): ReactNode[] {
  const ch = c.children;
  if (Array.isArray(ch)) return ch.filter((id): id is string => typeof id === "string").map((id) => <Node key={id} id={id} scope={scope} ctx={ctx} />);
  if (isRecord(ch) && typeof ch.path === "string" && typeof ch.componentId === "string") {
    const abs = absolutePath(ch.path, scope);
    const rows = getAtPath(ctx.model, abs);
    if (!Array.isArray(rows)) return [];
    const base = abs.replace(/\/$/, "");
    return rows.map((_, i) => <Node key={i} id={ch.componentId as string} scope={`${base}/${i}`} ctx={ctx} />);
  }
  return [];
}

/** 부품 하나. 그릴 수 없는 것은 그리지 않는다(검사기가 미리 막는다). */
function Node({ id, scope, ctx }: { id: string; scope: string; ctx: Ctx }): ReactNode {
  const c = ctx.surface.components[id];
  if (!c) return null;
  const text = (v: unknown) => resolveText(v, ctx.model, scope);
  const err = () => {
    const path = bindingPath(c.value, scope);
    if (!ctx.showAll && (!path || !ctx.touched.has(path))) return undefined;
    return firstFailedCheck(c, ctx.model, scope) ?? undefined;
  };
  switch (c.component) {
    case "Text": {
      const t = text(c.text);
      if (c.variant === "caption")
        return (
          <div className="cm-a2ui__caption" data-testid={typeof c.testId === "string" ? c.testId : undefined}>
            {t}
          </div>
        );
      return id === ctx.titleId ? (
        <div className="cm-a2ui__title">
          <ChatText text={t} />
        </div>
      ) : (
        <ChatText text={t} />
      );
    }
    case "Row":
      return <div className={`cm-a2ui__row cm-a2ui__row--${typeof c.justify === "string" ? c.justify : "start"}`}>{children(c, scope, ctx)}</div>;
    case "Column": {
      // 끝에 모인 단추는 오른쪽 한 줄로 모은다.
      const ids = Array.isArray(c.children) ? c.children.filter((x): x is string => typeof x === "string") : null;
      if (!ids) return <div className="cm-a2ui__col">{children(c, scope, ctx)}</div>;
      let cut = ids.length;
      while (cut > 0 && ctx.surface.components[ids[cut - 1]]?.component === "Button") cut -= 1;
      const body = ids.slice(0, cut).filter((x) => x !== ctx.hiddenId);
      const buttons = ids.slice(cut);
      const withCancel = id === "root" && scope === "" && !!ctx.cancel;
      return (
        <div className="cm-a2ui__col">
          {body.map((x) => (
            <Node key={x} id={x} scope={scope} ctx={ctx} />
          ))}
          {(buttons.length > 0 || withCancel) && (
            <div className="cm-a2ui__actions">
              {withCancel && <CancelButton ctx={ctx} />}
              {buttons.map((x) => (
                <Node key={x} id={x} scope={scope} ctx={ctx} />
              ))}
            </div>
          )}
        </div>
      );
    }
    case "List":
      return <div className={c.direction === "horizontal" ? "cm-a2ui__row" : "cm-a2ui__col"}>{children(c, scope, ctx)}</div>;
    case "Card":
      return <div className="cm-a2ui__card">{typeof c.child === "string" && <Node id={c.child} scope={scope} ctx={ctx} />}</div>;
    case "Divider":
      return <hr className="cm-a2ui__divider" />;
    case "Button": {
      const label = typeof c.child === "string" ? text(ctx.surface.components[c.child]?.text) : "";
      return (
        <Button size="sm" variant={c.variant === "primary" ? "primary" : "default"} disabled={ctx.locked || ctx.busy} data-flash={ctx.flash.has(`btn:${c.id}@${scope}`) || undefined} onClick={() => ctx.press(c, scope, label)}>
          {label || c.id}
        </Button>
      );
    }
    case "TextField":
      return <TextField c={c} scope={scope} ctx={ctx} error={err()} />;
    case "DateTimeInput":
      return <DateTimeField c={c} scope={scope} ctx={ctx} error={err()} />;
    case "CheckBox": {
      const path = bindingPath(c.value, scope);
      return (
        <Field error={err()}>
          <Checkbox label={text(c.label)} checked={resolveValue(c.value, ctx.model, scope) === true} disabled={ctx.locked} onChange={(v) => path && ctx.set(path, v)} />
        </Field>
      );
    }
    case "ChoicePicker":
      return <ChoiceField c={c} scope={scope} ctx={ctx} error={err()} />;
    case "Table":
      return <TableView c={c} scope={scope} ctx={ctx} />;
    case "ResultTable":
      return <ResultTableView c={c} scope={scope} ctx={ctx} />;
    case "PickList":
      return <PickListView c={c} scope={scope} ctx={ctx} />;
    case "FormCard":
      return <FormCardView c={c} scope={scope} ctx={ctx} />;
    default:
      return null;
  }
}

function Field({ label, error, flash, children: child }: { label?: string; error?: string; flash?: boolean; children: ReactNode }) {
  return (
    <div className="cm-a2ui__field" data-flash={flash || undefined}>
      {label && <div className="cm-a2ui__label">{label}</div>}
      {child}
      {error && (
        <div className="cm-a2ui__error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

const required = (c: A2uiComponent) => Array.isArray(c["@checks"]) && c["@checks"].some((k) => isRecord(k) && isRecord(k.condition) && k.condition["@call"] === "required");
const labelOf = (c: A2uiComponent, t: string) => (t && required(c) ? `${t} *` : t);

function TextField({ c, scope, ctx, error }: { c: A2uiComponent; scope: string; ctx: Ctx; error?: string }) {
  const path = bindingPath(c.value, scope);
  const value = resolveText(c.value, ctx.model, scope);
  const label = resolveText(c.label, ctx.model, scope);
  const placeholder = c.placeholder === undefined ? undefined : resolveText(c.placeholder, ctx.model, scope);
  const onChange = (v: string) => path && ctx.set(path, c.variant === "number" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : v);
  return (
    <Field label={labelOf(c, label)} error={error} flash={!!path && ctx.flash.has(path)}>
      {c.variant === "longText" ? (
        <Textarea aria-label={label} value={value} placeholder={placeholder} disabled={ctx.locked} rows={3} onChange={onChange} />
      ) : (
        <Input aria-label={label} value={value} placeholder={placeholder} disabled={ctx.locked} type={c.variant === "number" ? "number" : c.variant === "obscured" ? "password" : "text"} onChange={onChange} />
      )}
    </Field>
  );
}

function DateTimeField({ c, scope, ctx, error }: { c: A2uiComponent; scope: string; ctx: Ctx; error?: string }) {
  const path = bindingPath(c.value, scope);
  const value = resolveText(c.value, ctx.model, scope);
  const label = c.label === undefined ? "" : resolveText(c.label, ctx.model, scope);
  const onChange = (v: string) => path && ctx.set(path, v);
  const date = c.enableDate === true;
  const time = c.enableTime === true;
  return (
    <Field label={labelOf(c, label)} error={error} flash={!!path && ctx.flash.has(path)}>
      {date && !time ? (
        <DatePicker aria-label={label || "날짜"} value={value} disabled={ctx.locked} onChange={onChange} />
      ) : (
        <Input aria-label={label || "시각"} value={value} disabled={ctx.locked} type={date ? "datetime-local" : "time"} onChange={onChange} />
      )}
    </Field>
  );
}

function ChoiceField({ c, scope, ctx, error }: { c: A2uiComponent; scope: string; ctx: Ctx; error?: string }) {
  const path = bindingPath(c.value, scope);
  const label = c.label === undefined ? "" : resolveText(c.label, ctx.model, scope);
  const options = (Array.isArray(c.options) ? c.options : []).filter(isRecord).map((o) => ({ value: String(o.value), label: resolveText(o.label, ctx.model, scope) }));
  const raw = resolveValue(c.value, ctx.model, scope);
  const picked = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" && raw ? [raw] : [];
  if (c.variant === "multipleSelection") {
    const toggle = (v: string, on: boolean) => path && ctx.set(path, on ? [...picked.filter((p) => p !== v), v] : picked.filter((p) => p !== v));
    return (
      <Field label={labelOf(c, label)} error={error} flash={!!path && ctx.flash.has(path)}>
        <div className="cm-a2ui__choices" role="group" aria-label={label || undefined}>
          {options.map((o) => (
            <Checkbox key={o.value} label={o.label} checked={picked.includes(o.value)} disabled={ctx.locked} onChange={(on) => toggle(o.value, on)} />
          ))}
        </div>
      </Field>
    );
  }
  return (
    <Field label={labelOf(c, label)} error={error} flash={!!path && ctx.flash.has(path)}>
      <div className="cm-a2ui__choices">
        <Radio aria-label={label || "고르기"} name={`${c.id}${scope}`} value={picked[0] ?? ""} options={options} disabled={ctx.locked} onChange={(v) => path && ctx.set(path, [v])} />
      </div>
    </Field>
  );
}

function TableView({ c, scope, ctx }: { c: A2uiComponent; scope: string; ctx: Ctx }) {
  const columns = useMemo(
    () =>
      (Array.isArray(c.columns) ? c.columns : []).filter(isRecord).map((col) => ({
        key: String(col.key),
        label: String(col.label),
        align: col.align === "end" || col.align === "center" ? col.align : "start",
      })),
    [c.columns],
  );
  const rows = resolveValue(c.rows, ctx.model, scope);
  const list = Array.isArray(rows) ? rows.filter(isRecord) : [];
  const cell = (v: unknown) => (typeof v === "number" ? v.toLocaleString("ko-KR") : resolveText(v, ctx.model, scope));
  const footer = isRecord(c.footer) ? c.footer : null;
  return (
    <div className="cm-a2ui__table">
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={{ textAlign: col.align === "start" ? "left" : col.align === "end" ? "right" : "center" }}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={i}>
              {columns.map((col) => (
                <td key={col.key} style={{ textAlign: col.align === "start" ? "left" : col.align === "end" ? "right" : "center" }}>
                  {cell(r[col.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr>
              {columns.map((col) => (
                <td key={col.key} style={{ textAlign: col.align === "start" ? "left" : col.align === "end" ? "right" : "center" }}>
                  {cell(footer[col.key])}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

const fieldError = (ctx: Ctx, c: A2uiComponent, scope: string, key: string, path: string) =>
  ctx.showAll || ctx.touched.has(path) ? componentErrors(c, ctx.model, scope)[key] : undefined;

function Actions({ c, ctx, scope, fallback }: { c: A2uiComponent; ctx: Ctx; scope: string; fallback: string }) {
  const label = typeof c.actionLabel === "string" && c.actionLabel ? c.actionLabel : fallback;
  return (
    <div className="cm-a2ui__actions">
      <Button size="sm" variant="primary" disabled={ctx.locked || ctx.busy} data-flash={ctx.flash.has(`btn:${c.id}@${scope}`) || undefined} onClick={() => ctx.pressComposite(c, scope)}>
        {label}
      </Button>
    </div>
  );
}

/** 후보 고르기 — 세로 카드, 이름과 부가 정보. */
function PickListView({ c, scope, ctx }: { c: A2uiComponent; scope: string; ctx: Ctx }) {
  const path = compositePath(c);
  const multiple = c.multiple === true;
  const picked = (getAtPath(ctx.model, path) as string[] | undefined) ?? [];
  const options = (Array.isArray(c.options) ? c.options : []).filter(isRecord);
  const toggle = (v: string) => ctx.set(path, multiple ? (picked.includes(v) ? picked.filter((p) => p !== v) : [...picked, v]) : [v]);
  const label = c.label === undefined ? "" : resolveText(c.label, ctx.model, scope);
  const error = ctx.showAll || ctx.touched.has(path) ? componentErrors(c, ctx.model, scope)[""] : undefined;
  return (
    <div className="cm-a2ui__col">
      {label && <div className="cm-a2ui__label">{label}</div>}
      <div className="cm-a2ui__picks" role={multiple ? "group" : "radiogroup"} aria-label={label || "고르기"} data-flash={ctx.flash.has(path) || undefined}>
        {options.map((o) => {
          const v = String(o.value);
          const on = picked.includes(v);
          return (
            <button
              key={v}
              type="button"
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              className="cm-a2ui__pick"
              data-on={on || undefined}
              disabled={ctx.locked}
              onClick={() => toggle(v)}
            >
              <span className="cm-a2ui__pick-mark" aria-hidden />
              <span className="cm-a2ui__pick-text">
                <span className="cm-a2ui__pick-title">{resolveText(o.title, ctx.model, scope)}</span>
                {o.sub !== undefined && <span className="cm-a2ui__pick-sub">{resolveText(o.sub, ctx.model, scope)}</span>}
              </span>
            </button>
          );
        })}
      </div>
      {error && (
        <div className="cm-a2ui__error" role="alert">
          {error}
        </div>
      )}
      <Actions c={c} ctx={ctx} scope={scope} fallback="이것으로" />
    </div>
  );
}

/** 빠진 값 받기 — 제목, 칸 목록, 오른쪽 아래 단추. */
function FormCardView({ c, scope, ctx }: { c: A2uiComponent; scope: string; ctx: Ctx }) {
  const fields = (Array.isArray(c.fields) ? c.fields : []).filter(isRecord);
  // 「예:」 가 있는 빈 칸 — 둘 이상이면 한꺼번에 넣는 단추를 보인다.
  const examples = ctx.locked
    ? []
    : fields.flatMap((f) => {
        const path = compositePath(c, String(f.key));
        const value = getAtPath(ctx.model, path);
        const example = FILLABLE.has(typeof f.type === "string" ? f.type : "text") && (value == null || value === "") ? placeholderExample(f.placeholder) : null;
        return example ? [{ path, value: example }] : [];
      });
  const title = c.title === undefined ? "" : resolveText(c.title, ctx.model, scope);
  return (
    <div className="cm-a2ui__col">
      {title && <div className="cm-a2ui__title">{title}</div>}
      {fields.map((f) => {
        const key = String(f.key);
        const path = compositePath(c, key);
        const value = getAtPath(ctx.model, path);
        const text = value == null ? "" : String(value);
        const label = resolveText(f.label, ctx.model, scope);
        const shown = f.required === true ? `${label} *` : label;
        const error = fieldError(ctx, c, scope, key, path);
        const on = (v: unknown) => ctx.set(path, v);
        const type = typeof f.type === "string" ? f.type : "text";
        const placeholder = typeof f.placeholder === "string" ? f.placeholder : undefined;
        // 빈 칸의 「예: …」 는 한 번 눌러 넣는다 — 추천이 마음에 들면 다시 치지 않게.
        const example = text === "" && !ctx.locked && FILLABLE.has(type) ? placeholderExample(placeholder) : null;
        if (type === "checkbox")
          return (
            <Field key={key} error={error} flash={ctx.flash.has(path)}>
              <Checkbox label={label} checked={value === true} disabled={ctx.locked} onChange={on} />
            </Field>
          );
        const opts = (Array.isArray(f.options) ? f.options : []).map((o) => (isRecord(o) ? { value: String(o.value), label: String(o.label ?? o.value) } : { value: String(o), label: String(o) }));
        return (
          <Field key={key} label={shown} error={error} flash={ctx.flash.has(path)}>
            {type === "longText" ? (
              <Textarea aria-label={label} value={text} placeholder={placeholder} disabled={ctx.locked} rows={3} onChange={on} />
            ) : type === "date" ? (
              <DatePicker aria-label={label} value={text} disabled={ctx.locked} onChange={on} />
            ) : type === "select" ? (
              <div className="cm-a2ui__choices">
                <Radio aria-label={label} name={`${c.id}-${key}`} value={text} options={opts} disabled={ctx.locked} onChange={on} />
              </div>
            ) : (
              <Input aria-label={label} value={text} placeholder={placeholder} disabled={ctx.locked} type={type === "number" ? "number" : type === "time" ? "time" : "text"} onChange={on} />
            )}
            {example && (
              <button type="button" className="cm-a2ui__example" onClick={() => on(example)}>
                「{example}」 넣기
              </button>
            )}
          </Field>
        );
      })}
      {examples.length >= 2 && (
        <button type="button" className="cm-a2ui__example" onClick={() => examples.forEach((e) => ctx.set(e.path, e.value))}>
          예시 모두 넣기
        </button>
      )}
      <Actions c={c} ctx={ctx} scope={scope} fallback="적용" />
    </div>
  );
}

/** 「예:」 넣기 단추를 보이는 칸 종류 — 글로 넣는 칸만. */
const FILLABLE = new Set(["text", "longText", "number", "time"]);

const ROWS_SHOWN = 10;
const isNum = (v: unknown) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && /^-?[\d,]+(\.\d+)?$/.test(v.trim()));
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(String(v).replace(/,/g, "")));
/** 이름이 식별 번호인 열 — format 이 없어도 숫자 꼴로 바꾸지 않는다(모델이 format "text" 를 빠뜨려도 전화 1,001 이 되지 않게). */
const ID_LIKE = /(전화|번호|사번|내선|코드|아이디|우편|^id$|_id$|Id$|phone|tel|code|zip)/i;

/** 결과 표 — 단위는 머리글에, 숫자는 오른쪽·쉼표, sum 열은 합계 줄, 10행 넘으면 접는다. */
function ResultTableView({ c, scope, ctx }: { c: A2uiComponent; scope: string; ctx: Ctx }) {
  const [all, setAll] = useState(false);
  const rows = resolveValue(c.rows, ctx.model, scope);
  const list = Array.isArray(rows) ? rows.filter(isRecord) : [];
  const columns = (Array.isArray(c.columns) ? c.columns : []).filter(isRecord).map((col) => {
    const key = String(col.key);
    // format "text" 열은 숫자 꼴(쉼표·오른쪽 맞춤·합계)로 바꾸지 않는다 — 사번·코드·전화 번호.
    const plain = col.format === "text" || ID_LIKE.test(key) || ID_LIKE.test(String(col.label ?? ""));
    const numeric = !plain && list.length > 0 && list.every((r) => r[key] == null || r[key] === "" || isNum(r[key]));
    return {
      key,
      label: `${String(col.label)}${typeof col.unit === "string" && col.unit ? `(${col.unit})` : ""}`,
      align: col.align === "start" || col.align === "center" || col.align === "end" ? col.align : numeric ? "end" : "start",
      sum: col.sum === true && numeric,
      decimals: typeof col.decimals === "number" && col.decimals >= 0 && col.decimals <= 6 ? col.decimals : undefined,
      plain,
    };
  });
  const fmt = (v: unknown, decimals?: number, plain = false) =>
    !plain && isNum(v) ? toNum(v).toLocaleString("ko-KR", decimals === undefined ? undefined : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : resolveText(v, ctx.model, scope);
  const align = (a: string) => ({ textAlign: (a === "end" ? "right" : a === "center" ? "center" : "left") as "left" | "right" | "center" });
  const hasSum = columns.some((col) => col.sum);
  const shown = all ? list : list.slice(0, ROWS_SHOWN);
  const title = c.title === undefined ? "" : resolveText(c.title, ctx.model, scope);
  const note = c.note === undefined ? "" : resolveText(c.note, ctx.model, scope);
  return (
    <div className="cm-a2ui__col">
      {title && <div className="cm-a2ui__title">{title}</div>}
      <div className="cm-a2ui__table">
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={align(col.align)}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {columns.map((col) => (
                  <td key={col.key} style={align(col.align)}>
                    {fmt(r[col.key], col.decimals, col.plain)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {hasSum && (
            <tfoot>
              <tr>
                {columns.map((col, i) => (
                  <td key={col.key} style={align(col.align)}>
                    {col.sum ? fmt(list.reduce((n, r) => n + (isNum(r[col.key]) ? toNum(r[col.key]) : 0), 0), col.decimals) : i === 0 ? "합계" : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {list.length > ROWS_SHOWN && (
        <button type="button" className="cm-a2ui__more" onClick={() => setAll((v) => !v)}>
          {all ? "접기" : `모두 보기 (${list.length}건)`}
        </button>
      )}
      {note && <div className="cm-a2ui__caption">{note}</div>}
    </div>
  );
}
