// 절·주소 규칙 — 서버(Java)와 같은 시험 자료(fixtures/sections.json)를 쓴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { parseFrontMatter } from './lib/front-matter.mjs';
import { findSecrets } from './lib/secrets.mjs';
import { parseSections } from './lib/sections.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/sections.json', import.meta.url), 'utf8'));
for (const c of cases) {
  test(`절: ${c.name}`, () => {
    assert.deepEqual(parseSections(c.markdown).map(({ title, slug, level, ownLength }) => ({ title, slug, level, ownLength })), c.sections);
  });
}

test('절 글은 아래 단계 제목까지 담는다', () => {
  const s = parseSections('# 문서\n\n## 가\n글\n\n### 나\n속\n\n## 다\n끝\n');
  assert.equal(s[0].text, '## 가\n글\n\n### 나\n속');
  assert.equal(s[2].text, '## 다\n끝');
});

test('머리 정보: 설계 §4.2 의 예', () => {
  const { data, errors } = parseFrontMatter(
    ['화면: mdm:dme/ruleEdit', '이름: 룰 화면', '설명: 룰의 의사결정표를 고치고 시험합니다', '찾는 말: [의사결정표, 조건, "a, b"]', '다음 화면: [ruleMng, ruleSetEdit]',
      '아닌 때:', '  - {일: "룰을 새로 만들기, 선점", 화면: ruleMng}', "낱말: {무관: \"조건 없는 칸(-)\", '확정': '끝''남'}", '시험 질문:', '  - {질문: "여러 값: 넣으려면?", 절: "연산자 한눈에 보기"}'].join('\n'));
  assert.deepEqual(errors, []);
  assert.deepEqual(data, {
    화면: 'mdm:dme/ruleEdit', 이름: '룰 화면', 설명: '룰의 의사결정표를 고치고 시험합니다', '찾는 말': ['의사결정표', '조건', 'a, b'], '다음 화면': ['ruleMng', 'ruleSetEdit'],
    '아닌 때': [{ 일: '룰을 새로 만들기, 선점', 화면: 'ruleMng' }], 낱말: { 무관: '조건 없는 칸(-)', 확정: "끝'남" }, '시험 질문': [{ 질문: '여러 값: 넣으려면?', 절: '연산자 한눈에 보기' }],
  });
});

test('머리 정보: YAML 과 다르게 읽힐 모양은 오류', () => {
  for (const bad of ['설명: a: b', '설명: a #b', '설명: [a', '설명: {a: b', '설명: "a', '설명: "a" b', '찾는 말: [a, 10]', '설명: yes', '설명: 2026-12-04', '설명: @a', '설명: - a', '이름: a\n이름: b', '\t설명: a', '  - a', '설명:값', '낱말: {a:b}', '설명: |']) {
    assert.ok(parseFrontMatter(bad).errors.length > 0, bad);
  }
  for (const ok of ['화면: mcm:csa/jobSchedMng', '설명: 값(a/b) 100%', '설명: 「저장」을 누릅니다', '찾는 말: [a b, 3일]', '찾는 말:\n  - a', '# 주석\n설명: "a: b #c"']) {
    assert.deepEqual(parseFrontMatter(ok).errors, [], ok);
  }
});

test('비밀·주소 찾기', () => {
  const ip = ['10', '20', '30', '40'].join('.'); // 이 파일에 주소 모양을 적지 않는다
  for (const bad of [`서버 ${ip} 로 접속`, `http://${ip}:8080/a`, '연결은 jdbc:' + 'oracle:thin:@db', 'password=' + 'Abcd1234', 'DB_PASSWORD: "' + 'hunter22"', '비밀번호: ' + 'Abcd1234!', '비밀번호는 ' + 'Abcd1234!',
    'apiKey = ' + 'k3x9q2abzz', 'http://' + 'appserver:8100/mcm', 'https://wiki' + '.local/a', 'https://api.corp' + '.internal/x', 'https://portal.dongkuk' + '.com', 'portal.dongkuk' + '.com 에서', 'https://u:' + 'pw123@example.com', 'AKIA' + 'ABCDEFGHIJKLMNOP']) {
    assert.equal(findSecrets(bad).length > 0, true, bad);
  }
  for (const ok of ['http://localhost:5100', 'http://127.0.0.1:8100', '버전 1.2.3', '1.2.3.4.5 절', '300.1.2.3', 'https://www.oracle.com/kr', 'https://example.com/a', 'com.dongkuk.dmes.mcm', '비밀번호: 8자 이상으로 정합니다', '비밀번호를 초기화합니다', '암호는 관리자에게 문의합니다', 'key: rowId', 'password: string', 'token 을 새로 받습니다', 'https://{호스트}/a']) {
    assert.deepEqual(findSecrets(ok), [], ok);
  }
  assert.deepEqual(findSecrets(`a\n${ip}\n`), [{ line: 2, what: 'IP 주소' }]);
});
