// 「값만 채워줘」 때 AI 가 논리명만 넣고 멈추지 않게, 컬럼 사전 도움말이 새 컬럼 길을 끝까지 안내하는지 지킨다(#9).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REL = 'help/screen/mdm/columnMng/user.md';
const src = process.env.COLUMN_NEW_PATH_REF
  ? execFileSync('git', ['show', `${process.env.COLUMN_NEW_PATH_REF}:${REL}`], { cwd: ROOT, encoding: 'utf8' })
  : fs.readFileSync(path.join(ROOT, REL), 'utf8');

const section = (title) => {
  const start = src.indexOf(`### ${title}`);
  assert.ok(start >= 0, `${title} 절이 없다`);
  const rest = src.slice(start + 1);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
};

test('새 컬럼 만들기: 논리명은 자동 생성 칸에 넣고 분해 → 상세에 적용 → 저장 순서로 안내한다', () => {
  const s = section('새 컬럼 만들기');
  const order = ['[신규]', '「컬럼명 자동 생성」', '[분해]', '[상세에 적용]', '필수 칸', '[저장]'];
  let at = -1;
  for (const k of order) {
    const i = s.indexOf(k, at + 1);
    assert.ok(i > at, `[${k}] 가 순서대로 나오지 않음`);
    at = i;
  }
  assert.match(s, /「컬럼 상세」의 「논리명」에 바로 (넣지|입력하지) 마세요/);
});

// 모델이 실제로 받는 글: help card(ai.gen.md, 1,000자 안)와 help read 작업-순서 첫 조각(2,000자 안).
const CARD = fs.readFileSync(path.join(ROOT, 'help/screen/mdm/columnMng/ai.gen.md'), 'utf8');
const PATH_ORDER = ['[신규]', '「컬럼명 자동 생성」', '[분해]', '[상세에 적용]', '필수 칸', '[저장]'];
const inOrder = (text, keys) => {
  let at = -1;
  for (const k of keys) {
    const i = text.indexOf(k, at + 1);
    assert.ok(i > at, `${k} 가 순서대로 나오지 않음`);
    at = i;
  }
};

test('카드 낱말에 「값만 채워줘」 순서이 한 줄로 들어 있다', () => {
  const line = CARD.split('\n').find((l) => l.startsWith('낱말:')) ?? '';
  assert.match(line, /값만 채워줘 = 새 컬럼 만들기 순서/);
  inOrder(line.slice(line.indexOf('값만 채워줘')), PATH_ORDER);
  assert.ok(CARD.split('\n').slice(1).join('\n').length <= 1000, '카드가 1,000자를 넘음');
});

test('작업 순서 절 머리가 「값만 채워줘」 를 새 컬럼 만들기로 안내하고, 첫 조각(2,000자)에 길이 다 들어온다', () => {
  const from = src.slice(src.indexOf('\n## 작업 순서') + 1);
  const end = from.slice(3).search(/\n## /);
  const whole = end < 0 ? from : from.slice(0, end + 3);
  const head = whole.slice(0, whole.indexOf('### '));
  assert.match(head, /값만 채워줘/);
  assert.match(head, /새 컬럼 만들기/);
  assert.ok(whole.slice(0, 2000).includes('[저장]'), '첫 2,000자 안에 [저장] 까지 있어야 한다');
});
