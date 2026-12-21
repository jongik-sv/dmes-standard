"""새 용어집(xlsx·CSV)을 용어 사전(TB_MDM_TERM)에 올리기 전에 중복·동의어 후보를 모아 검토 시트를 만든다.

시트(한 xlsx, openpyxl 이 없으면 시트마다 CSV):
  같은 이름            파일 안에서, 기존 사전과 용어명이 같은 행
  동의어 겹침          동의어·별칭이 다른 용어의 용어명·동의어·별칭과 같은 값(파일 안, 기존 사전과)
  파일 안 비슷한 용어   파일 안 두 용어의 코사인 --pair-min(0.85) 이상, 이름이 같은 쌍 제외
  기존 사전과 비슷한 용어  용어마다 사전 상위 3개, --dict-min(0.80) 이상, 이름이 같은 용어 제외
  구성 용어 검사        합성어(D-172 결정 19): 구성 용어 있음·약어 일치·순환·같은 구성, 단일어 약어의 _
  요약                 건수와 실행 설정

임베딩은 서버와 같다. 모델·토크나이저·풀링은 docs/mdm/term-embedding.md §2, 입력 형식은
docs/mdm/dict-similarity/pairs_v2.py 와 같다(서버 저장 형식도 결정 7(2026-12-17)로 이 형식으로 바뀌는 중).
입력 "{용어명} ({영문명})"(영문명이 비면 괄호 생략, 정의는 넣지 않음), tokenizer.json 패딩 없음·최대 512 토큰,
출력 last_hidden_state 의 CLS(0번 토큰) 뒤 L2 정규화, 코사인 = 내적. 이 벡터는 어디에도 저장하지 않는다.

사용:
  ~/.cache/kure-v1-onnx-int8/venv/bin/python check.py 새용어집.xlsx [--out 결과.xlsx]
      [--dict 사전.csv | --no-dict] [--no-embed] [--pair-min 0.85] [--dict-min 0.80] [--sheet 시트이름]
  모델 폴더는 환경 변수 MODEL_DIR(기본 ~/.cache/kure-v1-onnx-int8). --no-embed 는 모델 없이 비슷한 용어 두 시트만 뺀다.
  합성어 검사 시험: test_compound.py (모델 불필요)
"""
import argparse, collections, csv, datetime, hashlib, json, os, re, sys, time

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill
except ImportError:  # 없으면 xlsx 입력은 못 읽고, 결과는 CSV 로 쓴다
    openpyxl = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../../..'))
DEF_DICT = os.path.join(ROOT, 'db-snapshot/MDMAPUSER/TB_MDM_TERM.csv')

# 입력 머리글(공백 무시) → 내부 이름. 용어명만 필수. 키는 key() 결과와 같게 공백 없이 쓴다
COLS = {'용어명': 'name', '의미번호': 'sense', '영문명': 'eng', '약어': 'abbr', '구성용어': 'parts', '동의어': 'syn',
        '별칭': 'alias', '정의': 'defn', '사용시스템': 'systems'}
MERGE = '같은 뜻이면 한 용어로 합치고 나머지는 동의어로'
CHECK = '확인'


def guide(cos):
    """처리 안내는 시트가 아니라 점수로 정한다(--pair-min 을 낮춰도 맞게)."""
    return MERGE if cos >= .85 else CHECK if cos >= .80 else '참고'


def blank(v):
    """None·\\N(스냅숏의 NULL)·숫자를 문자열로 고르게 만든다."""
    if v is None:
        return ''
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = str(v).strip()
    return '' if s == '\\N' else s


def key(s):
    """이름 비교 키: 공백 제거 + 대문자(pairs_v2 와 같다)."""
    return re.sub(r'\s+', '', s).upper()


def base(item):
    """동의어 끝의 시스템 표시 `(…)` 를 뗀다. 배치(ERP) → 배치."""
    b = re.sub(r'\s*\([^()]*\)\s*$', '', item).strip()
    return b or item


def items(v):
    """쉼표 목록(괄호 안 쉼표는 나누지 않음) 또는 JSON 배열 글자를 값 목록으로."""
    v = blank(v)
    if not v:
        return []
    if v.startswith('['):
        try:
            return [blank(x) for x in json.loads(v) if blank(x)]
        except ValueError:
            pass
    return [x.strip() for x in re.split(r'[,，](?![^()]*\))', v) if x.strip()]


def enc_text(name, eng):
    return name + (f' ({eng})' if eng else '')


# ---------- 읽기 ----------

