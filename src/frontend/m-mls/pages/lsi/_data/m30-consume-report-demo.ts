/**
 * 소모보고(subMatConsumeRpt) 샘플 표본 — 현행 MES M302001050 의 소모 대상 재고 목록 모양이다.
 * 규격·업체·자재코드는 m30-mock-data.ts 의 조회 표본에서 가져왔고, 포장ID·LOT·수량·입고일은 화면 동작을 보이려고 지어냈다.
 * 라미나·UV필름·필름용 도료·포장재 행은 품목명만 실제와 같고 규격·업체는 지어낸 것이다.
 * 행마다 품목별 검사(라인 제한·창고 소모 불가·선입선출·수입검사 불합격)가 한 번씩 걸리도록 골랐다.
 */
import type { M30Row } from "./m30-mock-data";

/** 수입검사 결과: "1" 합격, "2" 불합격, "3" 특채, "" 검사 대상 아님. */
type Raw = [
  smtlId: string,
  smtlKndTp: string,
  smtlCd: string,
  smtlSpc: string,
  smtlClrCd: string,
  smtlLotNo: string,
  smtlSlpNm: string,
  smtlLoc: string,
  whsPstDd: string,
  curQty: number,
  prcQty: number,
  unit: string,
  insRlt: string,
];

const RAW: Raw[] = [
  // 9CCL PCM도료 — 같은 칼라 N9015 가 둘(늦게 들어온 KBLA6391 을 소모하면 선입선출 경고)
  ["KBLA6387", "S31", "S3103322", "PCM;N9015,EPOXY (원액),무광", "N9015", "KC60930194", "(주)케이씨씨부산영업소", "A900", "2026-11-20", 170, 0, "KG", "1"],
  ["KBLA6391", "S31", "S3103322", "PCM;N9015,EPOXY (원액),무광", "N9015", "KC60930201", "(주)케이씨씨부산영업소", "A900", "2026-11-24", 170, 0, "KG", "1"],
  ["DKLBB038", "S31", "S3103298", "PCM;N9014,EPOXY (원액),반무광 (30~40%)", "N9014", "D202608P194", "에스피삼화(주)", "A900", "2026-11-18", 120, 50, "KG", "1"],
  ["NPKBA016", "S31", "S3114478", "PCM;WIJ31,DIGITAL PRINTING 고내후성 PE Base,", "WIJ31", "126KP-09931", "(주)노루코일코팅", "A900", "2026-11-21", 200, 0, "KG", "2"],
  ["KBLA6360", "S31", "S3103322", "PCM;N9015,EPOXY (원액),무광", "N9015", "KC60930150", "(주)케이씨씨부산영업소", "A900", "2026-11-02", 0, 0, "KG", "1"],
  ["DKL9B241", "S31", "S3114829", "PCM;QXN01,PE,반광", "QXN01", "KT66218006", "주식회사 시티코", "A300", "2026-10-30", 175, 0, "KG", "1"],
  // 창고 적재 — 소모 불가(B동), 저장 단추 꺼짐(A동)
  ["DKLBQ702", "S31", "S3103298", "PCM;N9014,EPOXY (원액),반무광 (30~40%)", "N9014", "D202611P021", "에스피삼화(주)", "B001", "2026-11-25", 170, 0, "KG", "1"],
  ["DKL9U014", "S31", "S3100010", "PCM;11380,일반,유광", "11380", "D202609P614", "에스피삼화(주)", "A001", "2026-09-14", 130, 0, "KG", "1"],
  // Primer·Thinner — 선입선출 검사 대상이 아니다
  ["KBLAT080", "S32", "S3200144", "PRIMER;WPR00,RMP 공용 Cr-Free Primer (Drum", "WPR00", "KC61015093", "(주)케이씨씨부산영업소", "A900", "2026-11-15", 180, 0, "KG", ""],
  ["KBLAT095", "S32", "S3200144", "PRIMER;WPR00,RMP 공용 Cr-Free Primer (Drum", "WPR00", "KC61015120", "(주)케이씨씨부산영업소", "A900", "2026-11-22", 180, 0, "KG", ""],
  ["KBLBD009", "S33", "S3300005", "THINNER;THN04,가전 공용 Thinner,", "THN04", "MC61019011", "(주)케이씨씨부산영업소", "A900", "2026-11-19", 180, 30, "KG", ""],
  ["DKLBP191", "S34", "S3403640", "INK;TIJLM,Ink Jet 전용,무광 (30% 이하)", "TIJLM", "226KP-20723", "(주)노루코일코팅", "A400", "2026-11-12", 180, 0, "KG", "1"],
  ["DKLB9150", "S34", "S3402347", "INK;TG092,METTAL(중 PG),무광 (30% 이하)", "TG092", "261109-5800P101", "(주)케이씨씨부산영업소", "A400", "2026-11-09", 45, 0, "KG", "2"],
  ["NRKB6005", "S35", "S3500450", "CLEAR;Z4411,초고내후 CLEAR,극무광 (15% 이하)", "Z4411", "226JP-30701", "(주)노루코일코팅", "A500", "2026-11-10", 150, 0, "KG", "1"],
  // 보호필름(8CCL)
  ["DKLBH100", "S36", "S3628130", "보호필름;75D4E,0670(mm)", "75D4E", "SG320260702109", "세계화학공업(주)", "A800", "2026-11-05", 2000, 0, "M", "1"],
  ["DKLBD129", "S36", "S3628311", "보호필름;75D4E,0820(mm)", "75D4E", "261001H302-2", "우신화학(주)", "A800", "2026-11-11", 1800, 500, "M", "2"],
  // 구매Lamina — 6CCL·9CCL·S1CCL 만 소모 가능
  ["FM3LA101", "S38", "S3800211", "LAMINA;PVC 0.10T 무광 화이트,1250(mm)", "LW100", "26B171LA01", "(주)예시필름", "A600", "2026-11-08", 3000, 0, "M", ""],
  ["FM3LA117", "S38", "S3800211", "LAMINA;PVC 0.10T 무광 화이트,1250(mm)", "LW100", "26B171LA07", "(주)예시필름", "A700", "2026-11-16", 3000, 0, "M", ""],
  // UV필름 — 8CCL·S1CCL 만 소모 가능
  ["FM3UV204", "S39", "S3900108", "UV필름;80um 투명,1000(mm)", "UV080", "26C110UV04", "(주)예시필름", "A800", "2026-11-06", 2500, 0, "M", ""],
  ["FM3UV219", "S39", "S3900108", "UV필름;80um 투명,1000(mm)", "UV080", "26C110UV19", "(주)예시필름", "A500", "2026-11-13", 2500, 0, "M", ""],
  // 필름용 도료·부재료 필름(FCL) — FCL 소모라인을 골라야 한다
  ["FLKB3001", "S41", "S4100032", "필름용도료;F-210 인쇄용 잉크,유광", "F210", "FP26111001", "(주)예시도료", "FL00", "2026-11-17", 60, 0, "KG", ""],
  ["FLKB3015", "S48", "S4800014", "부재료필름;PET 25um,1020(mm)", "PET25", "FP26111015", "(주)예시필름", "FL00", "2026-11-17", 4000, 0, "M", ""],
  // 포장재(Steel) — 코스트센터를 골라야 한다
  ["$PLP1103", "S65", "S6500003", "포장재;Steel Band 32mm×0.8T", "", "", "", "P001", "2026-11-03", 820, 0, "KG", ""],
  ["$NLA5111", "S62", "S6200025", "NC-Cleaner;110A(L)", "", "", "", "A500", "2026-11-01", 680, 0, "KG", ""],
];

