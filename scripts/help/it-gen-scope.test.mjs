// it.gen.md 범위 시험 — 화면 자기 것만 싣는다. 다른 화면의 모듈·만들어진 등록부(lib/generated)의 동적 import 로 닿은 서비스는 싣지 않는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildHelp } from './build-help.mjs';

const FE = 'src/frontend/m-mcm';
const BE = 'src/backend/mcm';
const JAVA = `${BE}/lib/src/main/java/com/dongkuk/dmes/mcm/csa`;
const RES = `${BE}/api/src/main/resources/services/csa`;

const bpmn = (id, action) =>
  `<bpmn:process id="${id}" isExecutable="true"><bpmn:exclusiveGateway id="actionGateway"/><bpmn:sequenceFlow id="f1" name="${action}" sourceRef="actionGateway" targetRef="t"/><bpmn:serviceTask id="t" camunda:class="${id}Service"/></bpmn:process>`;
const javaSvc = (pkg, cls, table) => `package com.dongkuk.dmes.mcm.csa.${pkg}.service;\n@Service\npublic class ${cls} { String q = "SELECT 1 FROM ${table}"; }\n`;
const userMd = (screen, name) =>
  `---\n화면: ${screen}\n이름: ${name}\n설명: ${name} 설명\n찾는 말: [${name}]\n시험 질문:\n  - {질문: "저장하려면?", 절: "쓰는 법"}\n---\n# ${name}\n\n## 쓰는 법\n\n[저장]을 누릅니다.\n`;

const FILES = {
  // 화면 A — 자기 서비스(objA), 자기 하위 폴더가 부르는 둘째 서비스(objAHist), 다른 화면 B 의 api, 만들어진 등록부, 공통 도우미.
  [`${FE}/page-components/csa/objA/page.tsx`]: [
    'import { saveA } from "./api";',
    'import { loadHist } from "./hist/api";',
    'import { searchB } from "@/page-components/csa/objB/api";',
    'import { PAGE_REGISTRY_KEYS } from "@/lib/generated/page-registry";',
    'import { runShared } from "@/lib/http/shared-call";',
    'export default function P() { return [saveA, loadHist, searchB, PAGE_REGISTRY_KEYS, runShared, "저장"]; }',
  ].join('\n'),
  [`${FE}/page-components/csa/objA/api.ts`]: 'export const saveA = () => fetch("/api/mcm/oasis/objA/save");\n',
  [`${FE}/page-components/csa/objA/hist/api.ts`]: 'export const loadHist = () => fetch("/api/mcm/oasis/objAHist/search");\n',
  // 화면 B — 다른 화면. A 가 B 의 api 를 가져다 써도 B 의 서비스는 A 의 것이 아니다.
  [`${FE}/page-components/csa/objB/page.tsx`]: 'import { searchB } from "./api";\nexport default function P() { return searchB; }\n',
  [`${FE}/page-components/csa/objB/api.ts`]: 'export const searchB = () => fetch("/api/mcm/oasis/objB/search");\n',
  // 화면 C — 등록부의 동적 import 로만 닿는다.
  [`${FE}/page-components/csa/objC/page.tsx`]: 'export default function P() { return fetch("/api/mcm/oasis/objC/run"); }\n',
  // 만들어진 화면 등록부(실제 lib/generated/page-registry.ts 모양).
  [`${FE}/lib/generated/page-registry.ts`]: [
    'export const PAGE_REGISTRY: Record<string, () => Promise<{ default: unknown }>> = {',
    '  "csa/objA": () => import("@/page-components/csa/objA/page"),',
    '  "csa/objB": () => import("@/page-components/csa/objB/page"),',
    '  "csa/objC": () => import("@/page-components/csa/objC/page"),',
    '};',
    'export const PAGE_REGISTRY_KEYS: ReadonlyArray<string> = Object.keys(PAGE_REGISTRY);',
  ].join('\n'),
  // 공통 도우미 — 따라가서 호출은 OASIS 목록에 싣는다(BPMN 은 싣지 않는다).
  [`${FE}/lib/http/shared-call.ts`]: 'export const runShared = () => fetch("/api/mcm/oasis/sharedSvc/run");\n',
  [`${RES}/objA.bpmn`]: bpmn('objA', 'save'),
  [`${RES}/objAHist.bpmn`]: bpmn('objAHist', 'search'),
  [`${RES}/objB.bpmn`]: bpmn('objB', 'search'),
  [`${RES}/objC.bpmn`]: bpmn('objC', 'run'),
  [`${RES}/sharedSvc.bpmn`]: bpmn('sharedSvc', 'run'),
  [`${JAVA}/objA/service/ObjAService.java`]: javaSvc('objA', 'ObjAService', 'TB_MCM_OBJ_A'),
  [`${JAVA}/objAHist/service/ObjAHistService.java`]: javaSvc('objAHist', 'ObjAHistService', 'TB_MCM_OBJ_A_HIST'),
  [`${JAVA}/objB/service/ObjBService.java`]: javaSvc('objB', 'ObjBService', 'TB_MCM_OBJ_B'),
  [`${JAVA}/objC/service/ObjCService.java`]: javaSvc('objC', 'ObjCService', 'TB_MCM_OBJ_C'),
  [`${JAVA}/sharedSvc/service/SharedSvcService.java`]: javaSvc('sharedSvc', 'SharedSvcService', 'TB_MCM_SHARED'),
  'help/screen/mcm/objA/user.md': userMd('mcm:csa/objA', '화면 A'),
  'help/screen/mcm/objB/user.md': userMd('mcm:csa/objB', '화면 B'),
};

