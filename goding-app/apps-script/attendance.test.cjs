// node apps-script/attendance.test.cjs — 출석부 구조 해석/표시 로직 확인 (가상 이름만 사용)
const assert = require('assert');
const vm = require('vm'); const fs = require('fs');
const ctx = { module: { exports: {} } }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/attendance.gs', 'utf8'), ctx);
const raw = ctx.module.exports;
const plain = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const A = Object.fromEntries(Object.entries(raw).map(([k, f]) => [k, (...a) => plain(f(...a))]));

const H = ['분반', '이름', '구역', '12.5(토)', '12.6(일)', '12.12(토)', '12.13(일)', '12.19(토)', '12.20(일)', '12.26(토)', '12.27(일)', '소계', '', ''];
const blank = () => Array(14).fill('');
const row = (a, b, c = '11', marks = {}) => { const r = blank(); r[0] = a; r[1] = b; r[2] = c; for (const [k, v] of Object.entries(marks)) r[Number(k)] = v; return r; };
const values = [
  ['2026 12월 중고등부 출석현황', ...Array(13).fill('')], blank(), H,
  ['', '', '', '토요교제', '주일', '토요교제', '주일', '토요교제', '주일', '토요교제', '주일', '', '', ''],
  row('중등 형제 1학년\n가교사T', '가중일'), row('', '동명이'),
  row('중등자매 2학년\n나교사T', '가중이'),
  row('소계', '', ''),
  row('고등형제 1학년\n다교사T', '가고일', '32', { 3: 'O', 4: 'O' }), row('', '가고이'), row('', '동명이'),
  row('고등자매 2-1반\n라교사T', '가고삼', '22', { 5: 'O' }), row('', '같은이름'),
  row('고등자매 3학년\n마교사T', '같은이름'),
  row('소계', '', ''), row('총계', '', ''), blank(),
  ['', '', '', '전체 인원', '1주차', '', '2주차', '', '3주차', '', '4주차', '', '월 평균 참석자', ''],
  ['12월', '중등부', '', '28', '참석', '참석', '참석', '참석', '참석', '참석', '참석', '참석', '0', '0'],
];

assert.deepStrictEqual(A.parseTitle(values[0][0]), { year: 2026, month: 12 });
const L = A.findLayout(values);
assert.strictEqual(L.headerRow, 2); assert.strictEqual(L.nameCol, 1); assert.strictEqual(L.subtotalCol, 11);
assert.strictEqual(L.dates.length, 8); assert.deepStrictEqual(L.dates[0], { col: 3, month: 12, day: 5, kind: 'sat' });
const high = L.students.filter((s) => s.section === '고등');
assert.deepStrictEqual(high.map((s) => s.name), ['가고일', '가고이', '동명이', '가고삼', '같은이름', '같은이름']);
assert.strictEqual(high[1].cls, '고등형제 1학년'); assert.strictEqual(high[5].cls, '고등자매 3학년');
assert.ok(!L.students.some((s) => s.name === '전체 인원' || s.name === '중등부'), '요약표는 학생이 아님');

// 읽기: 오늘(12.6) 이후 날짜는 빠짐
const r = A.readHigh(values, L, 2026, '2026-12-06');
assert.strictEqual(r.length, 6);
assert.deepStrictEqual(r[0], { name: '가고일', cls: '고등형제 1학년', sat: { '2026-12-05': true }, sun: { '2026-12-06': true }, satX: {}, sunX: {} });
assert.strictEqual(r[1].sat['2026-12-05'], false);

// 표시: 고등만, 중등 동명이는 무시, 같은 이름은 분반으로 고름, 모르는 이름은 unmatched
const p = A.planMarks(L, 2026, '2026-12-12', 'sat', ['가고일', '동명이', '같은이름', '가중일', '없는사람'], {});
assert.deepStrictEqual(p.matched, ['가고일', '동명이']);
assert.deepStrictEqual(p.unmatched, ['같은이름', '가중일', '없는사람']);
assert.ok(p.cells.every((c) => c.col === 5));
const p2 = A.planMarks(L, 2026, '2026-12-12', 'sat', ['같은이름'], { 같은이름: '고등자매 3학년' });
assert.deepStrictEqual(p2.cells.map((c) => c.row), [high[5].row]);
assert.throws(() => A.planMarks(L, 2026, '2026-12-04', 'sat', ['가고일']), /12\.4\(토\) 칸이 없어요/);
assert.throws(() => A.planMarks(L, 2026, '2027-01-02', 'sat', ['가고일']), /이 탭/);

// 표시 값: 이미 쓰인 값 > 소계 수식 > "O"
assert.strictEqual(A.chooseMark(values, L, '=COUNTA(D9:K9)'), 'O');
const empty = values.map((x) => x.slice()); for (const s of L.students) for (const d of L.dates) empty[s.row][d.col] = '';
assert.strictEqual(A.chooseMark(empty, L, '=SUM(D9:K9)'), 1);
assert.strictEqual(A.chooseMark(empty, L, '=COUNTIF(D9:K9,"○")'), '○');
assert.strictEqual(A.chooseMark(empty, L, '=COUNTA(D9:K9)'), 'O');
assert.ok(!A.isPresent('X') && !A.isPresent('불참') && !A.isPresent('') && A.isPresent(1) && A.isPresent('O'));

// 불참: 읽기 (불참이라고 적힌 날만 satX), 표시 값, 칸에 쓸 값
const withX = values.map((x) => x.slice()); withX[L.students.find((s) => s.name === '가고이').row][3] = '불참';
const rx = A.readHigh(withX, L, 2026, '2026-12-06');
assert.deepStrictEqual(rx[1].satX, { '2026-12-05': true }); assert.strictEqual(rx[1].sat['2026-12-05'], false);
assert.deepStrictEqual(rx[2].satX, {}, '빈칸은 불참이 아님');
assert.ok(A.isAbsent('불참') && A.isAbsent('X') && !A.isAbsent('') && !A.isAbsent(false) && !A.isAbsent('O'));
assert.strictEqual(A.chooseAbsent(withX, L, 'O', []), '불참', '이미 쓰인 불참 값');
assert.strictEqual(A.chooseAbsent(empty, L, 'O', ['참석', '결석']), '결석', '드롭다운 목록');
assert.strictEqual(A.chooseAbsent(empty, L, '참석', []), '불참');
assert.strictEqual(A.chooseAbsent(empty, L, 1, []), 0);
assert.strictEqual(A.chooseAbsent(empty, L, 'O', []), 'X');
assert.strictEqual(A.chooseMark(empty, L, '', ['불참', '참석']), '참석', '드롭다운의 참석 글자');
assert.strictEqual(A.nextValue('absent', '', 'O', 'X', false), 'X');
assert.strictEqual(A.nextValue('absent', 'O', 'O', 'X', false), 'X', '참석을 불참으로');
assert.strictEqual(A.nextValue('absent', 'O', 'O', 'X', true), null, '나머지 불참은 빈칸만');
assert.strictEqual(A.nextValue('absent', 'X', 'O', 'X', false), null);
assert.strictEqual(A.nextValue('mark', 'X', 'O', 'X'), 'O', '불참을 참석으로');
assert.strictEqual(A.nextValue('mark', 'O', 'O', 'X'), null);
assert.strictEqual(A.nextValue('unmark', 'X', 'O', 'X'), '');
assert.strictEqual(A.nextValue('unmark', '', 'O', 'X'), null);
console.log('attendance.gs: all checks passed');
