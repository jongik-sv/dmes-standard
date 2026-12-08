// 생성기·검사 시험 — 작은 저장소를 임시 폴더에 만들어 돌린다.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildHelp } from './build-help.mjs';
import { kindOf } from './lib/button-scan.mjs';

const SCRIPT = fileURLToPath(new URL('./build-help.mjs', import.meta.url));
const FE = 'src/frontend';
const BE = 'src/backend/mdm';

const userMd = (over = {}, body = '# 룰 화면\n\n## 쓰는 법\n\n[저장]을 누릅니다.\n\n### 자세히\n\n글\n') => {
  const fm = { 화면: 'mdm:dme/ruleEdit', 이름: '룰 화면', 설명: '룰을 고칩니다', '찾는 말': '[의사결정표, 조건]', '다음 화면': '[ruleMng]', '아닌 때': '\n  - {일: "새로 만들기", 화면: ruleMng}', 낱말: '{무관: "조건 없는 칸(-)"}', '시험 질문': '\n  - {질문: "고치려면?", 절: "쓰는 법"}', ...over };
  return `---\n${Object.entries(fm).filter(([, v]) => v !== null).map(([k, v]) => (v.startsWith('\n') ? `${k}:${v}` : `${k}: ${v}`)).join('\n')}\n---\n${body}`;
};
const ruleMng = userMd({ 화면: 'mdm:dme/ruleMng', 이름: '룰', '다음 화면': null, '아닌 때': null, 낱말: null });
const itMd = '---\n이름: 룰 화면 개발\n설명: 개발 안내\n---\n# 룰 화면 개발\n\n## 구조\n\n글\n';

