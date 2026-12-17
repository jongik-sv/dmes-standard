#!/usr/bin/env node
// 오브젝트 허용 action 카탈로그 생성기 (perm-bench c2, decompose D7·D8·D12).
//
//   node scripts/perm/gen-obj-perm.mjs            # 검사만. 디스크와 다르면 종료 코드 1
//   node scripts/perm/gen-obj-perm.mjs --write    # 산출물 2개를 쓴다
//
// 입력
//   - src/backend/**/src/main/resources/services/**/*.bpmn 의 actionGateway 가 내보내는 sequenceFlow `name`
//     (OASIS executor 가 input='action' 으로 분기하는 이름 = 게이트 토큰 = BTN action 코드, D7).
//     오브젝트 아이디 = BPMN process id (= 서비스·화면 id, TB_MCM_SEC_OBJ.OBJECT_ID 와 대소문자까지 같다).
//   - scripts/perm/rest-supplement.json : BPMN 으로 읽을 수 없는 action(REST·아직 머지 안 된 BPMN) 손 보충.
// 출력
//   - scripts/perm/obj-perm.generated.json
//   - src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/ObjPermCatalog.java
// POPUP action: BPMN 에는 "어느 action 이 팝업을 여는가" 정보가 없다(버튼·팝업 구분은 화면 코드 몫).
//   그래서 생성기 popup 목록은 보충 파일의 popup 만 쓴다.
// 이미 있는 DB: BPMN 에 더한 action 은 새 V 파일이 TB_MCM_SEC_OBJ.BTN_PERM 에 더한다(예: V24__user_lifecycle.sql 의 commUserMng).
//   옛 권한 표에서 옮기는 V21 SQL 과 점검 SQL 을 만들던 코드는 옛 표를 지우면서(V52) 뺐다. V21 파일은 적용된 이력이라 그대로 둔다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const BACKEND = path.join(ROOT, 'src', 'backend');
const MAX_CSV = 1000;
const OUT_JSON = path.join(HERE, 'obj-perm.generated.json');
const OUT_JAVA = path.join(ROOT, 'src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/ObjPermCatalog.java');
const ACTION_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

const write = process.argv.includes('--write');

function die(msg) {
  console.error('gen-obj-perm: ' + msg);
  process.exit(1);
}

// ── BPMN 수집 ──
function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'build', 'archive', 'test', '.gradle', 'out', 'target'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.bpmn')) yield p;
  }
}
function servicesBpmns() {
  const found = [];
  for (const f of walk(BACKEND)) {
    const rel = f.replaceAll('\\', '/');
    if (/\/src\/main\/resources\/services\//.test(rel)) found.push(f);
  }
  return found.sort();
}

const fromBpmn = new Map(); // objectId -> Set(action)
const sources = new Map(); // objectId -> relative bpmn path
const noGateway = [];
for (const f of servicesBpmns()) {
  const rel = path.relative(ROOT, f).replaceAll('\\', '/');
  const text = fs.readFileSync(f, 'utf8');
  const proc = /<bpmn:process\s[^>]*?\bid="([^"]+)"/.exec(text);
  if (!proc) die(`process id 없음: ${rel}`);
  const hasGw = /<bpmn:exclusiveGateway\s[^>]*\bid="actionGateway"/.test(text);
  if (!hasGw) { noGateway.push(rel); continue; }
  const id = proc[1];
  if (fromBpmn.has(id)) die(`같은 process id ${id} 가 둘 이상: ${sources.get(id)} · ${rel}`);
  const acts = new Set();
  for (const m of text.matchAll(/<bpmn:sequenceFlow\s([^>]*?)\/?>/g)) {
    const attrs = m[1];
    if (!/\bsourceRef="actionGateway"/.test(attrs)) continue;
    const nm = /\bname="([^"]*)"/.exec(attrs);
    if (!nm || nm[1].trim() === '') die(`이름 없는 actionGateway 분기: ${rel}`);
    const name = nm[1].trim();
    if (!ACTION_RE.test(name)) die(`action 이름 모양이 이상함 '${name}': ${rel}`);
    acts.add(name);
  }
  fromBpmn.set(id, acts);
  sources.set(id, rel);
}

