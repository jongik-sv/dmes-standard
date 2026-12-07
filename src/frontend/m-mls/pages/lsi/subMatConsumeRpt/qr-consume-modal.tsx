"use client";

/**
 * QR코드 소모처리 팝업(현행 M302001050pop01). QR → 포장ID → 도료정보 → 측정량 입력 → Drum 공차 보정 → 소모량·잔량.
 * 표본(../_data/m30-consume-report-demo.ts)에서만 찾고 저장하지 않는다.
 */
import { useCallback, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Input, Radio } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";
import type { M30Row } from "../_data/m30-mock-data";
import {
  DRUM_OPTIONS,
  drumConsumption,
  packageIdFromQr,
  validateQrSave,
} from "../_shared/m30-consume-rules";
import { SAMPLE_SAVE_MESSAGE, formatNumber } from "../_shared/m30-common";

type Props = {
  open: boolean;
  onClose: () => void;
  rows: readonly M30Row[];
  labelOfLoc: (code: string) => string;
  labelOfKnd: (code: string) => string;
  today: string;
};

const BIG = { fontSize: "var(--font-size-title)", fontWeight: 600, textAlign: "right" } as const;

export function QrConsumeModal({ open, onClose, rows, labelOfLoc, labelOfKnd, today }: Props) {
  const { showMessage } = useMessage();
  const [qr, setQr] = useState("");
  const [drum, setDrum] = useState("2");
  const [found, setFound] = useState<M30Row | null>(null);
  const [measured, setMeasured] = useState("");
  const [result, setResult] = useState("");

  const tare = DRUM_OPTIONS.find((d) => d.value === drum)?.tare ?? 0;
  const curQty = Number(found?.curQty ?? 0);
  const stockStatus = found ? (curQty > 0 ? "가용재고" : "소모완료") : "";
  const calc = useMemo(() => {
    const m = Number(measured);
    if (!found || !measured.trim() || Number.isNaN(m)) return null;
    return drumConsumption(curQty, tare, m);
  }, [found, measured, curQty, tare]);

  const clear = useCallback(() => {
    setQr("");
    setFound(null);
    setMeasured("");
  }, []);

  const lookup = useCallback(() => {
    if (!qr.trim()) return;
    const id = packageIdFromQr(qr);
    const row = rows.find((r) => String(r.smtlId) === id) ?? null;
    setFound(row);
    setMeasured("");
    if (!row) showMessage({ message: `포장ID [ ${id} ] 를 표본에서 찾지 못했습니다.`, alertType: "warning" });
  }, [qr, rows, showMessage]);

  const save = useCallback(() => {
    if (!found) {
      showMessage({ message: "QR코드를 먼저 읽으세요.", alertType: "warning" });
      return;
    }
    const error = validateQrSave(stockStatus, curQty, measured, tare);
    if (error) {
      showMessage({ message: error, alertType: "warning" });
      return;
    }
    const { csmQty, remQty } = drumConsumption(curQty, tare, Number(measured));
    showMessage({
      title: "확인",
      message: "소모처리를 하시겠습니까?",
      alertType: "confirm",
      onConfirm: () => {
        setResult(`칼라 ${String(found.smtlClrCd || "-")} · 소모량 ${formatNumber(csmQty)} · 잔량 ${formatNumber(remQty)} (저장 안 함)`);
        showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true });
        clear();
      },
    });
  }, [found, stockStatus, curQty, measured, tare, showMessage, clear]);

  const info: [string, string][] = found
    ? [
        ["포장ID", String(found.smtlId)],
        ["재고상태", stockStatus],
        ["적재위치", labelOfLoc(String(found.smtlLoc))],
        ["부재료코드", String(found.smtlCd)],
        ["규격", String(found.smtlSpc)],
        ["공급업체", String(found.smtlSlpNm ?? "")],
        ["칼라코드", String(found.smtlClrCd ?? "")],
        ["LOT번호", String(found.smtlLotNo ?? "")],
        ["품목", labelOfKnd(String(found.smtlKndTp))],
        ["재고량", formatNumber(curQty)],
      ]
    : [];

  return (
    <Modal
      open={open}
      title="QR코드 소모처리"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={clear}>초기화</Button>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" onClick={save}>
            저장
          </Button>
        </>
      }
    >
      <table style={DETAIL_TABLE_STYLE} data-testid="qr-consume-form">
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}>QR코드</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={qr}
                onChange={setQr}
                onKeyDown={(e) => {
                  if (e.key === "Enter") lookup();
                }}
                placeholder="QR코드를 읽거나 포장ID 를 넣고 Enter"
                autoFocus
                data-testid="qr-input"
              />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>Drum</th>
            <td style={DETAIL_VALUE_CELL}>
              <Radio
                name="qr-drum"
                value={drum}
                onChange={setDrum}
                options={DRUM_OPTIONS.map(({ value, label }) => ({ value, label }))}
              />
            </td>
          </tr>
          {info.map(([label, value]) => (
            <tr key={label}>
              <th style={DETAIL_LABEL_CELL}>{label}</th>
              <td style={DETAIL_VALUE_CELL}>{value}</td>
            </tr>
          ))}
          <tr>
            <th style={DETAIL_LABEL_CELL}>측정량</th>
            <td style={DETAIL_VALUE_CELL}>
              <Input
                value={measured}
                onChange={setMeasured}
                disabled={!found}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                }}
                style={BIG}
                data-testid="qr-measured"
              />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>소모량 / 잔량</th>
            <td style={{ ...DETAIL_VALUE_CELL, ...BIG }} data-testid="qr-calc">
              <span style={{ color: "var(--color-primary)" }}>{calc ? formatNumber(calc.csmQty) : "-"}</span>
              {" / "}
              <span style={{ color: "var(--color-danger)" }}>{calc ? formatNumber(calc.remQty) : "-"}</span>
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>처리일 · Drum무게</th>
            <td style={DETAIL_VALUE_CELL}>
              {today} · {tare}kg
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}>처리결과</th>
            <td style={DETAIL_VALUE_CELL} data-testid="qr-result">
              {result}
            </td>
          </tr>
        </tbody>
      </table>
      <p style={{ margin: "8px 0 0", color: "var(--color-text-secondary)", fontSize: "var(--font-size-xs)" }}>
        예시: <code>0000000000000KBLA6387</code>(14번째 글자부터 포장ID) 또는 중고입고 도료처럼 <code>KBLA6387</code>
      </p>
    </Modal>
  );
}
