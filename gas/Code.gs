/**
 * 週案手帳の同期。自分のスプレッドシートに紐づけて使う。
 *
 * シート
 *   記録       アプリの記録の原本。手で書きかえない
 *   やること   終わっていないタスクの一覧。下の空いた行に書き足すと、次の同期でアプリに入る
 *   カレンダー 「読む」に印をつけたGoogleカレンダーだけを、アプリへ送る
 *
 * カレンダーは読むだけ(許可も読み取り専用)。ウェブアプリはシートをIDで開くので、
 * スプレッドシートの許可は「自分のすべてのスプレッドシート」になる。開くのは保存したIDの1つだけ。
 */
var MAX_BODY = 300000;            // これより大きい通信は中身を見ずに捨てる
var MAX_REPLY = 400000;           // 1回に返す量。残りは次の通信で返す
var TIME_WINDOW = 5 * 60 * 1000;  // 端末とサーバーの時刻差の許容
var CODE_LIFE = 10 * 60 * 1000;   // 登録コードの有効時間
var ID = /^(ch|nt|ns|dy|ev|tk|ug|cl|vc|pl|bs|sb|yr|st)\|[^\n]{1,80}$/;
var DAY = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- 通信の入口 ---------- */

function doGet() {
  return reply_({ ok: false, error: 'auth' });
}

/**
 * 順番: 大きさ → 形式 → 端末の有無 → 署名 → (ここからロック) → 時刻 → 再利用 → 権限 → データ
 * 署名が正しいと分かるまで、スプレッドシートにもカレンダーにも触れない。ログも書かない。
 */
