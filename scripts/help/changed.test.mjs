// --changed 시험 — 임시 git 저장소에서 화면 소스·도움말을 바꿔 경고를 본다.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./build-help.mjs', import.meta.url));
const FE = 'src/frontend';
const BE = 'src/backend/mdm';

const userMd = (pageId, name) => `---\n화면: ${pageId}\n이름: ${name}\n설명: ${name} 안내\n찾는 말: [${name}]\n---\n# ${name}\n\n## 쓰는 법\n\n글\n`;

const BASE = {
  [`${FE}/m-mcm/page-components/csa/home/page.tsx`]: 'export default function P() { return null; }\n',
  [`${FE}/m-mcm/scripts/generate-page-registry.mjs`]: 'const X = [{ dir: path.resolve(ROOT, "..", "m-mdm", "pages") }];\n',
  [`${FE}/m-mdm/pages/dme/ruleEdit/page.tsx`]: 'export default function P() { return null; }\n',
  [`${FE}/m-mdm/pages/dme/ruleEdit/grid.tsx`]: 'export const g = 1;\n',
  [`${FE}/m-mdm/pages/dme/ruleMng/page.tsx`]: 'export default 1;\n',
  [`${BE}/api/src/main/resources/services/dme/ruleEdit.bpmn`]:
    '<bpmn:process id="ruleEdit" isExecutable="true"><bpmn:serviceTask id="t" camunda:class="ruleEditService"/></bpmn:process>',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleEditService.java`]: '@Service\npublic class RuleEditService {}\n',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/query/Q.java`]: 'class Q {}\n',
  [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/other/Other.java`]: 'class Other {}\n',
  'help/screen/mdm/ruleEdit/user.md': userMd('mdm:dme/ruleEdit', '룰 화면'),
  'help/screen/mdm/ruleMng/user.md': userMd('mdm:dme/ruleMng', '룰'),
};

const git = (root, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, stdio: 'pipe' });
const run = (root, ...args) => spawnSync(process.execPath, [SCRIPT, '--root', root, ...args], { encoding: 'utf8' });
const write = (root, p, text) => {
  fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
  fs.writeFileSync(path.join(root, p), text);
};

/** 생성 파일까지 만든 저장소를 커밋하고 `base` 가지를 단다. */
function repo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'help-changed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [p, text] of Object.entries(BASE)) write(root, p, text);
  assert.equal(run(root).status, 0);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--no-verify', '-m', 'base');
  git(root, 'branch', 'base');
  return root;
}
const commit = (root) => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--no-verify', '-m', 'change');
};
const STALE = /help\/screen\/mdm\/ruleEdit: 화면 소스\((\d+)개 파일\)가 바뀌었는데 도움말을 고치지 않았습니다/;

test('바뀐 것이 없으면 경고가 없고, 도움말 없는 화면을 모듈별로 센다', (t) => {
  const root = repo(t);
  const r = run(root, '--check', '--changed', 'base');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /바뀌었는데|도움말이 없습니다/);
  assert.match(r.stdout, /\[build-help\] 도움말 없는 화면 — mcm 1\/1, mdm 0\/2/);
  assert.match(r.stdout, /^ {2}mcm: csa\/home$/m);
  // --changed 가 없으면 목록은 찍지 않는다
  assert.doesNotMatch(run(root, '--check').stdout, /mcm: csa\/home/);
});

test('화면 소스만 바뀌면 경고, 도움말도 고치면 경고가 없다. 종료 코드는 그대로', (t) => {
  const root = repo(t);
  write(root, `${FE}/m-mdm/pages/dme/ruleEdit/grid.tsx`, 'export const g = 2;\n');
  commit(root);
  write(root, `${FE}/m-mdm/pages/dme/ruleEdit/new.tsx`, 'export const n = 1;\n'); // 안 커밋한 새 파일도 센다
  let r = run(root, '--check', '--changed', 'base');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(STALE.exec(r.stderr)?.[1], '2');
  assert.doesNotMatch(r.stderr, /ruleMng: 화면 소스/);

  // 생성 파일(*.gen.md)만 바뀐 것은 고친 것으로 치지 않는다
  write(root, 'help/screen/mdm/ruleEdit/it.gen.md', 'x\n');
  assert.match(run(root, '--changed', 'base').stderr, STALE);

  write(root, 'help/screen/mdm/ruleEdit/user.md', `${BASE['help/screen/mdm/ruleEdit/user.md']}\n더함\n`);
  r = run(root, '--changed', 'base');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, STALE);
});

test('BPMN·빈 파일·업무 패키지가 바뀌어도 화면이 바뀐 것으로 본다. 다른 패키지는 아니다', (t) => {
  for (const [file, hit] of [
    [`${BE}/api/src/main/resources/services/dme/ruleEdit.bpmn`, true],
    [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleEditService.java`, true],
    [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/query/Q.java`, true],
    [`${BE}/lib/src/main/java/com/dongkuk/dmes/mdm/dme/other/Other.java`, false],
  ]) {
    const root = repo(t);
    write(root, file, `${BASE[file]}// 바꿈\n`);
    const r = run(root, '--check', '--changed', 'base');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(STALE.test(r.stderr), hit, file);
  }
});

test('도움말이 없는 화면의 소스가 바뀌면 경고', (t) => {
  const root = repo(t);
  write(root, `${FE}/m-mcm/page-components/csa/home/page.tsx`, 'export default function P() { return 1; }\n');
  const r = run(root, '--check', '--changed', 'base');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /경고 화면 mcm:csa\/home 에 도움말이 없습니다/);
});

test('모르는 ref·값 없는 --changed·git 저장소가 아님 → 종료 코드 2', (t) => {
  const root = repo(t);
  const bad = run(root, '--check', '--changed', 'no-such-ref');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /기준 no-such-ref 을\(를\) git 에서 찾지 못했습니다/);
  assert.equal(run(root, '--check', '--changed').status, 2);
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'help-nogit-'));
  t.after(() => fs.rmSync(plain, { recursive: true, force: true }));
  for (const [p, text] of Object.entries(BASE)) write(plain, p, text);
  assert.equal(run(plain, '--check', '--changed', 'HEAD').status, 2);
});
