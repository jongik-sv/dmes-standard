/** 기기 화면의 부품(dmes-mockup/v1). PC 부품을 쓰지 않는다. */
import { createContext, useContext, type KeyboardEvent, type ReactNode } from "react";
import {
  IconBackspace, IconCalendar, IconCheck, IconChevronDown, IconChevronRight, IconClock,
} from "@tabler/icons-react";
import { bindingPath, isObj, resolve, resolveText, setAtPath, str, type Component, type Obj, type Page } from "./device";
import { DvIcon } from "./deviceIcons";

export type Picker =
  | { kind: "date"; label: string; path: string; date: boolean; time: boolean }
  | { kind: "choice"; label: string; path: string; options: { value: string; label: string }[] };

export type Ctx = {
  page: Page;
  data: Obj;
  filled: ReadonlySet<string>;
  errors: ReadonlySet<string>;
  set: (path: string | null, value: unknown) => void;
  fill: (key: string, on: boolean) => void;
  /** from: 방금 set 한 값이 들어 있는 데이터(Tiles). */
  act: (action: unknown, base: string, primary?: boolean, from?: Obj) => void;
  open: (picker: Picker) => void;
  /** 숫자판: 처음 누른 숫자는 기본값을 지우고 새로 쓴다. */
  typed: Set<string>;
};
export const DeviceContext = createContext<Ctx | null>(null);
const useDevice = () => useContext(DeviceContext)!;

export const fieldKey = (page: string, c: Component, base: string) => `${page}|${c.id}|${base}`;
const INPUTS = ["TextField", "DateTimeInput", "ChoicePicker", "Tiles", "KeyPad", "Photo"];

const childIds = (c: Component, data: Obj, base: string): [string, string][] => {
  if (c.component === "Card") return [[str(c.child), base]];
  const children = c.children;
  if (Array.isArray(children)) return children.map((id) => [str(id), base]);
  if (isObj(children)) {
    const path = bindingPath({ "@path": str(children.path) }, base)!;
    const rows = resolve({ "@path": path }, data, "");
    return Array.isArray(rows) ? rows.slice(0, 50).map((_, i) => [str(children.componentId), `${path}/${i}`]) : [];
  }
  return [];
};

/** 이 페이지에 그려지는 필수 칸 가운데 비어 있는 것. */
export function missingFields(page: Page, data: Obj, filled: ReadonlySet<string>): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string, base: string, depth: number) => {
    const c = page.components[id];
    const key = `${id}|${base}`;
    if (!c || depth > 12 || seen.has(key)) return;
    seen.add(key);
    if (c.required === true && INPUTS.includes(c.component)) {
      const value = resolve(c.value, data, base);
      const empty =
        c.component === "Photo"
          ? !filled.has(fieldKey(page.id, c, base))
          : value === undefined || value === null || value === "" || (c.component === "KeyPad" && resolveText(c.unit, data, base) !== "" && Number(value) === 0);
      if (empty) missing.push(fieldKey(page.id, c, base));
    }
    for (const [child, childBase] of childIds(c, data, base)) walk(child, childBase, depth + 1);
  };
  for (const id of ["root", ...page.footer]) walk(id, "", 0);
  return missing;
}

const options = (v: unknown) =>
  (Array.isArray(v) ? v : []).flatMap((o) =>
    isObj(o)
      ? [{ value: str(o.value), label: str(o.label) || str(o.value), sub: str(o.sub), icon: str(o.icon) }]
      : typeof o === "string" ? [{ value: o, label: o, sub: "", icon: "" }] : [],
  );

const tone = (v: unknown) =>
  ["info", "success", "warning", "danger", "muted"].includes(str(v)) ? `dv-tone--${str(v)}` : "dv-tone--info";

const eventName = (action: unknown) =>
  isObj(action) && isObj(action.event) ? str(action.event.name) : "";

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
export function showDate(value: string): string {
  return value.replace(/(\d{4})-(\d{2})-(\d{2})/, (all, y, m, d) => {
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return Number.isNaN(date.getTime()) ? all : `${Number(m)}월 ${Number(d)}일 (${WEEK[date.getDay()]})`;
  });
}

