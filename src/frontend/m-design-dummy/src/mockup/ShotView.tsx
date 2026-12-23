import { useEffect } from "react";
import { DeviceShot } from "./DeviceView";
import { SpecScreen } from "./SpecScreen";
import type { Request, ViewState } from "./spec";

/** 화면 영역에 담을 열 폭 합. 넘으면 비례로 줄여 모든 열이 이미지에 들어오게 한다. */
const FIT_WIDTH = 1380;

const pad = (n: number) => String(n).padStart(2, "0");
function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Requests({ title, items }: { title: string; items: Request[] }) {
  return (
    <section>
      <h3>
        {title} {items.length}건
      </h3>
      <ul>
        {items.map((r) => (
          <li key={r.id}>
            <strong>{r.id}</strong> {r.title || "(내용을 지운 요구)"}
            {r.status === "superseded" && " (뒤 요구로 바뀜)"}
            {r.note && <span className="mk-shot__note"> — {r.note}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 글꼴과 그리드가 다 그려지고 화면이 잠잠해지면 <html data-shot-ready="N"> 을 붙인다. */
function useShotReady(version: number) {
  useEffect(() => {
    let timer = 0;
    let cancelled = false;
    let previous = "";
    let same = 0;
    const tick = () => {
      if (cancelled) return;
      const screen = document.querySelector(".mk-shot__views");
      const drawn =
        screen != null &&
        [...screen.querySelectorAll(".ag-root-wrapper")].every(
          (grid) =>
            grid.querySelector(".ag-header-cell") && grid.querySelector(".ag-row, .ag-overlay-wrapper > *"),
        );
      const snapshot = drawn
        ? [...screen.querySelectorAll(".ag-header-cell, .ag-row, .ag-cell, .dv-screen")]
            .map((e) => `${Math.round(e.getBoundingClientRect().width)}:${e.textContent}`)
            .join("|")
        : "";
      same = drawn && snapshot === previous ? same + 1 : 0;
      previous = snapshot;
      if (same >= 3) document.documentElement.dataset.shotReady = String(version);
      else timer = window.setTimeout(tick, 150);
    };
    void document.fonts.ready.then(tick);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      delete document.documentElement.dataset.shotReady;
    };
  }, [version]);
}

export function ShotView({ state }: { state: ViewState }) {
  useShotReady(state.version);
  const by = (...status: string[]) => state.requests.filter((r) => status.includes(r.status));
  return (
    <div className="mk mk--shot">
      <div className="mk-shot__views">
        {(state.spec.grids.length > 0 || state.spec.devices.length === 0) && (
          <div className="mk-shot__screen">
            <SpecScreen spec={state.spec} changed={new Set(state.changed)} shotWidth={FIT_WIDTH} />
          </div>
        )}
        {state.spec.devices.map((device) => (
          <DeviceShot key={device.id} device={device} changed={new Set(state.changed)} />
        ))}
      </div>
      <div className="mk-shot__info">
        <h2>
          시안 v{state.version} · {formatTime(state.createdAt)} · 표본 데이터
        </h2>
        <p className="mk-shot__legend">
          <span className="mk-changed-box">노란색</span> 표시는 앞 버전(첫 버전은 바탕 화면)에서 새로 넣었거나 바꾼
          곳입니다. 삭제한 것은 표시하지 않습니다.
        </p>
        <h3>지시</h3>
        <p className="mk-shot__instruction">{state.instruction || "(없음)"}</p>
        <Requests title="반영한 요구" items={by("applied")} />
        <Requests title="뺀 요구" items={by("skipped", "superseded")} />
        <Requests title="확인할 것" items={by("question")} />
      </div>
    </div>
  );
}
