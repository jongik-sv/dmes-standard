"""합성어 검사(check.compound_check) 빠른 시험 — 모델·사전 파일 없이 몇 초.

  ~/.cache/kure-v1-onnx-int8/venv/bin/python scripts/mdm/term-upload-check/test_compound.py
  (check.py 가 numpy·onnxruntime·tokenizers 를 import 하므로 위 venv 로 실행. pytest 로도 돈다)
"""
import doctest, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import check as C  # noqa: E402


def T(row, name, abbr='', parts='', sense=''):
    """read_input() 이 만드는 파일 행 모양(검사에 쓰는 칸만)."""
    return {'row': row, 'name': name, 'abbr': abbr, 'parts': parts, 'sense': sense}


def D(tid, name, abbr='', sense='1', part_ids=None):
    """read_dict() 가 만드는 사전 행 모양(검사에 쓰는 칸만)."""
    return {'id': str(tid), 'name': name, 'sense': sense, 'abbr': abbr, 'part_ids': part_ids or []}


def run(terms, dic=()):
    return C.compound_check(terms, list(dic))


def kinds(found):
    return [(f['row'], f['kind']) for f in found]


def one(found, kind):
    hit = [f for f in found if f['kind'] == kind]
    assert len(hit) == 1, (kind, found)
    return hit[0]


BASE = [T(2, '고객', 'CUS'), T(3, '업체', 'CMP')]


def test_parse_parts():
    assert C.parse_parts('') == ([], [])
    assert C.parse_parts('고객+업체') == ([('고객', None), ('업체', None)], [])
    assert C.parse_parts(' 작업#1 + 사번 ') == ([('작업', 1), ('사번', None)], [])
    assert C.parse_parts('고객 ＋ 업체') == ([('고객', None), ('업체', None)], [])  # 전각 +
    assert C.parse_parts('고객++업체') == ([('고객', None), ('업체', None)], ['빈 칸'])
    assert C.parse_parts('작업#가+사번#0') == ([], ['작업#가', '사번#0'])
    assert C.parse_parts(1.0) == ([('1', None)], [])  # xlsx 숫자도 글자로


def test_ok_compound():
    assert run(BASE + [T(4, '고객사', 'CUS_CMP', '고객+업체')]) == []
    assert run(BASE + [T(4, '고객사', 'cus_cmp', '고객+업체')]) == []  # 대소문자 무시


def test_format_error_stops_row():
    f = run(BASE + [T(4, '고객사', 'CUS_CMP', '고객+#1')])
    assert kinds(f) == [(4, 'format')] and f[0]['detail'] == '#1'


def test_mismatch_and_empty_abbr():
    f = one(run(BASE + [T(4, '고객사', 'CUST_CMP', '고객+업체')]), 'mismatch')
    assert (f['sev'], f['expected'], f['abbr'], f['problem']) == ('오류', 'CUS_CMP', 'CUST_CMP', '약어 불일치')
    f = one(run(BASE + [T(4, '고객사', '', '고객+업체')]), 'empty_abbr')
    assert (f['sev'], f['expected']) == ('참고', 'CUS_CMP')


def test_missing_part_falls_back_to_dict():
    terms = BASE + [T(4, '고객번호', 'CUS_NO', '고객+번호')]
    f = one(run(terms), 'missing')
    assert f['detail'] == '번호' and '--no-dict' in f['guide']
    assert run(terms, [D(564, '번호', 'NO')]) == []
    f = one(run(terms, [D(1, '숫자', 'NO')]), 'missing')
    assert '--no-dict' not in f['guide']


def test_dict_homonym_needs_sense():
    dic = [D(1043, '작업', 'WK', '1'), D(1044, '작업', 'JOB', '2'), D(5296, '사번', 'UID')]
    f = one(run([T(2, '작업자사번', 'WK_UID', '작업+사번')], dic), 'homonym')
    assert f['problem'] == '동음이의어 — 의미 번호 필요' and f['detail'] == '작업 (의미 1·2)' and '「작업#1」' in f['guide']
    assert run([T(2, '작업자사번', 'WK_UID', '작업#1+사번')], dic) == []
    assert run([T(2, '작업사번', 'JOB_UID', '작업#2 + 사번')], dic) == []
    f = one(run([T(2, '작업자사번', 'WK_UID', '작업#3+사번')], dic), 'missing')
    assert f['detail'] == '작업#3 (의미 1·2 만 있음)'


def test_file_shadows_dict():
    dic = [D(1043, '작업', 'WK', '1'), D(1044, '작업', 'JOB', '2')]
    terms = [T(2, '작업', 'OPR'), T(3, '사번', 'UID'), T(4, '작업사번', 'OPR_UID', '작업+사번')]
    assert run(terms, dic) == []  # 파일 작업(의미 1 하나)만 본다
    f = one(run(terms[:3] + [T(4, '작업사번', 'JOB_UID', '작업#2+사번')], dic), 'missing')
    assert f['detail'] == '작업#2 (의미 1 만 있음)'


