"use client";

/**
 * defectImgMng — 불량 이미지 관리(품질관리 qca, 샘플). componentPath = qca/defectImgMng.
 *
 * 작업자가 불량 이미지를 올리고 모아 보는 화면의 시안이다. 백엔드를 부르지 않는다.
 * 목록은 ../_data/defect-img-mock.ts 표본이고, [신규] 로 추가한 이미지는 이 화면이 열려 있는 동안만 남는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ContentBody,
  ContentPanel,
  DETAIL_LABEL_CELL,
  DETAIL_TABLE_STYLE,
  DETAIL_VALUE_CELL,
  PageLayout,
  PanelFrame,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { Badge } from "@dk-oasis/shared/form";
import { ImageGallery, ImagePreview, formatFileSize, type ImageGalleryItem } from "@dk-oasis/shared/image-gallery";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { useCarryState } from "@dk-oasis/shared/portal-shell";
import { DEFECT_IMAGES } from "../_data/defect-img-mock";
import { SAMPLE_SAVE_MESSAGE, SampleNotice } from "../_shared/sample-notice";
import { RegisterModal } from "./RegisterModal";
import {
  DEFECT_TYPES,
  INITIAL_FILTERS,
  LINES,
  filterImages,
  labelOf,
  withAll,
  type DefectFilters,
  type DefectForm,
  type DefectImage,
} from "./types";

const SCREEN_ID = "defectImgMng";
const LINE_OPTIONS = withAll(LINES);
const DEFECT_OPTIONS = withAll(DEFECT_TYPES);

const toGalleryItem = (d: DefectImage): ImageGalleryItem => ({
  id: d.id,
  src: d.src,
  title: d.coilNo,
  caption: `${d.photoDd} · ${labelOf(LINES, d.lineCd)}`,
  badge: <Badge label={labelOf(DEFECT_TYPES, d.defectTp)} tone="danger" />,
});

const detailRows = (d: DefectImage | undefined): [string, string][] => [
  ["코일 번호", d?.coilNo ?? ""],
  ["라인", d ? labelOf(LINES, d.lineCd) : ""],
  ["불량 유형", d ? labelOf(DEFECT_TYPES, d.defectTp) : ""],
  ["촬영일", d?.photoDd ?? ""],
  ["등록자", d?.regUser ?? ""],
  ["파일", d ? `${d.fileName} (${formatFileSize(d.fileSize)})` : ""],
  ["비고", d?.remark ?? ""],
];

export default function DefectImgMngPage() {
  const { showMessage } = useMessage();
  const [filters, setFilters] = useCarryState<DefectFilters>("filters", INITIAL_FILTERS);
  const [applied, setApplied] = useCarryState<DefectFilters>("applied", INITIAL_FILTERS);
  const [selectedId, setSelectedId] = useCarryState<string | null>("selectedId", null);
  // blob: 주소는 이 창에서만 유효하므로 「새 창으로 분리」 때 넘기지 않는다.
  const [added, setAdded] = useState<DefectImage[]>([]);
  const [registerOpen, setRegisterOpen] = useState(false);
  const blobUrls = useRef<string[]>([]);

  useEffect(
    () => () => {
      blobUrls.current.forEach((url) => URL.revokeObjectURL(url));
      blobUrls.current = [];
    },
    [],
  );

  const rows = useMemo(() => filterImages([...added, ...DEFECT_IMAGES], applied), [added, applied]);
  const items = useMemo(() => rows.map(toGalleryItem), [rows]);
  const selected = rows.find((d) => d.id === selectedId);

  const setFilter = (key: keyof DefectFilters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const handleSearch = useCallback(() => {
    if (filters.fromDt && filters.toDt && filters.fromDt > filters.toDt) {
      showMessage({ message: "시작일이 종료일보다 늦을 수 없습니다.", alertType: "warning" });
      return;
    }
    setApplied(filters);
    setSelectedId(null);
  }, [filters, showMessage, setApplied, setSelectedId]);

  const handleRegister = useCallback(
    (files: File[], form: DefectForm) => {
      const next = files.map((file): DefectImage => {
        const src = URL.createObjectURL(file);
        blobUrls.current.push(src);
        return { ...form, id: `added-${blobUrls.current.length}`, src, fileName: file.name, fileSize: file.size, regUser: "현재 사용자" };
      });
      setAdded((prev) => [...next, ...prev]);
      const visible = filterImages(next, applied).length > 0;
      if (visible) setSelectedId(next[0].id);
      showMessage({
        message: visible ? SAMPLE_SAVE_MESSAGE : `${SAMPLE_SAVE_MESSAGE} 지금 조회조건과 맞지 않아 목록에는 보이지 않습니다.`,
        toast: true,
      });
    },
    [applied, showMessage, setSelectedId],
  );

  return (
    <PageLayout
      title="불량 이미지 관리"
      breadcrumb="품질관리 > 불량 이미지 관리"
      screenId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", onClick: handleSearch, action: "search" },
        { id: "btn_new", label: "신규", onClick: () => setRegisterOpen(true), action: "save" },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch} autoSearch>
        <SearchField label="촬영일" defaultKey="fromDt" type="date" value={filters.fromDt} onChange={(v) => setFilter("fromDt", v)} />
        <SearchField label="~" type="date" value={filters.toDt} onChange={(v) => setFilter("toDt", v)} />
        <SearchField label="라인" defaultKey="lineCd" type="select" options={LINE_OPTIONS} value={filters.lineCd} onChange={(v) => setFilter("lineCd", v)} />
        <SearchField label="불량 유형" defaultKey="defectTp" type="select" options={DEFECT_OPTIONS} value={filters.defectTp} onChange={(v) => setFilter("defectTp", v)} />
        <SearchField label="코일 번호" defaultKey="coilNo" value={filters.coilNo} onChange={(v) => setFilter("coilNo", v)} />
      </SearchArea>

      <ContentBody root resizable storageKey="mqc.qca.defectImgMng">
        <ContentPanel>
          <PanelFrame title="불량 이미지" count={rows.length}>
            <ImageGallery
              aria-label="불량 이미지"
              items={items}
              selectedId={selectedId}
              onSelect={setSelectedId}
              emptyMessage="조회된 이미지가 없습니다."
              testId="defect-img-gallery"
            />
          </PanelFrame>
        </ContentPanel>
        <ContentPanel width={460} scrollY>
          <ImagePreview
            src={selected?.src}
            alt={selected ? `${selected.coilNo} ${labelOf(DEFECT_TYPES, selected.defectTp)}` : ""}
            emptyMessage="왼쪽 목록에서 이미지를 선택하세요."
            testId="defect-img-preview"
          />
          <table style={DETAIL_TABLE_STYLE} data-testid="defect-img-detail">
            <tbody>
              {detailRows(selected).map(([label, value]) => (
                <tr key={label}>
                  <th style={DETAIL_LABEL_CELL}>{label}</th>
                  <td style={DETAIL_VALUE_CELL}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ContentPanel>
      </ContentBody>

      <RegisterModal open={registerOpen} onClose={() => setRegisterOpen(false)} onRegister={handleRegister} />
    </PageLayout>
  );
}
