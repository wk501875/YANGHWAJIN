/**
 * 고등부 앱 ↔ 중고등부 출석부(구글 시트) 연동.
 *
 * 출석부 파일의 [확장 프로그램 → Apps Script]에 이 파일 내용을 그대로 붙여 넣고
 * 웹 앱으로 배포합니다 (실행: 나, 액세스: 모든 사용자). 자세한 순서는 apps-script/README.md.
 *
 * 앱 서버(Supabase Edge Function `attendance`)만 호출합니다. 요청 본문의 secret이
 * 스크립트 속성 APP_SECRET과 같아야 하고, 시트는 공개하지 않아도 됩니다.
 *
 *  - read : { action: 'read', months: ['2026-11', '2026-12'] }
 *           → 고등 학생별 토요교제/주일 출석 (날짜별 참석 여부)
 *  - mark : { action: 'mark', date: '2026-12-05', kind: 'sat', names: ['홍길동'], classes: { '홍길동': '고등형제 1학년' } }
 *           → 그 날짜 토요교제 칸에 참석 표시. 지우지는 않습니다 (손으로 쓴 칸, 다른 교제록 표시 유지).
 *  - absent: { action: 'absent', date, kind, names, classes, onlyBlank? }
 *           → 그 칸에 불참 표시. onlyBlank면 비어 있는 칸만 (앱의 "나머지 불참" 버튼).
 *  - unmark: { action: 'unmark', date, kind: 'sat'|'sun', names, classes }
 *           → 앱의 출석 체크 화면에서 선생님이 칸을 비울 때 (참석·불참 표시를 지움).
 *
 * 빠르게 하려고 탭 위치와 표 구조를 6시간 기억해요 (CacheService). 쓰기 전에 그 줄의 이름 칸과
 * 날짜 머리칸을 다시 읽어 확인하고, 행·열 수나 이름·날짜가 다르면 예전처럼 탭 전체를 읽어요.
 *
 * 시트 모양 (월마다 탭 하나, A1에 "2026 12월 중고등부 출석현황"):
 *   분반 | 이름 | 구역 | 12.5(토) | 12.6(일) | ... | 소계
 *   분반 칸은 첫 학생 행에만 "고등형제 1학년\n홍길동T"처럼 있고, 중등 → 고등 순서, 중간에 소계/총계 행.
 */

/* ------------------------------------------------------------------ 순수 함수 (테스트 대상) */

var ABSENT = ['x', 'X', '불참', '결석', '0', '-', '×'];

/** 탭 제목(A1)이 "2026 12월 …" 꼴이면 { year, month } */
function parseTitle(a1) {
  var m = String(a1 || '').match(/(\d{4})\s*년?\s*(\d{1,2})\s*월/);
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null;
}

/** 표 구조 찾기: 머리행, 이름/분반/소계 열, 날짜 열, 학생 행 (중등·고등 구분). */
function findLayout(values) {
  var headerRow = -1, nameCol = -1, classCol = 0, subtotalCol = -1;
  for (var r = 0; r < values.length && headerRow < 0; r++) {
    for (var c = 0; c < values[r].length; c++) if (String(values[r][c]).trim() === '이름') { headerRow = r; nameCol = c; break; }
  }
  if (headerRow < 0) throw new Error('출석부에서 "이름" 머리칸을 찾지 못했어요');
  var header = values[headerRow];
  for (var c2 = 0; c2 < header.length; c2++) {
    var h = String(header[c2]).trim();
    if (h === '분반') classCol = c2;
    if (h === '소계' && subtotalCol < 0) subtotalCol = c2;
  }
  var dates = [];
  for (var c3 = 0; c3 < header.length; c3++) {
    var dm = String(header[c3]).trim().match(/^(\d{1,2})\s*\.\s*(\d{1,2})\s*\((토|일)\)$/);
    if (dm) dates.push({ col: c3, month: Number(dm[1]), day: Number(dm[2]), kind: dm[3] === '토' ? 'sat' : 'sun' });
  }
  var students = [], cls = '', section = '';
  for (var r2 = headerRow + 1; r2 < values.length; r2++) {
    var row = values[r2];
    var first = String(row[classCol] || '').trim();
    var name = String(row[nameCol] || '').trim();
    if (first === '총계') break; // 아래는 요약표
    if (first === '소계') continue;
    if (first) {
      cls = first.split('\n')[0].trim();
      section = cls.indexOf('고등') === 0 ? '고등' : cls.indexOf('중등') === 0 ? '중등' : section;
    }
    if (!name || name === '이름') continue;
    students.push({ row: r2, name: name, cls: cls, section: section });
  }
  return { headerRow: headerRow, nameCol: nameCol, classCol: classCol, subtotalCol: subtotalCol, dates: dates, students: students };
}