def test_file_homonym_without_sense_column():
    terms = [T(2, '거래처', 'CUST'), T(3, '거래처', 'VEND'), T(4, '업체', 'CMP')]
    one(run(terms + [T(5, '거래처업체', 'CUST_CMP', '거래처+업체')]), 'homonym')
    # 의미 번호 칸이 비면 같은 이름 행은 파일 순서로 1, 2
    assert run(terms + [T(5, '공급업체', 'VEND_CMP', '거래처#2+업체')]) == []
    # 칸에 적은 번호가 먼저, 빈 행은 남은 가장 작은 번호
    terms2 = [T(2, '거래처', 'CUST', sense=''), T(3, '거래처', 'VEND', sense='1'), T(4, '업체', 'CMP')]
    assert run(terms2 + [T(5, '공급업체', 'VEND_CMP', '거래처#1+업체')]) == []
    assert run(terms2 + [T(5, '고객업체', 'CUST_CMP', '거래처#2+업체')]) == []


def test_few_parts():
    f = one(run(BASE + [T(4, '고객명', 'CUS_NM', '고객')]), 'few')
    assert f['detail'] == '1개'


def test_part_abbr_missing():
    terms = [T(2, '근로자', ''), T(3, '구분', 'TP'), T(4, '근로자구분', 'WKR_TP', '근로자+구분')]
    f = one(run(terms), 'part_abbr')
    assert f['detail'] == '근로자 (행 2)'
    f = one(run([T(3, '구분', 'TP'), T(4, '고객사구분', 'X', '고객사#2+구분')],
                [D(281, '고객사', 'CUS', '1'), D(1982, '고객사', '', '2')]), 'part_abbr')
    assert f['detail'] == '고객사#2 (기존 사전 TERM_ID 1982)'


def test_cycle_pair_and_self():
    terms = BASE + [T(4, '출하고객', 'X', '고객출하+고객'), T(5, '고객출하', 'Y', '출하고객+고객')]
    f = run(terms)
    assert kinds(f) == [(4, 'cycle'), (5, 'cycle')]  # 약어는 따지지 않는다
    assert f[0]['detail'] == '출하고객 → 고객출하 → 출하고객'
    f = run(BASE + [T(4, '고객사', 'CUS_CMP', '고객사+업체')])
    assert kinds(f) == [(4, 'cycle')] and f[0]['detail'] == '고객사 → 고객사'
    # 세 단계 순환 + 순환을 쓰는 바깥 합성어는 순환 아님
    terms = BASE + [T(4, 'A', 'A', 'B+고객'), T(5, 'B', 'B', 'C+고객'), T(6, 'C', 'C', 'A+고객'), T(7, 'E', 'A_CMP', 'A+업체')]
    f = run(terms)
    assert kinds(f) == [(4, 'cycle'), (5, 'cycle'), (6, 'cycle')]
    assert f[0]['detail'] == 'A → B → C → A'


def test_same_parts():
    terms = BASE + [T(4, '고객사', 'CUS_CMP', '고객+업체'), T(5, '고객업체', 'CUS_CMP', '고객 + 업체'),
                    T(6, '업체고객', 'CMP_CUS', '업체+고객')]  # 순서가 다르면 다른 구성
    f = one(run(terms), 'same_parts')
    assert f['row'] == 5 and f['detail'] == '행 4 「고객사」' and '「고객사」 의 동의어로' in f['guide']
    # 기존 사전 합성어(PART_TERM_IDS)와 같은 구성
    dic = [D(3727, '고객', 'CUS'), D(858, '업체', 'CMP'), D(281, '고객사', 'CUS_CMP', part_ids=['3727', '858'])]
    f = one(run([T(2, '고객업체', 'CUS_CMP', '고객+업체')], dic), 'same_parts')
    assert f['detail'] == '기존 사전 TERM_ID 281 「고객사」'
    # 같은 용어를 다시 올리는 것(이름이 같음)은 겹침 아님
    assert run([T(2, '고객사', 'CUS_CMP', '고객+업체')], dic) == []


def test_nested_compound_uses_derived_abbr():
    terms = BASE + [T(4, '고객사', 'WRONG', '고객+업체'), T(5, '사번', 'UID'), T(6, '고객사사번', 'CUS_CMP_UID', '고객사+사번')]
    f = run(terms)
    assert kinds(f) == [(4, 'mismatch')]  # 6행 기대 약어는 고객사의 적힌 값이 아니라 이어 만든 CUS_CMP 로 계산


def test_too_long():
    terms = [T(2, '가', 'A' * 30), T(3, '나', 'B' * 30), T(4, '가나', 'A' * 30 + '_' + 'B' * 30, '가+나')]
    f = one(run(terms), 'too_long')
    assert f['detail'] == '61자'