def read_rows(path, sheet):
    """입력 파일의 행을 (엑셀 행 번호, 값 목록) 으로 돌려준다."""
    ext = os.path.splitext(path)[1].lower()
    if ext == '.csv':
        with open(path, encoding='utf-8-sig', newline='') as f:  # 엑셀 「CSV UTF-8」 은 BOM 이 붙는다
            return [(n, r) for n, r in enumerate(csv.reader(f), 1)], 'CSV (UTF-8)'
    if ext in ('.xlsx', '.xlsm'):
        if openpyxl is None:
            sys.exit('xlsx 를 읽으려면 openpyxl 이 필요하다. CSV(UTF-8) 로 저장해 다시 실행한다.')
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        ws = wb[sheet] if sheet else wb.worksheets[0]
        rows = [(n, list(r)) for n, r in enumerate(ws.iter_rows(values_only=True), 1)]
        wb.close()
        return rows, f'xlsx (시트 {ws.title})'
    sys.exit(f'지원하지 않는 형식: {ext} (xlsx·csv 만)')


def read_input(path, sheet):
    rows, fmt = read_rows(path, sheet)
    # 제목 줄이 있어도 되게 앞 20행에서 「용어명」 이 있는 행을 머리글로 잡는다
    head = next((i for i, (_, r) in enumerate(rows[:20]) if '용어명' in [key(blank(c)) for c in r]), None)
    if head is None:
        sys.exit('머리글에 「용어명」 칸이 없다.')
    pos = {COLS[k]: i for i, c in enumerate(rows[head][1]) if (k := key(blank(c))) in COLS}
    terms, skipped = [], 0
    for n, r in rows[head + 1:]:
        get = lambda f: blank(r[pos[f]]) if f in pos and pos[f] < len(r) else ''
        if not any(blank(c) for c in r):
            continue
        if not get('name'):
            skipped += 1
            continue
        t = {f: get(f) for f in COLS.values()}
        t['row'] = n
        t['syn_list'] = [('동의어', x) for x in items(t['syn'])] + [('별칭', x) for x in items(t['alias'])]
        terms.append(t)
    missing = [k for k, f in COLS.items() if f not in pos]
    return terms, skipped, fmt, missing