function doPost(e) {
  var body = e && e.postData && e.postData.contents;
  if (!body || body.length > MAX_BODY) return reply_({ ok: false, error: 'bad' });

  var req;
  try { req = JSON.parse(body); } catch (err) { return reply_({ ok: false, error: 'bad' }); }
  if (!req || req.v !== 1 ||
      typeof req.d !== 'string' || !/^[0-9a-f]{16}$/.test(req.d) ||
      typeof req.t !== 'number' || !isFinite(req.t) ||
      (req.a !== 'sync' && req.a !== 'register') ||
      typeof req.p !== 'string' ||
      typeof req.s !== 'string' || req.s.length > 64) {
    return reply_({ ok: false, error: 'bad' });
  }

  var props = PropertiesService.getScriptProperties();
  var dev = readDevice_(props, req.d);
  if (!dev || !verify_(req, dev.k)) return reply_({ ok: false, error: 'auth' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_({ ok: false, error: 'busy' });
  var res, ss;
  try {
    // ロックを取る間に失効・登録された可能性があるので読み直す
    dev = readDevice_(props, req.d);
    if (!dev || !verify_(req, dev.k)) return reply_({ ok: false, error: 'auth' });

    var now = Date.now();
    if (Math.abs(now - req.t) > TIME_WINDOW) return reply_({ ok: false, error: 'time', now: now });
    if (req.t <= dev.lastT) return reply_({ ok: false, error: 'replay' });

    if (req.a === 'register') return register_(props, req, dev, now);
    if (dev.pending) return reply_({ ok: false, error: 'auth' });

    dev.lastT = req.t;
    dev.lastSeen = now;
    writeDevice_(props, req.d, dev);
    try {
      ss = SpreadsheetApp.openById(props.getProperty('sheetId'));
      res = sync_(ss, props, req, dev, now);
    } catch (err) {
      return reply_({ ok: false, error: 'server', detail: String(err && err.message).slice(0, 200) });
    }
  } finally {
    lock.releaseLock();
  }
  // カレンダーは時間がかかるので、ほかの端末を待たせないようにロックの外で読む
  var q = res.ok && JSON.parse(req.p).cal;
  if (q) {
    try { res.cal = calendars_(ss, q); } catch (err) { res.calError = String(err && err.message).slice(0, 200); }
  }
  return reply_(res);
}

/** 登録コードの仮の鍵で署名された通信を受けて、本番の鍵に置き換える */
function register_(props, req, dev, now) {
  if (!dev.pending || now > dev.exp) return reply_({ ok: false, error: 'auth' });
  dev.k = newSecret_();
  dev.pending = false;
  delete dev.exp;
  dev.lastT = req.t;
  dev.lastSeen = now;
  writeDevice_(props, req.d, dev);
  return reply_({ ok: true, key: dev.k, role: dev.role });
}

/* ---------- 同期 ----------
 * 記録1件 = [id, v(中身のJSON。消した印は 'null'), t(変更した時刻), rev(原本に入った順番)]
 * 受け取り { since: 前回までに受け取った rev, ops: [[id, v, t]…], cal: {from, to, skip} または無し }
 */
function sync_(ss, props, req, dev, now) {
  var p;
  try { p = JSON.parse(req.p); } catch (err) { return { ok: false, error: 'bad' }; }
  var ops = p && Array.isArray(p.ops) ? p.ops : [];
  if (ops.length > 3000) return { ok: false, error: 'bad' };
  if (ops.length && dev.role !== 'rw') return { ok: false, error: 'perm', role: dev.role };
  for (var i = 0; i < ops.length; i++) {
    if (!validOp_(ops[i])) return { ok: false, error: 'bad', detail: String(ops[i] && ops[i][0]).slice(0, 90) };
  }

  var db = readRecords_(ss, Number(props.getProperty('rev')) || 0);
  var before = db.rev;

  var mine = {};
  ops.forEach(function (o) {
    // 時計が進んだ端末の記録が、ずっと勝ち続けないように
    if (put_(db, o[0], o[1], Math.min(o[2], now))) mine[o[0]] = db.rev;
  });
  var todo = readTodo_(ss, db, now);
  dropOld_(db);
  if (db.rev !== before || db.dropped) {
    props.setProperty('rev', String(db.rev));
    writeRecords_(db);
  }
  if (todo.dirty || db.todo) writeTodo_(todo.sheet, db);

  // 送ってきた端末がまだ持っていないものを、古い順に返す
  var since = Number(p.since) || 0;
  var news = db.rows.filter(function (r) { return r[3] > since && mine[r[0]] !== r[3]; })
    .sort(function (a, b) { return a[3] - b[3]; });
  var out = [], size = 0, more = false, next = db.rev;
  for (var n = 0; n < news.length; n++) {
    size += news[n][1].length + 60;
    if (size > MAX_REPLY && out.length) { more = true; next = news[n - 1][3]; break; }
    out.push(news[n].slice(0, 3));
  }
  return { ok: true, role: dev.role, rows: out, next: next, more: more };
}

function validOp_(o) {
  if (!Array.isArray(o) || typeof o[0] !== 'string' || !ID.test(o[0]) ||
      typeof o[1] !== 'string' || o[1].length > 45000 ||
      typeof o[2] !== 'number' || !isFinite(o[2])) return false;
  try { JSON.parse(o[1]); } catch (err) { return false; }
  return true;
}

/** 新しければ入れる。入れたら true */
function put_(db, id, v, t) {
  var n = db.index[id], old = n === undefined ? null : db.rows[n];
  if (old && t <= old[2]) return false;
  // 消した年度の境目は戻さない
  if (id === 'st|purge' && old && JSON.parse(v) <= JSON.parse(old[1])) return false;
  var row = [id, v, t, ++db.rev];
  if (old) { db.rows[n] = row; } else { n = db.index[id] = db.rows.length; db.rows.push(row); }
  db.lo = Math.min(db.lo, n);
  db.hi = Math.max(db.hi, n);
  if (/^(tk|ug)/.test(id)) db.todo = true;
  return true;
}

/** アプリで消した年度の記録を、原本からも除く。古い端末が送り直しても戻らない */
function dropOld_(db) {
  var n = db.index['st|purge'], cut = n === undefined ? '' : JSON.parse(db.rows[n][1]);
  if (!cut) return;
  // 境目の時点で使っている時間割とコマ割りの版は残す
  var using = {};
  db.rows.forEach(function (r) {
    var k = r[0].slice(0, 2), f = r[0].slice(3);
    if ((k === 'pl' || k === 'bs') && r[1] !== 'null' && f <= cut && !(using[k] > f)) using[k] = f;
  });
  var keep = db.rows.filter(function (r) {
    var k = r[0].slice(0, 2), d = '';
    if (k === 'yr') return r[0].slice(3) >= cut.slice(0, 4);
    if (k === 'pl' || k === 'bs') return !using[k] || r[0].slice(3) >= using[k];
    if (/^(ch|nt|ns|dy)$/.test(k)) d = r[0].slice(3, 13);
    else if (/^(ev|tk|vc)$/.test(k)) {
      var v = JSON.parse(r[1]);
      d = !v ? '' : k === 'ev' ? v.date : k === 'vc' ? v[2] : v.done ? v.due : '';
    }
    return !d || d >= cut;
  });
  if (keep.length === db.rows.length) return;
  db.dropped = db.rows.length - keep.length;
  db.rows = keep;
}

/* ---------- シート「記録」 ---------- */

function tab_(ss, name, head, note) {
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, head.length).setValues([head]);
  sh.setFrozenRows(1);
  if (note) sh.getRange(1, 1).setNote(note);
  return sh;
}

function readRecords_(ss, rev) {
  var sh = tab_(ss, '記録', ['id', '中身', '変更した時刻', '順番'], 'アプリの記録の原本です。手で書きかえないでください。');
  var last = sh.getLastRow(), rows = [], index = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 4).getValues().forEach(function (v) {
    var r = [String(v[0]), String(v[1]), Number(v[2]), Number(v[3])];
    if (!validOp_(r) || !(r[3] >= 0 && isFinite(r[3])) || r[0] in index) return;
    index[r[0]] = rows.length;
    rows.push(r);
    rev = Math.max(rev, r[3]);
  });
  // 壊れた行を飛ばしたときは、詰めて書き直す
  var bad = rows.length !== Math.max(last - 1, 0);
  return { sheet: sh, rows: rows, index: index, rev: rev, last: last, lo: bad ? 0 : Infinity, hi: bad ? rows.length - 1 : -1, todo: false, dropped: bad ? 1 : 0 };
}