/** 불참으로 적힌 칸 (빈칸은 아직 안 적은 것) */
function isAbsent(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  return s !== '' && (ABSENT.indexOf(s) >= 0 || /불참|결석/.test(s)); // 체크박스의 빈 칸(FALSE)은 불참이 아니라 안 적은 것
}

/** 날짜 칸 드롭다운(데이터 확인 목록)에서 참석·불참 글자 찾기: { present, absent } (없으면 빈 값) */
function listMarks(list) {
  var out = { present: '', absent: '' };
  (list || []).forEach(function (x) {
    var s = String(x).trim();
    if (!out.absent && isAbsent(s)) out.absent = s;
    else if (!out.present && /참석|출석|^o$|^○$|^v$|^✓$|^✔$/i.test(s)) out.present = s;
  });
  return out;
}

/** 불참 표시 값: 이미 쓰인 불참 값 → 드롭다운 목록 → 참석 표시에 맞춰 (참석→불참, 1→0, 그 밖엔 X). */
function chooseAbsent(values, layout, present, list) {
  for (var i = 0; i < layout.students.length; i++) {
    for (var j = 0; j < layout.dates.length; j++) {
      var v = values[layout.students[i].row][layout.dates[j].col];
      if (isAbsent(v)) return v;
    }
  }
  var lm = listMarks(list);
  if (lm.absent) return lm.absent;
  if (present === true) return false; // 체크박스: 불참은 체크 해제
  if (present === 1 || present === '1') return 0;
  if (/참석/.test(String(present))) return '불참';
  if (/출석/.test(String(present))) return '결석';
  return 'X';
}

function isPresent(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  return s !== '' && ABSENT.indexOf(s) < 0 && s !== 'false' && s !== 'FALSE';
}

/** 참석 표시 값: 이미 쓰인 값 → 드롭다운 목록 → 소계 수식 → 기본 "O". 소계가 SUM이면 1, COUNTIF(…,"○")면 그 글자. */
function chooseMark(values, layout, subtotalFormula, list) {
  for (var i = 0; i < layout.students.length; i++) {
    for (var j = 0; j < layout.dates.length; j++) {
      var v = values[layout.students[i].row][layout.dates[j].col];
      if (isPresent(v)) return v;
    }
  }
  var lm = listMarks(list);
  if (lm.present) return lm.present;
  var f = String(subtotalFormula || '').toUpperCase();
  var ci = String(subtotalFormula || '').match(/COUNTIFS?\s*\([^,]+,\s*"([^"]+)"/i);
  if (ci) return ci[1];
  if (/^=\s*SUM\s*\(/.test(f)) return 1;
  return 'O';
}

function iso(year, month, day) {
  return year + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
}

/** 고등 학생별 출석: [{ name, cls, sat: {date: bool}, sun: {date: bool}, satX: {불참 날짜: true}, sunX }] (오늘 이후 날짜는 빼요)
 *  sat/sun은 참석 여부(빈칸·불참은 false), satX/sunX는 불참이라고 적힌 날만. */
function readHigh(values, layout, year, todayIso) {
  return layout.students.filter(function (s) { return s.section === '고등'; }).map(function (s) {
    var out = { name: s.name, cls: s.cls, sat: {}, sun: {}, satX: {}, sunX: {} };
    layout.dates.forEach(function (d) {
      var key = iso(year, d.month, d.day);
      if (todayIso && key > todayIso) return;
      var v = values[s.row][d.col];
      out[d.kind][key] = isPresent(v);
      if (isAbsent(v)) out[d.kind + 'X'][key] = true;
    });
    return out;
  });
}

/** 표시할 칸 계산. 이름은 고등 안에서만 찾고, 같은 이름이 둘이면 분반으로 고릅니다. */
function planMarks(layout, year, dateIso, kind, names, classes) {
  var parts = dateIso.split('-').map(Number);
  if (parts[0] !== year) throw new Error(dateIso + ' 은(는) 이 탭(' + year + '년)의 날짜가 아니에요');
  var col = -1;
  layout.dates.forEach(function (d) { if (d.month === parts[1] && d.day === parts[2] && d.kind === kind) col = d.col; });
  if (col < 0) throw new Error('출석부에 ' + parts[1] + '.' + parts[2] + '(' + (kind === 'sat' ? '토' : '일') + ') 칸이 없어요');
  var high = layout.students.filter(function (s) { return s.section === '고등'; });
  var cells = [], matched = [], unmatched = [];
  (names || []).forEach(function (n) {
    var name = String(n).trim(); if (!name) return;
    var hits = high.filter(function (s) { return s.name === name; });
    if (hits.length > 1 && classes && classes[name]) hits = hits.filter(function (s) { return s.cls === classes[name]; });
    if (hits.length === 1) { cells.push({ row: hits[0].row, col: col }); matched.push(name); } else unmatched.push(name);
  });
  return { col: col, cells: cells, matched: matched, unmatched: unmatched };
}

/* ------------------------------------------------------------------ 시트 연결 */

var CACHE_SEC = 21600; // 6시간

/** 그 달 탭. 찾은 탭 이름은 기억해 두고, 다음엔 그 탭의 A1만 확인해요 (탭마다 A1을 읽는 게 느려서). */
function tabFor(year, month) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cache = CacheService.getScriptCache(), key = 'tab:' + year + '-' + month;
  var known = cache.get(key);
  if (known) {
    var k = ss.getSheetByName(known);
    var kt = k && (parseTitle(k.getRange(1, 1).getDisplayValue()) || parseTitle(k.getName()));
    if (kt && kt.year === year && kt.month === month) return k;
  }
  var tabs = ss.getSheets();
  for (var i = 0; i < tabs.length; i++) {
    var t = parseTitle(tabs[i].getRange(1, 1).getDisplayValue()) || parseTitle(tabs[i].getName());
    if (t && t.year === year && t.month === month) { cache.put(key, tabs[i].getName(), CACHE_SEC); return tabs[i]; }
  }
  return null;
}