function Field({ c, base, label, children }: { c: Component; base: string; label: string; children: ReactNode }) {
  const { page, errors } = useDevice();
  const error = errors.has(fieldKey(page.id, c, base));
  return (
    <div className={`dv-field${error ? " dv-field--error" : ""}`}>
      {label && (
        <div className="dv-label">
          {label}
          {c.required === true && <span className="dv-required">필수</span>}
        </div>
      )}
      {children}
      {error && (
        <div className="dv-error" role="alert">
          {c.component === "Photo" ? "눌러서 채워 주세요" : c.component === "Tiles" || c.component === "ChoicePicker" ? "하나를 골라 주세요" : "입력해 주세요"}
        </div>
      )}
    </div>
  );
}

function KeyPad({ c, base }: { c: Component; base: string }) {
  const { data, set, typed, page } = useDevice();
  const path = bindingPath(c.value, base);
  const value = resolveText(c.value, data, base);
  const key = fieldKey(page.id, c, base);
  // 단위가 있으면 수량(숫자·쉼표), 없으면 번호(차량 번호 뒷자리처럼 앞의 0 을 남기는 글자).
  const unit = resolveText(c.unit, data, base);
  const put = (next: string) => {
    typed.add(key);
    set(path, next === "" || !unit ? next : Number(next));
  };
  const digit = (d: string) => {
    const current = typed.has(key) && !(unit && value === "0") ? value : "";
    if (current.length < (unit ? 7 : 12)) put(current + d);
  };
  const erase = () => put(value.slice(0, -1));
  const onKeyDown = (e: KeyboardEvent) => {
    if (/^\d$/.test(e.key)) digit(e.key);
    else if (e.key === "Backspace") erase();
    else return;
    e.preventDefault();
  };
  return (
    <Field c={c} base={base} label={resolveText(c.label, data, base)}>
      <div className="dv-pad" onKeyDown={onKeyDown}>
        <output className="dv-pad__value">
          <span>{!unit ? value || "-" : Number(value || 0).toLocaleString("ko-KR")}</span>
          <small>{unit}</small>
        </output>
        <div className="dv-pad__keys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button type="button" key={d} onClick={() => digit(d)}>{d}</button>
          ))}
          <button type="button" className="dv-pad__sub" onClick={() => put("")}>지움</button>
          <button type="button" onClick={() => digit("0")}>0</button>
          <button type="button" className="dv-pad__sub" aria-label="한 글자 지우기" onClick={erase}>
            <IconBackspace size="1.3em" stroke={1.8} />
          </button>
        </div>
      </div>
    </Field>
  );
}