/** 도금 행 — 개수 × 평균중량으로 소모처리량을 계산한다. [포장ID, 품목, 자재코드, 규격, 적재위치, 입고일, 현재고개수, 평균중량] */
const PLATING: [string, string, string, string, string, string, number, number][] = [
  ["$BL82101", "S10", "S1000001", "아연;SHG 99.995%", "8200", "2026-11-04", 40, 25],
  ["$BL83102", "S10", "S1000001", "아연;SHG 99.995%", "8300", "2026-11-04", 36, 25],
  ["$BL84103", "S10", "S1000006", "아연합금;ZINC-AL 0.2%", "8400", "2026-11-07", 30, 26],
  ["$BL84111", "S20", "S2000001", "합금AL;SILICON 3%", "8400", "2026-11-02", 24, 1338],
];

/** 규격 끝의 「,1250(mm)」 에서 필름폭을 읽는다. 없으면 null. */
function filmWidth(spec: string): number | null {
  const m = /,(\d{3,4})\(mm\)/.exec(spec);
  return m ? Number(m[1]) : null;
}

/** 생산필름 부재료(FCL 소모라인 필수) 품목. 현행은 TB_M30_SMTL_AFF_STD 의 SMTL_PRD_ITM_YN 이다. */
export const M30_FILM_PRD_KINDS = ["S41", "S48"];

/** 직전 소모에서 잔량을 남긴 포장ID — 현행 saveChk2(선입선출 2단계) 결과를 흉내 낸다. */
const PREV_REMAIN_IDS = new Set(["DKLBB038"]);

export const M30_CONSUME_REPORT_ROWS: M30Row[] = [
  ...RAW.map(([smtlId, smtlKndTp, smtlCd, smtlSpc, smtlClrCd, smtlLotNo, smtlSlpNm, smtlLoc, whsPstDd, curQty, prcQty, unit, insRlt]) => ({
    smtlId,
    smtlKndTp,
    smtlCd,
    smtlSpc,
    smtlClrCd,
    smtlLotNo,
    smtlSlpNm,
    smtlLoc,
    whsPstDd,
    curQty,
    prcQty,
    posCsmQty: Math.max(curQty - prcQty, 0),
    curQtyUnt: unit,
    smtlFlmWth: filmWidth(smtlSpc),
    insRlt,
    prevRemain: PREV_REMAIN_IDS.has(smtlId) ? "Y" : "",
    curCnt: null,
    avgQty: null,
  })),
  ...PLATING.map(([smtlId, smtlKndTp, smtlCd, smtlSpc, smtlLoc, whsPstDd, curCnt, avgQty]) => ({
    smtlId,
    smtlKndTp,
    smtlCd,
    smtlSpc,
    smtlClrCd: "",
    smtlLotNo: "",
    smtlSlpNm: "",
    smtlLoc,
    whsPstDd,
    curQty: curCnt * avgQty,
    prcQty: 0,
    posCsmQty: curCnt * avgQty,
    curQtyUnt: "KG",
    smtlFlmWth: null,
    insRlt: "",
    prevRemain: "",
    curCnt,
    avgQty,
  })),
];