/** 표 구조와 참석 표시 값을 기억해 둬요 (행·열 수가 그대로일 때만 씀). */
function saveLayout(sheet, values, layout, mark, absent) {
  try {
    CacheService.getScriptCache().put('lay:' + sheet.getSheetId(), JSON.stringify({ rows: values.length, cols: values[0] ? values[0].length : 0, layout: layout, mark: mark, absent: absent }), CACHE_SEC);
  } catch (e) { /* 너무 크면 기억 안 함 */ }
}

/**
 * 빠른 길: 한 학생 한 칸만 바꿀 때, 기억해 둔 구조로 칸을 정하고 그 줄의 이름 칸과 날짜 머리칸만 읽어 확인해요.
 * 확인이 어긋나면(행이 늘었거나 이름·날짜가 바뀜) null → 예전처럼 탭 전체를 읽어요.
 */
function fastCell(sheet, body) {
  if (!body.names || body.names.length !== 1) return null;
  var raw = CacheService.getScriptCache().get('lay:' + sheet.getSheetId());
  if (!raw) return null;
  var c = JSON.parse(raw);
  if (c.absent === undefined) return null; // 예전 버전이 기억한 구조
  if (sheet.getLastRow() !== c.rows || sheet.getLastColumn() !== c.cols) return null;
  var d = String(body.date).split('-').map(Number);
  var plan;
  try { plan = planMarks(c.layout, d[0], body.date, body.kind || 'sat', body.names, body.classes); } catch (e) { return null; }
  if (plan.cells.length !== 1) return null;
  var cell = plan.cells[0], L = c.layout;
  var lo = Math.min(L.nameCol, cell.col), hi = Math.max(L.nameCol, cell.col);
  var rowVals = sheet.getRange(cell.row + 1, lo + 1, 1, hi - lo + 1).getValues()[0];
  if (String(rowVals[L.nameCol - lo]).trim() !== plan.matched[0]) return null;
  var head = String(sheet.getRange(L.headerRow + 1, cell.col + 1).getDisplayValue()).trim().match(/^(\d{1,2})\s*\.\s*(\d{1,2})\s*\((토|일)\)$/);
  if (!head || Number(head[1]) !== d[1] || Number(head[2]) !== d[2] || (head[3] === '토' ? 'sat' : 'sun') !== (body.kind || 'sat')) return null;
  return { row: cell.row, col: cell.col, value: rowVals[cell.col - lo], mark: c.mark, absent: c.absent, matched: plan.matched };
}

