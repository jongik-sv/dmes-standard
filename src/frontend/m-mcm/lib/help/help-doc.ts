"use client";

/**
 * 도움말(OASIS helpDoc) 호출 — 화면 「도움말」, 위젯 「?」, 「도움말」 화면, AI 채팅창이 함께 쓴다(설계 2026-12-04-help-docs §5·§8).
 * 사용자 문서는 read, IT 문서는 readIt 이다. 부르기 전에 useHelpAccess 로 권한을 보고, 403 을 정상 흐름으로 쓰지 않는다.
 */
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { createJsonApiClient } from "@/lib/http/json-api-client";

export type HelpAudience = "user" | "it";

export interface HelpIndexItem {
  ref: string;
  objectId: string | null;
  pageId: string | null;
  name: string;
  desc: string;
  group: string;
  type: "screen" | "widget" | "flow";
  keywords: string[];
}
export interface HelpFindItem {
  ref: string;
  pageId: string | null;
  name: string;
  desc: string;
  hit: { ref: string; title: string } | null;
}
/** 도움말 담당자 — 화면 user.md 「담당자」 → help/contacts.md 모듈 → 「기본」 순서로 서버가 찾는다. */
export interface HelpContact {
  name: string;
  dept?: string;
  phone: string;
  mail?: string;
}
export interface HelpCard {
  ref: string;
  name: string;
  pageId: string | null;
  text: string;
  /** 없으면 빈 목록(예전 서버는 칸이 없다). */
  contacts?: HelpContact[];
}
export interface HelpSection {
  ref: string;
  name: string;
  title: string;
  text: string;
  next: string | null;
}
export interface HelpDocument extends HelpCard {
  docs: { ref: string; name: string }[];
  sections: { ref: string; title: string; level: number }[];
}

/** 없는 문서와 볼 수 없는 문서에 같은 문구를 쓴다(서버 문구와 같음). */
export const HELP_NOT_FOUND = "볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.";

const api = createJsonApiClient();
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 응답 봉투를 푼다. 서버가 거절했으면 서버 문구로 던지고, 없는 문서(found=false)면 null. */
export function unwrapHelp(res: unknown): Record<string, unknown> | null {
  const env = isRecord(res) ? res : {};
  const meta = isRecord(env.meta) ? env.meta : {};
  if (meta.success === false) throw new Error(typeof meta.message === "string" && meta.message.trim() ? meta.message : "도움말을 불러오지 못했습니다.");
  const data = isRecord(env.data) ? env.data : {};
  const out = isRecord(data.result) ? data.result : data;
  return out.found === false ? null : out;
}

async function call(audience: HelpAudience, params: { kind: string; ref?: string; q?: string }, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
  const action = audience === "it" ? "readIt" : "read";
  return unwrapHelp(await api.request<unknown>(`/api/mcm/oasis/helpDoc/${action}`, { method: "POST", body: { meta: { menuId: "helpDoc" }, params }, signal }));
}

const items = <T>(out: Record<string, unknown> | null): T[] => (out && Array.isArray(out.items) ? (out.items as T[]) : []);

export async function fetchHelpIndex(audience: HelpAudience, signal?: AbortSignal): Promise<HelpIndexItem[]> {
  return items<HelpIndexItem>(await call(audience, { kind: "index" }, signal));
}
export async function findHelp(q: string, audience: HelpAudience, signal?: AbortSignal): Promise<HelpFindItem[]> {
  return items<HelpFindItem>(await call(audience, { kind: "find", q: q.slice(0, 200) }, signal));
}
export async function fetchHelpCard(ref: string, audience: HelpAudience, signal?: AbortSignal): Promise<HelpCard | null> {
  return (await call(audience, { kind: "card", ref }, signal)) as HelpCard | null;
}
export async function fetchHelpSection(ref: string, audience: HelpAudience, signal?: AbortSignal): Promise<HelpSection | null> {
  return (await call(audience, { kind: "section", ref }, signal)) as HelpSection | null;
}

/** 담당자 한 줄 — 「홍길동(샘플) · 정보기술팀 · ☎ 1001 · sample@example.com」. 여럿이면 「 / 」로 잇는다. 없으면 "". */
export function contactText(contacts: readonly HelpContact[] | undefined): string {
  const valid = (contacts ?? []).filter((c) => c && typeof c.name === "string" && c.name.trim() && typeof c.phone === "string" && c.phone.trim());
  return valid.map((c) => [c.name, c.dept, `☎ ${c.phone}`, c.mail].filter((x) => typeof x === "string" && x.trim()).join(" · ")).join(" / ");
}

/**
 * 문서 글 맨 위(# 제목 바로 아래)에 담당자 줄을 인용 칸으로 넣는다 — 모든 도움말 보기(모달·「도움말」 화면·위젯 「?」)가 같은 글을 쓴다.
 * 담당자가 없으면 글을 그대로 둔다(아무것도 보이지 않는다). 마크다운 기호는 글자로 바꿔 서식이 생기지 않게 한다.
 */
export function withContacts(text: string, contacts: readonly HelpContact[] | undefined): string {
  const who = contactText(contacts).replace(/([\\`*_[\]<>#|~])/g, "\\$1");
  if (!who) return text;
  const line = `> **담당자** ${who}`;
  const head = /^(\uFEFF?\s*(?:<!--[\s\S]*?-->[ \t]*\n)?\s*#[ \t]+[^\n]*)(?:\n|$)/.exec(text);
  if (!head) return `${line}\n\n${text}`;
  const rest = text.slice(head[0].length).replace(/^\n+/, "");
  return `${head[1]}\n\n${line}\n\n${rest}`;
}

/** 문서 전체 — 탭을 닫을 때까지 기억한다(사용자별). 실패는 기억하지 않는다. */
const docCache = new Map<string, Promise<HelpDocument | null>>();

export function loadHelpDoc(ref: string, audience: HelpAudience, userId = ""): Promise<HelpDocument | null> {
  const key = `${userId}\n${audience}\n${ref}`;
  const hit = docCache.get(key);
  if (hit) return hit;
  const p = (call(audience, { kind: "doc", ref }) as Promise<HelpDocument | null>).then((doc) =>
    doc ? { ...doc, text: withContacts(doc.text, doc.contacts) } : null
  );
  docCache.set(key, p);
  p.then((doc) => { if (!doc) docCache.delete(key); }, () => docCache.delete(key));
  return p;
}

export interface HelpAccess {
  /** 권한 확인이 끝났는가. 끝나기 전에는 read·readIt 이 모두 false 다. */
  ready: boolean;
  read: boolean;
  readIt: boolean;
  userId: string;
}

/** 내 helpDoc 권한. 탭을 숨기는 안내용이고, 막는 것은 서버다. */
export function useHelpAccess(): HelpAccess {
  const rbac = useUserButtonRbac();
  const has = (action: string) => !rbac.isLoading && canDoButton(rbac, "helpDoc", action);
  return { ready: !rbac.isLoading, read: has("read"), readIt: has("readIt"), userId: rbac.userId };
}
