import { Component, useState, type ReactNode } from "react";
import { DeviceView } from "./DeviceView";
import { HostPanel } from "./HostPanel";
import { ShotView } from "./ShotView";
import { SpecScreen } from "./SpecScreen";
import type { ViewState } from "./spec";
import { useViewState, type View } from "./useViewState";

/** 그리다 실패해도 창이 하얗게 되지 않게 한다. 새 내용이 오면 다시 그려 본다. */
class Boundary extends Component<{ resetKey: unknown; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { resetKey: unknown }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? (
      <div className="mk-wait">시안을 그리지 못했습니다. 다음 버전을 기다립니다.</div>
    ) : (
      this.props.children
    );
  }
}

const NO_CHANGES = new Set<string>();
const SURFACE = { pc: "PC", phone: "휴대폰", kiosk: "현장 터치" } as const;
type SurfaceId = keyof typeof SURFACE;

/** PC 화면과 기기 화면. 탭을 바꿔도 입력이 남도록 모두 그려 두고 하나만 보인다. */
function Surfaces({ state, host }: { state: ViewState; host: boolean }) {
  const { spec, version } = state;
  const changed = host ? new Set(state.changed) : NO_CHANGES;
  const ids: SurfaceId[] = [
    ...(spec.grids.length || !spec.devices.length ? (["pc"] as const) : []),
    ...spec.devices.map((d) => d.id),
  ];
  // 고른 탭은 그 버전에서만 유효하다. 새 버전은 front 를 앞에 둔다.
  const [picked, setPicked] = useState<{ version: number; id: SurfaceId } | null>(null);
  const wanted = picked?.version === version ? picked.id : spec.front;
  const active = wanted && ids.includes(wanted) ? wanted : ids[0];
  const marked = (id: SurfaceId) =>
    [...changed].some((c) =>
      id === "pc" ? !/^(device|page)\./.test(c) : c === `device.${id}` || c.startsWith(`page.${id}.`),
    );

  return (
    <>
      {ids.length > 1 && (
        <nav className="mk-surfaces" aria-label="화면 종류">
          {ids.map((id) => (
            <button type="button" key={id} aria-pressed={id === active} onClick={() => setPicked({ version, id })}>
              {SURFACE[id]}
              {marked(id) && <em>변경</em>}
            </button>
          ))}
        </nav>
      )}
      {ids.includes("pc") && (
        <div className="mk-surface" hidden={active !== "pc"}>
          {/* 버전을 key 로 쓰지 않는다 — 조회조건·선택을 유지한 채 내용만 바꾼다. */}
          <SpecScreen key={spec.screenId} spec={spec} changed={changed} />
        </div>
      )}
      {spec.devices.map((device) => (
        <div className="mk-surface" key={device.id} hidden={active !== device.id}>
          {/* 버전이 바뀌면 처음 페이지부터. 같은 버전이면 그대로. */}
          <DeviceView key={`${spec.screenId}:${version}`} device={device} changed={changed} showPages={host} />
        </div>
      ))}
    </>
  );
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("view");
  const view: View = requested === "customer" || requested === "shot" ? requested : "host";
  const { state, broken } = useViewState(view);

  if (view === "shot") {
    // 주소의 v 와 shot.json 의 버전이 같을 때만 그린다(앞 캡처의 파일을 찍지 않는다).
    return state && String(state.version) === params.get("v") ? (
      <Boundary resetKey={state}>
        <ShotView key={state.version} state={state} />
      </Boundary>
    ) : (
      <div className="mk-wait">시안을 기다리는 중입니다.</div>
    );
  }

  const screen = state ? (
    <Boundary resetKey={state}>
      <Surfaces state={state} host={view === "host"} />
    </Boundary>
  ) : (
    <div className="mk-wait">{state === undefined ? "불러오는 중입니다." : "시안을 기다리는 중입니다."}</div>
  );

  if (view === "customer") {
    return (
      <div className="mk mk--customer">
        {state && <div className="mk-tag">시안 v{state.version} · 표본 데이터</div>}
        <main className="mk-main">{screen}</main>
      </div>
    );
  }
  return (
    <div className="mk mk--host">
      <main className="mk-main">{screen}</main>
      <HostPanel state={state ?? null} broken={broken} />
    </div>
  );
}
