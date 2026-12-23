import { useState } from "react";
import {
  ContentBody,
  ContentPanel,
  PageLayout,
  ResizableFormPanel,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { Badge, Button } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { FieldList } from "./FieldList";
import { SpecGrid } from "./SpecGrid";
import type { Filter, Row, Spec } from "./spec";

const NOT_WORKING = "시안이라 동작하지 않습니다.";
const toKey = (filter: Filter) => `${filter.key}~to`;

/** applied 는 [조회] 때의 사람이 고친 값. 고치지 않은 조건은 정의의 기본값으로 거른다. */
function filterRows(rows: Row[], filters: Filter[], applied: Record<string, string>) {
  return filters.reduce((result, filter) => {
    const value = (applied[filter.key] ?? filter.value).trim();
    const valueTo = applied[toKey(filter)] ?? filter.valueTo;
    // 조건이 비었거나 표본 행에 그 필드가 없으면 거르지 않는다.
    if ((!value && !valueTo) || !rows.some((row) => row[filter.field] !== undefined)) return result;
    return result.filter((row) => {
      const cell = String(row[filter.field] ?? "");
      if (filter.type === "select") return cell === value;
      if (filter.type === "date") return cell.slice(0, 10) === value;
      if (filter.type === "dateRange") {
        const day = cell.slice(0, 10);
        return (!value || day >= value) && (!valueTo || day <= valueTo);
      }
      return cell.toUpperCase().includes(value.toUpperCase());
    });
  }, rows);
}

export function SpecScreen({
  spec,
  changed,
  shotWidth,
}: {
  spec: Spec;
  changed: Set<string>;
  /** 회의록용 캡처: 첫 master 행을 선택해 보이고 열을 이 폭 안에 담는다. */
  shotWidth?: number;
}) {
  const { showMessage } = useMessage();
  // 사람이 고친 값만 들고 있다. 새 버전의 새 조건은 정의의 기본값이 보인다.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupValues, setPopupValues] = useState<Record<string, string>>({});
  const [formEdits, setFormEdits] = useState<Record<string, string>>({});

  const [master, detail] = spec.grids;
  const draft = (filter: Filter) => edits[filter.key] ?? filter.value;
  const draftTo = (filter: Filter) => edits[toKey(filter)] ?? filter.valueTo;
  const setEdit = (key: string) => (value: string) => setEdits((prev) => ({ ...prev, [key]: value }));
  const search = () => setApplied(edits);

  const masterRows = master ? filterRows(master.rows, spec.filters, applied) : [];
  const chosen = selected ?? (shotWidth && master && masterRows[0] ? String(masterRows[0][master.rowKey]) : null);
  const selectedRow = master ? masterRows.find((row) => String(row[master.rowKey]) === chosen) : undefined;
  const selectedKey = selectedRow ? chosen : null;
  const detailRows =
    detail && selectedKey !== null
      ? detail.rows.filter((row) => !detail.parentKey || String(row[detail.parentKey]) === selectedKey)
      : [];

  const press = (id: string) => {
    if (id === "btn_search") search();
    else if (spec.popup && id === spec.popup.openButton) {
      setPopupValues({});
      setPopupOpen(true);
    } else showMessage({ message: NOT_WORKING, toast: true });
  };
  const select = (key: string) => {
    setSelected(key);
    setFormEdits({});
  };

  // PageLayout 버튼에는 className 이 없어 순번으로 강조한다.
  const changedButtonStyle = spec.buttons
    .map((button, i) =>
      changed.has(`button.${button.id}`)
        ? `.mk-screen .page-layout__header-buttons > :nth-child(${i + 1}) { outline: 3px solid var(--color-warning); outline-offset: 1px; }`
        : "",
    )
    .join("");

  const masterGrid = master && (
    <SpecGrid
      grid={master}
      rows={masterRows}
      changed={changed}
      selectedKey={selectedKey}
      onSelect={select}
      onButton={press}
      emptyMessage="데이터가 없습니다."
      fitWidth={shotWidth}
    />
  );

  return (
    <PageLayout
      className={`mk-screen${changed.has("title") ? " mk-screen--title-changed" : ""}`}
      title={spec.title}
      breadcrumb={spec.breadcrumb}
      screenId={spec.screenId}
      buttons={spec.buttons.map((button) => ({
        id: button.id,
        label: button.label,
        type: button.primary ? "primary" : undefined,
        onClick: () => press(button.id),
      }))}
    >
      {changedButtonStyle && <style>{changedButtonStyle}</style>}
      {spec.filters.length > 0 && (
        <SearchArea onSearch={search} defaults={false}>
          {/* SearchArea 는 직접 자식끼리 "~" 를 짝지으므로 기간은 배열로 편다. */}
          {spec.filters.flatMap((filter) => {
            const className = changed.has(`filter.${filter.key}`) ? "mk-changed-box" : "";
            const first = (
              <SearchField
                key={filter.key}
                label={filter.label}
                meta={false}
                defaultKey={filter.key}
                className={className}
                type={filter.type === "select" ? "select" : filter.type === "text" ? "text" : "date"}
                options={filter.options}
                value={draft(filter)}
                onChange={setEdit(filter.key)}
              />
            );
            if (filter.type !== "dateRange") return [first];
            return [
              first,
              <SearchField
                key={toKey(filter)}
                label="~"
                className={className}
                type="date"
                value={draftTo(filter)}
                onChange={setEdit(toKey(filter))}
              />,
            ];
          })}
        </SearchArea>
      )}

      {detail ? (
        <ContentBody
          root
          direction="column"
          resizable
          // 캡처는 진행자가 끌어 둔 분할 크기를 쓰지 않는다.
          storageKey={`mockup.${shotWidth ? "shot." : ""}${spec.screenId}`}
        >
          <ContentPanel>{masterGrid}</ContentPanel>
          <ContentPanel height={shotWidth ? "35%" : "50%"}>
            <SpecGrid
              grid={detail}
              rows={detailRows}
              changed={changed}
              onButton={press}
              fitWidth={shotWidth}
              emptyMessage={selectedKey === null ? "위 목록에서 행을 선택하세요." : "상세가 없습니다."}
            />
          </ContentPanel>
        </ContentBody>
      ) : (
        <ContentBody root>
          <ContentPanel>{masterGrid}</ContentPanel>
          {spec.form && (
            <ResizableFormPanel defaultWidth={380}>
              <div className={`mk-form${changed.has("form") ? " mk-changed-box" : ""}`}>
                <h3 className="mk-form__title">
                  {spec.form.title} {changed.has("form") && <Badge tone="warning" label="변경" />}
                </h3>
                <FieldList
                  fields={spec.form.fields}
                  values={{ ...selectedRow, ...formEdits }}
                  onChange={(key, value) => setFormEdits((prev) => ({ ...prev, [key]: value }))}
                />
              </div>
            </ResizableFormPanel>
          )}
        </ContentBody>
      )}

      {spec.popup && (
        <Modal
          open={popupOpen}
          title={spec.popup.title}
          onClose={() => setPopupOpen(false)}
          resizeStorageKey={null}
          footer={
            <>
              <Button onClick={() => showMessage({ message: NOT_WORKING, toast: true })}>저장</Button>
              <Button onClick={() => setPopupOpen(false)}>닫기</Button>
            </>
          }
        >
          {changed.has("popup") && (
            <div>
              <Badge tone="warning" label="팝업 변경" />
            </div>
          )}
          <FieldList
            fields={spec.popup.fields}
            values={popupValues}
            onChange={(key, value) => setPopupValues((prev) => ({ ...prev, [key]: value }))}
          />
        </Modal>
      )}
    </PageLayout>
  );
}