const BASE = {
  [`${FE}/m-mcm/page-components/csa/home/page.tsx`]: 'export default function P() { return null; }\n',
  [`${FE}/m-mcm/scripts/generate-page-registry.mjs`]: 'const X = [{ dir: path.resolve(ROOT, "..", "m-mdm", "pages") }];\n',
  [`${FE}/m-mcm/app/portal/module-config.ts`]: 'const S = {\n  "anl/logViewer": () =>\n    Promise.all([import("@dk-oasis/m-analog/pages/anl/logViewer")]),\n};\n',
  [`${FE}/m-analog/pages/anl/logViewer.tsx`]: 'export default 1;\n',
  [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: 'import { save } from "./api";\nimport { views } from "../../../src/shared-api";\nexport default function P() { return "저장"; }\n',
  [`${FE}/m-mdm/pages/dme/ruleEdit/api.ts`]: [
    '// 주석의 /api/mdm/oasis/ghost/save 는 세지 않는다',
    'const SERVICE = "ruleEdit";',
    'const BASE = `/api/mdm/oasis/${SERVICE}`;',
    'async function call(action: string) { return fetch(`${BASE}/${action}`); }',
    'export const save = () => call("save");',
    'export const other = () => fetch("/api/mdm/oasis/otherSvc/list");',
  ].join('\n'),
  [`${FE}/m-mdm/src/shared-api.ts`]: 'const A = "/api/mdm/oasis/viewSvc/open";\nexport function views() { return fetch(A); }\nexport function unused() { return fetch("/api/mdm/oasis/unusedSvc/x"); }\n',
  [`${FE}/m-mdm/pages/dme/ruleMng/page.tsx`]: 'export default 1;\n',
  [`${FE}/shared/src/a.ts`]: 'export const a = "조회";\n',
  [`${BE}/api/src/main/resources/services/dme/ruleEdit.bpmn`]:
    '<bpmn:process id="ruleEdit" isExecutable="true"><bpmn:exclusiveGateway id="actionGateway"/><bpmn:sequenceFlow id="f1" name="save" sourceRef="actionGateway" targetRef="t"/><bpmn:serviceTask id="t" camunda:class="ruleEditService"/></bpmn:process>',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleEditService.java`]:
    'package com.dongkuk.dmes.mdm.dme.ruleEdit.service;\nimport com.dongkuk.dmes.mdm.entity.MdmRule;\n// TB_MDM_GHOST\n@Service\npublic class RuleEditService {}\n',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/query/Q.java`]: 'class Q { String s = "SELECT 1 FROM TB_MDM_RULE_ROW"; }\n',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/entity/MdmRule.java`]: '@Table(name = "TB_MDM_RULE")\nclass MdmRule {}\n',
  'scripts/perm/obj-perm.generated.json': '{"ruleEdit":{"btn":["save","search"],"popup":[]}}',
  'help/screen/mdm/ruleEdit/user.md': userMd(),
  'help/screen/mdm/ruleEdit/user-more.md': '---\n이름: 연산자\n설명: 연산자 안내\n---\n# 연산자\n\n## 같음\n\n[룰](../ruleMng/user.md#쓰는-법)\n',
  'help/screen/mdm/ruleEdit/it.md': itMd,
  'help/screen/mdm/ruleMng/user.md': ruleMng,
  'help/widget/calc/user.md': '---\n이름: 계산기\n설명: 계산합니다\n찾는 말: [계산]\n---\n# 계산기\n\n## 쓰는 법\n\n글\n',
  'help/flow/make/user.md': '---\n이름: 룰 만들기\n설명: 룰을 만들고 확정합니다\n찾는 말: [룰 만들기]\n화면들: [ruleMng, ruleEdit]\n---\n# 룰 만들기\n\n## 차례\n\n글\n',
};

function repo(t, over = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'help-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [p, text] of Object.entries({ ...BASE, ...over })) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), text);
  }
  return root;
}
const read = (root, p) => fs.readFileSync(path.join(root, 'help', p), 'utf8');
const run = (root, ...args) => spawnSync(process.execPath, [SCRIPT, '--root', root, ...args], { encoding: 'utf8' });

test('정상: 쓰고 나면 --check 가 통과하고, 다시 돌려도 고쳐 쓰지 않는다', (t) => {
  const root = repo(t);
  const first = run(root);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(run(root, '--check').status, 0);
  const at = fs.statSync(path.join(root, 'help/index.md')).mtimeMs;
  const again = buildHelp({ root });
  assert.deepEqual([again.fails, again.written, again.removed], [[], [], []]);
  assert.equal(fs.statSync(path.join(root, 'help/index.md')).mtimeMs, at);
  for (const p of ['index.md', 'index-it.md', 'screen/mdm/ruleEdit/ai.gen.md', 'screen/mdm/ruleEdit/it.gen.md']) assert.ok(!read(root, p).includes('\r'), p);
});

test('--check 는 아무것도 쓰지 않는다', (t) => {
  const root = repo(t);
  const r = run(root, '--check');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /index\.md: 생성 파일이 없습니다/);
  assert.ok(!fs.existsSync(path.join(root, 'help/index.md')));
});

test('카드·목록·it.gen 의 글', (t) => {
  const root = repo(t);
  buildHelp({ root });
  const [head, ...card] = read(root, 'screen/mdm/ruleEdit/ai.gen.md').trimEnd().split('\n');
  const h = crypto.createHash('sha256');
  for (const p of ['screen/mdm/ruleEdit/user-more.md', 'screen/mdm/ruleEdit/user.md']) h.update(`${p}\n${read(root, p)}\n`);
  assert.equal(head, `<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=${h.digest('hex')} -->`);
  assert.deepEqual(card, [
    '# 룰 화면 (mdm:dme/ruleEdit)',
    '하는 일: 룰을 고칩니다',
    '아닌 때: 새로 만들기 → 룰(ruleMng)',
    '절:',
    '- 쓰는 법 → ruleEdit#쓰는-법',
    '- 자세히 → ruleEdit#자세히',
    '- 같음 → ruleEdit/user-more#같음',
    '다음 화면: 룰(ruleMng)',
    '낱말: 무관 = 조건 없는 칸(-)',
  ]);
  assert.match(read(root, 'flow/make/ai.gen.md'), /# 룰 만들기 \(flow:make\)\n.*\n화면 순서: 룰\(ruleMng\) → 룰 화면\(ruleEdit\)/);
  assert.match(read(root, 'index.md'), /## 마루 MDM\n\n- \[룰 화면\]\(screen\/mdm\/ruleEdit\/user\.md\)\n {2}룰을 고칩니다\n {2}찾는 말: 의사결정표, 조건\n[\s\S]*## 위젯[\s\S]*## 업무 흐름/);
  assert.match(read(root, 'index-it.md'), /- \[룰 화면 개발\]\(screen\/mdm\/ruleEdit\/it\.md\)/);
  const it = read(root, 'screen/mdm/ruleEdit/it.gen.md');
  assert.ok(it.startsWith('<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->\n'));
  for (const s of ['자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다', '`src/frontend/m-mdm/pages/dme/ruleEdit`', '`/api/mdm/oasis/ruleEdit` — `save`', '`/api/mdm/oasis/otherSvc` — `list`', '`/api/mdm/oasis/viewSvc` — `open`', 'services/dme/ruleEdit.bpmn', '`ruleEditService` — `src/backend/mdm/lib/', '`TB_MDM_RULE`', '`TB_MDM_RULE_ROW`', '단추: `save`, `search`']) assert.ok(it.includes(s), s);
  for (const s of ['ghost', 'unusedSvc', 'TB_MDM_GHOST']) assert.ok(!it.includes(s), s);
  assert.ok(!fs.existsSync(path.join(root, 'help/widget/calc/it.gen.md')));
});

test('module-config.ts 에만 있는 화면도 안다', (t) => {
  const root = repo(t, { 'help/screen/analog/logViewer/user.md': ruleMng.replace('mdm:dme/ruleMng', 'analog:anl/logViewer') });
  assert.deepEqual(buildHelp({ root }).fails, []);
  assert.match(read(root, 'screen/analog/logViewer/it.gen.md'), /m-analog\/pages\/anl\/logViewer\.tsx/);
});

test('원문이 없어진 생성 파일은 지운다', (t) => {
  const root = repo(t, { 'help/flow/make/user.md': null, 'help/flow/make/ai.gen.md': 'x\n' });
  assert.ok(buildHelp({ root, check: true }).fails.some((f) => f.includes('flow/make/ai.gen.md: 원문이 없는')));
  assert.deepEqual(buildHelp({ root }).removed, ['flow/make/ai.gen.md']);
});