/** 칸에 쓸 값 (그대로 두면 null). mark: 참석으로, absent: 불참으로 (onlyBlank면 빈칸만), unmark: 비우기. */
function nextValue(action, cur, mark, absent, onlyBlank) {
  var blank = String(cur === null || cur === undefined ? '' : cur).trim() === '';
  if (action === 'unmark') return blank ? null : '';
  if (action === 'absent') return isAbsent(cur) || (onlyBlank && !blank) ? null : absent;
  return isPresent(cur) ? null : mark;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var t0 = Date.now(); // 스크립트 안에서 걸린 시간 (ms)을 응답에 같이 돌려줘요
  try {
    var body = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('APP_SECRET');
    if (!secret || body.secret !== secret) return reply({ ok: false, error: '인증 실패' });
    var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');

    if (body.action === 'read') {
      var months = {};
      (body.months || []).forEach(function (ym) {
        var p = ym.split('-').map(Number); var tab = tabFor(p[0], p[1]);
        if (!tab) return;
        var values = tab.getDataRange().getValues();
        months[ym] = readHigh(values, findLayout(values), p[0], today);
      });
      return reply({ ok: true, months: months, ms: Date.now() - t0 });
    }

    if (body.action === 'mark' || body.action === 'unmark' || body.action === 'absent') {
      var lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        var d = String(body.date).split('-').map(Number);
        var sheet = tabFor(d[0], d[1]);
        if (!sheet) return reply({ ok: false, error: d[1] + '월 출석부 탭이 없어요 (A1에 "' + d[0] + ' ' + d[1] + '월"이 있어야 해요)' });
        var fast = fastCell(sheet, body);
        if (fast) {
          var nv = nextValue(body.action, fast.value, fast.mark, fast.absent, body.onlyBlank);
          if (nv !== null) sheet.getRange(fast.row + 1, fast.col + 1).setValue(nv);
          return reply({ ok: true, tab: sheet.getName(), marked: 1, changed: nv === null ? 0 : 1, added: nv === null ? 0 : 1, removed: nv === null ? 0 : 1, unmatched: [], fast: true, ms: Date.now() - t0 });
        }
        var values = sheet.getDataRange().getValues();
        var layout = findLayout(values);
        var firstHigh = layout.students.filter(function (s) { return s.section === '고등'; })[0];
        var formula = firstHigh && layout.subtotalCol >= 0 ? sheet.getRange(firstHigh.row + 1, layout.subtotalCol + 1).getFormula() : '';
        var list = [];
        if (firstHigh && layout.dates.length) {
          var dv = sheet.getRange(firstHigh.row + 1, layout.dates[0].col + 1).getDataValidation();
          if (dv && dv.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) list = dv.getCriteriaValues()[0] || [];
        }
        var mark = chooseMark(values, layout, formula, list);
        var absent = chooseAbsent(values, layout, mark, list);
        saveLayout(sheet, values, layout, mark, absent);
        var plan = planMarks(layout, d[0], body.date, body.kind || 'sat', body.names, body.classes);
        var changed = 0;
        plan.cells.forEach(function (c) {
          var v = nextValue(body.action, values[c.row][c.col], mark, absent, body.onlyBlank);
          if (v === null) return;
          sheet.getRange(c.row + 1, c.col + 1).setValue(v); changed++;
        });
        return reply({ ok: true, tab: sheet.getName(), marked: plan.matched.length, changed: changed, added: changed, removed: changed, unmatched: plan.unmatched, marks: { present: mark, absent: absent }, ms: Date.now() - t0 });
      } finally { lock.releaseLock(); }
    }
    return reply({ ok: false, error: '알 수 없는 요청' });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

/** 배포 전 스크립트 편집기에서 한 번 실행해 권한을 허용하고 구조를 확인하는 용도. */
function checkLayout() {
  var now = new Date();
  var tab = tabFor(now.getFullYear(), now.getMonth() + 1) || SpreadsheetApp.getActiveSheet();
  var layout = findLayout(tab.getDataRange().getValues());
  Logger.log('탭: ' + tab.getName() + ' / 날짜 칸 ' + layout.dates.length + '개 / 고등 학생 ' + layout.students.filter(function (s) { return s.section === '고등'; }).length + '명');
}

if (typeof module !== 'undefined') module.exports = { parseTitle: parseTitle, findLayout: findLayout, isPresent: isPresent, isAbsent: isAbsent, chooseMark: chooseMark, chooseAbsent: chooseAbsent, listMarks: listMarks, nextValue: nextValue, readHigh: readHigh, planMarks: planMarks };