def read_dict(path):
    csv.field_size_limit(sys.maxsize)  # 정의·근거 칸에 여러 줄 글이 있다
    out = []
    with open(path, encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            name = blank(r.get('TERM_NAME'))
            if not name:
                continue
            out.append({'id': blank(r.get('TERM_ID')), 'name': name, 'sense': blank(r.get('SENSE_NO')),
                        'eng': blank(r.get('ENG_NAME')), 'abbr': blank(r.get('ENG_ABBR')), 'defn': blank(r.get('DEFINITION')),
                        # PART_TERM_IDS(V20, 합성어 구성 용어 TERM_ID JSON 배열) — 스냅숏에 칸이 생기면 읽는다
                        'part_ids': items(r.get('PART_TERM_IDS')),
                        'syn_list': [('동의어', x) for x in items(r.get('SYNONYMS'))]
                                    + [('별칭', x) for x in items(r.get('ALIASES'))]})
    return out


# ---------- 인코딩 ----------

class Encoder:
    def __init__(self, mdir):
        self.tok = Tokenizer.from_file(os.path.join(mdir, 'tokenizer.json'))
        self.tok.enable_truncation(512)
        self.tok.no_padding()
        so = ort.SessionOptions()
        so.intra_op_num_threads, so.inter_op_num_threads = 4, 1
        self.sess = ort.InferenceSession(os.path.join(mdir, 'model.onnx'), so, providers=['CPUExecutionProvider'])

    def __call__(self, texts, label):
        """한 문장씩(패딩 없이) 인코딩해 L2 정규화한 행렬을 돌려준다."""
        vecs = []
        for i, s in enumerate(texts, 1):
            ids = np.array([self.tok.encode(s).ids], dtype=np.int64)
            h = self.sess.run(['last_hidden_state'], {'input_ids': ids, 'attention_mask': np.ones_like(ids)})[0]
            v = h[0, 0].astype(np.float32)
            vecs.append(v / np.linalg.norm(v))
            if i % 1000 == 0:
                print(f'  {label} {i}/{len(texts)}', file=sys.stderr)
        return np.stack(vecs) if vecs else np.zeros((0, 1024), np.float32)


# ---------- 시트 ----------

def short_ids(ids, n=5):
    return ', '.join(ids[:n]) + (f' 외 {len(ids) - n}' if len(ids) > n else '')


def sheet_same_name(terms, dic):
    rows = []
    by = {}
    for t in terms:
        by.setdefault(key(t['name']), []).append(t)
    for grp in by.values():
        for i, a in enumerate(grp):
            for b in grp[i + 1:]:
                rows.append(['파일 안', a['row'], a['name'], a['eng'], a['defn'], f"행 {b['row']}", b['name'], '',
                             b['eng'], b['defn'], '', '같은 뜻이면 한 행으로 합치고, 다른 뜻이면 정의로 구분'])
    dby = {}
    for d in dic:
        dby.setdefault(key(d['name']), []).append(d)
    for t in terms:
        for d in dby.get(key(t['name']), []):
            rows.append(['기존 사전', t['row'], t['name'], t['eng'], t['defn'], f"TERM_ID {d['id']}", d['name'],
                         d['sense'], d['eng'], d['defn'], '', '같은 뜻인지 확인, 다른 뜻이면 정의로 구분(의미 번호)'])
    return rows


def sheet_syn_overlap(terms, dic):
    rows = []
    # 파일 안: 동의어·별칭 → 다른 행의 용어명, 다른 행의 동의어·별칭
    name_ix, syn_ix = {}, {}
    for t in terms:
        name_ix.setdefault(key(t['name']), []).append(t)
        for col, x in t['syn_list']:
            syn_ix.setdefault(key(base(x)), []).append((t, col, x))
    for a in terms:
        ka = key(a['name'])
        seen = set()
        for col, x in a['syn_list']:
            k = key(base(x))
            if k == ka or k in seen:  # 자기 이름과 같은 값, 같은 값 반복은 뺀다
                continue
            seen.add(k)
            for b in name_ix.get(k, []):
                rows.append(['파일 안', a['row'], a['name'], a['eng'], x, col, f"행 {b['row']}", b['name'], b['eng'],
                             '용어명', '', '같은 값이 용어명이자 동의어 — 같은 뜻이면 합치고, 아니면 동의어에서 뺌'])
            for b, bcol, bx in syn_ix.get(k, []):
                # 이름이 같은 행끼리는 「같은 이름」 에 이미 나온다. 쌍은 한 번만(행 번호 작은 쪽 기준)
                if key(b['name']) == ka or b['row'] <= a['row']:
                    continue
                rows.append(['파일 안', a['row'], a['name'], a['eng'], x, col, f"행 {b['row']}", b['name'], b['eng'],
                             f'{bcol} ({bx})', '', '한 동의어가 두 용어에 있음 — 같은 뜻이면 합치고, 아니면 한쪽에서 뺌'])
    if not dic:
        return rows
    # 기존 사전과: 의미 번호만 다른 사전 행은 TERM_ID 를 묶어 한 줄로
    dname, dsyn = {}, {}
    for d in dic:
        dname.setdefault(key(d['name']), []).append(d)
        for col, x in d['syn_list']:
            dsyn.setdefault(key(base(x)), []).append((d, col, x))

    def grouped(hits):
        g = {}
        for d, col, x in hits:
            g.setdefault((key(d['name']), col, x), []).append(d)
        return g.items()

    for a in terms:
        ka = key(a['name'])
        seen = set()
        for col, x in a['syn_list']:
            k = key(base(x))
            if k == ka or k in seen:
                continue
            seen.add(k)
            # 사전 용어명이 파일 용어명과 같으면 같은 용어를 다시 올리는 것이라 뺀다
            hits = [(d, '용어명', d['name']) for d in dname.get(k, [])] + dsyn.get(k, [])
            for (_, dcol, dx), ds in grouped(h for h in hits if key(h[0]['name']) != ka):
                rows.append(['기존 사전', a['row'], a['name'], a['eng'], x, col,
                             'TERM_ID ' + short_ids([d['id'] for d in ds]), ds[0]['name'], ds[0]['eng'],
                             dcol if dcol == '용어명' else f'{dcol} ({dx})', '',
                             '기존 사전의 다른 용어와 겹침 — 같은 뜻이면 합치고, 아니면 동의어에서 뺌'])
        # 반대 방향: 파일 용어명이 기존 사전의 다른 용어 동의어·별칭(예: 새 용어 배치 ↔ 코일의 배치(ERP))
        for (_, dcol, dx), ds in grouped(h for h in dsyn.get(ka, []) if key(h[0]['name']) != ka):
            rows.append(['기존 사전', a['row'], a['name'], a['eng'], a['name'], '용어명',
                         'TERM_ID ' + short_ids([d['id'] for d in ds]), ds[0]['name'], ds[0]['eng'],
                         f'{dcol} ({dx})', '', '기존 사전에서 다른 용어의 동의어 — 같은 뜻이면 그 용어로 합침'])
    return rows


def sheet_file_pairs(terms, M, th):
    rows = []
    keys = [key(t['name']) for t in terms]
    synk = [{key(base(x)) for _, x in t['syn_list']} for t in terms]
    for s in range(0, len(terms), 1024):  # 큰 파일도 메모리를 적게 쓰게 나눠 곱한다
        blk = M[s:s + 1024] @ M.T
        for a, j in zip(*np.where(blk >= th)):
            i = s + a
            if j <= i or keys[i] == keys[j]:
                continue
            c = float(blk[a, j])
            A, B = terms[i], terms[j]
            rel = ' · '.join(x for x, ok in (('A 의 동의어에 B', keys[j] in synk[i]), ('B 의 동의어에 A', keys[i] in synk[j])) if ok)
            rows.append([round(c, 3), A['row'], A['name'], A['eng'], A['defn'], B['row'], B['name'], B['eng'],
                         B['defn'], rel, '', guide(round(c, 3))])
    rows.sort(key=lambda r: -r[0])
    return rows


# ---------- 합성어(D-172) ----------

ABBR_MAX = 50  # 서버 MdmTextLimits.KEY_CHARS_MAX — 이은 약어가 이보다 길면 저장 거절
# 검사 종류 → (구분, 문제, 처리 안내). 순서 = 시트 정렬·요약 순서. 「{}」 는 행마다 채움
CHECKS = {
    'format':     ('오류', '구성 용어 형식 오류', '「이름」 또는 「이름#의미번호」 를 + 로 이어 적음'),
    'missing':    ('오류', '구성 용어 없음', '구성 용어를 먼저 등록(이 파일 또는 기존 사전)하거나 이름을 고침'),
    'homonym':    ('오류', '동음이의어 — 의미 번호 필요', '「{}」 처럼 의미 번호를 붙임'),
    'few':        ('오류', '구성 용어 2개 미만', '구성 용어를 2개 이상 적거나, 단일어면 칸을 비움'),
    'cycle':      ('오류', '순환', '서로를(자기 자신을) 구성 용어로 넣을 수 없음 — 한쪽 구성을 고침'),
    'part_abbr':  ('오류', '구성 용어 약어 없음', '구성 용어의 약어를 먼저 채움'),
    'mismatch':   ('오류', '약어 불일치', '기대 약어로 고치거나 구성 용어를 다시 확인'),
    'too_long':   ('오류', f'약어 {ABBR_MAX}자 초과', '구성 용어 약어를 줄이거나 구성 용어 수를 줄임'),
    'same_parts': ('오류', '구성 같음', '같은 구성 합성어는 하나만 — 이 이름은 「{}」 의 동의어로 옮김'),
    'single_us':  ('오류', '단일어 약어에 _', '합성어로 등록 — 상세의 후보를 구성 용어 칸에 적음'),
    'empty_abbr': ('참고', '약어 비어 있음', '기대 약어로 채움'),
}
MISSING_NO_DICT = '구성 용어를 이 파일에 먼저 등록하거나 이름을 고침(--no-dict 라 기존 사전은 안 봄)'
SINGLE_US_NO_HINT = '합성어로 등록(구성 용어 칸 채움)하거나 약어에서 _ 를 뺌'
SINGLE_US_SAME = '구성이 같은 합성어 「{}」가 있음 — 이 이름은 「{}」의 동의어로 옮김'


def to_sense(v):
    """의미 번호 → 양의 정수. 비거나 숫자가 아니면 None(xlsx 의 1.0 은 blank() 가 1 로 만든다)."""
    s = blank(v)
    return int(s) if s.isdigit() and int(s) > 0 else None


def parse_parts(v):
    """「구성 용어」 칸 → ([(이름, 의미 번호|None)], [형식이 틀린 조각]). 빈 칸 = 단일어.

    >>> parse_parts('작업#1 + 사번')
    ([('작업', 1), ('사번', None)], [])
    >>> parse_parts('고객++업체#가')
    ([('고객', None)], ['빈 칸', '업체#가'])
    """
    v = blank(v)
    if not v:
        return [], []
    parts, bad = [], []
    for piece in (p.strip() for p in re.split(r'[+＋]', v)):
        name, sharp, sense = (x.strip() for x in piece.partition('#'))
        if not name:
            bad.append(piece or '빈 칸')
        elif sharp and to_sense(sense) is None:
            bad.append(piece)
        else:
            parts.append((name, int(sense) if sharp else None))
    return parts, bad


def compound_check(terms, dic):
    """합성어 검사(D-172 결정 19). 돌려줌: 문제 목록(행 번호·검사 순서로 정렬, 키는 add() 참고).

    - 구성 용어 찾는 순서: 이 파일 → 기존 사전. 파일에 같은 이름이 있으면 사전의 그 이름은 보지 않는다(파일이 사전을 바꾼다).
    - 파일 행 의미 번호: 「의미 번호」 칸. 비면 같은 이름 행 가운데 파일 순서로 아직 안 쓴 가장 작은 번호(이름이 하나뿐이면 1).
    - 구성 용어가 합성어면 그 약어는 적힌 값이 아니라 그 구성 용어 약어를 이은 값(서버 저장과 같다).
    """
    by_name = {}
    for t in terms:
        by_name.setdefault(key(t['name']), []).append(t)
    sense_of = {}
    for grp in by_name.values():
        used, n = {to_sense(t.get('sense')) for t in grp}, 0
        for t in grp:
            s = to_sense(t.get('sense'))
            if s is None:
                n += 1
                while n in used:
                    n += 1
                s = n
            sense_of[id(t)] = s
    ents = []
    for t in terms:
        parts, bad = parse_parts(t.get('parts'))
        ents.append({'src': 'f', 'row': t['row'], 'name': t['name'], 'key': key(t['name']), 'sense': sense_of[id(t)],
                     'abbr_raw': blank(t.get('abbr')), 'abbr': blank(t.get('abbr')).upper(), 'raw': blank(t.get('parts')),
                     'parts': parts, 'bad': bad, 'res': None, 'edges': []})
    fkeys = {e['key'] for e in ents}
    dict_by_id = {}
    for d in dic:
        e = {'src': 'd', 'id': d['id'], 'name': d['name'], 'key': key(d['name']), 'sense': to_sense(d['sense']) or 1,
             'abbr': blank(d.get('abbr')).upper(), 'part_ids': d.get('part_ids') or [], 'res': None, 'edges': []}
        dict_by_id[d['id']] = e
        if e['key'] not in fkeys:
            ents.append(e)
    by_key = {}
    for i, e in enumerate(ents):
        e['i'] = i
        by_key.setdefault(e['key'], []).append(e)

    def label(p):
        return p['name'] + (f"#{p['sense']}" if len(by_key.get(p['key'], ())) > 1 else '')

    def where(p):
        return f"행 {p['row']}" if p['src'] == 'f' else f"기존 사전 TERM_ID {p['id']}"

    def senses(cands):
        return '·'.join(str(s) for s in sorted(c['sense'] for c in cands))

    out = []

    def add(kind, e, detail='', expected='', fill=''):
        sev, problem, guide = CHECKS[kind]
        if kind == 'missing' and not dic:
            guide = MISSING_NO_DICT
        elif kind == 'single_us' and not detail:
            guide = SINGLE_US_NO_HINT
        elif kind == 'single_us' and fill:  # 후보 구성이 이미 있는 합성어와 같다
            guide = SINGLE_US_SAME
        out.append({'kind': kind, 'sev': sev, 'row': e['row'], 'name': e['name'], 'parts': e['raw'], 'problem': problem,
                    'detail': detail, 'expected': expected, 'abbr': e['abbr_raw'], 'guide': guide.replace('{}', fill)})

    # 1) 구성 용어 찾기
    comp = [e for e in ents if e['src'] == 'f' and e['raw']]
    for e in comp:
        if e['bad']:
            for b in e['bad']:
                add('format', e, b)
            continue
        res = []
        for name, s in e['parts']:
            cands = by_key.get(key(name), [])
            if not cands:
                add('missing', e, name if s is None else f'{name}#{s}')
            elif s is not None:
                hit = [c for c in cands if c['sense'] == s]
                if hit:
                    res.append(hit[0])
                else:
                    add('missing', e, f'{name}#{s} (의미 {senses(cands)} 만 있음)')
            elif len(cands) > 1:
                add('homonym', e, f'{name} (의미 {senses(cands)})', fill=f"{name}#{min(c['sense'] for c in cands)}")
            else:
                res.append(cands[0])
        e['edges'] = [p for p in res if p['src'] == 'f']
        if len(e['parts']) < 2:
            add('few', e, f"{len(e['parts'])}개")
        elif len(res) == len(e['parts']):
            e['res'] = res

    # 2) 순환 — 파일 행만 따라간다(사전 용어는 끝점)
    def cycle_path(e):
        prev, q = {}, collections.deque()
        for p in e['edges']:
            if p is e:
                return [e, e]
            if p['i'] not in prev:
                prev[p['i']] = None
                q.append(p)
        while q:
            x = q.popleft()
            for p in x['edges']:
                if p is e:
                    path = [x]
                    while prev[path[-1]['i']] is not None:
                        path.append(prev[path[-1]['i']])
                    return [e] + path[::-1] + [e]
                if p['i'] not in prev:
                    prev[p['i']] = x
                    q.append(p)
        return None

    in_cycle = set()
    for e in comp:
        path = cycle_path(e)
        if path:
            in_cycle.add(e['i'])
            add('cycle', e, ' → '.join(label(p) for p in path))

    # 3) 약어 — 합성어 구성 용어는 이어 만든 약어, 못 만들면 적힌 약어
    memo = {}

    def derive(e):
        if not e['res'] or e['i'] in in_cycle:
            return None
        abbrs = [eff(p) for p in e['res']]
        return None if None in abbrs else '_'.join(abbrs)

    def eff(e):
        if e['src'] == 'd':
            return e['abbr'] or None
        if e['i'] not in memo:
            memo[e['i']] = derive(e) or e['abbr'] or None
        return memo[e['i']]

    for e in comp:
        if not e['res'] or e['i'] in in_cycle:
            continue
        miss = [p for p in e['res'] if eff(p) is None]
        for p in miss:
            add('part_abbr', e, f'{label(p)} ({where(p)})')
        if miss:
            continue
        exp = derive(e)
        if len(exp) > ABBR_MAX:
            add('too_long', e, f'{len(exp)}자', exp)
        if not e['abbr']:
            add('empty_abbr', e, '', exp)
        elif e['abbr'] != exp:
            add('mismatch', e, '', exp)

    # 4) 같은 구성 — 순서까지 같은 합성어는 하나만(결정 17). 기존 사전 합성어(PART_TERM_IDS)가 먼저다
    sig = lambda ps: tuple((p['key'], p['sense']) for p in ps)
    first = {}
    for d in dict_by_id.values():
        ps = [dict_by_id.get(x) for x in d['part_ids']]
        if len(ps) >= 2 and None not in ps and d['key'] not in fkeys:
            first.setdefault(sig(ps), d)
    for e in comp:
        if e['res']:
            f = first.setdefault(sig(e['res']), e)
            if f is not e:
                add('same_parts', e, f"{where(f)} 「{label(f)}」", fill=label(f))

    # 5) 단일어 약어의 _ — _ 조각을 기존 약어로 모두 덮으면 구성 용어 후보로(조각 수 가장 적게).
    #    _ 가 든 약어 덩어리는 합성어만 후보(단일어 약어엔 _ 가 없어야 하므로).
    #    후보 조합이 이미 있는 합성어(4의 first: 기존 사전 먼저, 다음 파일 순서)와 같으면 그 합성어의 동의어로 안내
    ab_ix = {}
    for x in ents:
        if a := eff(x):
            ab_ix.setdefault(a, []).append(x)
    by_len = {}
    for s, f in first.items():
        by_len.setdefault(len(s), []).append((s, f))

    def suggest(e):
        """돌려줌: (상세 「약어 → 후보」, 구성이 같은 기존 합성어 이름 또는 '')."""
        segs = e['abbr'].split('_')
        if '' in segs:
            return '', ''
        n = len(segs)
        best = [[]] + [None] * n  # best[i] = 앞 i 조각을 덮는 가장 짧은 후보 목록들
        for i in range(1, n + 1):
            for j in range(i):
                if best[j] is None or (j, i) == (0, n):
                    continue
                chunk = '_'.join(segs[j:i])
                cands = [x for x in ab_ix.get(chunk, ())
                         if x is not e and ('_' not in chunk or x['res'] or x.get('part_ids'))]
                if cands and (best[i] is None or len(best[j]) + 1 < len(best[i])):
                    best[i] = best[j] + [cands]
        if not best[n]:
            return '', ''
        pick = []
        for cands in best[n]:
            names = list(dict.fromkeys(label(c) for c in cands))
            more = f' 외 {len(names) - 3}' if len(names) > 3 else ''
            pick.append(names[0] if len(names) == 1 else '[' + '/'.join(names[:3]) + more + ']')
        allowed = [{(c['key'], c['sense']) for c in cands} for cands in best[n]]
        same = next((f for s, f in by_len.get(len(allowed), ()) if all(p in ok for p, ok in zip(s, allowed))), None)
        return f"{e['abbr']} → " + '+'.join(pick), label(same) if same else ''

    for e in ents:
        if e['src'] == 'f' and not e['raw'] and '_' in e['abbr']:
            detail, same = suggest(e)
            add('single_us', e, detail, fill=same)

    order = list(CHECKS)
    out.sort(key=lambda f: (f['row'], order.index(f['kind'])))
    return out


def sheet_compound(found):
    return [[f['sev'], f['row'], f['name'], f['parts'], f['problem'], f['detail'], f['expected'], f['abbr'], '', f['guide']]
            for f in found]


def sheet_dict_top(terms, F, dic, dtexts, dgroups, D, th, top=3):
    rows = []
    dkeys = [key(dgroups[s][0]['name']) for s in dtexts]
    for s in range(0, len(terms), 1024):
        blk = F[s:s + 1024] @ D.T
        for a, sims in enumerate(blk):
            t = terms[s + a]
            kt = key(t['name'])
            rank = 0
            for j in np.argsort(-sims):
                c = float(sims[j])
                if c < th or rank == top:
                    break
                if dkeys[j] == kt:
                    continue
                rank += 1
                ds = dgroups[dtexts[j]]  # 인코딩 문장이 같은 사전 행(예: 전압 의미 1~10)
                d = ds[0]
                rows.append([t['row'], t['name'], t['eng'], t['defn'], rank, round(c, 3),
                             short_ids([x['id'] for x in ds]), d['name'], ', '.join(x['sense'] for x in ds[:5]),
                             d['eng'], ', '.join(x for col, x in d['syn_list'] if col == '동의어'), d['defn'], '',
                             guide(round(c, 3))])
    return rows


# ---------- 쓰기 ----------

SHEETS = [
    ('같은 이름', ['구분', '행', '용어명', '영문명', '정의', '상대', '상대 용어명', '상대 의미 번호', '상대 영문명', '상대 정의',
               '판단', '처리 안내']),
    ('동의어 겹침', ['구분', '행', '용어명', '영문명', '겹친 값', '적힌 칸', '상대', '상대 용어명', '상대 영문명', '상대 칸',
                '판단', '처리 안내']),
    ('파일 안 비슷한 용어', ['코사인', '행 A', '용어명 A', '영문명 A', '정의 A', '행 B', '용어명 B', '영문명 B', '정의 B',
                     '동의어로 적힘', '판단', '처리 안내']),
    ('기존 사전과 비슷한 용어', ['행', '용어명', '영문명', '정의', '순위', '코사인', '사전 TERM_ID', '사전 용어명', '의미 번호',
                       '사전 영문명', '사전 동의어', '사전 정의', '판단', '처리 안내']),
    ('구성 용어 검사', ['구분', '행', '용어명', '구성 용어', '문제', '상세', '기대 약어', '파일 약어', '판단', '처리 안내']),
    ('요약', ['항목', '값']),
]
WIDE = {'정의': 40, '상대 정의': 40, '정의 A': 32, '정의 B': 32, '사전 정의': 40, '처리 안내': 44, '값': 70, '항목': 28,
        '상대 칸': 22, '사전 동의어': 24, '동의어로 적힘': 18, '구성 용어': 22, '문제': 24, '상세': 36, '기대 약어': 18,
        '파일 약어': 18}


def write_xlsx(out, data):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    head_fill, judge_fill = PatternFill('solid', fgColor='DDDDDD'), PatternFill('solid', fgColor='FFF2CC')
    for name, head in SHEETS:
        ws = wb.create_sheet(name)
        ws.append(head)
        for r in data[name]:
            ws.append(r)
        for i, h in enumerate(head, 1):
            c = ws.cell(1, i)
            c.font, c.fill = Font(bold=True), judge_fill if h == '판단' else head_fill
            col = c.column_letter
            ws.column_dimensions[col].width = WIDE.get(h, 14)
            if h == '코사인':
                for cell in ws[col][1:]:
                    cell.number_format = '0.000'
        ws.freeze_panes = 'A2'
        if name != '요약' and data[name]:
            ws.auto_filter.ref = ws.dimensions
    wb.save(out)
    return out


def write_csv(out, data):
    d = os.path.splitext(out)[0]
    os.makedirs(d, exist_ok=True)
    for n, (name, head) in enumerate(SHEETS, 1):
        with open(os.path.join(d, f'{n}_{name}.csv'), 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.writer(f)
            w.writerow(head)
            w.writerows(data[name])
    return d


# ---------- 실행 ----------

def main():
    ap = argparse.ArgumentParser(description='새 용어집 올리기 전 중복·동의어 후보 검토 시트')
    ap.add_argument('input', help='새 용어집 .xlsx 또는 .csv(UTF-8)')
    ap.add_argument('--out', help='결과 xlsx (기본: 입력 옆 {이름}-check.xlsx)')
    ap.add_argument('--sheet', help='xlsx 입력의 시트 이름(기본: 첫 시트)')
    ap.add_argument('--dict', default=DEF_DICT, help='비교할 기존 사전 CSV (기본: db-snapshot TB_MDM_TERM.csv)')
    ap.add_argument('--no-dict', action='store_true', help='기존 사전과 비교하지 않음')
    ap.add_argument('--no-embed', action='store_true', help='임베딩 비교 생략 — 비슷한 용어 두 시트를 비우고 모델을 읽지 않음')
    ap.add_argument('--pair-min', type=float, default=.85, help='파일 안 비슷한 용어 기준 코사인(기본 0.85)')
    ap.add_argument('--dict-min', type=float, default=.80, help='기존 사전과 비슷한 용어 기준 코사인(기본 0.80)')
    a = ap.parse_args()
    t0 = time.time()
    out = a.out or os.path.splitext(a.input)[0] + '-check.xlsx'
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    mdir = os.path.expanduser(os.environ.get('MODEL_DIR', '~/.cache/kure-v1-onnx-int8'))

    terms, skipped, fmt, missing = read_input(a.input, a.sheet)
    dic = []
    if not a.no_dict:
        if not os.path.exists(a.dict):
            sys.exit(f'사전 파일이 없다: {a.dict} (비교 없이 하려면 --no-dict)')
        dic = read_dict(a.dict)
    print(f'용어 {len(terms)}개, 사전 {len(dic)}개 읽음', file=sys.stderr)

    dgroups = {}
    for d in dic:  # 같은 인코딩 문장은 한 번만 인코딩한다
        dgroups.setdefault(enc_text(d['name'], d['eng']), []).append(d)
    dtexts = list(dgroups)
    if not a.no_embed:
        enc = Encoder(mdir)
        F = enc([enc_text(t['name'], t['eng']) for t in terms], '파일')
        D = enc(dtexts, '사전') if dic else None

    found = compound_check(terms, dic)
    data = {
        '같은 이름': sheet_same_name(terms, dic),
        '동의어 겹침': sheet_syn_overlap(terms, dic),
        '파일 안 비슷한 용어': [] if a.no_embed else sheet_file_pairs(terms, F, a.pair_min),
        '기존 사전과 비슷한 용어': sheet_dict_top(terms, F, dic, dtexts, dgroups, D, a.dict_min)
                              if dic and not a.no_embed else [],
        '구성 용어 검사': sheet_compound(found),
    }
    sha = '-'
    if not a.no_embed:
        with open(os.path.join(mdir, 'model.onnx'), 'rb') as f:
            sha = hashlib.file_digest(f, 'sha256').hexdigest()[:8]
    cnt = lambda name, g: sum(1 for r in data[name] if r[0] == g)
    emb = lambda v: '안 함(--no-embed)' if a.no_embed else v
    kinds = collections.Counter(f['kind'] for f in found)
    summary = [
        ['실행 시각', datetime.datetime.now().strftime('%Y-%m-%d %H:%M')],
        ['입력 파일', os.path.abspath(a.input)],
        ['입력 형식', fmt],
        ['없는 선택 칸', ', '.join(missing) or '없음'],
        ['읽은 용어', len(terms)],
        ['용어명이 빈 행(건너뜀)', skipped],
        ['영문명이 빈 용어', sum(1 for t in terms if not t['eng'])],
        ['기존 사전', '비교 안 함(--no-dict)' if a.no_dict else os.path.abspath(a.dict)],
        ['사전 용어 / 인코딩 문장', f'{len(dic)} / {len(dtexts)}'],
        ['모델 폴더', emb(mdir)],
        ['model.onnx sha256 앞 8자', sha],
        ['인코딩 입력', '"{용어명} ({영문명})", 영문명이 비면 "{용어명}"'],
        ['풀링', 'CLS(0번 토큰) + L2 정규화, 코사인 = 내적, 패딩 없음'],
        ['파일 안 기준(--pair-min)', a.pair_min],
        ['기존 사전 기준(--dict-min)', a.dict_min],
        ['처리 안내 기준', f'0.85 이상 「{MERGE}」, 0.80~0.85 「{CHECK}」'],
        ['같은 이름 — 파일 안 / 기존 사전', f"{cnt('같은 이름', '파일 안')} / {cnt('같은 이름', '기존 사전')}"],
        ['동의어 겹침 — 파일 안 / 기존 사전', f"{cnt('동의어 겹침', '파일 안')} / {cnt('동의어 겹침', '기존 사전')}"],
        ['파일 안 비슷한 용어(쌍)', emb(len(data['파일 안 비슷한 용어']))],
        ['기존 사전과 비슷한 용어(행) / 해당 용어 수', emb(f"{len(data['기존 사전과 비슷한 용어'])} / "
                                             f"{len({r[0] for r in data['기존 사전과 비슷한 용어']})}")],
        ['합성어(구성 용어가 있는 행)', sum(1 for t in terms if t['parts'])],
        ['구성 용어 검사 — 오류 / 참고 (행)', f"{cnt('구성 용어 검사', '오류')} / {cnt('구성 용어 검사', '참고')}"],
    ] + [[f'구성 용어 검사 · {problem}', kinds[k]] for k, (_, problem, _) in CHECKS.items()]
    if openpyxl is not None:
        path = write_xlsx(out, data | {'요약': summary + [['출력 형식', 'xlsx'], ['걸린 시간(초)', round(time.time() - t0, 1)]]})
    else:
        print('openpyxl 이 없어 시트마다 CSV 로 쓴다.', file=sys.stderr)
        path = write_csv(out, data | {'요약': summary + [['출력 형식', 'CSV(openpyxl 없음)'],
                                                     ['걸린 시간(초)', round(time.time() - t0, 1)]]})
    for name, _ in SHEETS[:-1]:  # 요약 빼고
        print(f'{name}: {len(data[name])}', file=sys.stderr)
    print(f'결과: {path} ({time.time() - t0:.1f}초)', file=sys.stderr)


if __name__ == '__main__':
    main()
