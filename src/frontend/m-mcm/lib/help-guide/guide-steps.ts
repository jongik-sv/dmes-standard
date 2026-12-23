/**
 * 도움말 따라 하기 — 「## 작업 순서」 절과 「## 시나리오 …」 절의 단계를 읽고, 도움말 화면에 [AI와 따라 하기] 링크를 넣는 순수 함수(설계 2026-12-18-help-guided-tasks §4·§5).
 * 화면별 설정 없이 단계 문장만 읽는다: 「X」 = 칸·목록 이름, [X] = 단추 이름.
 * 문서 보기는 http(s) 링크만 그리므로 링크는 같은 출처의 표시 주소(`…/#guide=<문서>&task=<순번>`)로 넣고 HelpLinkArea 가 누름을 가로챈다.
 */

export interface GuideStep {
  /** 1 부터. */
  no: number;
  /** 단계 글 — 링크는 글만 남긴다. */
  text: string;
  /** 「X」 이름(나온 순서, 겹침 없음) — 강조 대상. */
  names: string[];
  /** [X] 단추 이름 — 강조 대상. */
  buttons: string[];
  /** 꼭 눌러야 하는 단추(조건 없는 「…세요」 문장의 「[X]를 누르」·「[X]로 」). */
  presses: string[];
  /** 꼭 채워야 하는 칸 후보(조건 없는 「…세요」 문장에 입력·선택·수정·채우기가 있으면 그 문장의 「X」). 화면에서 입력 칸으로 찾힌 것만 검사한다. */
  fills: string[];
  /** 단계 글에 「확인」 이 있어 AI 가 덧붙여 판단하는가. */
  judge: boolean;
}

export interface GuideTask {
  /** 문서 안 순번(번호 목록이 있는 작업만 센다). */
  index: number;
  title: string;
  steps: GuideStep[];
  /** 작업 제목 줄 번호(0 부터). */
  line: number;
}

/** 따라 하기를 시작할 때 쓰는 문서 정보. */
export interface GuideDoc {
  ref: string;
  /** 문서가 설명하는 화면(`mdm:dma/termMng`). 없으면 화면을 열지 않고 지금 탭에서 한다. */
  pageId: string | null;
  /** 화면 이름. */
  name: string;
}