function writeRecords_(db) {
  var lo = db.dropped ? 0 : db.lo, hi = db.dropped ? db.rows.length - 1 : db.hi, extra = db.last - 1 - db.rows.length;
  // 先頭の ' は、入力が数式として実行されるのを防ぐ
  if (hi >= lo) db.sheet.getRange(lo + 2, 1, hi - lo + 1, 4).setValues(db.rows.slice(lo, hi + 1).map(function (r) {
    return ["'" + r[0], "'" + r[1], r[2], r[3]];
  }));
  if (extra > 0) db.sheet.getRange(db.rows.length + 2, 1, extra, 4).clearContent();
}

/* ---------- シート「やること」 ----------
 * F列には、最後に書き出したときの中身を残す。それと違う行だけを、本人が直したものとみなす。
 * そのあいだにアプリでも変わっていたら、アプリのほうを残す。
 */
var TODO_HEAD = ['区分', 'やること', '期限', '完了', 'id(さわらない)', '控え(さわらない)'];

function todoSheet_(ss) {
  var made = !ss.getSheetByName('やること');
  var sh = tab_(ss, 'やること', TODO_HEAD, '下の空いた行に書き足すと、次の同期でアプリに入ります。区分は「学級」「校務分掌」「緊急」。終わったら完了の列に「済」。');
  if (made) {
    sh.hideColumns(5, 2);
    sh.getRange(1, 2, sh.getMaxRows(), 1).setNumberFormat('@'); // 「5/12」のような題名を日付にしない
  }
  return sh;
}

function readTodo_(ss, db, now) {
  var sh = todoSheet_(ss), last = sh.getLastRow(), dirty = false, tz = ss.getSpreadsheetTimeZone(), used = {};
  if (last < 2) return { sheet: sh, dirty: false };
  sh.getRange(2, 1, last - 1, 6).getValues().forEach(function (v, line) {
    var seen = String(v[4]), title = String(v[1]).trim().slice(0, 500);
    if (!title) { if (seen) dirty = true; return; }
    var g = String(v[0]).trim(), mark = String(v[3]).trim(), done = mark !== '' && !/^(false|未.*|×)$/i.test(mark);
    var row = { group: g === '緊急' ? g : /校務|分掌/.test(g) ? '校務分掌' : '学級', title: title, due: day_(v[2], tz), done: done };
    // 行ごと複製されたものは、新しいやることにする
    if (seen in used) { seen = ''; v[5] = ''; }
    if (seen) used[seen] = true;
    if (JSON.stringify(row) === String(v[5])) return;
    dirty = true;
    var id = /^(tk|ug)\|./.test(seen) ? seen : '', n = db.index[id], old = n === undefined ? null : JSON.parse(db.rows[n][1]);
    // 控えのある行で、アプリでも消したり、終えたり、直したりしていたら、アプリのほうを残す
    if (id && v[5] && (!old || JSON.stringify(todoRow_(id, old)) !== String(v[5]))) return;
    var urgent = row.group === '緊急';
    if (id && urgent !== (id.slice(0, 2) === 'ug')) {
      // 緊急とそれ以外は置き場所が違うので、作り直す
      if (old) put_(db, id, 'null', Math.max(now, db.rows[n][2] + 1));
      id = '';
    }
    if (!id) {
      id = (urgent ? 'ug|u' : 'tk|t') + 's' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      // 途中で止まっても、次に同じものを二重に作らないように、先に番号を書いておく
      sh.getRange(line + 2, 5, 1, 2).setValues([["'" + id, '']]);
    }
    n = db.index[id];
    var kind = id.slice(0, 2), key = id.slice(3);
    var val = kind === 'ug' ? (done ? null : { id: key, title: title })
      : { id: key, group: row.group, title: title, due: row.due, done: done };
    put_(db, id, JSON.stringify(val), Math.max(now, n === undefined ? 0 : db.rows[n][2] + 1));
  });
  return { sheet: sh, dirty: dirty };
}

