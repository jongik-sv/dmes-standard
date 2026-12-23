/** 날짜·시각·선택 목록. 기기 틀 안에서 아래로부터 올라온다(PC 달력·팝업을 쓰지 않는다). */
import { useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { Picker } from "./deviceParts";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = ["00", "10", "20", "30", "40", "50"];
type Part = "date" | "time";

export function DevicePicker({ picker, value, onPick, onClose }: {
  picker: Picker;
  value: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  if (picker.kind === "choice") {
    return (
      <div className="dv-picker__list">
        {picker.options.map((o) => (
          <button type="button" key={o.value} className={o.value === value ? "is-selected" : ""} onClick={() => { onPick(o.value); onClose(); }}>
            {o.label}
          </button>
        ))}
      </div>
    );
  }
  return <DateTime picker={picker} value={value} onPick={onPick} onClose={onClose} />;
}

function DateTime({ picker, value, onPick, onClose }: {
  picker: Extract<Picker, { kind: "date" }>;
  value: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  const today = new Date();
  const [day, setDay] = useState(/\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? (picker.time ? iso(today) : ""));
  const found = /(\d{2}):(\d{2})/.exec(value);
  const [hour, setHour] = useState(found?.[1] ?? pad(today.getHours()));
  const [minute, setMinute] = useState(found?.[2] ?? "00");
  const [part, setPart] = useState<Part>(picker.date ? "date" : "time");
  const [month, setMonth] = useState(() => {
    const [y, m] = day ? day.split("-").map(Number) : [today.getFullYear(), today.getMonth() + 1];
    return new Date(y, m - 1, 1);
  });
  const move = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const done = (d: string) => {
    onPick([picker.date ? d : "", picker.time ? `${hour}:${minute}` : ""].filter(Boolean).join(" "));
    onClose();
  };
  return (
    <div className="dv-cal">
      {picker.date && picker.time && (
        <div className="dv-cal__parts">
          <button type="button" aria-pressed={part === "date"} onClick={() => setPart("date")}>{day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : "날짜"}</button>
          <button type="button" aria-pressed={part === "time"} onClick={() => setPart("time")}>{hour}:{minute}</button>
        </div>
      )}
      {part === "date" && (
        <>
          <div className="dv-cal__head">
            <button type="button" aria-label="이전 달" onClick={() => move(-1)}><IconChevronLeft size="1.3em" /></button>
            <strong>{month.getFullYear()}년 {month.getMonth() + 1}월</strong>
            <button type="button" aria-label="다음 달" onClick={() => move(1)}><IconChevronRight size="1.3em" /></button>
          </div>
          <div className="dv-cal__grid">
            {["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}
            {Array.from({ length: month.getDay() }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const d = iso(new Date(month.getFullYear(), month.getMonth(), i + 1));
              return (
                <button
                  type="button"
                  key={d}
                  className={`${d === day ? "is-selected" : ""}${d === iso(today) ? " is-today" : ""}`}
                  aria-label={d}
                  aria-pressed={d === day}
                  onClick={() => {
                    if (!picker.time) return done(d);
                    setDay(d);
                    setPart("time");
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </>
      )}
      {part === "time" && (
        <>
          <div className="dv-cal__label">시</div>
          <div className="dv-cal__time" role="group" aria-label="시">
            {HOURS.map((h) => (
              <button type="button" key={h} aria-pressed={h === hour} onClick={() => setHour(h)}>{Number(h)}</button>
            ))}
          </div>
          <div className="dv-cal__label">분</div>
          <div className="dv-cal__time" role="group" aria-label="분">
            {[...new Set([...MINUTES, minute])].sort().map((m) => (
              <button type="button" key={m} aria-pressed={m === minute} onClick={() => setMinute(m)}>{m}</button>
            ))}
          </div>
          <button type="button" className="dv-button dv-button--primary" onClick={() => done(day)}>확인</button>
        </>
      )}
    </div>
  );
}