function Photo({ c, base }: { c: Component; base: string }) {
  const { page, data, filled, fill } = useDevice();
  const key = fieldKey(page.id, c, base);
  const done = filled.has(key);
  const kind = ["photo", "qr", "sign", "map"].includes(str(c.kind)) ? str(c.kind) : "photo";
  const hint = { photo: "눌러서 사진 찍기", qr: "눌러서 QR 스캔", sign: "여기에 서명", map: "눌러서 지도 보기" }[kind];
  const result = { photo: "사진 1장 첨부", qr: "QR 인식 완료", sign: "서명 완료", map: "현재 위치 확인" }[kind];
  return (
    <Field c={c} base={base} label={resolveText(c.label, data, base)}>
      <button type="button" className={`dv-photo dv-photo--${kind}${done ? " dv-photo--done" : ""}`} onClick={() => fill(key, !done)} aria-pressed={done}>
        {!done ? (
          <>
            {kind === "qr" && <span className="dv-photo__frame" />}
            <DvIcon name={{ photo: "camera", qr: "qrcode", sign: "edit", map: "map" }[kind]!} size={40} />
            <span>{hint}</span>
          </>
        ) : (
          <>
            {kind === "qr" && <DvIcon name="qrcode" size={64} />}
            {kind === "sign" && (
              <svg viewBox="0 0 200 70" className="dv-photo__art" aria-hidden="true">
                <path d="M14 50 C30 10 46 14 40 40 S52 62 70 36 86 22 90 42 104 54 118 30 132 20 134 40 160 48 186 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            )}
            {kind === "photo" && (
              <svg viewBox="0 0 320 180" className="dv-photo__art dv-photo__art--cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <rect width="320" height="180" fill="#b9c8da" /><circle cx="250" cy="45" r="22" fill="#f3e7b5" />
                <path d="M0 180 L90 80 L150 140 L210 95 L320 180 Z" fill="#5d7590" />
              </svg>
            )}
            {kind === "map" && (
              <svg viewBox="0 0 320 180" className="dv-photo__art dv-photo__art--cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <rect width="320" height="180" fill="#e7ece4" />
                <path d="M-10 130 L330 60 M70 -10 L120 190 M230 -10 L200 190" stroke="#fff" strokeWidth="16" fill="none" />
                <circle cx="160" cy="92" r="20" fill="rgba(11,98,214,.2)" /><circle cx="160" cy="92" r="8" fill="#0b62d6" stroke="#fff" strokeWidth="3" />
              </svg>
            )}
            <span className="dv-photo__result"><IconCheck size={18} stroke={3} />{result}</span>
          </>
        )}
      </button>
    </Field>
  );
}

function Node({ id, base, trail }: { id: string; base: string; trail: string }) {
  const { page, data, set, act, open } = useDevice();
  const c = page.components[id];
  // 순환 children 은 창을 멈추게 한다. 지나온 id 는 다시 그리지 않는다.
  if (!c || trail.includes(`>${id}>`) || trail.split(">").length > 14) return null;
  const t = (v: unknown) => resolveText(v, data, base);
  const next = `${trail}${id}>`;
  const children = () =>
    childIds(c, data, base).map(([child, childBase]) => (
      <Node key={`${child}|${childBase}`} id={child} base={childBase} trail={next} />
    ));

  switch (c.component) {
    case "Column":
      return <div className="dv-column">{children()}</div>;
    case "Row":
      return <div className="dv-row">{children()}</div>;
    case "List": {
      const rows = children();
      const template = isObj(c.children) ? page.components[str(c.children.componentId)] : undefined;
      if (!rows.length) return <div className="dv-empty">표시할 내용이 없습니다</div>;
      return <div className={template?.component === "ListItem" ? "dv-group" : "dv-column"}>{rows}</div>;
    }
    case "Card":
      return eventName(c.action) ? (
        <button type="button" className="dv-card dv-card--press" onClick={() => act(c.action, base)}>{children()}</button>
      ) : (
        <div className="dv-card">{children()}</div>
      );
    case "Text": {
      const variant = ["title", "body", "caption", "number"].includes(str(c.variant)) ? str(c.variant) : "body";
      return <p className={`dv-text dv-text--${variant}`}>{t(c.text)}</p>;
    }
    case "Divider":
      return <hr className="dv-divider" />;
    case "ListItem": {
      const inner = (
        <>
          {t(c.icon) && <span className="dv-item__icon"><DvIcon name={t(c.icon)} /></span>}
          <span className="dv-item__main">
            <span className="dv-item__title">{t(c.title)}</span>
            {t(c.sub) && <span className="dv-item__sub">{t(c.sub)}</span>}
          </span>
          <span className="dv-item__side">
            {t(c.value) && <span className="dv-item__value">{t(c.value)}</span>}
            {t(c.badge) && <span className={`dv-badge ${tone(t(c.tone))}`}>{t(c.badge)}</span>}
          </span>
          {eventName(c.action) && <IconChevronRight className="dv-item__chevron" size="1.2em" aria-hidden="true" />}
        </>
      );
      return eventName(c.action) ? (
        <button type="button" className="dv-item dv-item--press" onClick={() => act(c.action, base)}>{inner}</button>
      ) : (
        <div className="dv-item">{inner}</div>
      );
    }
    case "Summary":
      return (
        <dl className="dv-summary">
          {(Array.isArray(c.items) ? c.items : []).filter(isObj).map((item, i) => {
            const value = t(item.value);
            return (
              <div key={i}>
                <dt>{t(item.label)}</dt>
                <dd>{value === "" ? "-" : showDate(value)}</dd>
              </div>
            );
          })}
        </dl>
      );
    case "Stat":
      return (
        <div className={`dv-stat ${tone(t(c.tone))}`}>
          <span className="dv-stat__label">{t(c.label)}</span>
          <span className="dv-stat__value">{t(c.value)}<small>{t(c.unit)}</small></span>
        </div>
      );
    case "Steps": {
      const items = Array.isArray(c.items) ? c.items.map(t) : [];
      const current = Number(t(c.current)) || 0;
      return (
        <ol className="dv-steps">
          {items.map((label, i) => (
            <li key={i} className={i < current ? "is-done" : i === current ? "is-current" : ""} aria-current={i === current ? "step" : undefined}>
              {label}
            </li>
          ))}
        </ol>
      );
    }
    case "Banner":
      return (
        <div className={`dv-banner ${tone(t(c.tone))}`}>
          <DvIcon name={t(c.icon) || "bell"} />
          <span>{t(c.text)}</span>
        </div>
      );
    case "Tiles": {
      const path = bindingPath(c.value, base);
      const value = t(c.value);
      const items = options(c.options);
      const columns = Math.min(4, Math.max(1, Number(c.columns) || 2));
      return (
        <Field c={c} base={base} label={t(c.label)}>
          <div className="dv-tiles" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {items.map((o) => (
              <button
                type="button"
                key={o.value}
                className={`dv-tile${value === o.value ? " is-selected" : ""}`}
                aria-pressed={value === o.value}
                onClick={() => {
                  set(path, o.value);
                  if (path && eventName(c.action)) act(c.action, base, false, setAtPath(data, path, o.value));
                }}
              >
                {value === o.value && <span className="dv-tile__check"><IconCheck size="1em" stroke={3} /></span>}
                {o.icon && <span className="dv-tile__icon"><DvIcon name={o.icon} size={32} /></span>}
                <span className="dv-tile__label">{o.label}</span>
                {o.sub && <span className="dv-tile__sub">{o.sub}</span>}
              </button>
            ))}
          </div>
        </Field>
      );
    }
    case "KeyPad":
      return <KeyPad c={c} base={base} />;
    case "TextField": {
      const type = str(c.type);
      const props = {
        className: "dv-input",
        value: t(c.value),
        placeholder: t(c.placeholder),
        "aria-label": t(c.label),
        onChange: (e: { target: { value: string } }) => set(bindingPath(c.value, base), e.target.value),
      };
      return (
        <Field c={c} base={base} label={t(c.label)}>
          {type === "longText" ? (
            <textarea {...props} rows={4} />
          ) : (
            <input {...props} type="text" autoComplete="off" inputMode={type === "number" ? "decimal" : type === "tel" ? "tel" : "text"} />
          )}
        </Field>
      );
    }
    case "DateTimeInput": {
      const value = t(c.value);
      const time = c.enableTime === true;
      const date = c.enableDate === true || !time;
      const path = bindingPath(c.value, base);
      return (
        <Field c={c} base={base} label={t(c.label)}>
          <button
            type="button"
            className={`dv-input dv-select${value ? "" : " is-empty"}`}
            aria-label={`${t(c.label)} ${value || "선택 안 함"}`}
            onClick={() => path && open({ kind: "date", label: t(c.label), path, date, time })}
          >
            <span>{value ? showDate(value) : date ? "날짜 고르기" : "시각 고르기"}</span>
            {date ? <IconCalendar size="1.3em" stroke={1.8} /> : <IconClock size="1.3em" stroke={1.8} />}
          </button>
        </Field>
      );
    }
    case "ChoicePicker": {
      const value = t(c.value);
      const items = options(c.options);
      const path = bindingPath(c.value, base);
      return (
        <Field c={c} base={base} label={t(c.label)}>
          {items.length <= 5 ? (
            <div className="dv-chips" role="group" aria-label={t(c.label)}>
              {items.map((o) => (
                <button type="button" key={o.value} className={value === o.value ? "is-selected" : ""} aria-pressed={value === o.value} onClick={() => set(path, o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className={`dv-input dv-select${value ? "" : " is-empty"}`}
              onClick={() => path && open({ kind: "choice", label: t(c.label), path, options: items })}
            >
              <span>{items.find((o) => o.value === value)?.label ?? "고르기"}</span>
              <IconChevronDown size="1.3em" stroke={1.8} />
            </button>
          )}
        </Field>
      );
    }
    case "CheckBox": {
      const on = resolve(c.value, data, base) === true;
      return (
        <button type="button" role="switch" aria-checked={on} className={`dv-check${on ? " is-on" : ""}`} onClick={() => set(bindingPath(c.value, base), !on)}>
          <span className="dv-check__box">{on && <IconCheck size="0.9em" stroke={3.5} />}</span>
          <span>{t(c.label)}</span>
        </button>
      );
    }
    case "Photo":
      return <Photo c={c} base={base} />;
    case "Button": {
      const variant = ["primary", "secondary", "danger", "text"].includes(str(c.variant)) ? str(c.variant) : "secondary";
      return (
        <button type="button" className={`dv-button dv-button--${variant}`} onClick={() => act(c.action, base, variant === "primary")}>
          <DvIcon name={t(c.icon)} />
          {t(c.label)}
        </button>
      );
    }
    default:
      return <div className="dv-empty">그릴 수 없는 부품</div>;
  }
}

export const render = (id: string) => <Node key={id} id={id} base="" trail=">" />;