def test_single_word_underscore():
    f = one(run(BASE + [T(4, '고객회사', 'CUS_CMP')]), 'single_us')
    assert f['detail'] == 'CUS_CMP → 고객+업체' and f['guide'] == C.CHECKS['single_us'][2]
    f = one(run([T(2, '코일번호', 'COIL_NO')]), 'single_us')
    assert f['detail'] == '' and f['guide'] == C.SINGLE_US_NO_HINT
    # 후보가 여럿이면 [ / ], 사전 후보도 본다
    f = one(run([T(2, '코일번호', 'COIL_NO')], [D(1, '코일', 'COIL'), D(2, 'Coil', 'COIL'), D(3, '번호', 'NO')]), 'single_us')
    assert f['detail'] == 'COIL_NO → [코일/Coil]+번호'
    # _ 가 든 덩어리는 합성어만 후보 — 가장 적은 조각
    terms = BASE + [T(4, '고객사', 'CUS_CMP', '고객+업체'), T(5, '사번', 'UID'), T(6, '고객사사번x', 'CUS_CMP_UID')]
    assert one(run(terms), 'single_us')['detail'] == 'CUS_CMP_UID → 고객사+사번'
    terms = BASE + [T(4, '고객회사', 'CUS_CMP'), T(5, '사번', 'UID'), T(6, '고객사사번x', 'CUS_CMP_UID')]
    f = run(terms)
    assert [x['detail'] for x in f if x['row'] == 6] == ['CUS_CMP_UID → 고객+업체+사번']  # 단일어 CUS_CMP 는 후보 아님


def test_single_word_underscore_same_as_existing_compound():
    same = '구성이 같은 합성어 「고객사」가 있음 — 이 이름은 「고객사」의 동의어로 옮김'
    # 파일 합성어와 같은 구성 — 상세는 후보 그대로, 처리 안내만 동의어로
    f = one(run(BASE + [T(4, '고객사', 'CUS_CMP', '고객+업체'), T(5, '고객회사', 'CUS_CMP')]), 'single_us')
    assert (f['row'], f['detail'], f['guide']) == (5, 'CUS_CMP → 고객+업체', same)
    # 순서가 다르면 다른 구성 — 합성어로 등록 안내 그대로
    f = one(run(BASE + [T(4, '업체고객', 'CMP_CUS', '업체+고객'), T(5, '고객회사', 'CUS_CMP')]), 'single_us')
    assert f['guide'] == C.CHECKS['single_us'][2]
    # 후보가 여럿이어도 그 가운데 한 조합이 기존 합성어면 찾는다
    dic = [D(9, '거래선', 'CUS')]
    f = one(run(BASE + [T(4, '고객사', 'CUS_CMP', '고객+업체'), T(5, '고객회사', 'CUS_CMP')], dic), 'single_us')
    assert (f['detail'], f['guide']) == ('CUS_CMP → [고객/거래선]+업체', same)
    # 기존 사전 합성어(PART_TERM_IDS)
    dic = [D(3727, '고객', 'CUS'), D(858, '업체', 'CMP'), D(281, '고객사', 'CUS_CMP', part_ids=['3727', '858'])]
    f = one(run([T(2, '고객회사', 'CUS_CMP')], dic), 'single_us')
    assert (f['detail'], f['guide']) == ('CUS_CMP → 고객+업체', same)


def test_sample_csv_no_dict():
    terms, *_ = C.read_input(os.path.join(HERE, 'sample.csv'), None)
    got = [(f['row'], f['kind'], f['detail'], f['expected']) for f in C.compound_check(terms, [])]
    assert got == [
        (9, 'single_us', '', ''),
        (13, 'same_parts', '행 12 「고객사」', ''),
        (16, 'mismatch', '', 'WK_UID'),
        (17, 'empty_abbr', '', 'VEND_CMP'),
        (18, 'homonym', '거래처 (의미 1·2)', ''),
        (19, 'missing', '번호', ''),
        (20, 'part_abbr', '근로자 (행 5)', ''),
        (21, 'few', '1개', ''),
        (22, 'cycle', '출하고객 → 고객출하 → 출하고객', ''),
        (23, 'cycle', '고객출하 → 출하고객 → 고객출하', ''),
        (24, 'single_us', 'CUS_CMP → 고객+업체', ''),
    ], got
    guide = {f['row']: f['guide'] for f in C.compound_check(terms, []) if f['kind'] == 'single_us'}
    assert guide == {9: C.SINGLE_US_NO_HINT, 24: '구성이 같은 합성어 「고객사」가 있음 — 이 이름은 「고객사」의 동의어로 옮김'}


if __name__ == '__main__':
    fails = doctest.testmod(C).failed
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith('test_') and callable(f)]
    for name, fn in tests:
        try:
            fn()
            print(f'ok   {name}')
        except AssertionError as e:
            fails += 1
            print(f'FAIL {name}: {e!r}')
    print(f'{len(tests)} 시험, 실패 {fails}')
    sys.exit(1 if fails else 0)
