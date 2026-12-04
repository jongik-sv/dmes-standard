// 도움말에 들어가면 안 되는 글 찾기 — 저장소가 공개이므로 주소·비밀번호·내부 호스트를 막는다(설계 §9.1).
import net from 'node:net';

const OCTET = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)';
const IPV4 = new RegExp(`(?<![\\d.])${OCTET}(?:\\.${OCTET}){3}(?!\\.?\\d)`, 'g');
const URL_HOST = /\b(?:https?|wss?|ftp|ldaps?):\/\/(?:[^\s/@'"`<>()]*@)?(\[[0-9a-f:]+\]|[A-Za-z0-9._-]+)/gi;
const DONGKUK_HOST = /(?<![\w./-])(?:[a-z0-9-]+\.)+dongkuk\.(?:com|co\.kr|kr|net|local)\b/gi;

/** 비밀 값처럼 보이는 「이름 = 값」. 영문 이름은 앞뒤가 이어진 이름(dbPassword)도 본다. */
const SECRET_ASSIGN =
  /(?:[A-Za-z_.-]*(?:password|passwd|pwd|secret|credential|api[_.-]?key|access[_.-]?key|private[_.-]?key|client[_.-]?key|auth[_.-]?token|access[_.-]?token)|비밀번호|비번|암호|인증 ?키|접속 ?키)["'`]?\s*(?:[:=]|은|는)\s*["'`]?([A-Za-z0-9!@#$%^&*._~+/=-]{4,})/gi;
/** 값이 아니라 자리 표시·형 이름이면 넘긴다. */
const HARMLESS = /^(?:string|text|null|true|false|undefined|varchar2?|number|boolean|password|secret|input|required|optional|\*+|x{3,}|\.{3,})[;,.]?$/i;
const KNOWN_KEYS = /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
const USERINFO_URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`<>]+:[^\s/@'"`<>]+@/gi;

function badHost(host) {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return false;
  if (h.startsWith('[')) return true;
  if (net.isIPv4(h)) return false; // IP 규칙이 따로 알린다
  if (!h.includes('.')) return true;
  return /\.(?:local|internal|intranet|lan|corp|home)$/.test(h) || /(?:^|\.)dongkuk\./.test(h);
}

/** 한 줄에서 찾은 문제. 찾은 값 자체는 알림에 싣지 않는다(빌드 기록에 남지 않게). */
function scanLine(line) {
  const out = [];
  if ([...line.matchAll(IPV4)].some((m) => m[0] !== '127.0.0.1')) out.push('IP 주소');
  if (/\bjdbc:[a-z]/i.test(line)) out.push('jdbc: 주소');
  if ([...line.matchAll(SECRET_ASSIGN)].some((m) => !HARMLESS.test(m[1]))) out.push('비밀번호·키처럼 보이는 글');
  if (line.search(KNOWN_KEYS) >= 0 || line.search(USERINFO_URL) >= 0) out.push('비밀번호·키처럼 보이는 글');
  if ([...line.matchAll(URL_HOST)].some((m) => badHost(m[1])) || line.search(DONGKUK_HOST) >= 0) out.push('내부 주소');
  return [...new Set(out)];
}

/** 글 전체 → [{line(1부터), what}] */
export function findSecrets(text) {
  return text.split(/\r?\n/).flatMap((line, i) => scanLine(line).map((what) => ({ line: i + 1, what })));
}
