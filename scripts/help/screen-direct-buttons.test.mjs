// 창만 열거나 화면만 바꾸는 단추는 AI 가 확인 카드 없이 바로 누른다(W7). 실제 화면 소스에서 단추 종류를 읽어 맞춘다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buttonsOf, loadButtonWords } from './lib/button-scan.mjs';
import { createScanner } from './lib/code-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const scan = createScanner(ROOT);
const words = loadButtonWords(ROOT);
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const kindsOf = (key) => {
  const page = scan.scanPage(key);
  assert.ok(page, `화면 ${key} 를 못 찾음`);
  const files = [page.entry, ...page.files.filter((x) => x !== page.entry)];
  return new Map(buttonsOf(files, readSrc, words).map((b) => [b.label, b.kind]));
};

// 화면 → 창만 여는(읽기만 하는) 단추 이름. 저장·실행은 창 안의 단추가 하므로 그쪽은 확인 카드가 그대로 뜬다.
const DIRECT = {
  'csa/commTeamStdMng': ['저장', '인사 발령 반영 내역'],
  'csa/commPermBench': ['업무 규칙', '정리 대상 보고서', '확인하고 적용'],
  'csa/commUserMng': ['ERP 인사 연동'],
  'csa/commWidgetMng': ['도움말'],
  'csa/jobSchedMng': ['도움말'],
  'cmq/userQueryMng': ['선택'],
  'dmc/codeConfirm': ['확정', '검사'],
  'dme/ruleConfirm': ['확정', '검사'],
  'dme/ruleSetConfirm': ['확정', '검사'],
  'dmb/layoutConfirm': ['검사'],
  'dmc/codeItemEdit': ['카테고리 추가', '편집', '코드 추가'],
  'dmd/dataItemMng': ['카테고리 추가', '편집', 'CSV 업로드'],
  'dme/ruleEdit': ['도움말', '열 설정 보기'],
  'dma/erdEdit': ['+ 모델', '둘러보기', '토막 고르기', '기준본으로 저장'],
};

// 창 안에서 저장·실행하는 단추는 계속 확인 카드를 거친다.
const CONFIRM = {
  'dma/erdEdit': ['확정', '등록', '적용'],
  'dmd/dataItemMng': ['저장', '적용', '추가'],
  'dmc/codeItemEdit': ['추가'],
  'csa/commPermBench': ['초안 적용'],
  'dmc/codeConfirm': ['확인'],
  'dme/ruleConfirm': ['확인'],
};

for (const [key, labels] of Object.entries(DIRECT)) {
  test(`${key}: 창만 여는 단추는 바로 누른다`, () => {
    const kinds = kindsOf(key);
    for (const l of labels) assert.equal(kinds.get(l), 'direct', `[${l}]`);
  });
}
for (const [key, labels] of Object.entries(CONFIRM)) {
  test(`${key}: 창 안의 저장·실행 단추는 확인을 거친다`, () => {
    const kinds = kindsOf(key);
    for (const l of labels) assert.equal(kinds.get(l), 'confirm', `[${l}]`);
  });
}

// 룰 세트 확정은 룰 확정의 창을 그대로 쓴다 — 그 창의 [확인]이 confirm 이라는 위 시험이 세트에도 맞는다.
test('dme/ruleSetConfirm: 룰 확정 창(ConfirmModal)을 쓴다', () => {
  assert.match(readSrc('src/frontend/m-mdm/pages/dme/ruleSetConfirm/page.tsx'), /from "\.\.\/ruleConfirm\/ConfirmModal"/);
});