test('CRLF 로 받은 원문도 같은 생성 파일', (t) => {
  const root = repo(t);
  buildHelp({ root });
  for (const p of ['screen/mdm/ruleEdit/user.md', 'screen/mdm/ruleEdit/ai.gen.md']) fs.writeFileSync(path.join(root, 'help', p), read(root, p).replace(/\n/g, '\r\n'));
  assert.deepEqual(buildHelp({ root, check: true }).fails, []);
});

test('카드가 넘치면 깊은 제목 → user-* 문서 한 줄 → 낱말 순으로 줄인다', (t) => {
  const many = (n, lv) => Array.from({ length: n }, (_, i) => `${lv} 제목 번호 ${i}\n\n글\n`).join('\n');
  const root = repo(t, {
    'help/screen/mdm/ruleEdit/user.md': userMd({ 낱말: `{무관: "${'뜻'.repeat(300)}"}` }, `# 룰\n\n## 쓰는 법\n\n${many(20, '###')}`),
    'help/screen/mdm/ruleEdit/user-more.md': `---\n이름: 연산자\n설명: 안내\n---\n# 연산자\n\n${many(40, '##')}`,
  });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.ok(card.includes('- 쓰는 법 → ruleEdit#쓰는-법') && card.includes('- 문서 「연산자」 → ruleEdit/user-more'));
  assert.ok(!card.includes('제목 번호'));
  const big = repo(t, { 'help/screen/mdm/ruleEdit/user.md': userMd({ 낱말: `{무관: "${'뜻'.repeat(900)}", 확정: "끝"}` }) });
  assert.ok(buildHelp({ root: big }).warns.some((w) => w.includes('카드에서 낱말 2개')));
});