// ── 보충 합치기 ──
const supp = JSON.parse(fs.readFileSync(path.join(HERE, 'rest-supplement.json'), 'utf8'));
const catalog = new Map(); // objectId -> {btn:Set, popup:Set}
function ensure(id) {
  if (!catalog.has(id)) catalog.set(id, { btn: new Set(), popup: new Set() });
  return catalog.get(id);
}
for (const [id, acts] of fromBpmn) for (const a of acts) ensure(id).btn.add(a);
for (const [id, v] of Object.entries(supp)) {
  if (id.startsWith('_')) continue;
  const e = ensure(id);
  for (const a of v.btn ?? []) { if (!ACTION_RE.test(a)) die(`보충 action 모양 '${a}' (${id})`); e.btn.add(a); }
  for (const a of v.popup ?? []) { if (!ACTION_RE.test(a)) die(`보충 popup 모양 '${a}' (${id})`); e.popup.add(a); }
}

const sorted = [...catalog.keys()].sort();
const out = {};
for (const id of sorted) {
  const e = catalog.get(id);
  const btn = [...e.btn].sort();
  const popup = [...e.popup].sort();
  for (const [k, list] of [['btn', btn], ['popup', popup]]) {
    const csv = list.join(',');
    if (csv.length > MAX_CSV) die(`${id}.${k} csv ${csv.length}자 > ${MAX_CSV} (risk §6)`);
  }
  out[id] = { btn, popup };
}

// ── JSON ──
const jsonText = JSON.stringify(out, null, 2) + '\n';

// ── Java ──
const q = (s) => '"' + s.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
let javaPuts = '';
for (const id of sorted) {
  const { btn, popup } = out[id];
  if (btn.length) javaPuts += `        BTN.put(${q(id)}, ${q(btn.join(','))});\n`;
  if (popup.length) javaPuts += `        POPUP.put(${q(id)}, ${q(popup.join(','))});\n`;
}
const javaText = `package com.dongkuk.dmes.mcm.init.seed;

import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * 오브젝트별 허용 action 카탈로그 — scripts/perm/gen-obj-perm.mjs 가 만든 파일이다. 손으로 고치지 않는다.
 *
 * <p>값은 BPMN actionGateway 분기 이름 + scripts/perm/rest-supplement.json 의 합집합(쉼표 구분, 정렬).
 * BTN = TB_MCM_SEC_OBJ.BTN_PERM, POPUP = TB_MCM_SEC_OBJ.POPUP_PERM 초기 값이다. 키 = OBJECT_ID(저장된 대소문자 그대로).
 * 바꾸려면 BPMN 이나 보충 파일을 고치고 {@code node scripts/perm/gen-obj-perm.mjs --write} 를 다시 돌린다.
 */
public final class ObjPermCatalog {

    private static final Map<String, String> BTN = new TreeMap<>();
    private static final Map<String, String> POPUP = new TreeMap<>();
    private static final Set<String> IDS;

    static {
${javaPuts}        Set<String> ids = new TreeSet<>(BTN.keySet());
        ids.addAll(POPUP.keySet());
        IDS = Collections.unmodifiableSet(ids);
    }

    private ObjPermCatalog() {
    }

    /** objectId(as in TB_MCM_SEC_OBJ, case as stored) -> csv of allowed BTN actions, or null if unknown */
    public static String btnPerm(String objectId) {
        return objectId == null ? null : BTN.get(objectId);
    }

    /** objectId -> csv of allowed POPUP actions, or null */
    public static String popupPerm(String objectId) {
        return objectId == null ? null : POPUP.get(objectId);
    }

    /** all object ids known to the catalog, in sorted order */
    public static Set<String> objectIds() {
        return IDS;
    }
}
`;

const nObj = sorted.length;
const nAct = sorted.reduce((s, id) => s + out[id].btn.length + out[id].popup.length, 0);

const outputs = [[OUT_JSON, jsonText], [OUT_JAVA, javaText]];
let drift = 0;
for (const [file, text] of outputs) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/');
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (cur === text) { console.log('same    ' + rel); continue; }
  if (write) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { encoding: 'utf8' });
    console.log('written ' + rel);
  } else { drift++; console.log('DRIFT   ' + rel); }
}
console.log(`오브젝트 ${nObj}개 · action ${nAct}개 · BPMN ${fromBpmn.size}개(분기 없는 BPMN ${noGateway.length}개 건너뜀)`);
if (drift) process.exit(1);
