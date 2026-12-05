// 바뀐 화면 소스와 도움말 견주기(--changed) — 화면 소스가 바뀌었는데 도움말이 그대로면 알린다. 경고만 낸다.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { audienceOf, byCode } from './tree.mjs';

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
const split0 = (s) => s.split('\0').filter(Boolean);

/** 기준 ref 이후 바뀐 파일(커밋·안 커밋·새 파일). 경로는 root 기준 `/`. git 이 실패하거나 ref 를 모르면 던진다. */
export function gitChanged(root, base) {
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  } catch {
    throw new Error(`기준 ${base} 을(를) git 에서 찾지 못했습니다`);
  }
  try {
    const out = new Set([
      ...split0(git(root, ['diff', '--name-only', '--relative', '-z', `${base}...HEAD`])),
      ...split0(git(root, ['diff', '--name-only', '--relative', '-z', 'HEAD'])),
      ...split0(git(root, ['ls-files', '--others', '--exclude-standard', '-z'])),
    ]);
    return [...out].sort(byCode);
  } catch (e) {
    throw new Error(`git 으로 바뀐 파일을 읽지 못했습니다: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
}

/** 화면 소스의 모듈. src/frontend/m-mcm/… → mcm */
export const moduleOfPage = (entry) => /^src\/frontend\/m-([\w-]+)\//.exec(entry ?? '')?.[1] ?? null;

/** 빈 파일의 업무 패키지 — code-scan tablesOf 와 같은 규칙(service 폴더면 위로, 모듈 바로 아래면 그대로). */
function packageOf(file) {
  let dir = path.posix.dirname(file);
  const up = path.posix.dirname(dir);
  if (path.posix.basename(dir) === 'service' && !/\/dmes\/[a-z]+$/.test(up)) dir = up;
  return `${dir}/`;
}

/**
 * 화면별 도움말 상태.
 * - changed 가 배열이면: 소스가 바뀌었는데 도움말(user*.md·it*.md)이 그대로인 화면, 도움말이 없는 바뀐 화면을 warns 로 돌려준다.
 * - missing: 모듈 → {total, names[]} (help/screen/{모듈}/{leaf}/user.md 가 없는 화면)
 */
export function changedReport({ scan, bases, helpRel = 'help', changed = null }) {
  const reg = [...scan.registry].filter(([, entry]) => entry).sort((a, b) => byCode(a[0], b[0]));
  // 화면 폴더(page.tsx 화면만). 더 깊은 화면 폴더의 파일은 그 화면 몫이다.
  const folders = reg.filter(([, e]) => e.endsWith('/page.tsx')).map(([, e]) => `${path.posix.dirname(e)}/`);
  const ownerOf = (file) => folders.filter((d) => file.startsWith(d)).sort((a, b) => b.length - a.length)[0] ?? null;
  const helpOf = (mod, key) => {
    const leaf = key.split('/').pop();
    const f = bases.get(`${mod}:${key}`) ?? bases.get(leaf);
    return f && f.type === 'screen' && f.user.some((d) => d.file === 'user.md') ? f : null;
  };

  const missing = new Map();
  const warns = [];
  const svc = changed ? scan.bpmnServices() : null;
  const changedSet = new Set(changed ?? []);
  for (const [key, entry] of reg) {
    const mod = moduleOfPage(entry) ?? '?';
    const leaf = key.split('/').pop();
    const help = helpOf(mod, key);
    if (!missing.has(mod)) missing.set(mod, { total: 0, names: [] });
    missing.get(mod).total += 1;
    if (!help) missing.get(mod).names.push(key);
    if (!changed) continue;

    const own = entry.endsWith('/page.tsx') ? `${path.posix.dirname(entry)}/` : null;
    const hit = new Set(own ? changed.filter((c) => ownerOf(c) === own) : changedSet.has(entry) ? [entry] : []);
    const bpmn = svc.get(leaf);
    if (bpmn) {
      if (changedSet.has(bpmn.path)) hit.add(bpmn.path);
      for (const b of bpmn.beans) {
        const jf = scan.beanFile(b);
        if (!jf) continue;
        const pkg = packageOf(jf);
        for (const c of changed) if (c === jf || c.startsWith(pkg)) hit.add(c);
      }
    }
    if (!hit.size) continue;
    if (!help) {
      warns.push(`화면 ${mod}:${key} 에 도움말이 없습니다`);
      continue;
    }
    const dir = `${helpRel}/${help.dir}/`;
    const edited = changed.some((c) => c.startsWith(dir) && !c.slice(dir.length).includes('/') && audienceOf(c.slice(dir.length)));
    if (!edited) warns.push(`${helpRel}/${help.dir}: 화면 소스(${hit.size}개 파일)가 바뀌었는데 도움말을 고치지 않았습니다 — help-doc 스킬로 갱신하세요`);
  }
  return { warns: warns.sort(byCode), missing: new Map([...missing].sort((a, b) => byCode(a[0], b[0]))) };
}

/** `[build-help] 도움말 없는 화면 — mcm 29/46, mdm 3/20` */
export const missingSummary = (missing) => `[build-help] 도움말 없는 화면 — ${[...missing].map(([m, v]) => `${m} ${v.names.length}/${v.total}`).join(', ')}`;
