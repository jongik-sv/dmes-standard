import type { DefectImage } from "../defectImgMng/types";

/**
 * 불량 이미지 관리 표본 — 모두 지어낸 값이다. 그림도 실제 사진이 아니라 코드로 그린 도형이며 「표본」 글자를 넣었다.
 */

/** 같은 번호면 늘 같은 그림이 나오게 하는 간단한 난수. */
function seeded(seed: number) {
  let n = seed * 9301 + 49297;
  return (min: number, max: number) => {
    n = (n * 9301 + 49297) % 233280;
    return Math.round(min + (n / 233280) * (max - min));
  };
}

function defectShape(defectTp: string, seed: number): string {
  const r = seeded(seed);
  const repeat = (count: number, draw: () => string) => Array.from({ length: count }, draw).join("");
  switch (defectTp) {
    case "SCRATCH":
      return repeat(3, () => {
        const x = r(40, 180);
        const y = r(40, 170);
        return `<path d="M${x} ${y}l${r(70, 120)} ${r(-20, 30)}" stroke="#4b5563" stroke-width="${r(1, 3)}" stroke-linecap="round"/>`;
      });
    case "DENT":
      return repeat(2, () => `<ellipse cx="${r(70, 250)}" cy="${r(60, 180)}" rx="${r(14, 28)}" ry="${r(9, 18)}" fill="#6b7280" stroke="#f3f4f6" stroke-width="3"/>`);
    case "STAIN":
      return repeat(5, () => `<circle cx="${r(80, 230)}" cy="${r(60, 180)}" r="${r(12, 34)}" fill="#92734a" opacity="0.35"/>`);
    case "COATING":
      return repeat(3, () => `<rect x="${r(40, 220)}" y="${r(40, 160)}" width="${r(24, 60)}" height="${r(12, 34)}" rx="8" fill="#374151" opacity="0.75"/>`);
    default:
      return repeat(9, () => `<circle cx="${r(40, 280)}" cy="${r(30, 200)}" r="${r(2, 6)}" fill="#111827"/>`);
  }
}

function sampleImage(defectTp: string, seed: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" width="640" height="480">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d1d5db"/><stop offset="1" stop-color="#9ca3af"/></linearGradient></defs>` +
    `<rect width="320" height="240" fill="url(#g)"/>${defectShape(defectTp, seed)}` +
    `<text x="308" y="228" text-anchor="end" font-family="sans-serif" font-size="16" fill="#ffffff">표본</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

type Seed = [coilNo: string, lineCd: string, defectTp: string, photoDd: string, regUser: string, remark: string];

const SEEDS: Seed[] = [
  ["SMP2612001", "CGL2", "COATING", "2026-12-22", "작업자A", "가장자리 쪽 미도금"],
  ["SMP2612001", "CGL2", "SCRATCH", "2026-12-22", "작업자A", ""],
  ["SMP2612004", "CCL3", "FOREIGN", "2026-12-21", "작업자B", "도막 안 이물"],
  ["SMP2612007", "CR1", "DENT", "2026-12-19", "작업자C", "롤 자국으로 추정"],
  ["SMP2612009", "PL1", "STAIN", "2026-12-18", "작업자D", ""],
  ["SMP2612011", "CGL3", "COATING", "2026-12-17", "작업자A", ""],
  ["SMP2612012", "CCL3", "SCRATCH", "2026-12-15", "작업자B", "권취 때 발생"],
  ["SMP2612015", "CR1", "SCRATCH", "2026-12-14", "작업자C", ""],
  ["SMP2612018", "PL1", "STAIN", "2026-12-11", "작업자D", "산 얼룩"],
  ["SMP2612020", "CGL2", "DENT", "2026-12-09", "작업자A", ""],
  ["SMP2612023", "CCL3", "FOREIGN", "2026-12-05", "작업자B", ""],
  ["SMP2612025", "CGL3", "STAIN", "2026-12-02", "작업자C", ""],
];

export const DEFECT_IMAGES: DefectImage[] = SEEDS.map(([coilNo, lineCd, defectTp, photoDd, regUser, remark], i) => {
  const no = String(i + 1).padStart(2, "0");
  return {
    id: `sample-${no}`,
    src: sampleImage(defectTp, i + 1),
    fileName: `sample_${no}.jpg`,
    fileSize: 1_200_000 + i * 137_000,
    coilNo, lineCd, defectTp, photoDd, regUser, remark,
  };
});
