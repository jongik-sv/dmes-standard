"""새 용어집(xlsx·CSV)을 용어 사전(TB_MDM_TERM)에 올리기 전에 중복·동의어 후보를 모아 검토 시트를 만든다.

시트(한 xlsx, openpyxl 이 없으면 시트마다 CSV):
  같은 이름            파일 안에서, 기존 사전과 용어명이 같은 행
  동의어 겹침          동의어·별칭이 다른 용어의 용어명·동의어·별칭과 같은 값(파일 안, 기존 사전과)
  파일 안 비슷한 용어   파일 안 두 용어의 코사인 --pair-min(0.85) 이상, 이름이 같은 쌍 제외
  기존 사전과 비슷한 용어  용어마다 사전 상위 3개, --dict-min(0.80) 이상, 이름이 같은 용어 제외
  요약                 건수와 실행 설정

임베딩은 서버와 같다. 모델·토크나이저·풀링은 docs/mdm/term-embedding.md §2, 입력 형식은
docs/mdm/dict-similarity/pairs_v2.py 와 같다(서버 저장 형식도 결정 7(2026-12-17)로 이 형식으로 바뀌는 중).
입력 "{용어명} ({영문명})"(영문명이 비면 괄호 생략, 정의는 넣지 않음), tokenizer.json 패딩 없음·최대 512 토큰,
출력 last_hidden_state 의 CLS(0번 토큰) 뒤 L2 정규화, 코사인 = 내적. 이 벡터는 어디에도 저장하지 않는다.

사용:
  ~/.cache/kure-v1-onnx-int8/venv/bin/python check.py 새용어집.xlsx [--out 결과.xlsx]
      [--dict 사전.csv | --no-dict] [--pair-min 0.85] [--dict-min 0.80] [--sheet 시트이름]
  모델 폴더는 환경 변수 MODEL_DIR(기본 ~/.cache/kure-v1-onnx-int8).
"""
import argparse, csv, datetime, hashlib, json, os, re, sys, time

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

# 입력 머리글(공백 무시) → 내부 이름. 용어명만 필수
COLS = {'용어명': 'name', '영문명': 'eng', '약어': 'abbr', '동의어': 'syn', '별칭': 'alias', '정의': 'defn',
        '사용시스템': 'systems'}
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
                        'eng': blank(r.get('ENG_NAME')), 'defn': blank(r.get('DEFINITION')),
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
    ('요약', ['항목', '값']),
]
WIDE = {'정의': 40, '상대 정의': 40, '정의 A': 32, '정의 B': 32, '사전 정의': 40, '처리 안내': 44, '값': 70, '항목': 28,
        '상대 칸': 22, '사전 동의어': 24, '동의어로 적힘': 18}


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

    enc = Encoder(mdir)
    F = enc([enc_text(t['name'], t['eng']) for t in terms], '파일')
    dgroups = {}
    for d in dic:  # 같은 인코딩 문장은 한 번만 인코딩한다
        dgroups.setdefault(enc_text(d['name'], d['eng']), []).append(d)
    dtexts = list(dgroups)
    D = enc(dtexts, '사전') if dic else None

    data = {
        '같은 이름': sheet_same_name(terms, dic),
        '동의어 겹침': sheet_syn_overlap(terms, dic),
        '파일 안 비슷한 용어': sheet_file_pairs(terms, F, a.pair_min),
        '기존 사전과 비슷한 용어': sheet_dict_top(terms, F, dic, dtexts, dgroups, D, a.dict_min) if dic else [],
    }
    with open(os.path.join(mdir, 'model.onnx'), 'rb') as f:
        sha = hashlib.file_digest(f, 'sha256').hexdigest()[:8]
    cnt = lambda name, g: sum(1 for r in data[name] if r[0] == g)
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
        ['모델 폴더', mdir],
        ['model.onnx sha256 앞 8자', sha],
        ['인코딩 입력', '"{용어명} ({영문명})", 영문명이 비면 "{용어명}"'],
        ['풀링', 'CLS(0번 토큰) + L2 정규화, 코사인 = 내적, 패딩 없음'],
        ['파일 안 기준(--pair-min)', a.pair_min],
        ['기존 사전 기준(--dict-min)', a.dict_min],
        ['처리 안내 기준', f'0.85 이상 「{MERGE}」, 0.80~0.85 「{CHECK}」'],
        ['같은 이름 — 파일 안 / 기존 사전', f"{cnt('같은 이름', '파일 안')} / {cnt('같은 이름', '기존 사전')}"],
        ['동의어 겹침 — 파일 안 / 기존 사전', f"{cnt('동의어 겹침', '파일 안')} / {cnt('동의어 겹침', '기존 사전')}"],
        ['파일 안 비슷한 용어(쌍)', len(data['파일 안 비슷한 용어'])],
        ['기존 사전과 비슷한 용어(행) / 해당 용어 수', f"{len(data['기존 사전과 비슷한 용어'])} / "
                                         f"{len({r[0] for r in data['기존 사전과 비슷한 용어']})}"],
    ]
    if openpyxl is not None:
        path = write_xlsx(out, data | {'요약': summary + [['출력 형식', 'xlsx'], ['걸린 시간(초)', round(time.time() - t0, 1)]]})
    else:
        print('openpyxl 이 없어 시트마다 CSV 로 쓴다.', file=sys.stderr)
        path = write_csv(out, data | {'요약': summary + [['출력 형식', 'CSV(openpyxl 없음)'],
                                                     ['걸린 시간(초)', round(time.time() - t0, 1)]]})
    for name, _ in SHEETS[:4]:
        print(f'{name}: {len(data[name])}', file=sys.stderr)
    print(f'결과: {path} ({time.time() - t0:.1f}초)', file=sys.stderr)


if __name__ == '__main__':
    main()