// ── 일부러 만든 잘못 ── [이름, 바꿀 파일, 나와야 할 알림]
const ip = ['10', '1', '2', '3'].join('.');
const EDIT = 'help/screen/mdm/ruleEdit/user.md';
const WRONG = [
  ['끊긴 링크(파일)', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n[x](../없음/user.md)\n') }, /user\.md:\d+: 링크 .*의 파일이 없습니다/],
  ['끊긴 링크(절)', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n[x](user-more.md#없음)\n') }, /링크 user-more\.md#없음 의 절이 없습니다/],
  ['help 밖 링크', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n[x](../../../../docs/a.md)\n') }, /help\/ 밖입니다/],
  ['화면 목록에 없는 화면', { [EDIT]: userMd({ 화면: 'mdm:dme/nope' }) }, /mdm:dme\/nope 가 화면 목록에 없습니다/],
  ['폴더와 다른 화면', { [EDIT]: userMd({ 화면: 'mdm:dme/ruleMng' }) }, /끝 이름이 폴더\(ruleEdit\)와 다릅니다/],
  ['폴더와 다른 모듈', { [EDIT]: userMd({ 화면: 'mcm:dme/ruleEdit' }) }, /모듈이 폴더\(mdm\)와 다릅니다/],
  ['시험 질문의 절 없음', { [EDIT]: userMd({ '시험 질문': '\n  - {질문: "q", 절: "없는 절"}' }) }, /절 「없는 절」이 이 폴더의 문서에 없습니다/],
  ['화면 없음', { [EDIT]: userMd({ 화면: null }) }, /머리 정보 「화면」 칸이 없습니다/],
  ['이름 없음', { [EDIT]: userMd({ 이름: null }) }, /머리 정보 「이름」 칸이 없습니다/],
  ['it 문서의 설명 없음', { 'help/screen/mdm/ruleEdit/it.md': itMd.replace('설명: 개발 안내\n', '') }, /it\.md: 머리 정보 「설명」 칸이 없습니다/],
  ['머리 정보 자체가 없음', { [EDIT]: '# 룰\n' }, /머리 정보\(--- … ---\)가 없습니다/],
  ['머리 정보 모양', { [EDIT]: userMd({ 설명: 'a: b' }) }, /머리 정보 \d+째 줄/],
  ['설명 60자', { [EDIT]: userMd({ 설명: '가'.repeat(61) }) }, /설명이 61자입니다/],
  ['절 2,000자', { [EDIT]: userMd({}, `# 룰\n\n## 쓰는 법\n\n${'가'.repeat(2001)}\n`) }, /절 「쓰는 법」\(#쓰는-법\)이 \d+자입니다/],
  ['카드 1,000자', { [EDIT]: userMd({}, `# 룰\n\n## 쓰는 법\n\n${Array.from({ length: 60 }, (_, i) => `## 긴 제목 번호 ${i}`).join('\n\n')}\n`) }, /카드가 \d+자입니다/],
  ['IP 주소', { [EDIT]: userMd({}, `# 룰\n\n## 쓰는 법\n\n${ip} 로 갑니다\n`) }, /IP 주소를 쓸 수 없습니다/],
  ['jdbc 주소', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\njdbc:' + 'oracle:thin\n') }, /jdbc: 주소를 쓸 수 없습니다/],
  ['비밀번호', { 'help/screen/mdm/ruleEdit/it.md': `${itMd}\npassword=${'Abcd1234'}\n` }, /비밀번호·키처럼 보이는 글/],
  ['내부 주소', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\nhttp://' + 'appserver:8100/\n') }, /내부 주소를 쓸 수 없습니다/],
  ['다음 화면 없음', { [EDIT]: userMd({ '다음 화면': '[ghostMng]' }) }, /다음 화면 「ghostMng」/],
  ['아닌 때 화면 없음', { [EDIT]: userMd({ '아닌 때': '\n  - {일: "x", 화면: ghostMng}' }) }, /아닌 때의 화면 「ghostMng」/],
  ['화면들 없음', { 'help/flow/make/user.md': BASE['help/flow/make/user.md'].replace('ruleEdit]', 'ghostMng]') }, /화면들의 「ghostMng」/],
  ['위젯의 화면', { 'help/widget/calc/user.md': BASE['help/widget/calc/user.md'].replace('설명:', '화면: mdm:dme/ruleEdit\n설명:') }, /위젯·업무 흐름에는 「화면」을 쓰지 않습니다/],
  ['틀린 파일 이름', { 'help/screen/mdm/ruleEdit/README.md': '# x\n' }, /자리나 이름이 틀린 파일/],
  ['닫히지 않은 접는 칸', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n<details>\n<summary>P1</summary>\n\n글\n') }, /user\.md:\d+: 닫는 <\/details> 가 없습니다/],
  ['여는 줄 없는 접는 칸', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n글\n</details>\n') }, /여는 <details> 가 없는 <\/details> 입니다/],
  ['접는 칸 줄 모양', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n<details class="x">\n글\n</details>\n') }, /<details> 줄 모양이 틀렸습니다/],
  ['접는 칸 안 제목', { [EDIT]: userMd({}, '# 룰\n\n## 쓰는 법\n\n<details>\n<summary>P1</summary>\n\n#### 안쪽\n\n글\n</details>\n') }, /접는 칸 안에 제목 「안쪽」이 있습니다/],
];
for (const [name, over, expected] of WRONG) {
  test(`잘못: ${name}`, (t) => {
    const root = repo(t, over);
    buildHelp({ root }); // 어긋난 생성 파일 말고 이 잘못 하나만 남긴다
    const r = run(root, '--check');
    assert.equal(r.status, 1, r.stderr);
    const lines = r.stderr.split('\n').filter((l) => l.startsWith('실패'));
    assert.ok(lines.some((l) => expected.test(l)), lines.join('\n'));
    assert.ok(!lines.some((l) => l.includes('Abcd1234') || l.includes(ip)), '찾은 값을 찍지 않는다');
  });
}

test('잘못: 원문만 고치고 생성하지 않음', (t) => {
  const root = repo(t);
  buildHelp({ root });
  fs.appendFileSync(path.join(root, EDIT), '\n덧붙인 글\n');
  const { fails } = buildHelp({ root, check: true });
  assert.deepEqual(fails.map((f) => f.split(':')[0]), ['index.md', 'screen/mdm/ruleEdit/ai.gen.md']);
  // 생성 파일을 손으로 고친 것
  const root2 = repo(t);
  buildHelp({ root: root2 });
  fs.appendFileSync(path.join(root2, 'help/index-it.md'), 'x\n');
  assert.deepEqual(buildHelp({ root: root2, check: true }).fails.map((f) => f.split(':')[0]), ['index-it.md']);
});

test('경고: 찾는 말 없음, 화면 소스에 없는 이름, 예외 목록의 긴 절', (t) => {
  const root = repo(t, {
    [EDIT]: userMd({ '찾는 말': null }, `# 룰\n\n## 쓰는 법\n\n[저장]과 [조회], 「없는 단추」를 누릅니다. \`[코드]\`\n\n## 긴 절\n\n${'가'.repeat(2001)}\n`),
    'scripts/help/legacy-long.json': JSON.stringify({ 'screen/mdm/ruleEdit/user.md': ['긴-절', '낡은-절'] }),
  });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const all = r.warns.join('\n');
  assert.match(all, /「찾는 말」이 없습니다/);
  assert.match(all, /찾지 못한 이름 1개 — 「없는 단추」/);
  assert.match(all, /예외 목록에 있음/);
  assert.match(all, /user\.md#낡은-절 는 예외가 필요 없습니다/);
});

test('접는 칸: 짝 맞고 칸 안에 #~#### 제목이 없으면 통과한다(코드 칸 안 태그는 보지 않는다)', (t) => {
  const body = [
    '# 룰', '', '## 쓰는 법', '',
    '<details open>', '<summary>**P1** 조회</summary>', '',
    '| 칸 | 뜻 |', '|---|---|', '| a | b |', '',
    '##### 작은 제목은 절이 아니다', '',
    '<details>', '<summary>안쪽</summary>', '', '글', '</details>',
    '</details>', '',
    '```md', '<details>', '## 코드 칸 안', '```', '',
  ].join('\n');
  const root = repo(t, { [EDIT]: userMd({}, body) });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  assert.equal(run(root, '--check').status, 0);
});

test('legacy-long.json 은 없을 때만 만든다', (t) => {
  const root = repo(t, { 'scripts/help/legacy-long.json': '{"a":["b"]}' });
  buildHelp({ root });
  assert.equal(fs.readFileSync(path.join(root, 'scripts/help/legacy-long.json'), 'utf8'), '{"a":["b"]}');
});

test('명령줄: 모르는 옵션은 2', () => {
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--nope'], { stdio: 'pipe' }), (e) => e.status === 2);
});

const BUTTON_PAGE = [
  'import { Button } from "x";',
  'const NEW_LABEL = "***";',
  'export default function P() {',
  '  const buttons = [',
  '    { id: "s", label: "조회", onClick: a, action: "search" },',
  '    { id: "n", label: "신규", onClick: b },',
  '    { id: "v", label: "저장", onClick: c, action: "save" },',
  '    { id: "x", label: "배치 실행", onClick: d, aiPress: "never" },',
  '    { value: "A", label: "옵션 글자" },',
  '  ];',
  '  return <Button onClick={() => go()}>열기</Button>;',
  '}',
].join('\n');

test('card_skips_ai_examples: 「AI 도우미에게 시키기」 절은 카드에 싣지 않고 다른 절과 카드 길이는 그대로다', (t) => {
  const plain = repo(t);
  buildHelp({ root: plain });
  const body = '# 룰 화면\n\n## 쓰는 법\n\n[저장]을 누릅니다.\n\n### 자세히\n\n글\n\n## AI 도우미에게 시키기\n\n| 넣는 말 | 카드 |\n|---|---|\n| `저장해줘` | 1장 |\n\n### 예 하나\n\n글\n';
  const root = repo(t, { 'help/screen/mdm/ruleEdit/user.md': userMd({}, body) });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.ok(!card.includes('AI 도우미에게 시키기') && !card.includes('예 하나'));
  assert.ok(card.includes('- 쓰는 법 → ruleEdit#쓰는-법') && card.includes('- 자세히 → ruleEdit#자세히'));
  // 생성 표시(첫 줄)의 지문만 다르다.
  const tail = (x) => x.split('\n').slice(1).join('\n');
  assert.equal(tail(card), tail(read(plain, 'screen/mdm/ruleEdit/ai.gen.md')));
});

test('card_has_button_line: 단추 줄이 「절:」 앞에 선다', (t) => {
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: BUTTON_PAGE });
  buildHelp({ root });
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md').split('\n');
  const at = card.indexOf('절:');
  assert.equal(card[at - 1], '단추: 조회 · 신규 · 저장(확인) · 열기(확인)');
  assert.ok(!card.join('\n').includes('배치 실행') && !card.join('\n').includes('옵션 글자'));
});

test('button_line_kept_when_long: 카드가 넘쳐도 단추 줄은 남고 낱말·다음 화면이 먼저 빠진다', (t) => {
  const root = repo(t, {
    [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: BUTTON_PAGE,
    'help/screen/mdm/ruleEdit/user.md': userMd({ 낱말: `{무관: "${'뜻'.repeat(300)}"}` }, `# 룰\n\n## 쓰는 법\n\n${Array.from({ length: 20 }, (_, i) => `## 제목 번호 ${i}\n\n글\n`).join('\n')}`),
  });
  const r = buildHelp({ root });
  const text = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.match(text, /\n단추: 조회 · 신규 · 저장\(확인\) · 열기\(확인\)\n/);
  assert.ok(!text.includes('낱말:'));
  assert.ok(r.warns.some((w) => w.includes('낱말')));
});

test('<Button>{상수} 글</Button> 은 상수를 풀어 쓴다', (t) => {
  const page = 'const PH = "***";\nexport default function P() { return <Button size="mini">{PH} 용어 등록</Button>; }\n';
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: page });
  buildHelp({ root });
  assert.match(read(root, 'screen/mdm/ruleEdit/ai.gen.md'), /\n단추: \*\*\* 용어 등록\(확인\)\n/);
});

test('단추가 너무 많으면 낱말·다음 화면 다음에 뒤에서부터 뺀다', (t) => {
  const page = `export default function P() { return <>${Array.from({ length: 60 }, (_, i) => `<Button>단추 이름 ${i}</Button>`).join('')}</>; }\n`;
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: page });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const text = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.match(text, /\n단추: 단추 이름 0\(확인\) · 단추 이름 1\(확인\)[^\n]* · 외 \d+개\n/);
  assert.ok(r.warns.some((w) => /단추 \d+개/.test(w)));
});

const PLACE_PAGE = [
  'export default function P() {',
  '  return (',
  '    <>',
  '      <GridPanel',
  '        title="사용자 목록"',
  '        right={<Badge title={err} />}',
  '      />',
  '      <GridPanel title="보유 역할그룹" onX={() => a > b} />',
  '      <GridPanel title={dyn} />',
  '      <GridPanel title="사용자 목록" />',
  '      <Modal opened title="사용자 상세"><ModalBody title="안 센다" /></Modal>',
  '    </>',
  '  );',
  '}',
].join('\n');

test('card_has_place_line: 목록·입력 줄이 단추 줄 앞에 선다(글자 title 만, 중복 없이)', (t) => {
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: `${BUTTON_PAGE}\n${PLACE_PAGE}` });
  buildHelp({ root });
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md').split('\n');
  const at = card.indexOf('절:');
  assert.equal(card[at - 2], '목록·입력: 사용자 목록 · 보유 역할그룹 · 사용자 상세');
  assert.match(card[at - 1], /^단추: /);
});

test('place_line_kept_before_buttons: 넘치면 단추가 먼저 빠지고 목록·입력 줄은 남는다', (t) => {
  const buttons = Array.from({ length: 60 }, (_, i) => `<Button>단추 이름 ${i}</Button>`).join('');
  const page = `export default function P() { return <>${buttons}<GridPanel title="사용자 목록" /><GridPanel title="보유 역할그룹" /></>; }\n`;
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: page });
  const r = buildHelp({ root });
  const text = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.match(text, /\n목록·입력: 사용자 목록 · 보유 역할그룹\n/);
  assert.match(text, /\n단추: [^\n]* · 외 \d+개\n/);
  assert.ok(!r.warns.some((w) => w.includes('목록·입력')));
});

test('place_line_trimmed_last: 목록 이름이 너무 많으면 뒤에서부터 「외 N개」', (t) => {
  const grids = Array.from({ length: 150 }, (_, i) => `<GridPanel title="목록 이름 ${i}" />`).join('');
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: `export default function P() { return <>${grids}</>; }\n` });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  assert.match(read(root, 'screen/mdm/ruleEdit/ai.gen.md'), /\n목록·입력: 목록 이름 0 · [^\n]* · 외 \d+개\n/);
  assert.ok(r.warns.some((w) => /목록·입력 \d+개/.test(w)));
});

const FLOW_BODY = (filler) =>
  `# 룰\n\n## 쓰는 법\n\n글\n\n## 작업 순서\n\n### 다른 룰을 본떠 만들기\n\n1. 고릅니다.\n\n### 조건 바꾸기\n\n1. 바꿉니다.\n\n## 자주 나는 문제\n\n글\n${filler}`;

test('flow_line_when_subtitles_hidden: 카드가 길어 ### 제목이 빠지면 「작업 순서:」 줄로 남긴다', (t) => {
  const filler = Array.from({ length: 12 }, (_, i) => `\n## 꽤 긴 절 제목 번호 ${i}\n\n글\n\n### 아래 제목 ${i}\n\n글\n`).join('');
  const root = repo(t, { 'help/screen/mdm/ruleEdit/user.md': userMd({}, FLOW_BODY(filler)) });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md').split('\n');
  const at = card.indexOf('절:');
  assert.equal(card[at - 1], '작업 순서: 다른 룰을 본떠 만들기 · 조건 바꾸기');
  assert.ok(card.includes('- 작업 순서 → ruleEdit#작업-순서'));
  assert.ok(!card.some((l) => l.startsWith('- 조건 바꾸기')));
});

test('flow_line_absent_when_subtitles_shown: ### 제목이 절 목록에 보이면 따로 적지 않는다', (t) => {
  const root = repo(t, { 'help/screen/mdm/ruleEdit/user.md': userMd({}, FLOW_BODY('')) });
  buildHelp({ root });
  const card = read(root, 'screen/mdm/ruleEdit/ai.gen.md').split('\n');
  assert.ok(!card.some((l) => l.startsWith('작업 순서:')));
  assert.ok(card.includes('- 조건 바꾸기 → ruleEdit#조건-바꾸기'));
});

test('flow_line_kept_over_words: 넘치면 낱말이 먼저 빠지고 「작업 순서:」 줄은 남는다', (t) => {
  const filler = Array.from({ length: 16 }, (_, i) => `\n## 꽤 긴 절 제목 번호 ${i}\n\n글\n`).join('');
  const root = repo(t, { 'help/screen/mdm/ruleEdit/user.md': userMd({ 낱말: `{무관: "${'뜻'.repeat(300)}"}` }, FLOW_BODY(filler)) });
  const r = buildHelp({ root });
  const text = read(root, 'screen/mdm/ruleEdit/ai.gen.md');
  assert.ok(!text.includes('낱말:'));
  assert.match(text, /\n작업 순서: 다른 룰을 본떠 만들기 · 조건 바꾸기\n/);
  assert.ok(r.warns.some((w) => w.includes('낱말')));
});

test('body_button_kind_matches_ts: 같은 표(fixtures/button-kind.json)를 TS 시험과 나눠 쓴다', () => {
  const table = JSON.parse(fs.readFileSync(new URL('./fixtures/button-kind.json', import.meta.url), 'utf8'));
  const words = JSON.parse(fs.readFileSync(new URL('../../src/frontend/shared/src/screen-ops/button-words.json', import.meta.url), 'utf8'));
  assert.ok(table.length > 20);
  for (const { label, opts, kind } of table) assert.equal(kindOf(label, opts, words), kind, `${label} ${JSON.stringify(opts)}`);
});

test('symbol_button_named_by_aria: 기호뿐인 단추는 ariaLabel·aria-label·title 로 부르고, 이름이 없으면 뺀다', (t) => {
  const page = 'export default function P() { const b = [{ label: "▲", onClick: a }, { label: "신규", onClick: a }]; return <><Button ariaLabel="선택 역할 넣기" onClick={x}>◀</Button><Button aria-label="선택 역할 빼기">▶</Button><Button title="목록 펼치기">›</Button><Button>×</Button></>; }\n';
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: page });
  buildHelp({ root });
  assert.match(read(root, 'screen/mdm/ruleEdit/ai.gen.md'), /\n단추: 신규 · 선택 역할 넣기\(확인\) · 선택 역할 빼기\(확인\) · 목록 펼치기\(확인\)\n/);
});

test('본문 <Button> 은 읽기 이름만 바로, 나머지는 확인 — 머리 배열 단추는 기존 규칙', (t) => {
  const page = 'export default function P() { const b = [{ label: "신규", onClick: a }]; return <><Button>조회</Button><Button>추가</Button><Button aiPress="direct">분해</Button></>; }\n';
  const root = repo(t, { [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: page });
  buildHelp({ root });
  assert.match(read(root, 'screen/mdm/ruleEdit/ai.gen.md'), /\n단추: 신규 · 조회 · 추가\(확인\) · 분해\n/);
});

test('notice_post_line_in_card: 공지사항 관리 카드에 「공지 올리기」 뜻 줄이 남는다(13d T, #19·#28)', () => {
  const card = fs.readFileSync(new URL('../../help/screen/mcm/noticeMgmt/ai.gen.md', import.meta.url), 'utf8');
  const words = card.split('\n').find((l) => l.startsWith('낱말: ')) ?? '';
  assert.match(words, /공지 올리기 = [^/]*게시중[^/]*게시시작일 오늘[^/]*상단 고정/);
});

// ── 담당자(help/contacts.md · user.md 「담당자」) ──────────────────────────
const CONTACTS = '---\n기본:\n  - {이름: 기본(샘플), 부서: 정보기술팀, 전화: "1001"}\nmdm:\n  - {이름: 기준(샘플), 부서: MDM 운영팀, 전화: "2001", 메일: sample@example.com}\n---\n# 담당자\n';
const contactOf = (root, p) => read(root, p).split('\n').find((l) => l.startsWith('담당자: ')) ?? null;

test('contact_inherit: 화면 user.md → 모듈 → 기본 순서로 찾아 카드 「하는 일」 다음 줄에 싣는다', (t) => {
  const root = repo(t, {
    'help/contacts.md': CONTACTS,
    [EDIT]: userMd({ 담당자: '\n  - {이름: 화면(샘플), 부서: 룰팀, 전화: "내선 2002"}\n  - {이름: 부(샘플), 전화: "02-123-4567"}' }),
  });
  const r = run(root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(run(root, '--check').status, 0);
  assert.equal(read(root, 'screen/mdm/ruleEdit/ai.gen.md').split('\n')[3], '담당자: 화면(샘플) · 룰팀 · ☎ 내선 2002 / 부(샘플) · ☎ 02-123-4567');
  assert.equal(contactOf(root, 'screen/mdm/ruleMng/ai.gen.md'), '담당자: 기준(샘플) · MDM 운영팀 · ☎ 2001 · sample@example.com');
  assert.equal(contactOf(root, 'widget/calc/ai.gen.md'), '담당자: 기본(샘플) · 정보기술팀 · ☎ 1001');
  assert.equal(contactOf(root, 'flow/make/ai.gen.md'), '담당자: 기본(샘플) · 정보기술팀 · ☎ 1001');
  // 지문에 contacts.md 가 든다 — 담당자만 고쳐도 카드가 어긋난다
  fs.writeFileSync(path.join(root, 'help/contacts.md'), CONTACTS.replace('"1001"', '"1009"'));
  assert.ok(buildHelp({ root, check: true }).fails.some((f) => f.startsWith('widget/calc/ai.gen.md')));
});

test('contact_empty: 담당자 원문이 없으면 카드에 담당자 줄이 없고, 모듈이 없으면 기본을 쓴다', (t) => {
  const root = repo(t);
  buildHelp({ root });
  assert.equal(contactOf(root, 'screen/mdm/ruleEdit/ai.gen.md'), null);
  const root2 = repo(t, { 'help/contacts.md': '---\n기본:\n  - {이름: 기본(샘플), 전화: "1001"}\nmls:\n  - {이름: 물류(샘플), 전화: "3001"}\n---\n' });
  buildHelp({ root: root2 });
  assert.equal(contactOf(root2, 'screen/mdm/ruleMng/ai.gen.md'), '담당자: 기본(샘플) · ☎ 1001');
  // 빈 목록은 위 단계를 쓴다
  const root3 = repo(t, { 'help/contacts.md': '---\n기본: []\n---\n', [EDIT]: userMd({ 담당자: '[]' }) });
  const r3 = buildHelp({ root: root3 });
  assert.deepEqual(r3.fails, []);
  assert.equal(contactOf(root3, 'screen/mdm/ruleEdit/ai.gen.md'), null);
});

test('contact_not_in_card_budget: 담당자 줄은 카드 1,000자에 세지 않는다', (t) => {
  const root = repo(t, { 'help/contacts.md': CONTACTS });
  const plain = repo(t);
  buildHelp({ root });
  buildHelp({ root: plain });
  const body = (r) => read(r, 'screen/mdm/ruleEdit/ai.gen.md').split('\n').slice(1).filter((l) => !l.startsWith('담당자: ')).join('\n');
  assert.equal(body(root), body(plain));
});

test('contact_list: flow/contacts 카드에 기본 → 모듈 전체 → 자기 담당자가 있는 화면 순서로 모든 담당자를 싣는다', (t) => {
  const FLOW = '---\n화면들: [ruleMng]\n이름: 담당자 목록\n설명: 담당자를 찾습니다\n찾는 말: [담당자, 연락처, 전화번호]\n---\n# 담당자 목록\n\n## 전체 담당자\n\n<!-- 담당자 표: build-help 가 채운다. 직접 고치지 않는다 -->\n<!-- /담당자 표 -->\n\n## 찾는 순서\n\n글\n';
  const root = repo(t, {
    'help/contacts.md': CONTACTS,
    'help/flow/contacts/user.md': FLOW,
    [EDIT]: userMd({ 담당자: '\n  - {이름: 화면(샘플), 전화: "2002"}' }),
  });
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const card = read(root, 'flow/contacts/ai.gen.md').split('\n');
  assert.deepEqual(card.slice(3, 7), [
    '담당자 목록(찾는 순서: 화면 → 모듈 → 기본):',
    '- 기본(모든 화면): 기본(샘플) · 정보기술팀 · ☎ 1001',
    '- 마루 MDM(mdm) 화면 전체: 기준(샘플) · MDM 운영팀 · ☎ 2001 · sample@example.com',
    '- 룰 화면 화면(ruleEdit): 화면(샘플) · ☎ 2002',
  ]);
  // 목록 카드는 화면 순서 줄·자기 담당자 줄을 싣지 않는다(범위가 헷갈린다)
  assert.ok(!card.some((l) => l.startsWith('화면 순서: ') || l.startsWith('담당자: ')));
  // 문서(user.md)의 표 자리에도 같은 목록을 표로 채운다
  const doc = fs.readFileSync(path.join(root, 'help/flow/contacts/user.md'), 'utf8');
  assert.ok(doc.includes('| 범위 | 이름 | 부서 | 전화 | 메일 |'));
  assert.ok(doc.includes('| 룰 화면 화면(ruleEdit) | 화면(샘플) |  | 2002 |  |'));
  assert.deepEqual(buildHelp({ root, check: true }).fails, []);
  // 다른 화면의 담당자만 바꿔도 목록 카드가 어긋난 것으로 잡힌다
  fs.writeFileSync(path.join(root, 'help', EDIT.replace(/^help\//, '')), userMd({ 담당자: '\n  - {이름: 화면(샘플), 전화: "2009"}' }));
  assert.ok(buildHelp({ root, check: true }).fails.some((f) => f.startsWith('flow/contacts/ai.gen.md')));
  assert.ok(buildHelp({ root, check: true }).fails.some((f) => f.startsWith('flow/contacts/user.md: 담당자 표가')));
  // 담당자 원문이 없으면 목록 줄도 없고 화면 순서 줄을 싣는다
  const plain = repo(t, { 'help/flow/contacts/user.md': FLOW });
  buildHelp({ root: plain });
  assert.ok(read(plain, 'flow/contacts/ai.gen.md').includes('화면 순서: 룰(ruleMng)'));
  // 표 자리가 없으면 실패로 알린다
  const bare = repo(t, { 'help/contacts.md': CONTACTS, 'help/flow/contacts/user.md': FLOW.replace(/<!--[^\n]*-->\n/g, '') });
  assert.ok(buildHelp({ root: bare }).fails.some((f) => f.includes('담당자 표 자리')));
});

const WRONG_CONTACT = [
  ['전화 모양', { [EDIT]: userMd({ 담당자: '\n  - {이름: 가(샘플), 전화: "곧 알림"}' }) }, /user\.md: 「담당자」 1째 줄: 전화 「곧 알림」 모양이 틀렸습니다/],
  ['이름 없음', { [EDIT]: userMd({ 담당자: '\n  - {부서: 팀, 전화: "1001"}' }) }, /「담당자」 1째 줄: 「이름」이 없습니다/],
  ['전화 없음', { [EDIT]: userMd({ 담당자: '\n  - {이름: 가(샘플)}' }) }, /「담당자」 1째 줄: 「전화」가 없습니다/],
  ['모르는 칸', { [EDIT]: userMd({ 담당자: '\n  - {이름: 가(샘플), 전화: "1001", 사번: "9"}' }) }, /모르는 칸 「사번」/],
  ['메일 모양', { [EDIT]: userMd({ 담당자: '\n  - {이름: 가(샘플), 전화: "1001", 메일: 없음}' }) }, /메일 「없음」 모양이 틀렸습니다/],
  ['목록 아님', { [EDIT]: userMd({ 담당자: '가(샘플)' }) }, /「담당자」은 - \{이름/],
  ['따옴표 없는 4자리', { [EDIT]: userMd({ 담당자: '\n  - {이름: 가(샘플), 전화: 1001}' }) }, /「1001」는 글자로 읽히지 않습니다/],
  ['contacts.md 키', { 'help/contacts.md': '---\n공통:\n  - {이름: 가(샘플), 전화: "1001"}\n---\n' }, /contacts\.md: 키 「공통」는/],
  ['contacts.md 전화', { 'help/contacts.md': '---\nmdm:\n  - {이름: 가(샘플), 전화: "x"}\n---\n' }, /contacts\.md: 「mdm」 1째 줄: 전화 「x」/],
];
for (const [name, over, expected] of WRONG_CONTACT) {
  test(`잘못(담당자): ${name}`, (t) => {
    const root = repo(t, over);
    buildHelp({ root });
    const r = run(root, '--check');
    assert.equal(r.status, 1, r.stderr);
    const lines = r.stderr.split('\n').filter((l) => l.startsWith('실패'));
    assert.ok(lines.some((l) => expected.test(l)), lines.join('\n'));
  });
}
