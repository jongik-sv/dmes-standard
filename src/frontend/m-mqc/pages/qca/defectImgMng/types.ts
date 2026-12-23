/** 불량 이미지 관리(샘플) — 타입, 선택지, 걸러 보기·입력 검사 순수 함수. */

export interface DefectImage {
  id: string;
  /** 그림 주소. 표본은 data: 주소, 화면에서 추가한 것은 blob: 주소다. */
  src: string;
  fileName: string;
  fileSize: number;
  coilNo: string;
  lineCd: string;
  defectTp: string;
  /** 촬영일(yyyy-MM-dd). */
  photoDd: string;
  regUser: string;
  remark: string;
}

export interface DefectFilters {
  fromDt: string;
  toDt: string;
  lineCd: string;
  defectTp: string;
  coilNo: string;
}

export interface DefectForm {
  coilNo: string;
  lineCd: string;
  defectTp: string;
  photoDd: string;
  remark: string;
}

type Option = { value: string; label: string };

/** 라인 — MDM 마스터 코드 LINE_CD 의 값과 이름이다. */
export const LINES: Option[] = [
  { value: "PL1", label: "1산세 라인" },
  { value: "CR1", label: "1냉연 라인" },
  { value: "CGL2", label: "2도금 라인" },
  { value: "CGL3", label: "3도금 라인" },
  { value: "CCL3", label: "3컬러 라인" },
];

/** 불량 유형 — 마스터 코드에 아직 없어 지은 표본 값이다. 실제 코드가 정해지면 바꾼다. */
export const DEFECT_TYPES: Option[] = [
  { value: "SCRATCH", label: "긁힘" },
  { value: "DENT", label: "찍힘" },
  { value: "STAIN", label: "얼룩" },
  { value: "COATING", label: "미도금" },
  { value: "FOREIGN", label: "이물" },
];

export const withAll = (options: Option[]): Option[] => [{ value: "", label: "전체" }, ...options];
export const withPlaceholder = (options: Option[]): Option[] => [{ value: "", label: "선택" }, ...options];

export const labelOf = (options: Option[], value: string) => options.find((o) => o.value === value)?.label ?? value;

/** 표본 날짜(2026-12)에 맞춘 고정 시작일. 종료일을 비워 두어 오늘 추가한 이미지도 조회된다. */
export const INITIAL_FILTERS: DefectFilters = { fromDt: "2026-12-01", toDt: "", lineCd: "", defectTp: "", coilNo: "" };

export const emptyForm = (photoDd: string): DefectForm => ({ coilNo: "", lineCd: "", defectTp: "", photoDd, remark: "" });

/** 조회조건에 맞는 이미지를 촬영일이 늦은 순서로 돌려준다. 빈 조건은 적용하지 않는다. */
export function filterImages(images: readonly DefectImage[], f: DefectFilters): DefectImage[] {
  const coil = f.coilNo.trim().toUpperCase();
  return images
    .filter(
      (d) =>
        (!f.fromDt || d.photoDd >= f.fromDt) &&
        (!f.toDt || d.photoDd <= f.toDt) &&
        (!f.lineCd || d.lineCd === f.lineCd) &&
        (!f.defectTp || d.defectTp === f.defectTp) &&
        (!coil || d.coilNo.toUpperCase().includes(coil)),
    )
    .sort((a, b) => b.photoDd.localeCompare(a.photoDd));
}

/** 저장 전 검사. 처음 걸린 항목 하나의 안내 글을 돌려주고, 문제가 없으면 null 이다. */
export function checkForm(form: DefectForm, fileCount: number, today: string): string | null {
  if (fileCount === 0) return "이미지를 선택하세요.";
  if (!form.coilNo.trim()) return "코일 번호를 입력하세요.";
  if (!form.lineCd) return "라인을 선택하세요.";
  if (!form.defectTp) return "불량 유형을 선택하세요.";
  if (!form.photoDd) return "촬영일을 입력하세요.";
  if (form.photoDd > today) return "촬영일은 오늘 이전이거나 오늘이어야 합니다.";
  return null;
}
