// it.gen.md — 화면 소스·OASIS 서비스·BPMN·Java·테이블·허용 동작(설계 §4.3)
import { header } from './render.mjs';
import { nameOf, pageIdOf } from './tree.mjs';

const NOTE = '자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.';
const code = (s) => `\`${s}\``;
const bullets = (xs, none) => (xs.length ? xs.map((x) => `- ${x}`) : [none]);

/** 화면 폴더 하나의 it.gen.md 글. 화면 목록에 없으면 null. */
export function renderItGen(folder, scan) {
  const pageId = pageIdOf(folder);
  const page = pageId && scan.scanPage(pageId.slice(pageId.indexOf(':') + 1));
  if (!page) return null;
  const svcs = scan.bpmnServices();
  // BPMN·Java·테이블은 화면 자기 서비스만 싣는다: OBJECT_ID 와 같은 서비스, 그리고 화면 폴더가 바로 부르면서
  // 다른 화면의 이름이 아닌 서비스. 함께 쓰는 소스로 닿은 서비스·다른 화면의 서비스는 OASIS 서비스 목록에만 남는다.
  const screens = new Set([...scan.registry.keys()].map((k) => k.split('/').pop()));
  const called = page.calls.filter((c) => svcs.has(c.service) && (c.service === folder.name || (c.direct && !screens.has(c.service))));
  const beans = new Map(); // 빈 이름 → 파일
  for (const c of called) for (const b of svcs.get(c.service).beans) beans.set(b, scan.beanFile(b));
  const beanRows = [...beans].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const bpmn = [...new Set(called.map((c) => svcs.get(c.service).path))].sort();
  const tables = scan.tablesOf([...new Set(beanRows.map(([, f]) => f).filter(Boolean))]);
  const perm = scan.allowedActions(folder.name);
  const out = [
    header(null),
    `# ${nameOf(folder)} 소스·서비스·권한 (${pageId})`,
    '',
    NOTE,
    '',
    '## 화면 소스',
    '',
    ...bullets([...(page.entry.endsWith('/page.tsx') ? [code(page.folder)] : [code(page.entry)]), ...page.shared.map((f) => `${code(f)} (함께 쓰는 소스)`)], ''),
    '',
    '## OASIS 서비스',
    '',
    ...bullets(
      page.calls.map((c) => `${code(`/api/${c.module}/oasis/${c.service}`)} — ${c.actions.length ? c.actions.map(code).join(', ') : '동작 이름을 찾지 못함'}`),
      '찾지 못했습니다.',
    ),
    '',
    '## BPMN',
    '',
    ...bullets(bpmn.map(code), '찾지 못했습니다.'),
    '',
    '## Java 서비스',
    '',
    ...bullets(beanRows.map(([b, f]) => `${code(b)} — ${f ? code(f) : '클래스를 찾지 못함'}`), '찾지 못했습니다.'),
    '',
    '## 테이블',
    '',
    ...bullets(tables.map(code), '찾지 못했습니다.'),
    '',
    '## 허용 동작',
    '',
    ...(perm
      ? bullets([...(perm.btn?.length ? [`단추: ${perm.btn.map(code).join(', ')}`] : []), ...(perm.popup?.length ? [`팝업: ${perm.popup.map(code).join(', ')}`] : [])], '없습니다.')
      : ['정해진 동작이 없습니다.']),
  ];
  return out.join('\n') + '\n';
}
