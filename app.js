(function () {
  'use strict';
  var CFG = window.ZIMURGO_CONFIG || {};
  var E = window.Engine, IMP = window.Importer;
  var TABLES = ['settings', 'accounts', 'invoices', 'fixed_costs', 'scheduled_payments', 'income_overrides', 'withdrawals', 'import_registry', 'members'];
  var CATS = ['Alimentari', 'Bevande', 'Utenze', 'Manutenzione', 'Personale', 'Altro'];
  var DEF = { nome: 'Zimurgo', buffer: 700, orizzonte: 60, incasso: 300, chiusura: 'Martedì', socio1: 'Socio 1', socio2: 'Socio 2', obiettivo: 1500 };
  var S = { sb: null, user: null, ok: false, page: 'home', d: {}, res: null, sim: 0, cfRange: 90, f: { q: '', st: 'da_pagare' }, rf: { all: false }, online: true, deferred: false };
  var root = document.getElementById('root');

  /* ---------- utilità ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });
  var nf0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  function eur(n) { return nf.format(Number(n) || 0); }
  function eur0(n) { return nf0.format(Number(n) || 0); }
  function fd(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function fds(d) { return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function tiso() { return E.iso(today()); }
  function toast(m) { var t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); }
  function sett() { var s = Object.assign({}, DEF, (S.d.settings && S.d.settings[0] && S.d.settings[0].data) || {}); return s; }
  function pill(t, k) { return '<span class="pill ' + (k || '') + '">' + esc(t) + '</span>'; }
  function byKey(a, f) { return a.slice().sort(function (x, y) { return String(x[f] || '') < String(y[f] || '') ? -1 : (String(x[f] || '') > String(y[f] || '') ? 1 : 0); }); }
  function uid() { return S.user ? S.user.email : ''; }

  /* ---------- dati ---------- */
  function recompute() {
    var ov = {}; (S.d.income_overrides || []).forEach(function (o) { ov[o.day] = o.amount; });
    S.res = E.compute({ today: today(), settings: sett(), accounts: S.d.accounts || [], invoices: S.d.invoices || [], fixedCosts: S.d.fixed_costs || [],
      scheduled: S.d.scheduled_payments || [], withdrawals: S.d.withdrawals || [], overrides: ov, simulatedWithdrawal: S.sim });
  }
  function loadTable(t) {
    return S.sb.from(t).select('*').range(0, 4999).then(function (r) {
      if (r.error) throw r.error; S.d[t] = r.data || []; return r.data;
    });
  }
  function loadAll() { return Promise.all(TABLES.map(loadTable)); }
  var pending = {}, timer = null;
  function refresh(t) {
    pending[t] = 1; clearTimeout(timer);
    timer = setTimeout(function () {
      var ts = Object.keys(pending); pending = {};
      Promise.all(ts.map(loadTable)).then(function () { recompute(); softRender(); }).catch(function (e) { console.error(e); });
    }, 150);
  }
  function softRender() {
    var a = document.activeElement;
    if (document.getElementById('modal') || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && root.contains(a) && a.id !== 'q')) { S.deferred = true; return; }
    S.deferred = false; render();
  }
  document.addEventListener('focusout', function () { if (S.deferred) setTimeout(function () { if (!document.getElementById('modal')) softRender(); }, 120); });
  function subscribe() {
    S.sb.channel('zimurgo').on('postgres_changes', { event: '*', schema: 'public' }, function (p) { refresh(p.table); })
      .subscribe(function (st) { S.online = st === 'SUBSCRIBED'; var d = document.getElementById('sync'); if (d) d.className = 'sync' + (S.online ? '' : ' off'); });
  }
  function db(t) { return S.sb.from(t); }
  function ok(r, msg) { if (r.error) { toast('Errore: ' + r.error.message); throw r.error; } if (msg) toast(msg); return r; }
  function save(t, id, patch, localKey) {
    var arr = S.d[t] || [], row = arr.filter(function (x) { return x[localKey || 'id'] === id; })[0];
    if (row) Object.assign(row, patch); recompute(); render();
    return db(t).update(patch).eq(localKey || 'id', id).then(function (r) { ok(r); refresh(t); });
  }
  function insert(t, rows) { return db(t).insert(rows).then(function (r) { ok(r); return loadTable(t).then(function () { recompute(); render(); }); }); }
  function remove(t, id, key) { return db(t).delete().eq(key || 'id', id).then(function (r) { ok(r, 'Eliminato'); return loadTable(t).then(function () { recompute(); render(); }); }); }
  function saveSettings(patch) {
    var data = Object.assign({}, sett(), patch);
    return db('settings').upsert({ id: 1, data: data }).then(function (r) { ok(r, 'Impostazioni salvate'); return loadTable('settings').then(function () { recompute(); render(); }); });
  }

  /* ---------- modali ---------- */
  function closeModal() { var m = document.getElementById('modal'); if (m) m.remove(); if (S.deferred) softRender(); }
  function openSheet(html, wide) {
    closeModal(); var m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
    m.innerHTML = '<div class="sheet' + (wide ? ' wide' : '') + '" role="dialog">' + html + '</div>';
    m.addEventListener('mousedown', function (e) { if (e.target === m) closeModal(); });
    document.body.appendChild(m); var f = m.querySelector('input,select,textarea'); if (f && !wide) f.focus(); return m;
  }
  // form generico: fields [{n,l,t,v,o,full,req,step}]
  function openForm(title, fields, onSave, onDelete) {
    var h = '<h2>' + esc(title) + '</h2><form class="form" id="mf">' + fields.map(function (f) {
      var c = f.full ? ' full' : '', v = f.v == null ? '' : f.v, inp;
      if (f.t === 'select') inp = '<select name="' + f.n + '">' + f.o.map(function (o) { var ov = typeof o === 'object' ? o.v : o, ol = typeof o === 'object' ? o.l : o; return '<option value="' + esc(ov) + '"' + (String(ov) === String(v) ? ' selected' : '') + '>' + esc(ol) + '</option>'; }).join('') + '</select>';
      else if (f.t === 'textarea') inp = '<textarea name="' + f.n + '" rows="2">' + esc(v) + '</textarea>';
      else if (f.t === 'check') inp = '<input type="checkbox" name="' + f.n + '"' + (v ? ' checked' : '') + ' style="width:20px;height:20px">';
      else inp = '<input name="' + f.n + '" type="' + (f.t || 'text') + '" value="' + esc(v) + '"' + (f.req ? ' required' : '') + (f.t === 'number' ? ' step="' + (f.step || '0.01') + '"' : '') + '>';
      return '<label class="' + c + '">' + esc(f.l) + inp + '</label>';
    }).join('') + '<div class="full bar">' + (onDelete ? '<button type="button" class="btn danger l" id="mdel">Elimina</button>' : '') + '<button type="button" class="btn" id="mcancel">Annulla</button><button class="btn pri">Salva</button></div></form>';
    var m = openSheet(h);
    m.querySelector('#mcancel').onclick = closeModal;
    if (onDelete) m.querySelector('#mdel').onclick = function () { if (confirm('Eliminare definitivamente?')) { closeModal(); onDelete(); } };
    m.querySelector('#mf').onsubmit = function (e) {
      e.preventDefault(); var o = {}; fields.forEach(function (f) {
        var el = e.target.elements[f.n]; var v = f.t === 'check' ? el.checked : el.value;
        if (f.t === 'number') v = v === '' ? null : Number(v); else if (v === '' && f.t !== 'check') v = null; o[f.n] = v;
      }); closeModal(); onSave(o);
    };
  }

  /* ---------- grafico ---------- */
  function lineChart(rows, buffer) {
    var W = 860, H = 250, L = 56, R = 12, T = 12, B = 26, vals = rows.map(function (r) { return r.end; });
    var mn = Math.min.apply(null, vals.concat([0, buffer])), mx = Math.max.apply(null, vals.concat([buffer])); var pad = (mx - mn) * 0.08 || 100; mn -= pad; mx += pad;
    var x = function (i) { return L + (W - L - R) * i / Math.max(1, rows.length - 1); }, y = function (v) { return T + (H - T - B) * (1 - (v - mn) / (mx - mn)); };
    var path = rows.map(function (r, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(r.end).toFixed(1); }).join(' ');
    var area = path + ' L' + x(rows.length - 1).toFixed(1) + ' ' + y(Math.max(mn, 0) > 0 ? mn : 0).toFixed(1) + ' L' + x(0).toFixed(1) + ' ' + y(Math.max(mn, 0) > 0 ? mn : 0).toFixed(1) + ' Z';
    var ticks = 5, g = '';
    for (var k = 0; k <= ticks; k++) { var v = mn + (mx - mn) * k / ticks; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v).toLocaleString('it-IT') + '</text>'; }
    for (var i = 0; i < rows.length; i += Math.ceil(rows.length / 8)) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + fds(rows[i].date) + '</text>';
    var neg = rows.filter(function (r) { return r.end < 0; }).map(function (r) { return '<circle cx="' + x(r.i) + '" cy="' + y(r.end) + '" r="3" fill="var(--bad)"/>'; }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Saldo previsto">' + g +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="var(--bad)" stroke-width="1"/>' +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(buffer) + '" y2="' + y(buffer) + '" stroke="var(--warn)" stroke-dasharray="5 4"/>' +
      '<path d="' + area + '" fill="var(--accent)" opacity=".10"/><path d="' + path + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>' + neg + '</svg>';
  }
  var ICON = { home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', flow: 'M3 17l6-6 4 4 8-9M15 6h6v6', cal: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4', doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7', rep: 'M4 12a8 8 0 0 1 14-5l2-2v6h-6l2.5-2.5A5 5 0 1 0 17 14M4 12', fix: 'M3 10l9-6 9 6M5 10v9h14v-9M9 19v-5h6v5', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', cart: 'M3 4h3l2 12h10l2-8H7M10 20h.01M17 20h.01', bank: 'M3 9l9-5 9 5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-4-2 1-2-1-1-2h-4l-1 2-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1 1 2h4l1-2 2-1 2 1 2-4-2-1z' };
  function ico(k) { return '<svg viewBox="0 0 24 24"><path d="' + ICON[k] + '"/></svg>'; }
  var PAGES = [['home', 'Panoramica', 'home'], ['flow', 'Cashflow', 'flow'], ['cal', 'Scadenzario', 'cal'], ['fatt', 'Fatture', 'doc'], ['ric', 'Pagamenti ricorrenti', 'rep'], ['fissi', 'Costi fissi', 'fix'], ['soci', 'Prelievi soci', 'user'], ['acq', 'Budget acquisti', 'cart'], ['banca', 'Banca e cassa', 'bank'], ['imp', 'Impostazioni', 'gear']];

  /* ---------- pagine ---------- */
  function head(t, sub, actions) { return '<div class="head"><div><h1>' + esc(t) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><div class="actions">' + (actions || '') + '</div></div>'; }
  function kpi(l, v, s, k) { return '<div class="card kpi ' + (k || '') + '"><div class="l">' + esc(l) + '</div><div class="v num">' + v + '</div><div class="s">' + (s || '') + '</div></div>'; }
  function nextItems(maxDays, max) {
    var out = []; S.res.rows.slice(0, maxDays).forEach(function (r) { (S.res.items[r.iso] || []).forEach(function (it) { out.push(Object.assign({ date: r.date, iso: r.iso }, it)); }); });
    return max ? out.slice(0, max) : out;
  }
  var KIND = { fattura: ['Fattura', 'acc'], ricorrente: ['Ricorrente', 'warn'], fisso: ['Costo fisso', ''] };

  function pHome() {
    var r = S.res, s = sett(), m = r.minima.custom, m90 = r.minima.d90, neg = r.rows.filter(function (x) { return x.end < 0; })[0], b;
    if (neg) b = '<div class="banner bad">Dal ' + fd(E.iso(neg.date)) + ' il saldo previsto va sotto zero. Minimo: ' + eur(m90.value) + ' il ' + fd(E.iso(m90.date)) + '.</div>';
    else if (m90.value < r.buffer) b = '<div class="banner warn">Il saldo scende sotto il buffer di sicurezza (' + eur0(r.buffer) + ') il ' + fd(E.iso(m90.date)) + ': minimo ' + eur(m90.value) + '.</div>';
    else b = '<div class="banner good">Nessun problema di liquidità nei prossimi 90 giorni (minimo ' + eur0(m90.value) + ' il ' + fd(E.iso(m90.date)) + ').</div>';
    var is = r.invSummary, ss = r.schSummary;
    var k = '<div class="grid kpis">' + kpi('Liquidità attuale', eur(r.liquidity), 'Banca + cassa', '') +
      kpi('Prelevabile oggi', eur(m.withdrawable), 'orizzonte ' + Math.round(s.orizzonte) + ' giorni, buffer ' + eur0(r.buffer), m.withdrawable > 0 ? 'good' : 'warn') +
      kpi('Saldo minimo (90 giorni)', eur(m90.value), 'il ' + fd(E.iso(m90.date)), m90.value < 0 ? 'bad' : (m90.value < r.buffer ? 'warn' : '')) +
      kpi('Fatture da pagare', eur(is.totalDue), is.overdueCount ? '<b style="color:var(--bad)">' + eur(is.overdue) + ' scadute (' + is.overdueCount + ')</b>' : 'nessuna scaduta', '') +
      kpi('Ricorrenti da pagare', eur(ss.total), ss.overdue ? '<b style="color:var(--bad)">' + eur(ss.overdue) + ' scadute</b>' : 'prossimi 30 gg: ' + eur0(ss.in30), '') +
      kpi('Budget acquisti oggi', eur(r.budgetToday), 'al netto di impegni e buffer', '') + '</div>';
    var up = nextItems(30, 9).map(function (it) {
      return '<div class="it"><div class="t">' + esc(it.label) + '<div class="m">' + (it.late ? 'scaduta il ' + fd(it.origDue) + ' · ' : '') + fds(it.date) + ' · ' + KIND[it.kind][0] + '</div></div><div class="num" style="font-weight:600">' + eur(it.amount) + '</div></div>';
    }).join('') || '<div class="empty">Nessuna uscita nei prossimi 30 giorni.</div>';
    var todo = [];
    if (is.noDueCount) todo.push('<div class="it"><div class="t">' + is.noDueCount + ' fatture da pagare senza scadenza<div class="m">Non entrano nel cashflow finché non inserisci la scadenza</div></div><button class="btn sm" data-a="go" data-p="fatt" data-st="senza">Apri</button></div>');
    if (is.overdueCount) todo.push('<div class="it"><div class="t">' + is.overdueCount + ' fatture scadute non pagate<div class="m">Contate nel cashflow di oggi</div></div><button class="btn sm" data-a="go" data-p="fatt" data-st="scadute">Apri</button></div>');
    if (ss.overdue) todo.push('<div class="it"><div class="t">Pagamenti ricorrenti scaduti<div class="m">Segna "Pagato" se li hai già saldati</div></div><button class="btn sm" data-a="go" data-p="ric">Apri</button></div>');
    return head('Panoramica', 'Situazione al ' + fd(tiso()) + ' · ' + esc(s.nome)) + b + k +
      '<div class="grid cols"><div class="card"><h2>Saldo previsto, 90 giorni' + '<span class="pill warn">linea tratteggiata = buffer</span></h2>' + lineChart(r.rows, r.buffer) + '</div>' +
      '<div class="grid"><div class="card"><h2>Prossime uscite</h2><div class="list">' + up + '</div></div>' +
      '<div class="card"><h2>Da sistemare</h2><div class="list">' + (todo.join('') || '<div class="empty">Tutto in ordine.</div>') + '</div></div></div></div>';
  }

  function pFlow() {
    var r = S.res, rows = r.rows.slice(0, S.cfRange);
    var tabs = [30, 60, 90].map(function (n) { return '<button class="' + (S.cfRange === n ? 'on' : '') + '" data-a="range" data-n="' + n + '">' + n + ' giorni</button>'; }).join('');
    var t = '<div class="tw"><table><thead><tr><th>Data</th><th>Giorno</th><th class="r">Saldo iniziale</th><th class="r">Incassi previsti</th><th class="r">Costi fissi e ricorrenti</th><th class="r">Fatture</th><th class="r">Saldo finale</th><th>Stato</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var k = x.state === 'Negativo' ? 'bad' : (x.state === 'Sotto buffer' ? 'warn' : 'good');
        return '<tr class="' + (x.i === 0 ? 'today' : '') + '"><td><a href="#" data-a="day" data-d="' + x.iso + '">' + fd(x.iso) + '</a></td><td>' + x.weekday + '</td><td class="r num">' + eur(x.start) + '</td>' +
          '<td class="r num"><a href="#" data-a="ovr" data-d="' + x.iso + '" title="Clic per modificare">' + eur(x.income) + '</a>' + (x.manualIncome ? ' ' + pill('manuale', 'acc') : '') + '</td>' +
          '<td class="r num">' + (x.costs ? eur(x.costs) : '–') + '</td><td class="r num">' + (x.invoices ? eur(x.invoices) : '–') + '</td><td class="r num"><b>' + eur(x.end) + '</b></td><td>' + pill(x.state, k) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return head('Cashflow previsionale', 'Saldo giorno per giorno. Clicca su un incasso per modificarlo, o su una data per vedere i dettagli.') + '<div class="card" style="margin-bottom:16px">' + lineChart(rows, r.buffer) + '</div><div class="tabs">' + tabs + '</div>' + t;
  }

  function pCal() {
    var groups = [['Scadute e di oggi', 0, 0], ['Prossimi 7 giorni', 1, 7], ['8–14 giorni', 8, 14], ['15–30 giorni', 15, 30], ['31–60 giorni', 31, 60], ['61–90 giorni', 61, 89]];
    var html = '';
    groups.forEach(function (g) {
      var items = []; for (var i = g[1]; i <= g[2]; i++) (S.res.items[S.res.rows[i].iso] || []).forEach(function (it) { items.push(Object.assign({ date: S.res.rows[i].date }, it)); });
      var tot = items.reduce(function (s, x) { return s + x.amount; }, 0);
      html += '<div class="card" style="margin-bottom:14px"><h2>' + g[0] + '<span class="num muted">' + eur(tot) + '</span></h2>' + (items.length ? '<div class="list">' + items.map(function (it) {
        var act = it.kind === 'fattura' ? '<button class="btn sm" data-a="paid" data-t="invoices" data-id="' + it.id + '">Segna pagata</button>' : (it.kind === 'ricorrente' ? '<button class="btn sm" data-a="paid" data-t="scheduled_payments" data-id="' + it.id + '">Segna pagato</button>' : '');
        return '<div class="it" style="align-items:center"><div class="t"><span class="num muted">' + (it.late ? fd(it.origDue) : fds(it.date)) + '</span> &nbsp;' + pill(KIND[it.kind][0], KIND[it.kind][1]) + (it.late ? ' ' + pill('scaduta', 'bad') : '') + ' &nbsp;' + esc(it.label) + '</div><div class="actions"><b class="num">' + eur(it.amount) + '</b>' + act + '</div></div>';
      }).join('') + '</div>' : '<div class="muted">Niente in scadenza.</div>') + '</div>';
    });
    return head('Scadenzario', 'Tutte le uscite previste nei prossimi 90 giorni: fatture, pagamenti ricorrenti e costi fissi. Le scadute vengono riportate su oggi.') + html;
  }

  function invFiltered() {
    var t = tiso(), q = S.f.q.toLowerCase(), st = S.f.st;
    return byKey(S.d.invoices || [], 'inv_date').filter(function (f) {
      if (q && (f.supplier + ' ' + f.number + ' ' + (f.notes || '') + ' ' + (f.category || '')).toLowerCase().indexOf(q) < 0) return false;
      if (st === 'da_pagare') return f.status === 'da_pagare';
      if (st === 'pagata') return f.status === 'pagata';
      if (st === 'scadute') return f.status === 'da_pagare' && f.due && f.due < t;
      if (st === 'senza') return f.status === 'da_pagare' && !f.due;
      return true;
    });
  }
  function pFatt() {
    var t = tiso(), list = invFiltered(), tot = list.reduce(function (s, f) { return s + Number(f.amount); }, 0);
    var opt = function (v, l) { return '<option value="' + v + '"' + (S.f.st === v ? ' selected' : '') + '>' + l + '</option>'; };
    var tools = '<div class="tools"><input id="q" placeholder="Cerca fornitore, numero, note…" value="' + esc(S.f.q) + '" data-c="fq" style="min-width:240px"><select data-c="fst">' + opt('da_pagare', 'Da pagare') + opt('scadute', 'Scadute') + opt('senza', 'Senza scadenza') + opt('pagata', 'Pagate') + opt('tutte', 'Tutte') + '</select><span class="muted">' + list.length + ' fatture · totale <b class="num">' + eur(tot) + '</b></span></div>';
    var body = list.map(function (f) {
      var late = f.status === 'da_pagare' && f.due && f.due < t;
      var cat = '<select data-c="inv" data-f="category" data-id="' + f.id + '"><option value=""></option>' + CATS.map(function (c) { return '<option' + (f.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>';
      return '<tr class="' + (late ? 'late' : (f.status === 'pagata' ? 'dim' : '')) + '"><td class="num">' + fd(f.inv_date) + '</td><td class="nm">' + esc(f.supplier) + '</td><td>' + esc(f.number) + '</td><td>' + (f.doc_type === 'Nota di credito' ? pill('Nota credito', 'acc') : '') + '</td>' +
        '<td class="r num">' + eur(f.amount) + '</td><td><select data-c="inv" data-f="status" data-id="' + f.id + '"><option value="da_pagare"' + (f.status === 'da_pagare' ? ' selected' : '') + '>Da pagare</option><option value="pagata"' + (f.status === 'pagata' ? ' selected' : '') + '>Pagata</option></select></td>' +
        '<td><input type="date" data-c="inv" data-f="due" data-id="' + f.id + '" value="' + (f.due || '') + '" class="' + (f.status === 'da_pagare' && !f.due ? 'miss' : '') + '"></td><td>' + cat + '</td><td style="max-width:220px;overflow:hidden;text-overflow:ellipsis" title="' + esc(f.notes) + '">' + esc(f.notes) + '</td><td><button class="btn sm" data-a="editInv" data-id="' + f.id + '">Modifica</button></td></tr>';
    }).join('') || '<tr><td colspan="10" class="empty">Nessuna fattura con questi filtri.</td></tr>';
    return head('Fatture passive', 'Le fatture da pagare con scadenza entrano nel cashflow. Quelle senza scadenza sono evidenziate in giallo.',
      '<button class="btn" data-a="import">Importa da Sistemi</button><button class="btn pri" data-a="newInv">+ Nuova fattura</button>') + tools +
      '<div class="tw"><table><thead><tr><th>Data</th><th>Fornitore</th><th>N.</th><th></th><th class="r">Importo</th><th>Stato</th><th>Scadenza</th><th>Categoria</th><th>Note</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  function invFields(f) {
    f = f || {};
    return [{ n: 'supplier', l: 'Fornitore', v: f.supplier, req: 1, full: 1 }, { n: 'inv_date', l: 'Data fattura', t: 'date', v: f.inv_date, req: 1 }, { n: 'number', l: 'N. fattura', v: f.number },
      { n: 'doc_type', l: 'Tipo documento', t: 'select', o: ['Fattura', 'Nota di credito'], v: f.doc_type || 'Fattura' }, { n: 'amount', l: 'Importo totale (€)', t: 'number', v: f.amount, req: 1 },
      { n: 'status', l: 'Stato', t: 'select', o: [{ v: 'da_pagare', l: 'Da pagare' }, { v: 'pagata', l: 'Pagata' }], v: f.status || 'da_pagare' }, { n: 'due', l: 'Scadenza', t: 'date', v: f.due },
      { n: 'category', l: 'Categoria', t: 'select', o: [''].concat(CATS), v: f.category || '' }, { n: 'notes', l: 'Note', t: 'textarea', v: f.notes, full: 1 }];
  }
  function fixCredit(o) { if (o.doc_type === 'Nota di credito' && o.amount > 0) o.amount = -o.amount; if (!o.category) o.category = null; return o; }

  /* ---------- import da Sistemi ---------- */
  function loadXLSX(cb) {
    if (window.XLSX) return cb();
    var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = cb; s.onerror = function () { toast('Impossibile caricare il lettore Excel (serve internet)'); }; document.head.appendChild(s);
  }
  function openImporter() {
    var m = openSheet('<h2>Importa fatture da Sistemi</h2><p class="muted">Scegli il file Excel scaricato da Sistemi Servizi. Verranno lette solo le colonne Fornitore, Data, Numero, Tipo documento e Totale; le fatture già presenti non vengono duplicate.</p><input type="file" id="ifile" accept=".xlsx,.xls">' +
      '<div id="ires"></div><div class="bar"><button class="btn" id="iclose">Chiudi</button></div>', true);
    m.querySelector('#iclose').onclick = closeModal;
    m.querySelector('#ifile').onchange = function (e) {
      var file = e.target.files[0]; if (!file) return;
      loadXLSX(function () {
        var fr = new FileReader(); fr.onload = function () {
          try {
            var wb = XLSX.read(fr.result, { type: 'array', cellDates: true }), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
            var p = IMP.parseRows(rows); if (p.error) { m.querySelector('#ires').innerHTML = '<div class="banner bad" style="margin-top:12px">' + esc(p.error) + '</div>'; return; }
            var c = IMP.classify(p.items, S.d.invoices || [], S.d.import_registry || []);
            S.imp = { news: c.news, dups: c.dups, skipped: p.skipped, total: p.items.length, sel: c.news.map(function () { return true; }) }; paintImport();
          } catch (err) { m.querySelector('#ires').innerHTML = '<div class="banner bad" style="margin-top:12px">Non riesco a leggere il file: ' + esc(err.message) + '</div>'; }
        }; fr.readAsArrayBuffer(file);
      });
    };
  }
  function paintImport() {
    var I = S.imp, host = document.getElementById('ires'); if (!host) return;
    var n = I.sel.filter(Boolean).length;
    var rows = I.news.map(function (x, i) {
      return '<tr><td><input type="checkbox" data-c="isel" data-i="' + i + '"' + (I.sel[i] ? ' checked' : '') + '></td><td class="num">' + fd(x.date) + '</td><td>' + esc(x.supplier) + '</td><td>' + esc(x.number) + '</td><td>' + (x.docType === 'Nota di credito' ? pill('Nota credito', 'acc') : (x.parcella ? pill('Parcella', 'acc') : '')) + '</td><td class="r num">' + eur(x.amount) + '</td><td>' + (x.doubt ? pill('Controlla', 'warn') + ' <span class="muted">' + esc(x.doubt) + '</span>' : '') + '</td></tr>';
    }).join('');
    host.innerHTML = '<div style="margin:14px 0"><b>' + I.total + '</b> righe lette · <b>' + I.dups.length + '</b> già presenti · <b>' + I.news.length + '</b> nuove' + (I.skipped.length ? ' · <span style="color:var(--bad)">non lette: ' + esc(I.skipped.join(', ')) + '</span>' : '') + '</div>' +
      (I.news.length ? '<div class="tools"><label>Importa solo dal <input type="date" id="icut"></label><button class="btn sm" data-a="icut">Applica</button><button class="btn sm" data-a="iall">Seleziona tutte</button></div>' +
        '<div class="tw" style="max-height:340px"><table><thead><tr><th></th><th>Data</th><th>Fornitore</th><th>N.</th><th></th><th class="r">Importo</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="muted">Le fatture nuove entrano come "Da pagare" e <b>senza scadenza</b> (non entrano nel cashflow finché non la inserisci). Se alcune sono già state gestite o pagate, deselezionale.</p>' +
        '<div class="actions"><button class="btn pri" data-a="idoimport"' + (n ? '' : ' disabled') + '>Importa ' + n + ' selezionate</button><button class="btn" data-a="iseen" title="Non le inserisce e non le riproporrà più">Segna tutte come già gestite</button></div>'
        : '<div class="banner good">Nessuna fattura nuova: è tutto già presente.</div>');
  }
  function doImport(mode) {
    var I = S.imp, now = fd(tiso()), regRows = [], invRows = [];
    I.news.forEach(function (x, i) {
      var base = { supplier: x.supplier, inv_date: x.date, number: x.number, amount: x.amount };
      if (mode === 'seen') regRows.push(Object.assign(base, { origin: 'Già gestita (segnata il ' + now + ')' }));
      else if (I.sel[i]) {
        invRows.push({ supplier: x.supplier, inv_date: x.date, number: x.number, doc_type: x.docType, amount: x.amount, status: 'da_pagare', due: null, category: null, notes: 'Importata da Sistemi' + (x.parcella ? ' (parcella)' : '') + (x.doubt ? ' - controlla: ' + x.doubt : '') });
        regRows.push(Object.assign(base, { origin: 'Importata il ' + now }));
      }
    });
    closeModal();
    (invRows.length ? db('invoices').insert(invRows).then(function (r) { ok(r); }) : Promise.resolve())
      .then(function () { return regRows.length ? db('import_registry').insert(regRows).then(function (r) { ok(r); }) : null; })
      .then(function () { return Promise.all([loadTable('invoices'), loadTable('import_registry')]); })
      .then(function () { recompute(); S.f.st = 'senza'; render(); toast(mode === 'seen' ? regRows.length + ' fatture segnate come già gestite' : invRows.length + ' fatture importate: ora inserisci le scadenze'); });
  }

  /* ---------- ricorrenti, costi fissi ---------- */
  function pRic() {
    var t = tiso(), list = byKey(S.d.scheduled_payments || [], 'due'), cut = E.iso(E.addDays(today(), -30)), ss = S.res.schSummary;
    if (!S.rf.all) list = list.filter(function (p) { return !p.paid || p.due >= cut; });
    var rows = list.map(function (p) {
      var late = !p.paid && p.due < t, st = p.paid ? pill('Pagato', 'good') : (late ? pill('SCADUTO', 'bad') : pill('Da pagare', ''));
      return '<tr class="' + (late ? 'late' : (p.paid ? 'dim' : '')) + '"><td class="nm">' + esc(p.description) + '</td><td><input type="date" data-c="sch" data-f="due" data-id="' + p.id + '" value="' + p.due + '"></td><td class="r num">' + eur(p.amount) + '</td>' +
        '<td class="center"><input type="checkbox" data-c="sch" data-f="paid" data-id="' + p.id + '"' + (p.paid ? ' checked' : '') + ' style="width:18px;height:18px"></td><td>' + st + '</td><td style="max-width:300px;overflow:hidden;text-overflow:ellipsis" title="' + esc(p.notes) + '">' + esc(p.notes) + '</td><td><button class="btn sm" data-a="editSch" data-id="' + p.id + '">Modifica</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="empty">Nessun pagamento.</td></tr>';
    return head('Pagamenti ricorrenti', 'Stipendi, F24, tasse soci, commercialista: una riga per ogni pagamento reale. Finché "Pagato" non è spuntato l\'importo resta nel cashflow (se la data è passata, viene contato su oggi).',
      '<button class="btn" data-a="serie">+ Serie mensile</button><button class="btn pri" data-a="newSch">+ Nuovo pagamento</button>') +
      '<div class="grid kpis">' + kpi('Ancora da pagare', eur(ss.total), '', '') + kpi('Scaduti e non pagati', eur(ss.overdue), 'contati nel cashflow di oggi', ss.overdue ? 'bad' : '') + kpi('Nei prossimi 30 giorni', eur(ss.in30), '', '') + '</div>' +
      '<div class="tools"><label><input type="checkbox" data-c="rall"' + (S.rf.all ? ' checked' : '') + '> Mostra anche i pagati più vecchi di 30 giorni</label></div>' +
      '<div class="tw"><table><thead><tr><th>Descrizione</th><th>Scadenza prevista</th><th class="r">Importo</th><th class="center">Pagato?</th><th>Stato</th><th>Note</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function schFields(p) { p = p || {}; return [{ n: 'description', l: 'Descrizione', v: p.description, req: 1, full: 1 }, { n: 'due', l: 'Scadenza prevista', t: 'date', v: p.due, req: 1 }, { n: 'amount', l: 'Importo (€)', t: 'number', v: p.amount, req: 1 }, { n: 'paid', l: 'Già pagato', t: 'check', v: p.paid }, { n: 'notes', l: 'Note', t: 'textarea', v: p.notes, full: 1 }]; }
  function pFissi() {
    var list = S.d.fixed_costs || [], rows = list.map(function (c) {
      var eff = c.monthly != null ? c.monthly : (c.annual != null ? c.annual / 12 : 0);
      return '<tr class="' + (c.active ? '' : 'dim') + '"><td class="nm">' + esc(c.name) + '</td><td>' + esc(c.category) + '</td><td class="r num">' + eur(eff) + '</td><td class="center">' + (c.day || '') + '</td><td>' + (c.active ? pill('Attivo', 'good') : pill('Sospeso', '')) + '</td><td>' + esc(c.notes) + '</td><td><button class="btn sm" data-a="editFix" data-id="' + c.id + '">Modifica</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="empty">Nessun costo fisso.</td></tr>';
    return head('Costi fissi mensili', 'Spese che escono ogni mese sempre lo stesso giorno. Totale attivo: <b class="num">' + eur(S.res.fixedMonthly) + '</b>/mese. Le spese a data variabile vanno nei pagamenti ricorrenti.', '<button class="btn pri" data-a="newFix">+ Nuovo costo fisso</button>') +
      '<div class="tw"><table><thead><tr><th>Descrizione</th><th>Categoria</th><th class="r">Importo mensile</th><th class="center">Giorno</th><th>Stato</th><th>Note</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function fixFields(c) { c = c || { active: true }; return [{ n: 'name', l: 'Descrizione', v: c.name, req: 1, full: 1 }, { n: 'category', l: 'Categoria', v: c.category }, { n: 'day', l: 'Giorno del mese (1-31)', t: 'number', step: '1', v: c.day, req: 1 }, { n: 'monthly', l: 'Importo mensile (€)', t: 'number', v: c.monthly }, { n: 'annual', l: 'oppure importo annuale (€)', t: 'number', v: c.annual }, { n: 'active', l: 'Attivo', t: 'check', v: c.active }, { n: 'notes', l: 'Note', t: 'textarea', v: c.notes, full: 1 }]; }

  /* ---------- prelievi soci, budget acquisti, banca, impostazioni ---------- */
  function pSoci() {
    var r = S.res, s = sett(), mm = r.minima, sim = S.sim, simMin = mm.custom.value - sim;
    var cards = [['30', mm.d30], ['60', mm.d60], ['90', mm.d90], [Math.round(s.orizzonte) + ' (orizzonte scelto)', mm.custom]].map(function (x) {
      return kpi('Prelevabile, ' + x[0] + ' giorni', eur(x[1].withdrawable), 'a testa ' + eur(x[1].withdrawable / 2) + ' · minimo ' + eur0(x[1].value) + ' il ' + fds(x[1].date), x[1].withdrawable > 0 ? 'good' : 'warn');
    }).join('');
    var simMsg = !sim ? '' : (simMin >= r.buffer ? '<div class="banner good" style="margin:12px 0 0">Prelievo sostenibile: il saldo minimo resta ' + eur(simMin) + ', sopra il buffer.</div>' : '<div class="banner bad" style="margin:12px 0 0">Con questo prelievo scenderesti sotto il buffer intorno al ' + fd(E.iso(mm.custom.date)) + ' (minimo ' + eur(simMin) + '). Valuta un importo minore.</div>');
    var plan = r.weeks.map(function (w) {
      return '<tr><td>Sett. ' + w.n + '</td><td>' + fds(w.from) + ' – ' + fds(w.to) + '</td><td class="r num">' + eur0(w.minFrom) + '</td><td class="r num">' + eur0(w.already) + '</td><td class="r num"><b>' + eur(w.tranche) + '</b></td><td class="r num">' + eur(w.perPartner) + '</td><td class="r num">' + eur0(w.cumulative) + '</td><td class="center">' + w.month + '</td><td class="r num">' + eur0(w.goal) + '</td><td>' + (w.late ? pill('in ritardo ' + eur0(w.late), 'warn') : pill('in pari', 'good')) + '</td></tr>';
    }).join('');
    var P = r.partners, bal = Math.abs(P.diff) < 0.005 ? '<span class="pill good">Prelievi in pari tra i soci</span>' : (P.diff > 0 ? esc(s.socio2) + ' deve ancora prelevare <b>' + eur(P.diff) + '</b> per pareggiare con ' + esc(s.socio1) : esc(s.socio1) + ' deve ancora prelevare <b>' + eur(-P.diff) + '</b> per pareggiare con ' + esc(s.socio2));
    var hist = byKey(S.d.withdrawals || [], 'day').reverse().map(function (w) {
      return '<tr><td class="num">' + fd(w.day) + '</td><td>' + esc(w.partner) + '</td><td class="r num">' + eur(w.amount) + '</td><td>' + esc(w.notes) + '</td><td><button class="btn sm danger" data-a="delW" data-id="' + w.id + '">Elimina</button></td></tr>';
    }).join('') || '<tr><td colspan="5" class="empty">Nessun prelievo registrato.</td></tr>';
    return head('Prelievi soci', 'Quanto si può prelevare restando sopra il buffer di sicurezza (' + eur0(r.buffer) + '), sulla base del cashflow previsto.') + '<div class="grid kpis">' + cards + '</div>' +
      '<div class="card" style="margin-bottom:16px"><h2>Simulatore di prelievo</h2><label>Importo che vuoi prelevare oggi (€) <input type="number" step="0.01" min="0" value="' + (sim || '') + '" data-c="sim" style="width:160px;margin-left:8px"></label>' + simMsg + '<p class="muted" style="margin-bottom:0">Il simulatore riduce anche il budget acquisti disponibile.</p></div>' +
      '<div class="card" style="margin-bottom:16px"><h2>Piano a tranche settimanali (obiettivo ' + eur0(s.obiettivo) + '/mese a testa)</h2><div class="tw"><table><thead><tr><th>Settimana</th><th>Periodo</th><th class="r">Liquidità minima da qui</th><th class="r">Già allocato</th><th class="r">Tranche</th><th class="r">A testa</th><th class="r">Cumulato</th><th class="center">Mese</th><th class="r">Obiettivo cumulato</th><th>Stato</th></tr></thead><tbody>' + plan + '</tbody></table></div><p class="muted" style="margin-bottom:0">' + (r.firstTranche ? 'Prima tranche possibile: <b>' + fd(E.iso(r.firstTranche.from)) + '</b>, ' + eur(r.firstTranche.tranche) + '.' : 'Nessuna tranche possibile nei prossimi 90 giorni mantenendo il buffer.') + ' Lo stesso margine serve anche al budget acquisti: se lo usi per un acquisto, non è più disponibile per i prelievi.</p></div>' +
      '<div class="head"><div><h2>Storico prelievi effettuati</h2><p class="muted" style="margin:4px 0 0">' + esc(s.socio1) + ': <b class="num">' + eur(P.p1) + '</b> · ' + esc(s.socio2) + ': <b class="num">' + eur(P.p2) + '</b> · ' + bal + '</p></div><button class="btn pri" data-a="newW">+ Registra prelievo</button></div>' +
      '<div class="tw"><table><thead><tr><th>Data</th><th>Socio</th><th class="r">Importo</th><th>Note</th><th></th></tr></thead><tbody>' + hist + '</tbody></table></div>';
  }
  function pAcq() {
    var r = S.res, rows = r.weeks.map(function (w) {
      return '<tr><td>Sett. ' + w.n + '</td><td>' + fds(w.from) + ' – ' + fds(w.to) + '</td><td class="r num">' + eur0(w.startBal) + '</td><td class="r num">' + eur0(w.income) + '</td><td class="r num">' + eur0(w.invoices) + '</td><td class="r num">' + eur0(w.costs) + '</td><td class="r num">' + eur0(w.endBal) + '</td><td class="r num"><b>' + eur0(w.budget) + '</b></td></tr>';
    }).join('');
    return head('Budget acquisti', 'Quanto puoi spendere in merce, al netto di fatture, costi fissi, ricorrenti, buffer di sicurezza e dell\'eventuale prelievo simulato.') +
      '<div class="grid kpis">' + kpi('Budget acquisti disponibile oggi', eur(r.budgetToday), S.sim ? 'dopo il prelievo simulato di ' + eur0(S.sim) : 'saldo minimo 90 gg − buffer', r.budgetToday > 0 ? 'good' : 'warn') + kpi('Saldo minimo (90 giorni)', eur(r.minima.d90.value), 'il ' + fd(E.iso(r.minima.d90.date)), '') + kpi('Buffer di sicurezza', eur(r.buffer), '', '') + '</div>' +
      '<div class="tw"><table><thead><tr><th>Settimana</th><th>Periodo</th><th class="r">Saldo iniziale</th><th class="r">Incassi</th><th class="r">Fatture</th><th class="r">Costi fissi e ricorrenti</th><th class="r">Saldo finale</th><th class="r">Budget acquisti disponibile</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="muted">Il budget settimanale è cumulativo: è il minimo sicuro da oggi a fine settimana, quindi di norma non cresce se una settimana successiva è più stretta.</p>';
  }
  function pBanca() {
    var a = byKey(S.d.accounts || [], 'sort'), tot = S.res.liquidity;
    var rows = a.map(function (x) {
      return '<tr><td>' + esc(x.name) + '</td><td class="r"><input type="number" step="0.01" data-c="acc" data-f="balance" data-id="' + x.id + '" value="' + x.balance + '" style="width:140px;text-align:right"></td><td><input type="date" data-c="acc" data-f="updated_on" data-id="' + x.id + '" value="' + (x.updated_on || '') + '"></td><td>' + esc(x.notes) + '</td><td><button class="btn sm" data-a="editAcc" data-id="' + x.id + '">Modifica</button></td></tr>';
    }).join('');
    return head('Banca e cassa', 'Saldi di partenza del cashflow: aggiornali quando controlli il conto.', '<button class="btn pri" data-a="newAcc">+ Nuovo conto</button>') +
      '<div class="grid kpis">' + kpi('Liquidità totale', eur(tot), 'somma di tutti i conti', '') + '</div>' +
      '<div class="tw"><table><thead><tr><th>Conto</th><th class="r">Saldo attuale</th><th>Aggiornato il</th><th>Note</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function pImp() {
    var s = sett(), f = function (n, l, v, t, extra) { return '<label>' + l + '<input name="' + n + '" type="' + (t || 'text') + '" value="' + esc(v) + '"' + (t === 'number' ? ' step="0.01"' : '') + (extra || '') + '></label>'; };
    var days = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
    var users = byKey(S.d.members || [], 'email').map(function (m) {
      return '<div class="it"><div class="t">' + esc(m.email) + (m.email.toLowerCase() === uid().toLowerCase() ? ' ' + pill('tu', 'acc') : '') + '</div>' + (m.email.toLowerCase() === uid().toLowerCase() ? '' : '<button class="btn sm danger" data-a="delMember" data-id="' + esc(m.email) + '">Rimuovi</button>') + '</div>';
    }).join('');
    return head('Impostazioni', 'Parametri condivisi: li vede e li modifica chiunque abbia accesso.') +
      '<div class="grid cols2"><div class="card"><h2>Parametri</h2><form class="form" id="sf">' + f('nome', 'Nome attività', s.nome) + f('buffer', 'Buffer di sicurezza (€)', s.buffer, 'number') + f('orizzonte', 'Orizzonte prelievi (giorni, max 90)', s.orizzonte, 'number', ' min="1" max="90"') +
      f('incasso', 'Incasso medio giornaliero previsto (€)', s.incasso, 'number') + '<label>Giorno di chiusura<select name="chiusura">' + days.map(function (d) { return '<option' + (d === s.chiusura ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '<option' + (s.chiusura === 'Nessuno' ? ' selected' : '') + '>Nessuno</option></select></label>' +
      f('obiettivo', 'Obiettivo prelievo a testa, al mese (€)', s.obiettivo, 'number') + f('socio1', 'Nome socio 1', s.socio1) + f('socio2', 'Nome socio 2', s.socio2) + '<div class="full bar"><button class="btn pri">Salva impostazioni</button></div></form></div>' +
      '<div class="grid"><div class="card"><h2>Utenti con accesso</h2><div class="list">' + users + '</div><form class="tools" id="mf2" style="margin:14px 0 0"><input name="email" type="email" placeholder="email@esempio.it" required style="flex:1"><button class="btn">Aggiungi</button></form><p class="muted" style="margin:8px 0 0">La persona crea il proprio account dalla pagina di accesso usando questa email.</p></div>' +
      '<div class="card"><h2>Backup e account</h2><p class="muted" style="margin-top:0">Scarica una copia di tutti i dati in un file.</p><div class="actions"><button class="btn" data-a="backup">Scarica backup (JSON)</button><button class="btn" data-a="logout">Esci (' + esc(uid()) + ')</button></div></div></div></div>';
  }

  /* ---------- azioni ---------- */
  var A = {
    go: function (el) { S.page = el.dataset.p; if (el.dataset.st) S.f.st = el.dataset.st; render(); window.scrollTo(0, 0); },
    range: function (el) { S.cfRange = +el.dataset.n; render(); },
    day: function (el) {
      var items = S.res.items[el.dataset.d] || [];
      openSheet('<h2>' + fd(el.dataset.d) + '</h2>' + (items.length ? '<div class="list">' + items.map(function (it) { return '<div class="it"><div class="t">' + pill(KIND[it.kind][0], KIND[it.kind][1]) + ' ' + esc(it.label) + (it.late ? ' ' + pill('scaduta il ' + fd(it.origDue), 'bad') : '') + '</div><b class="num">' + eur(it.amount) + '</b></div>'; }).join('') + '</div>' : '<p class="muted">Nessuna uscita prevista in questo giorno.</p>') + '<div class="bar"><button class="btn" onclick="document.getElementById(\'modal\').remove()">Chiudi</button></div>');
    },
    ovr: function (el) {
      var k = el.dataset.d, row = S.res.rows.filter(function (x) { return x.iso === k; })[0], cur = (S.d.income_overrides || []).filter(function (o) { return o.day === k; })[0];
      openForm('Incasso previsto del ' + fd(k), [{ n: 'amount', l: 'Incasso previsto (€)', t: 'number', v: row.income, req: 1 }, { n: 'note', l: 'Nota (es. evento, chiusura straordinaria)', v: cur && cur.note, full: 1 }],
        function (o) { db('income_overrides').upsert({ day: k, amount: o.amount, note: o.note }).then(function (r) { ok(r, 'Salvato'); return loadTable('income_overrides'); }).then(function () { recompute(); render(); }); },
        cur ? function () { remove('income_overrides', k, 'day'); } : null);
    },
    paid: function (el) { var t = el.dataset.t; save(t, el.dataset.id, t === 'invoices' ? { status: 'pagata' } : { paid: true }); toast('Segnato come pagato'); },
    newInv: function () { openForm('Nuova fattura', invFields(), function (o) { insert('invoices', [fixCredit(o)]).then(function () { toast('Fattura aggiunta'); }); }); },
    editInv: function (el) { var f = S.d.invoices.filter(function (x) { return x.id === el.dataset.id; })[0]; openForm('Modifica fattura', invFields(f), function (o) { save('invoices', f.id, fixCredit(o)); }, function () { remove('invoices', f.id); }); },
    import: function () { openImporter(); },
    icut: function () { var v = document.getElementById('icut').value; if (!v) return; S.imp.sel = S.imp.news.map(function (x) { return x.date >= v; }); paintImport(); },
    iall: function () { S.imp.sel = S.imp.news.map(function () { return true; }); paintImport(); },
    idoimport: function () { doImport('import'); },
    iseen: function () { if (confirm('Segno tutte le ' + S.imp.news.length + ' fatture nuove come già gestite? Non verranno inserite né riproposte.')) doImport('seen'); },
    newSch: function () { openForm('Nuovo pagamento ricorrente', schFields(), function (o) { insert('scheduled_payments', [o]); }); },
    editSch: function (el) { var p = S.d.scheduled_payments.filter(function (x) { return x.id === el.dataset.id; })[0]; openForm('Modifica pagamento', schFields(p), function (o) { save('scheduled_payments', p.id, o); }, function () { remove('scheduled_payments', p.id); }); },
    serie: function () {
      var ym = tiso().slice(0, 7);
      openForm('Serie mensile di pagamenti', [{ n: 'description', l: 'Descrizione', req: 1, full: 1 }, { n: 'amount', l: 'Importo (€)', t: 'number', req: 1 }, { n: 'day', l: 'Giorno del mese', t: 'number', step: '1', v: 10, req: 1 }, { n: 'from', l: 'Dal mese', t: 'month', v: ym, req: 1 }, { n: 'n', l: 'Per quanti mesi', t: 'number', step: '1', v: 12, req: 1 }, { n: 'notes', l: 'Note', t: 'textarea', full: 1 }], function (o) {
        var p = o.from.split('-'), rows = [];
        for (var k = 0; k < o.n; k++) { var y = +p[0], m0 = +p[1] - 1 + k, dd = new Date(y, m0, 1), last = new Date(dd.getFullYear(), dd.getMonth() + 1, 0).getDate(); rows.push({ description: o.description, amount: o.amount, paid: false, notes: o.notes, due: E.iso(new Date(dd.getFullYear(), dd.getMonth(), Math.min(o.day, last))) }); }
        insert('scheduled_payments', rows).then(function () { toast(rows.length + ' pagamenti creati'); });
      });
    },
    newFix: function () { openForm('Nuovo costo fisso', fixFields(), function (o) { insert('fixed_costs', [o]); }); },
    editFix: function (el) { var c = S.d.fixed_costs.filter(function (x) { return x.id === el.dataset.id; })[0]; openForm('Modifica costo fisso', fixFields(c), function (o) { save('fixed_costs', c.id, o); }, function () { remove('fixed_costs', c.id); }); },
    newW: function () {
      var s = sett(); openForm('Registra prelievo', [{ n: 'day', l: 'Data', t: 'date', v: tiso(), req: 1 }, { n: 'who', l: 'Chi ha prelevato', t: 'select', o: [{ v: 'both', l: 'Entrambi (stesso importo a testa)' }, { v: '1', l: s.socio1 }, { v: '2', l: s.socio2 }] }, { n: 'amount', l: 'Importo (€, a testa se entrambi)', t: 'number', req: 1 }, { n: 'notes', l: 'Note', full: 1 }], function (o) {
        var rows = []; if (o.who !== '2') rows.push({ day: o.day, partner: s.socio1, amount: o.amount, notes: o.notes }); if (o.who !== '1') rows.push({ day: o.day, partner: s.socio2, amount: o.amount, notes: o.notes });
        insert('withdrawals', rows).then(function () { toast('Prelievo registrato'); });
      });
    },
    delW: function (el) { if (confirm('Eliminare questo prelievo?')) remove('withdrawals', el.dataset.id); },
    newAcc: function () { openForm('Nuovo conto', [{ n: 'name', l: 'Nome', req: 1, full: 1 }, { n: 'balance', l: 'Saldo (€)', t: 'number', v: 0, req: 1 }, { n: 'updated_on', l: 'Aggiornato il', t: 'date', v: tiso() }, { n: 'notes', l: 'Note', full: 1 }], function (o) { o.sort = (S.d.accounts || []).length; insert('accounts', [o]); }); },
    editAcc: function (el) { var a = S.d.accounts.filter(function (x) { return x.id === el.dataset.id; })[0]; openForm('Modifica conto', [{ n: 'name', l: 'Nome', v: a.name, req: 1, full: 1 }, { n: 'balance', l: 'Saldo (€)', t: 'number', v: a.balance, req: 1 }, { n: 'updated_on', l: 'Aggiornato il', t: 'date', v: a.updated_on }, { n: 'notes', l: 'Note', v: a.notes, full: 1 }], function (o) { save('accounts', a.id, o); }, function () { remove('accounts', a.id); }); },
    delMember: function (el) { if (confirm('Rimuovere l\'accesso a ' + el.dataset.id + '?')) remove('members', el.dataset.id, 'email'); },
    backup: function () {
      var o = { exported_at: new Date().toISOString(), data: {} }; TABLES.forEach(function (t) { o.data[t] = S.d[t]; });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })); a.download = 'zimurgo-backup-' + tiso() + '.json'; a.click();
    },
    logout: function () { S.sb.auth.signOut(); }
  };
  var C = {
    fq: function (el) { S.f.q = el.value; render(); },
    fst: function (el) { S.f.st = el.value; render(); },
    rall: function (el) { S.rf.all = el.checked; render(); },
    sim: function (el) { S.sim = Math.max(0, Number(el.value) || 0); recompute(); render(); },
    isel: function (el) { S.imp.sel[+el.dataset.i] = el.checked; paintImport(); },
    inv: function (el) { var v = el.value; if (el.dataset.f === 'due' || el.dataset.f === 'category') v = v || null; save('invoices', el.dataset.id, (function (o) { o[el.dataset.f] = v; return o; })({})); },
    sch: function (el) { var o = {}; o[el.dataset.f] = el.dataset.f === 'paid' ? el.checked : el.value; save('scheduled_payments', el.dataset.id, o); },
    acc: function (el) { var o = {}; o[el.dataset.f] = el.dataset.f === 'balance' ? Number(el.value) || 0 : (el.value || null); save('accounts', el.dataset.id, o); }
  };
  root.addEventListener('click', function (e) { var el = e.target.closest('[data-a]'); if (!el || !A[el.dataset.a]) return; e.preventDefault(); A[el.dataset.a](el); });
  document.addEventListener('click', function (e) { var el = e.target.closest('#modal [data-a]'); if (el && A[el.dataset.a]) { e.preventDefault(); A[el.dataset.a](el); } });
  var qt;
  function onChg(e) {
    var el = e.target.closest('[data-c]'); if (!el || !C[el.dataset.c]) return;
    if (el.dataset.c === 'fq') { if (e.type !== 'input') return; clearTimeout(qt); qt = setTimeout(function () { C.fq(el); }, 220); return; }
    if (e.type === 'input') return; C[el.dataset.c](el);
  }
  document.addEventListener('change', onChg); document.addEventListener('input', onChg);
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'sf') { e.preventDefault(); var o = {}, fd2 = new FormData(e.target); fd2.forEach(function (v, k) { o[k] = ['buffer', 'orizzonte', 'incasso', 'obiettivo'].indexOf(k) >= 0 ? Number(v) : v; }); saveSettings(o); }
    if (e.target.id === 'mf2') { e.preventDefault(); var em = e.target.elements.email.value.trim().toLowerCase(); db('members').insert({ email: em }).then(function (r) { ok(r, 'Accesso aggiunto'); return loadTable('members'); }).then(function () { recompute(); render(); }); }
  });

  /* ---------- shell, login, avvio ---------- */
  var PAGEFN = { home: pHome, flow: pFlow, cal: pCal, fatt: pFatt, ric: pRic, fissi: pFissi, soci: pSoci, acq: pAcq, banca: pBanca, imp: pImp };
  function render() {
    if (!S.ok) return;
    var y = window.scrollY, ae = document.activeElement, keep = ae && ae.id === 'q' ? ae.selectionStart : null;
    var is = S.res.invSummary, bad = is.overdueCount + is.noDueCount;
    var nav = PAGES.map(function (p) { return '<button class="nav' + (S.page === p[0] ? ' on' : '') + '" data-a="go" data-p="' + p[0] + '">' + ico(p[2]) + p[1] + (p[0] === 'fatt' && bad ? '<span class="badge">' + bad + '</span>' : '') + '</button>'; }).join('');
    root.innerHTML = '<div id="app"><aside class="side"><div class="brand"><i>€</i>' + esc(sett().nome) + '</div>' + nav + '<div class="foot"><span class="sync' + (S.online ? '' : ' off') + '" id="sync"></span>' + (S.online ? 'In tempo reale' : 'Offline') + '<br>' + esc(uid()) + '</div></aside><main>' + PAGEFN[S.page]() + '</main></div>';
    window.scrollTo(0, y); if (keep !== null) { var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(keep, keep); } }
  }
  function authCard(inner) { root.innerHTML = '<div class="login"><div class="card"><div class="brand" style="padding:0"><i>€</i>Zimurgo Cashflow</div>' + inner + '</div></div>'; }
  function renderLogin(msg, mode) {
    S.ok = false; mode = mode || 'in';
    authCard('<h1>' + (mode === 'in' ? 'Accedi' : 'Crea il tuo account') + '</h1><p class="muted" style="margin:0">' + (mode === 'in' ? 'Gestione cassa del pub.' : 'Usa l\'email con cui un socio ti ha dato accesso.') + '</p><form id="lf"><input name="email" type="email" placeholder="Email" autocomplete="username" required><input name="pw" type="password" placeholder="Password (min. 8 caratteri)" autocomplete="' + (mode === 'in' ? 'current-password' : 'new-password') + '" minlength="8" required><div class="err" id="err">' + esc(msg || '') + '</div><button class="btn pri" style="padding:10px">' + (mode === 'in' ? 'Accedi' : 'Crea account') + '</button></form>' +
      '<p style="margin:16px 0 0;font-size:13px" class="muted">' + (mode === 'in' ? '<a href="#" id="sw">Prima volta? Crea account</a> · <a href="#" id="fg">Password dimenticata</a>' : '<a href="#" id="sw">Ho già un account</a>') + '</p>');
    document.getElementById('sw').onclick = function (e) { e.preventDefault(); renderLogin('', mode === 'in' ? 'up' : 'in'); };
    var fg = document.getElementById('fg'); if (fg) fg.onclick = function (e) { e.preventDefault(); var em = document.querySelector('#lf [name=email]').value; if (!em) return (document.getElementById('err').textContent = 'Scrivi prima la tua email.'); S.sb.auth.resetPasswordForEmail(em, { redirectTo: location.href.split('#')[0] }).then(function (r) { document.getElementById('err').textContent = r.error ? r.error.message : 'Ti abbiamo inviato una mail per reimpostare la password.'; }); };
    document.getElementById('lf').onsubmit = function (e) {
      e.preventDefault(); var em = e.target.email.value.trim(), pw = e.target.pw.value, er = document.getElementById('err'); er.textContent = '';
      if (mode === 'in') S.sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) { if (r.error) er.textContent = r.error.message === 'Invalid login credentials' ? 'Email o password non corrette.' : r.error.message; else start(r.data.user); });
      else S.sb.auth.signUp({ email: em, password: pw }).then(function (r) { if (r.error) er.textContent = r.error.message; else if (r.data.session) start(r.data.user); else renderLogin('Account creato: controlla la tua email e conferma, poi accedi.', 'in'); });
    };
  }
  function start(user) {
    S.user = user; authCard('<h1>Carico i dati…</h1>');
    loadAll().then(function () {
      var mine = (S.d.members || []).some(function (m) { return m.email.toLowerCase() === (user.email || '').toLowerCase(); });
      if (!mine) { S.sb.auth.signOut().then(function () { renderLogin('Questa email non ha ancora l\'accesso: chiedi a un socio di aggiungerla in Impostazioni → Utenti.'); }); return; }
      S.ok = true; recompute(); render(); subscribe();
    }).catch(function (e) { renderLogin('Errore di collegamento: ' + (e.message || e)); });
  }
  function init() {
    if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY) { authCard('<h1>Configurazione mancante</h1><p class="muted">Compila il file config.js con l\'indirizzo e la chiave pubblica del database.</p>'); return; }
    S.sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    S.sb.auth.onAuthStateChange(function (ev) {
      if (ev === 'SIGNED_OUT') { S.ok = false; S.user = null; S.sb.removeAllChannels(); renderLogin(); }
      if (ev === 'PASSWORD_RECOVERY') {
        authCard('<h1>Nuova password</h1><form id="pf"><input name="pw" type="password" minlength="8" placeholder="Nuova password (min. 8)" required><div class="err" id="err"></div><button class="btn pri" style="padding:10px">Salva</button></form>');
        document.getElementById('pf').onsubmit = function (e) { e.preventDefault(); S.sb.auth.updateUser({ password: e.target.pw.value }).then(function (r) { if (r.error) document.getElementById('err').textContent = r.error.message; else start(r.data.user); }); };
      }
    });
    S.sb.auth.getSession().then(function (r) { if (r.data.session && !location.hash.includes('type=recovery')) start(r.data.session.user); else if (!r.data.session) renderLogin(); });
  }
  init();
})();