function todoRow_(id, v) {
  return { group: id.slice(0, 2) === 'ug' ? '緊急' : v.group === '校務分掌' ? v.group : '学級', title: String(v.title).trim().slice(0, 500), due: DAY.test(v.due) ? v.due : '', done: !!v.done };
}

function writeTodo_(sh, db) {
  var last = sh.getLastRow(), rows = [];
  db.rows.forEach(function (r) {
    var k = r[0].slice(0, 2);
    if (k !== 'tk' && k !== 'ug') return;
    var v = JSON.parse(r[1]);
    if (!v || v.done) return;
    var o = todoRow_(r[0], v);
    rows.push([o.group, "'" + o.title, o.due && "'" + o.due, '', "'" + r[0], "'" + JSON.stringify(o)]);
  });
  rows.sort(function (a, b) { return (a[2] || "'9") < (b[2] || "'9") ? -1 : (a[2] || "'9") > (b[2] || "'9") ? 1 : 0; });
  if (last > 1) sh.getRange(2, 1, last - 1, 6).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 6).setValues(rows);
}

function day_(v, tz) {
  if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  var m = /^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})/.exec(String(v).trim());
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

/* ---------- カレンダー(読むだけ) ---------- */

/** 端末には、メールアドレスを含まない短い番号だけを渡す */
function calKey_(id) {
  return 'g' + b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, id)).replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
}

function calendars_(ss, q) {
  if (!DAY.test(q.from) || !DAY.test(q.to)) throw new Error('期間の形が違います');
  var from = new Date(q.from + 'T00:00:00+09:00'), to = new Date(new Date(q.to + 'T00:00:00+09:00').getTime() + 864e5);
  if (!(to > from) || to - from > 800 * 864e5) throw new Error('期間が長すぎます');
  var sh = ss.getSheetByName('カレンダー'), list = [], events = [], skip = Array.isArray(q.skip) ? q.skip : [];
  if (!sh || sh.getLastRow() < 2) return { from: q.from, to: q.to, list: list, events: events };
  // 締め切りのカレンダー(名前に「学級」「分掌」、または手帳で締切にしたもの)は、長い期間で読む
  var wide = q.wide && DAY.test(q.wide.from) && DAY.test(q.wide.to) && Array.isArray(q.wide.ids) ? q.wide : null;
  var memo = Array.isArray(q.memo) ? q.memo : [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (v) {
    if (v[0] !== true) return;
    var key = calKey_(String(v[2])), item = { id: key, name: String(v[1]).slice(0, 60) }, got;
    var due = memo.indexOf(key) >= 0 || (/学級|分掌/.test(item.name) && !/行事|学校/.test(item.name));
    var lo = q.from, hi = q.to;
    if (due) {
      var w = wide || yearRange_();
      if (w.from < lo) lo = w.from;
      if (w.to > hi) hi = w.to;
      item.from = lo;
      item.to = hi;
    }
    try {
      var c = CalendarApp.getCalendarById(String(v[2]));
      if (!c) return; // 共有が解除された
      item.own = c.isOwnedByMe();
      if (skip.indexOf(key) >= 0) item.skip = true;
      else got = due ? c.getEvents(new Date(lo + 'T00:00:00+09:00'), new Date(new Date(hi + 'T00:00:00+09:00').getTime() + 864e5)) : c.getEvents(from, to);
    } catch (err) {
      item.error = true; // 1つ読めなくても、ほかは届ける
    }
    list.push(item);
    (got || []).forEach(function (e) {
      var all = e.isAllDayEvent();
      var a = all ? e.getAllDayStartDate() : e.getStartTime();
      // 終日の予定はカレンダーの時間帯の0時で返るので、日数で数える
      var z = all ? new Date(a.getTime() + (Math.max(1, Math.round((e.getAllDayEndDate() - a) / 864e5)) - 1) * 864e5) : new Date(e.getEndTime().getTime() - 1);
      var last = Utilities.formatDate(z < a ? a : z, 'Asia/Tokyo', 'yyyy-MM-dd');
      var time = all ? '' : Utilities.formatDate(a, 'Asia/Tokyo', 'HH:mm'), title = String(e.getTitle() || '(件名なし)').slice(0, 200);
      // 締め切りは1件だけ。何日も続く予定は、最後の日を締め切りにする
      if (due) {
        if (last >= lo && last <= hi) {
          var uid = 'u' + calKey_(e.getId() + (e.isRecurringEvent() ? '|' + last : '')).slice(1);
          // 備考を送るのは締め切りのカレンダーだけ
          events.push([key, last, time, title, uid, plain_(e.getDescription())]);
        }
        return;
      }
      // 何日も続く予定は、1日ずつにする
      for (var i = 0; i < 400; i++) {
        var d = Utilities.formatDate(new Date(a.getTime() + i * 864e5), 'Asia/Tokyo', 'yyyy-MM-dd');
        if (d > last) break;
        if (d >= q.from && d <= q.to) events.push([key, d, i ? '' : time, i && time ? title + '(つづき)' : title]);
      }
    });
  });
  return { from: q.from, to: q.to, list: list, events: events };
}