export const GUIDE_LIST_TITLE = "이 화면에서 할 수 있는 일";
export const GUIDE_LINK_LABEL = "AI와 따라 하기";
const MARK = "#guide=";
const TASK_SECTION = /^##\s+작업 순서\s*$/;
/** 「## 시나리오 N. …」 — 그 안의 이름 줄(「할 일」·「차단을 받았을 때」) 아래 번호 목록마다 작업 하나(2026-12-18 사용자 요청: 시나리오별 따라 하기). */
const SCENARIO_SECTION = /^##\s+(시나리오(?:\s.*?)?)\s*$/;
/** 시나리오의 기본 이름 줄 — 이 줄 아래 작업은 시나리오 제목만 쓴다. */
const SCENARIO_STEPS_LABEL = "할 일";
const LABEL_MAX = 30;
/** 번호 줄 아래 들여 쓴 줄(하위 목록) — 단계 카드 글에 붙인다. */
const DETAIL = /^\s{2,}\S/;
const H2 = /^##\s/;
const H3 = /^###\s+(.+?)\s*$/;
const STEP = /^(\d+)\.\s+(.*\S)\s*$/;
const FENCE = /^\s*(```|~~~)/;
/** 「…하면 …하세요」 처럼 조건이 붙은 문장 — 강조만 하고 꼭 할 일로 보지 않는다. */
const CONDITIONAL = /(?:으면|면[\s,]|때[:\s,]|려면|경우)/;
const PRESS = /\[([^\]]+)\](?:\s*(?:을|를)\s*(?:누르|눌러|누른)|(?:로|으로)\s)/g;
const CODE = /`[^`]*`/g;

const unique = (list: Iterable<string>): string[] => [...new Set(list)];
const all = (re: RegExp, s: string): string[] => [...s.matchAll(re)].map((m) => m[1].trim()).filter((x) => x && x !== "…");

/** 단계 글 한 줄 → 단계. */
export function analyzeStep(no: number, raw: string): GuideStep {
  const text = raw.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
  // 코드 표시 안의 「…」·[…]·마침표는 보지 않는다(화면에 뜨는 글의 예).
  const masked = text.replace(CODE, "‹code›");
  const presses: string[] = [];
  const fills: string[] = [];
  for (const sentence of masked.split(/(?<=[.!?])\s+/)) {
    if (!/세요/.test(sentence) || CONDITIONAL.test(sentence)) continue;
    presses.push(...all(PRESS, sentence));
    if (/입력|선택|수정|채우/.test(sentence)) fills.push(...all(/「([^」]+)」/g, sentence));
  }
  return {
    no,
    text,
    names: unique(all(/「([^」]+)」/g, masked)),
    buttons: unique(all(/\[([^\]]+)\]/g, masked)),
    presses: unique(presses),
    fills: unique(fills),
    judge: /확인(?!\s*없이)/.test(masked),
  };
}

/** 시나리오 절의 이름 줄 — 짧고, 문장(끝 마침표)·목록·표·링크·인용·예시가 아닌 줄. 아니면 null. */
function labelOf(line: string): string | null {
  const t = line.trim();
  if (!t || t.length > LABEL_MAX || /^\s/.test(line)) return null;
  if (/^(?:[-*+|>[!<#`~]|\d+\.|예\s*[:)])/.test(t) || /[.!?:]$/.test(t)) return null;
  return t;
}

const linkText = (s: string) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");

/**
 * 도움말의 작업 — 「## 작업 순서」 절의 `###` 작업, 「## 시나리오 …」 절의 이름 줄(없으면 시나리오 자체)마다 그 아래 번호 줄.
 * 번호 목록이 없는 작업은 뺀다. 번호 줄 아래 들여 쓴 줄은 단계 글에만 붙이고 강조·검사 대상으로 읽지 않는다.
 * 시나리오 단계는 AI 판단(judge)을 하지 않는다 — 「…확인합니다」 는 사람이 검토하는 일이라 화면으로 판정할 상태가 없다([확인] 으로 넘어간다).
 */
export function parseGuideTasks(markdown: string): GuideTask[] {
  const lines = markdown.split("\n");
  const tasks: GuideTask[] = [];
  let section: "task" | "scenario" | null = null;
  let scenario = "";
  let fence = false;
  type Draft = { no: number; main: string; detail: string[] };
  let cur: { title: string; line: number; steps: Draft[]; scenario: boolean } | null = null;
  /** 들여 쓴 줄을 붙일 단계 — 들여 쓰지 않은 다른 줄이 나오면 끊는다. */
  let open: Draft | null = null;
  const close = () => {
    if (cur && cur.steps.length > 0) {
      const steps = cur.steps.map((d) => {
        const s = analyzeStep(d.no, d.main);
        const judged = cur!.scenario ? { ...s, judge: false } : s;
        return d.detail.length > 0 ? { ...judged, text: [s.text, ...d.detail.map(linkText)].join("\n") } : judged;
      });
      tasks.push({ index: tasks.length, title: cur.title, steps, line: cur.line });
    }
    cur = null;
    open = null;
  };
  const start = (title: string, line: number) => {
    close();
    cur = { title, line, steps: [], scenario: section === "scenario" };
  };
  lines.forEach((line, i) => {
    if (FENCE.test(line)) fence = !fence;
    if (fence) return;
    if (H2.test(line)) {
      close();
      const sc = SCENARIO_SECTION.exec(line);
      section = TASK_SECTION.test(line) ? "task" : sc ? "scenario" : null;
      scenario = sc ? sc[1] : "";
      // 이름 줄 없이 바로 번호 목록이 오는 시나리오는 시나리오 제목으로 작업 하나.
      if (sc) cur = { title: scenario, line: i, steps: [], scenario: true };
      return;
    }
    if (!section) return;
    const step = STEP.exec(line);
    if (step) {
      if (cur) cur.steps.push((open = { no: cur.steps.length + 1, main: step[2], detail: [] }));
      return;
    }
    if (DETAIL.test(line)) {
      open?.detail.push(line.trim());
      return;
    }
    if (line.trim()) open = null;
    const h3 = H3.exec(line);
    if (h3) {
      start(section === "scenario" ? `${scenario} — ${h3[1]}` : h3[1], i);
      return;
    }
    if (section !== "scenario") return;
    const label = labelOf(line);
    if (label) start(label === SCENARIO_STEPS_LABEL ? scenario : `${scenario} — ${label}`, i);
  });
  close();
  return tasks;
}

/** 따라 하기 링크 주소. */
export function guideHref(origin: string, ref: string, task: number): string {
  return `${origin}/${MARK}${encodeURIComponent(ref)}&task=${task}`;
}

/** 따라 하기 링크면 문서 주소와 작업 순번. 아니면 null. */
export function parseGuideHref(href: string, origin: string): { ref: string; task: number } | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const m = /^#guide=([^&]+)&task=(\d+)$/.exec(url.hash);
  if (!m) return null;
  try {
    return { ref: decodeURIComponent(m[1]), task: Number(m[2]) };
  } catch {
    return null;
  }
}

/** 링크를 넣은 문서 — 링크를 누르면 여기서 작업을 다시 찾는다. 창을 새로 고칠 때까지 둔다. */
const docs = new Map<string, GuideDoc & { tasks: GuideTask[] }>();

export function guideTasksOf(ref: string): (GuideDoc & { tasks: GuideTask[] }) | null {
  return docs.get(ref) ?? null;
}

/**
 * 문서에 따라 하기 링크를 넣는다 — 첫 `##` 앞에 할 수 있는 일 목록, 각 작업 제목 아래에 링크 한 줄.
 * 작업이 없으면 글을 그대로 돌려준다.
 */
/** 도움말 글의 작업을 읽어 따라 하기 저장소에 올린다 — 링크를 거치지 않고 시작할 때(AI 도우미 「이 화면 할 일」). */
export function rememberGuideTasks(markdown: string, doc: GuideDoc): GuideTask[] {
  const tasks = parseGuideTasks(markdown);
  if (tasks.length > 0) docs.set(doc.ref, { ...doc, tasks });
  return tasks;
}

export function addGuideLinks(markdown: string, doc: GuideDoc, origin: string): string {
  const tasks = rememberGuideTasks(markdown, doc);
  if (tasks.length === 0) return markdown;
  const link = (t: GuideTask) => `[${GUIDE_LINK_LABEL}](${guideHref(origin, doc.ref, t.index)})`;
  const list = [
    `## ${GUIDE_LIST_TITLE}`,
    "",
    `[${GUIDE_LINK_LABEL}]를 누르면 AI 도우미가 화면에서 입력할 곳을 밝게 표시하고, 단계마다 입력을 확인한 뒤 다음 단계로 안내합니다.`,
    "",
    ...tasks.map((t) => `- **${t.title}** (${t.steps.length}단계) · ${link(t)}`),
    "",
  ];
  const byLine = new Map(tasks.map((t) => [t.line, t]));
  const out: string[] = [];
  let fence = false;
  let listed = false;
  markdown.split("\n").forEach((line, i) => {
    if (FENCE.test(line)) fence = !fence;
    if (!fence && !listed && H2.test(line)) {
      out.push(...list);
      listed = true;
    }
    out.push(line);
    const t = byLine.get(i);
    if (t) out.push("", link(t));
  });
  if (!listed) out.push("", ...list);
  return out.join("\n");
}
