/* Motore di calcolo: stessa logica del gestionale Excel (Cashflow Previsionale, Prelievo Soci, Piano Prelievi, Previsionale Acquisti). */
(function (root) {
  var DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
  var HORIZON = 90;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { if (!s) return null; var p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dim(y, m0) { return new Date(y, m0 + 1, 0).getDate(); }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }
  function r2(x) { return Math.round(x * 100) / 100; }

  function compute(inp) {
    var today = inp.today, S = inp.settings || {};
    var buffer = num(S.buffer), daily = num(S.incasso), closed = S.chiusura || 'Martedì';
    var overrides = inp.overrides || {};
    var liquidity = (inp.accounts || []).reduce(function (s, a) { return s + num(a.balance); }, 0);
    var todayIso = iso(today);
    var items = {};      // iso -> [{kind,label,amount,id,late,origDue}]
    function push(k, it) { (items[k] = items[k] || []).push(it); }

    var rows = [], bal = liquidity;
    for (var i = 0; i < HORIZON; i++) {
      var d = addDays(today, i), k = iso(d), wd = DAYS[d.getDay()];
      var income = overrides[k] !== undefined ? num(overrides[k]) : (wd === closed ? 0 : daily);
      var fixed = 0, rec = 0, inv = 0;
      (inp.fixedCosts || []).forEach(function (c) {
        if (c.active === false || !c.day) return;
        var eff = c.monthly != null && c.monthly !== '' ? num(c.monthly) : (c.annual != null && c.annual !== '' ? num(c.annual) / 12 : 0);
        var day = Math.min(c.day, dim(d.getFullYear(), d.getMonth()));
        if (day === d.getDate() && eff) { fixed += eff; push(k, { kind: 'fisso', label: c.name, amount: eff, id: c.id }); }
      });
      (inp.scheduled || []).forEach(function (p) {
        if (p.paid || !p.due || p.amount == null) return;
        var enter = iso(parse(p.due) > today ? parse(p.due) : today);
        if (enter === k) { rec += num(p.amount); push(k, { kind: 'ricorrente', label: p.description, amount: num(p.amount), id: p.id, late: p.due < todayIso, origDue: p.due }); }
      });
      (inp.invoices || []).forEach(function (f) {
        if (f.status !== 'da_pagare' || !f.due) return;
        var due = String(f.due).slice(0, 10);
        if (due === k || (i === 0 && due < k)) {
          inv += num(f.amount);
          push(k, { kind: 'fattura', label: f.supplier + (f.number ? ' · ' + f.number : ''), amount: num(f.amount), id: f.id, late: due < todayIso, origDue: due });
        }
      });
      var start = bal, end = start + income - fixed - rec - inv; bal = end;
      rows.push({ i: i, date: d, iso: k, weekday: wd, start: start, income: income, costs: fixed + rec, fixed: fixed, rec: rec, invoices: inv, end: end,
        state: end < 0 ? 'Negativo' : (end < buffer ? 'Sotto buffer' : 'OK'), manualIncome: overrides[k] !== undefined });
    }
    function minOver(n) {
      var m = Infinity, at = 0;
      for (var i = 0; i < Math.min(n, rows.length); i++) if (rows[i].end < m) { m = rows[i].end; at = i; }
      return { value: m, date: rows[at].date, index: at, withdrawable: Math.max(0, m - buffer) };
    }
    var horizon = Math.max(1, Math.min(HORIZON, Math.round(num(S.orizzonte)) || 60));
    var minima = { d30: minOver(30), d60: minOver(60), d90: minOver(90), custom: minOver(horizon) };

    // piano tranche settimanale (13 settimane) e budget acquisti
    var simulated = num(inp.simulatedWithdrawal);
    var target2 = 2 * num(S.obiettivo), monthOf = [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3];
    var weeks = [], cum = 0;
    for (var w = 0; w < 13; w++) {
      var a = 7 * w, b = Math.min(7 * w + 6, HORIZON - 1);
      var minFrom = Infinity, minTo = Infinity;
      for (var j = a; j < HORIZON; j++) minFrom = Math.min(minFrom, rows[j].end);
      for (j = 0; j <= b; j++) minTo = Math.min(minTo, rows[j].end);
      var tranche = Math.max(0, Math.min(minFrom - cum - buffer, monthOf[w] * target2 - cum));
      var sumOf = function (f) { var s = 0; for (var x = a; x <= b; x++) s += rows[x][f]; return s; };
      var prev = cum; cum = prev + tranche;
      weeks.push({ n: w + 1, from: rows[a].date, to: rows[b].date, startBal: rows[a].start, income: sumOf('income'), invoices: sumOf('invoices'), costs: sumOf('costs'), endBal: rows[b].end,
        minFrom: minFrom, already: prev, tranche: tranche, perPartner: tranche / 2, cumulative: cum, month: monthOf[w], goal: monthOf[w] * target2,
        late: monthOf[w] * target2 - cum > 0.005 ? monthOf[w] * target2 - cum : 0,
        budget: Math.max(0, minTo - buffer - simulated) });
    }
    var firstTranche = null;
    for (w = 0; w < weeks.length; w++) if (weeks[w].tranche > 0.005) { firstTranche = weeks[w]; break; }

    // riepiloghi fatture e ricorrenti
    var inv = inp.invoices || [], sch = inp.scheduled || [];
    var dueInv = inv.filter(function (f) { return f.status === 'da_pagare'; });
    var inDays = function (list, dateKey, amtKey, n) { return list.filter(function (x) { var dd = x[dateKey] && String(x[dateKey]).slice(0, 10); return dd && dd >= todayIso && dd <= iso(addDays(today, n)); }).reduce(function (s, x) { return s + num(x[amtKey]); }, 0); };
    var invSummary = {
      totalDue: dueInv.reduce(function (s, f) { return s + num(f.amount); }, 0),
      overdue: dueInv.filter(function (f) { return f.due && String(f.due).slice(0, 10) < todayIso; }).reduce(function (s, f) { return s + num(f.amount); }, 0),
      overdueCount: dueInv.filter(function (f) { return f.due && String(f.due).slice(0, 10) < todayIso; }).length,
      noDueCount: dueInv.filter(function (f) { return !f.due; }).length,
      in7: inDays(dueInv, 'due', 'amount', 7), in30: inDays(dueInv, 'due', 'amount', 30), in90: inDays(dueInv, 'due', 'amount', 90)
    };
    var unpaid = sch.filter(function (p) { return !p.paid; });
    var schSummary = {
      total: unpaid.reduce(function (s, p) { return s + num(p.amount); }, 0),
      overdue: unpaid.filter(function (p) { return p.due < todayIso; }).reduce(function (s, p) { return s + num(p.amount); }, 0),
      in30: inDays(unpaid, 'due', 'amount', 30)
    };
    var fixedMonthly = (inp.fixedCosts || []).filter(function (c) { return c.active !== false; }).reduce(function (s, c) {
      return s + (c.monthly != null && c.monthly !== '' ? num(c.monthly) : (c.annual != null && c.annual !== '' ? num(c.annual) / 12 : 0)); }, 0);

    // storico prelievi 50/50
    var byPartner = {}; (inp.withdrawals || []).forEach(function (x) { byPartner[x.partner] = (byPartner[x.partner] || 0) + num(x.amount); });
    var p1 = byPartner[S.socio1] || 0, p2 = byPartner[S.socio2] || 0;
    return { rows: rows, items: items, liquidity: liquidity, buffer: buffer, minima: minima, weeks: weeks, firstTranche: firstTranche,
      budgetToday: Math.max(0, minima.d90.value - buffer - simulated), invSummary: invSummary, schSummary: schSummary, fixedMonthly: fixedMonthly,
      partners: { p1: p1, p2: p2, diff: p1 - p2, total: p1 + p2 } };
  }
  var api = { compute: compute, iso: iso, parse: parse, addDays: addDays, DAYS: DAYS, r2: r2 };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
