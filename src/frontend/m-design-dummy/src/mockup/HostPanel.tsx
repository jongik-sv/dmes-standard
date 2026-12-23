import { useState } from "react";
import { Badge, Button, NoticeBox, type BadgeTone } from "@dk-oasis/shared/form";
import type { ViewState } from "./spec";

const STATUS: Record<string, [string, BadgeTone]> = {
  applied: ["반영", "success"],
  question: ["확인 필요", "warning"],
  skipped: ["제외", "neutral"],
  superseded: ["대체됨", "neutral"],
};
const SOURCE: Record<string, [string, BadgeTone]> = {
  changed: ["근거 발화 수정됨", "warning"],
  removed: ["근거 발화 삭제됨", "danger"],
};

/** 진행자 전용 요구 목록. 고객 화면에는 그리지 않는다. */
export function HostPanel({ state, broken }: { state: ViewState | null; broken: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <aside className={`mk-panel${open ? "" : " mk-panel--closed"}`}>
      <Button onClick={() => setOpen(!open)}>{open ? "접기 ▶" : "◀"}</Button>
      {open && (
        <>
          {broken && <NoticeBox tone="warning">시안 파일을 읽지 못했습니다. 직전 화면을 보입니다.</NoticeBox>}
          <p className="mk-panel__version">
            지금 시안 <strong>{state ? `v${state.version}` : "없음"}</strong>
            <br />
            고객 화면{" "}
            <strong>{state?.publishedVersion == null ? "아직 띄우지 않음" : `v${state.publishedVersion}`}</strong>
          </p>
          <h3 className="mk-panel__title">요구 {state?.requests.length ?? 0}건</h3>
          <ul className="mk-requests">
            {state?.requests.map((request) => {
              const [status, statusTone] = STATUS[request.status] ?? [request.status, "neutral"];
              const source = SOURCE[request.source];
              return (
                <li key={request.id}>
                  <div className="mk-requests__badges">
                    <strong>{request.id}</strong>
                    <Badge tone={statusTone} label={status} />
                    {source && <Badge tone={source[1]} label={source[0]} />}
                  </div>
                  <div>{request.title || "(내용을 지운 요구)"}</div>
                  {request.note && <div className="mk-requests__note">{request.note}</div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </aside>
  );
}
