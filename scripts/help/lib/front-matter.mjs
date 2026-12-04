// 머리 정보 읽기 — SnakeYAML 로도 같은 값이 나오는 좁은 형식만 받는다(한 줄에 키 하나).
//
//   키: 글 | "글" | '글' | [a, b] | {k: "v"}
//   키:
//     - 글 또는 {k: "v"}
//
// 다른 모양은 오류다. 서버와 다르게 읽히는 것보다 검사에서 막는 편이 낫다.

/** 따옴표 없는 글의 첫 글자로 쓸 수 없는 것(YAML 지시 글자). */
const BAD_START = /^[!&*|>%@`"'#,[\]{}]/;
/** YAML 이 글자가 아닌 값(참·거짓·빈 값·수·날짜)으로 읽는 모양. */
const NON_TEXT = /^(?:~|null|true|false|yes|no|on|off|y|n|[-+]?(?:\d[\d_]*)(?:\.\d*)?(?:e[-+]?\d+)?|[-+]?\d+(?::[0-5]?\d)+|\d{4}-\d\d?-\d\d?.*|0x[0-9a-f]+|[-+]?\.(?:inf|nan))$/i;

class Reader {
  constructor(src) {
    this.s = src;
    this.i = 0;
  }
  ws() {
    while (this.s[this.i] === ' ') this.i += 1;
  }
  end() {
    this.ws();
    return this.i >= this.s.length;
  }
  value(inFlow) {
    this.ws();
    const c = this.s[this.i];
    if (c === '[') return this.list();
    if (c === '{') return this.map();
    if (c === '"' || c === "'") return this.quoted();
    return this.plain(inFlow);
  }
  quoted() {
    const q = this.s[this.i];
    let out = '';
    for (this.i += 1; this.i < this.s.length; this.i += 1) {
      const c = this.s[this.i];
      if (c === q) {
        if (q === "'" && this.s[this.i + 1] === "'") {
          out += "'";
          this.i += 1;
          continue;
        }
        this.i += 1;
        return out;
      }
      if (q === '"' && c === '\\') {
        const n = this.s[this.i + 1];
        const plain = { '"': '"', '\\': '\\', '/': '/', n: '\n', t: '\t' }[n];
        if (plain === undefined) throw new Error(`따옴표 안의 \\${n ?? ''} 는 쓸 수 없습니다`);
        out += plain;
        this.i += 1;
        continue;
      }
      out += c;
    }
    throw new Error('따옴표가 닫히지 않았습니다');
  }
  plain(inFlow) {
    const start = this.i;
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (inFlow && /[,[\]{}]/.test(c)) break;
      if (c === ':' && (this.i + 1 >= this.s.length || this.s[this.i + 1] === ' ' || (inFlow && /[,[\]{}]/.test(this.s[this.i + 1])))) {
        if (inFlow) break;
        throw new Error('값에 「: 」가 있으면 따옴표로 감쌉니다');
      }
      if (c === '#' && this.s[this.i - 1] === ' ') throw new Error('값에 「 #」이 있으면 따옴표로 감쌉니다');
      this.i += 1;
    }
    const text = this.s.slice(start, this.i).trim();
    if (text === '') throw new Error('값이 비었습니다');
    if (BAD_START.test(text) || /^[-?:](?: |$)/.test(text)) throw new Error(`「${text}」는 따옴표로 감쌉니다`);
    if (NON_TEXT.test(text)) throw new Error(`「${text}」는 글자로 읽히지 않습니다. 따옴표로 감쌉니다`);
    return text;
  }
  list() {
    const out = [];
    this.i += 1;
    for (;;) {
      this.ws();
      if (this.s[this.i] === ']') {
        this.i += 1;
        return out;
      }
      out.push(this.value(true));
      this.ws();
      if (this.s[this.i] === ',') this.i += 1;
      else if (this.s[this.i] !== ']') throw new Error('목록 [ ] 안의 값은 쉼표로 나누고, 특수 글자가 있으면 따옴표로 감쌉니다');
    }
  }
  map() {
    const out = {};
    this.i += 1;
    for (;;) {
      this.ws();
      if (this.s[this.i] === '}') {
        this.i += 1;
        return out;
      }
      const key = this.value(true);
      if (typeof key !== 'string') throw new Error('{ } 안의 키는 글이어야 합니다');
      this.ws();
      if (this.s[this.i] !== ':') throw new Error(`{ } 안의 「${key}」 뒤에 「: 값」이 없습니다`);
      this.i += 1;
      if (this.s[this.i] !== ' ') throw new Error(`{ } 안의 「${key}:」 뒤를 한 칸 띄웁니다`);
      if (Object.hasOwn(out, key)) throw new Error(`「${key}」가 두 번 있습니다`);
      out[key] = this.value(true);
      this.ws();
      if (this.s[this.i] === ',') this.i += 1;
      else if (this.s[this.i] !== '}') throw new Error('{ } 안의 값은 쉼표로 나누고, 특수 글자가 있으면 따옴표로 감쌉니다');
    }
  }
}

function parseValue(src) {
  const r = new Reader(src);
  const v = r.value(false);
  if (!r.end()) throw new Error('값 뒤에 남은 글이 있습니다');
  return v;
}

/** 머리 정보 글 → {data, errors:[글]}. 오류가 있어도 읽은 키는 돌려준다. */
export function parseFrontMatter(text) {
  const data = {};
  const errors = [];
  const lines = text.split('\n');
  let listKey = null;
  lines.forEach((raw, idx) => {
    const at = `머리 정보 ${idx + 1}째 줄`;
    const line = raw.trimEnd();
    if (line === '' || /^#/.test(line)) return;
    if (line.includes('\t')) {
      errors.push(`${at}: 탭을 쓸 수 없습니다`);
      return;
    }
    try {
      const item = /^ {2}- +(.+)$/.exec(line);
      if (item) {
        if (listKey === null) throw new Error('목록 줄 앞에 「키:」 줄이 없습니다');
        data[listKey].push(parseValue(item[1]));
        return;
      }
      const m = /^([^\s\-?:,[\]{}#&*!|>'"%@`][^:]*?):(?: +(.*))?$/.exec(line);
      if (!m) throw new Error('「키: 값」 또는 「  - 값」 모양이 아닙니다');
      listKey = null;
      if (Object.hasOwn(data, m[1])) throw new Error(`「${m[1]}」가 두 번 있습니다`);
      if (m[2] === undefined || m[2] === '') {
        data[m[1]] = [];
        listKey = m[1];
        return;
      }
      data[m[1]] = parseValue(m[2]);
    } catch (e) {
      errors.push(`${at}: ${e.message}`);
    }
  });
  return { data, errors };
}