/** 今年度の4月1日から、年度末か31日後の遅いほうまで */
function yearRange_() {
  var today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  var y = Number(today.slice(0, 4)) - (today.slice(5) < '04' ? 1 : 0);
  var end = (y + 1) + '-03-31';
  var next = Utilities.formatDate(new Date(Date.now() + 31 * 864e5), 'Asia/Tokyo', 'yyyy-MM-dd');
  return { from: y + '-04-01', to: end > next ? end : next };
}

/** カレンダーの説明欄は、HTMLのことがある。改行を残して文字だけにする */
function plain_(s) {
  return String(s || '')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '・')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000);
}

/* ---------- 部品 ---------- */

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function readDevice_(props, id) {
  var s = props.getProperty('dev_' + id);
  return s ? JSON.parse(s) : null;
}

function writeDevice_(props, id, dev) {
  props.setProperty('dev_' + id, JSON.stringify(dev));
}

function b64_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function unb64_(s) {
  while (s.length % 4) s += '=';
  return Utilities.base64DecodeWebSafe(s);
}

function verify_(req, key) {
  var msg = ['v1', req.d, req.t, req.a, req.p].join('\n');
  var expect = b64_(Utilities.computeHmacSha256Signature(Utilities.newBlob(msg).getBytes(), unb64_(key)));
  if (expect.length !== req.s.length) return false;
  var diff = 0;
  for (var i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ req.s.charCodeAt(i);
  return diff === 0;
}

function newSecret_() {
  var seed = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  return b64_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed));
}

/* ---------- スプレッドシートのメニュー(持ち主だけが使う) ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('週案手帳')
    .addItem('1. ウェブアプリのURLを登録', 'menuSetUrl')
    .addItem('2. カレンダーの一覧を作る・新しくする', 'menuCalendars')
    .addItem('3. 端末を追加(読み書き)', 'menuAddReadWrite')
    .addItem('3. 端末を追加(閲覧のみ)', 'menuAddReadOnly')
    .addSeparator()
    .addItem('端末の一覧', 'menuList')
    .addItem('権限を切り替える', 'menuToggleRole')
    .addItem('端末を失効させる', 'menuRevoke')
    .addToUi();
}

function menuSetUrl() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('デプロイで表示された /exec で終わるURLを貼り付けてください', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var url = r.getResponseText().trim();
  if (!/^https:\/\/script\.google\.com\/.*\/exec$/.test(url)) return ui.alert('URLの形が違います。/exec で終わるURLを貼ってください');
  var props = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.getActiveSpreadsheet();
  // コピーして使う人も、ここで自分のシートのIDが保存される
  props.setProperty('sheetId', ss.getId());
  props.setProperty('url', url);
  readRecords_(ss, 0);
  todoSheet_(ss);
  ui.alert('登録しました。次は「2. カレンダーの一覧を作る・新しくする」です');
}

/** 見られるカレンダーを並べる。前につけた印は残す。印は本人がつける */
function menuCalendars() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = tab_(ss, 'カレンダー', ['読む', '名前', 'id(さわらない)'], '「読む」に印をつけたカレンダーだけが、アプリに届きます。');
  var last = sh.getLastRow(), on = {};
  if (last > 1) {
    sh.getRange(2, 1, last - 1, 3).getValues().forEach(function (v) { if (v[0] === true) on[v[2]] = true; });
    sh.getRange(2, 1, last - 1, 3).clearContent().clearDataValidations();
  }
  var list = CalendarApp.getAllCalendars().map(function (c) { return [!!on[c.getId()], "'" + c.getName(), "'" + c.getId()]; });
  if (list.length) {
    sh.getRange(2, 1, list.length, 3).setValues(list);
    sh.getRange(2, 1, list.length, 1).insertCheckboxes();
  }
  ss.setActiveSheet(sh);
  SpreadsheetApp.getUi().alert('アプリに出すカレンダーの「読む」に印をつけてください');
}