function repo(t, over = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'help-it-scope-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [p, text] of Object.entries({ ...FILES, ...over })) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), text);
  }
  return root;
}
const read = (root, p) => fs.readFileSync(path.join(root, 'help', p), 'utf8');
/** `## 제목` 아래 글(다음 `## ` 앞까지). */
const section = (text, title) => text.split(/^## /m).find((s) => s.startsWith(`${title}\n`)) ?? '';

test('it.gen: 다른 화면의 api·등록부의 동적 import 로 닿은 서비스는 싣지 않는다', (t) => {
  const root = repo(t);
  const r = buildHelp({ root });
  assert.deepEqual(r.fails, []);
  const it = read(root, 'screen/mcm/objA/it.gen.md');
  const src = section(it, '화면 소스');
  const oasis = section(it, 'OASIS 서비스');
  const bpmnSec = section(it, 'BPMN');
  const javaSec = section(it, 'Java 서비스');
  const tables = section(it, '테이블');

  // 자기 서비스는 동작·BPMN·빈·테이블까지 싣는다.
  assert.ok(oasis.includes('`/api/mcm/oasis/objA` — `save`'), oasis);
  assert.ok(bpmnSec.includes('services/csa/objA.bpmn'), bpmnSec);
  assert.ok(javaSec.includes('`objAService` — `src/backend/mcm/lib/'), javaSec);
  assert.ok(tables.includes('`TB_MCM_OBJ_A`'), tables);
  // 화면 폴더(하위 폴더 포함)가 바로 부르는, 다른 화면 이름이 아닌 서비스도 화면 것이다.
  assert.ok(oasis.includes('`/api/mcm/oasis/objAHist` — `search`'), oasis);
  assert.ok(bpmnSec.includes('services/csa/objAHist.bpmn'), bpmnSec);
  assert.ok(tables.includes('`TB_MCM_OBJ_A_HIST`'), tables);
  // 공통 도우미의 호출은 OASIS 목록에만 남는다.
  assert.ok(oasis.includes('`/api/mcm/oasis/sharedSvc` — `run`'), oasis);
  assert.ok(src.includes('lib/http/shared-call.ts'), src);
  for (const s of ['sharedSvc.bpmn', 'sharedSvcService', 'TB_MCM_SHARED']) assert.ok(!it.includes(s), s);
  // 다른 화면(B)의 api, 등록부(lib/generated)의 동적 import 로 닿은 화면(C) 은 어디에도 싣지 않는다.
  for (const s of ['objB', 'objC', 'TB_MCM_OBJ_B', 'TB_MCM_OBJ_C', 'page-registry']) assert.ok(!it.includes(s), s);

  // B 는 자기 서비스를 그대로 싣는다.
  const itB = read(root, 'screen/mcm/objB/it.gen.md');
  assert.ok(itB.includes('`/api/mcm/oasis/objB` — `search`'), itB);
  assert.ok(itB.includes('`TB_MCM_OBJ_B`'), itB);
});

test('it.gen: 화면 폴더가 다른 화면의 서비스를 바로 부르면 OASIS 목록에만 싣는다', (t) => {
  const root = repo(t, { [`${FE}/page-components/csa/objA/api.ts`]: 'export const saveA = () => fetch("/api/mcm/oasis/objA/save");\nexport const peekB = () => fetch("/api/mcm/oasis/objB/search");\n' });
  buildHelp({ root });
  const it = read(root, 'screen/mcm/objA/it.gen.md');
  assert.ok(section(it, 'OASIS 서비스').includes('`/api/mcm/oasis/objB` — `search`'), it);
  for (const s of ['objB.bpmn', 'objBService', 'TB_MCM_OBJ_B']) assert.ok(!it.includes(s), s);
});
