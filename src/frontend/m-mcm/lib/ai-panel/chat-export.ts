/** AI 대화를 파일 하나(HTML)로 만든다. 모든 글은 이스케이프하고, 바깥 주소를 부르지 않는다. */
import { parseChatText, type ChatInline, type ChatPanelItem } from "@dk-oasis/shared/chat-panel";

/** 질문마다 남기는 시각과 화면 이름. */
export interface ChatItemMeta {
  at: Date;
  screen: string | null;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = (d: Date) => `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

const TAG = { text: "", bold: "strong", code: "code" } as const;
const inline = (parts: ChatInline[]) => parts.map((p) => (TAG[p.kind] ? `<${TAG[p.kind]}>${esc(p.text)}</${TAG[p.kind]}>` : esc(p.text))).join("");
const cells = (tag: "th" | "td", row: ChatInline[][]) => `<tr>${row.map((c) => `<${tag}>${inline(c)}</${tag}>`).join("")}</tr>`;

function answerHtml(text: string): string {
  return parseChatText(text)
    .map((b) => {
      if (b.kind === "pre") return `<pre>${esc(b.text)}</pre>`;
      if (b.kind === "table") return `<table>${cells("th", b.head)}${b.rows.map((r) => cells("td", r)).join("")}</table>`;
      if (b.kind === "p") return `<p>${b.lines.map(inline).join("<br>")}</p>`;
      return `<${b.kind}>${b.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${b.kind}>`;
    })
    .join("\n");
}

function itemHtml(item: ChatPanelItem, meta: ChatItemMeta | undefined): string {
  const text = item.text ?? "";
  switch (item.kind) {
    case "user": {
      const head = ["질문", meta && time(meta.at), meta?.screen && `화면: ${meta.screen}`].filter((x): x is string => !!x);
      const images = (item.images ?? []).filter((i) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(i.url));
      return `<section class="q"><h2>${esc(head.join(" · "))}</h2><p class="pre">${esc(text)}</p>${images.map((i) => `<img src="${i.url}" alt="${esc(i.name)}">`).join("")}</section>`;
    }
    case "assistant":
      return `<section class="a">${answerHtml(text)}${item.links?.length ? `<p class="m">근거: ${esc(item.links.map((l) => l.label).join(", "))}</p>` : ""}</section>`;
    case "changes": {
      // 누른 단추처럼 되돌릴 수 없는 줄은 「되돌릴 수 없음」 을 붙이고 바꾼 값 수에 넣지 않는다(ChatPanel 과 같다).
      const changes = item.changes ?? [];
      const rows = changes.map((c) => `<li>${esc(c.fixed ? `${c.label} · 되돌릴 수 없음` : `${c.label} ${c.before || "(빈값)"} → ${c.after || "(빈값)"}`)}</li>`).join("");
      const cells = changes.filter((c) => !c.fixed).length;
      const head = [cells > 0 ? `바꾼 값 ${cells}개` : "", item.note ? esc(item.note) : ""].filter(Boolean).join(" · ");
      return `<section class="m">${head}<ul>${rows}</ul></section>`;
    }
    case "code":
      return `<details class="m"><summary>실행한 코드</summary><pre>${esc(text)}</pre></details>`;
    default:
      return `<p class="${item.kind === "error" ? "e" : "m"}">${esc(text)}</p>`;
  }
}

const STYLE = `body{max-width:860px;margin:24px auto;padding:0 16px;font:14px/1.6 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#222}
h1{font-size:18px;margin:0}h2{font-size:12px;margin:0 0 4px;color:#555;font-weight:600}
.q{margin:24px 0 8px;padding:10px 14px;background:#eef2fb;border-radius:6px}.q p{margin:0}.pre{white-space:pre-wrap}.q img{display:block;max-width:100%;margin-top:8px}
.m{color:#666;font-size:12px}.e{color:#b00020}table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}
pre{padding:8px;background:#f5f5f5;white-space:pre-wrap;overflow-wrap:anywhere}`;

/** 대화를 HTML 문서로. 화면에 남은 것만 들어간다(`truncated` = 앞부분이 빠졌는가). */
export function chatHtml(items: readonly ChatPanelItem[], meta: ReadonlyMap<string, ChatItemMeta>, now: Date, truncated = false): string {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>AI 도우미 대화 ${esc(time(now))}</title><style>${STYLE}</style></head>
<body><h1>AI 도우미 대화</h1><p class="m">내려받은 시각 ${esc(time(now))}${truncated ? " · 앞부분은 빠졌습니다" : ""}</p>
${items.map((i) => itemHtml(i, meta.get(i.id))).join("\n")}
</body></html>
`;
}

/** 받침이 있으면 「을」, 없으면 「를」. 한글로 끝나지 않으면 「을(를)」. */
function objectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (Number.isNaN(code) || code < 0 || code > 11_171) return "을(를)";
  return code % 28 === 0 ? "를" : "을";
}

/** AI 가 사용자 확인을 받고 누른 단추 — 대화에 남겨 내려받기에도 들어간다. */
/** 누른 단추 한 줄. skipped 는 묻지 않고 누른 까닭(자동 처리·이 대화에서 확인한 같은 작업). */
export const pressedLine = (label: string, at: Date, skipped?: "auto" | "again" | "picked") =>
  `AI가 [${label}]${objectParticle(label)} 눌렀습니다 — ${skipped === "auto" ? "자동 처리" : skipped === "again" ? "확인한 같은 작업" : skipped === "picked" ? "작은 화면에서 고름" : "사용자 확인"} ${pad(at.getHours())}:${pad(at.getMinutes())}`;

export const chatFileName = (now: Date) => `AI대화_${day(now).replace(/-/g, "")}_${pad(now.getHours())}${pad(now.getMinutes())}.html`;

export function downloadChat(items: readonly ChatPanelItem[], meta: ReadonlyMap<string, ChatItemMeta>, truncated: boolean): void {
  const now = new Date();
  const url = URL.createObjectURL(new Blob([chatHtml(items, meta, now, truncated)], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = chatFileName(now);
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 내려받기가 시작된 뒤에 푼다.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
