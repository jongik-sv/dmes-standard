import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  IconAntennaBars5, IconBattery3, IconCheck, IconChevronLeft, IconWifi, IconX,
} from "@tabler/icons-react";
import { getAtPath, isObj, resolve, setAtPath, str, withSample, type Device, type Obj, type Page } from "./device";
import { DvIcon } from "./deviceIcons";
import { DevicePicker } from "./DevicePicker";
import { DeviceContext, missingFields, render, type Ctx, type Picker } from "./deviceParts";
import "./device.css";

export const SIZE = { phone: { width: 414, height: 868 }, kiosk: { width: 1304, height: 824 } };


/** 창에 맞게 줄인다(키우지 않는다). 숨겨져 크기가 0 일 때는 그대로 둔다. */
function useFit(width: number, height: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (el.clientWidth && el.clientHeight) setScale(Math.min(1, el.clientWidth / width, el.clientHeight / height));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);
  return [ref, scale] as const;
}

function useClock() {
  const read = () => new Date().toTimeString().slice(0, 5);
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(read()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** 캡처에서 sample 이 있으면 사진·서명 칸도 모두 채워진 모습으로 그린다. */
class AllFilled extends Set<string> {
  has() {
    return true;
  }
}

function useDeviceState(device: Device, initial = device.start, shot = false) {
  const find = (id: string) => device.pages.find((p) => p.id === id);
  const isRoot = (id: string) => id === device.start || device.tabs.some((t) => t.page === id);
  const stackFor = (id: string) => (isRoot(id) ? [id] : [device.start, id]);
  const [data, setData] = useState<Obj>(() => (shot ? withSample(device.data, device.sample) : device.data));
  const [nav, setNav] = useState(() => ({ stack: stackFor(initial), back: false }));
  const [filled, setFilled] = useState<ReadonlySet<string>>(() =>
    shot && Object.keys(device.sample).length ? new AllFilled() : new Set(),
  );
  const [errors, setErrors] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const typed = useRef(new Set<string>()).current;

  // 같은 버전이 다시 와도 화면은 그대로지만, 사라진 페이지는 시작으로 돌린다.
  const stack = nav.stack.filter(find);
  if (!stack.length) stack.push(device.start);
  const top = find(stack[stack.length - 1])!;
  const sheet = top.kind === "sheet" ? top : null;
  const base: Page = sheet
    ? [...stack].reverse().map((id) => find(id)!).find((p) => p.kind !== "sheet") ?? find(device.start)!
    : top;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const move = (next: string[], back = false) => {
    typed.clear();
    setErrors(new Set());
    setPicker(null);
    setToast(null);
    setNav({ stack: next, back });
  };
  const back = () => stack.length > 1 && move(stack.slice(0, -1), true);
  // 진행자가 건너뛸 때만: 비어 있는 경로를 sample 로 채운다. 넣은 값은 지키고, 시작 페이지로 갈 때는 채우지 않는다.
  const goto = (id: string) => {
    if (id !== device.start) {
      setData((prev) =>
        withSample(prev, device.sample, (current, path) => {
          if (current === undefined || current === null || current === "") return false;
          if (Array.isArray(current)) return current.length > 0;
          // 0·false 는 처음 값 그대로면 아직 넣지 않은 것으로 본다.
          return !((current === 0 || current === false) && current === getAtPath(device.data, path));
        }),
      );
    }
    move(stackFor(id));
  };
  const go = (id: string) => {
    if (!find(id)) return;
    if (top.kind === "done" && id === device.start) setFilled(new Set());
    if (isRoot(id)) return move([id], stack.length > 1);
    const under = sheet ? stack.slice(0, -1) : stack;
    const at = under.indexOf(id);
    move(at >= 0 ? under.slice(0, at + 1) : [...under, id], at >= 0);
  };

  const context = (page: Page): Ctx => ({
    page,
    data,
    filled,
    errors,
    typed,
    open: setPicker,
    set: (path, value) => {
      if (path === null) return;
      setData((prev) => setAtPath(prev, path, value));
      setErrors(new Set());
    },
    fill: (key, on) => {
      setFilled((prev) => {
        const next = new Set(prev);
        if (on) next.add(key);
        else next.delete(key);
        return next;
      });
      setErrors(new Set());
    },
    act: (action, rowBase, primary, from = data) => {
      const event = isObj(action) && isObj(action.event) ? action.event : null;
      if (!event) return;
      const params = isObj(event.context) ? event.context : {};
      let next = from;
      if (isObj(params.set)) {
        for (const [path, value] of Object.entries(params.set)) {
          next = setAtPath(next, path, resolve(value, from, rowBase));
        }
      }
      if (primary && event.name !== "back") {
        const missing = missingFields(page, next, filled);
        if (missing.length) {
          setErrors(new Set(missing));
          return;
        }
      }
      // Tiles 처럼 방금 set 한 값을 덮지 않도록 바뀐 경로만 앞 상태에 쓴다.
      if (isObj(params.set)) {
        setData((prev) =>
          Object.keys(params.set as Obj).reduce((acc, path) => setAtPath(acc, path, getAtPath(next, path)), prev),
        );
      }
      if (event.name === "go") go(str(params.page));
      else if (event.name === "back") back();
      else if (event.name === "toast") setToast({ text: str(resolve(params.text, next, rowBase)), n: Date.now() });
    },
  });

  const rootTab = isRoot(base.id);
  return {
    base, sheet, stack, back, goto, go, context, toast, picker, setPicker, errors, back_: nav.back, rootTab, data,
    canBack: !rootTab && stack.length > 1 && base.kind !== "done",
  };
}

function PageBody({ page, ctx }: { page: Page; ctx: Ctx }) {
  return (
    <DeviceContext.Provider value={ctx}>
      {page.kind === "done" ? (
        <div className="dv-done">
          <span className="dv-done__check"><IconCheck size="1em" stroke={3} /></span>
          <h2>{page.title}</h2>
          {render("root")}
        </div>
      ) : (
        render("root")
      )}
    </DeviceContext.Provider>
  );
}

function Footer({ page, ctx }: { page: Page; ctx: Ctx }) {
  if (!page.footer.length) return null;
  return (
    <DeviceContext.Provider value={ctx}>
      <div className="dv-footer">{page.footer.map(render)}</div>
    </DeviceContext.Provider>
  );
}

type State = ReturnType<typeof useDeviceState>;

/** 기기 틀 안쪽. shot=true 면 움직임 없이 전체 높이로 그린다. */
function Screen({ device, s, shot }: { device: Device; s: State; shot?: boolean }) {
  const clock = useClock();
  const scroller = useRef<HTMLDivElement>(null);
  const phone = device.id === "phone";
  const { base, sheet, picker } = s;
  const baseCtx = s.context(base);
  const tabs = phone && s.rootTab && device.tabs.length >= 2 ? device.tabs : [];

  useEffect(() => {
    document.activeElement instanceof HTMLElement && scroller.current?.contains(document.activeElement) && document.activeElement.blur();
  }, [base.id]);
  useEffect(() => {
    if (s.errors.size) scroller.current?.closest(".dv-screen")?.querySelector(".dv-field--error")?.scrollIntoView({ block: "nearest" });
  }, [s.errors]);

  return (
    <div
      className={`dv-screen dv-screen--${base.kind}`}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        if (picker) s.setPicker(null);
        else if (sheet) s.back();
      }}
    >
      {phone && (
        <div className="dv-status">
          <span>{clock}</span>
          <span><IconAntennaBars5 size={17} stroke={2.4} /><IconWifi size={17} stroke={2.4} /><IconBattery3 size={21} stroke={1.8} /></span>
        </div>
      )}
      <div key={base.id} className={`dv-page${shot ? "" : s.back_ ? " dv-page--back" : " dv-page--in"}`} ref={scroller}>
        {base.kind !== "done" && (
          <header className={`dv-top${s.canBack ? "" : " dv-top--root"}`}>
            {s.canBack && (
              <button type="button" className="dv-top__back" aria-label="이전" onClick={s.back}>
                <IconChevronLeft size="1.5em" stroke={2.2} />
                {!phone && <span>이전</span>}
              </button>
            )}
            <h1>{base.title || device.title}</h1>
            {!phone && <span className="dv-top__clock">{clock}</span>}
          </header>
        )}
        <div className="dv-body"><PageBody page={base} ctx={baseCtx} /></div>
        <Footer page={base} ctx={baseCtx} />
      </div>
      {tabs.length > 0 && (
        <nav className="dv-tabs">
          {tabs.map((t) => (
            <button type="button" key={t.page} className={t.page === base.id ? "is-active" : ""} aria-current={t.page === base.id ? "page" : undefined} onClick={() => s.go(t.page)}>
              <DvIcon name={t.icon} size={25} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}
      {(sheet || picker) && (
        <div className={`dv-overlay${shot ? " dv-overlay--static" : ""}`}>
          <div className="dv-dim" onClick={() => (picker ? s.setPicker(null) : s.back())} />
          <div className="dv-sheet" role="dialog" aria-label={picker ? picker.label : sheet!.title}>
            <span className="dv-sheet__grip" />
            <header>
              <h2>{picker ? picker.label : sheet!.title}</h2>
              <button type="button" aria-label="닫기" onClick={() => (picker ? s.setPicker(null) : s.back())}><IconX size="1.3em" /></button>
            </header>
            {picker ? (
              <div className="dv-sheet__body">
                <DevicePicker
                  picker={picker}
                  value={str(getAtPath(s.data, picker.path))}
                  onPick={(v) => baseCtx.set(picker.path, v)}
                  onClose={() => s.setPicker(null)}
                />
              </div>
            ) : (
              <>
                <div className="dv-sheet__body"><PageBody page={sheet!} ctx={s.context(sheet!)} /></div>
                <Footer page={sheet!} ctx={s.context(sheet!)} />
              </>
            )}
          </div>
        </div>
      )}
      {s.toast && <div key={s.toast.n} className="dv-toast" role="status">{s.toast.text}</div>}
      {phone && <span className="dv-home" />}
    </div>
  );
}

export function DeviceView({ device, changed, showPages }: {
  device: Device;
  changed: Set<string>;
  /** 진행자 창: 페이지 목록과 바뀐 표시를 틀 밖에 둔다. */
  showPages: boolean;

}) {
  const s = useDeviceState(device);
  const size = SIZE[device.id];
  const [ref, scale] = useFit(size.width, size.height);
  const current = (s.sheet ?? s.base).id;
  return (
    <div className="dv-stage">
      {showPages && (
        <div className="dv-pages">
          {changed.has(`device.${device.id}`) && <span className="dv-pages__mark">화면 구성 변경</span>}
          {device.pages.map((p) => {
            const mark = changed.has(`page.${device.id}.${p.id}`);
            return (
              <button type="button" key={p.id} className={`${p.id === current ? "is-active" : ""}${mark ? " is-changed" : ""}`} onClick={() => s.goto(p.id)}>
                {p.title || p.id}
                {mark && <em>변경</em>}
              </button>
            );
          })}
        </div>
      )}
      <div className="dv-fit" ref={ref}>
        <div style={{ width: size.width * scale, height: size.height * scale }}>
          <div className={`dv dv--${device.id}`} style={{ transform: `scale(${scale})` } as CSSProperties}>
            <Screen device={device} s={s} />
          </div>
        </div>
      </div>
    </div>
  );
}

function ShotPage({ device, page }: { device: Device; page: Page }) {
  const s = useDeviceState(device, page.id, true);
  return (
    <div className={`dv dv--${device.id} dv--shot`}>
      <Screen device={device} s={s} shot />
    </div>
  );
}

/** 회의록용: 모든 페이지를 나란히. */
export function DeviceShot({ device, changed }: { device: Device; changed: Set<string> }) {
  return (
    <section className={`dv-shot dv-shot--${device.id}`}>
      <h3 className={changed.has(`device.${device.id}`) ? "mk-changed-box" : ""}>
        {device.id === "phone" ? "휴대폰 앱" : "현장 터치"} · {device.title}
      </h3>
      <div className="dv-shot__pages">
        {device.pages.map((p) => (
          <figure key={p.id}>
            <figcaption className={changed.has(`page.${device.id}.${p.id}`) ? "mk-changed-box" : ""}>{p.title || p.id}</figcaption>
            <ShotPage device={device} page={p} />
          </figure>
        ))}
      </div>
    </section>
  );
}