function menuAddReadWrite() { addDevice_('rw'); }
function menuAddReadOnly() { addDevice_('r'); }

function addDevice_(role) {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('url');
  if (!url) return ui.alert('先に「1. ウェブアプリのURLを登録」をしてください');
  var r = ui.prompt('端末の名前(例: iPad)', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;

  var issued = issueCode_(props, url, r.getResponseText().trim().slice(0, 30) || '端末', role);
  var html = HtmlService.createHtmlOutput(
    '<p>10分以内に、端末のアプリの「同期」へ貼り付けてください。一度使うと無効になります。</p>' +
    '<textarea style="width:100%;height:140px" readonly onclick="this.select()">' + issued.code + '</textarea>'
  ).setWidth(480).setHeight(260);
  ui.showModalDialog(html, '登録コード');
}

/** 仮の鍵を持つ未登録の端末を作り、登録コードを返す。期限の切れた未登録の端末は片づける */
function issueCode_(props, url, name, role) {
  listDevices_().forEach(function (d) { if (d.pending && Date.now() > d.exp) props.deleteProperty('dev_' + d.id); });
  var id = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var temp = newSecret_();
  writeDevice_(props, id, { k: temp, name: name, role: role, pending: true, exp: Date.now() + CODE_LIFE, lastT: 0 });
  var payload = JSON.stringify({ u: url, d: id, k: temp });
  return { id: id, code: 'SB1.' + b64_(Utilities.newBlob(payload).getBytes()) };
}

function listDevices_() {
  var all = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all).filter(function (k) { return k.indexOf('dev_') === 0; }).sort().map(function (k) {
    var d = JSON.parse(all[k]);
    return { id: k.slice(4), name: d.name, role: d.role, pending: d.pending, exp: d.exp, lastSeen: d.lastSeen };
  });
}

function describe_(list) {
  if (!list.length) return '登録された端末はありません';
  return list.map(function (d, i) {
    var seen = d.lastSeen ? Utilities.formatDate(new Date(d.lastSeen), 'Asia/Tokyo', 'M/d HH:mm') : 'なし';
    return (i + 1) + '. ' + d.name + ' / ' + (d.role === 'rw' ? '読み書き' : '閲覧のみ') +
      (d.pending ? ' / 登録待ち' : '') + ' / 最後の通信: ' + seen;
  }).join('\n');
}

function menuList() {
  SpreadsheetApp.getUi().alert(describe_(listDevices_()));
}

function pickDevice_(title) {
  var ui = SpreadsheetApp.getUi();
  var list = listDevices_();
  if (!list.length) { ui.alert(describe_(list)); return null; }
  var r = ui.prompt(title, describe_(list) + '\n\n番号を入力してください', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var d = list[Number(r.getResponseText()) - 1];
  if (!d) ui.alert('番号が違います');
  return d || null;
}

function changeDevice_(title, fn) {
  var d = pickDevice_(title);
  if (!d) return;
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { fn(props, d.id); } finally { lock.releaseLock(); }
  menuList();
}

function menuToggleRole() {
  changeDevice_('権限を切り替える端末', function (props, id) {
    var dev = readDevice_(props, id);
    if (!dev) return;
    dev.role = dev.role === 'rw' ? 'r' : 'rw';
    writeDevice_(props, id, dev);
  });
}

function menuRevoke() {
  changeDevice_('失効させる端末', function (props, id) { props.deleteProperty('dev_' + id); });
}
