/* Import fatture dall'Excel di Sistemi Servizi: riconoscimento colonne, normalizzazione, controllo doppioni. */
(function (root) {
  function normNum(v) {
    var s = String(v == null ? '' : v).toLowerCase().trim().replace(/^'/, '');
    s = s.replace(/\.0+$/, '').replace(/[^a-z0-9]/g, '');
    var m = s.match(/^0+(\d.*)$/); if (m) s = m[1];
    return s;
  }
  function cents(v) { return Math.round(Math.abs(Number(v)) * 100); }
  var STOP = ['soc', 'agr', 'srl', 'spa', 'snc', 'the', 'sas', 'sagl'];
  function supTok(v) {
    var w = String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function (x) { return x.length > 2 && STOP.indexOf(x) < 0; });
    return w[0] || '';
  }
  // stessa fattura? numero uguale + importo uguale + (stesso fornitore oppure stessa data)
  function same(a, b) {
    if (cents(a.amount) !== cents(b.amount)) return false;
    if (normNum(a.number) !== normNum(b.number)) return false;
    return supTok(a.supplier) === supTok(b.supplier) || String(a.date || '').slice(0, 10) === String(b.date || '').slice(0, 10);
  }
  function docType(t) { return /nota di credito/i.test(String(t || '')) ? 'Nota di credito' : 'Fattura'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toIso(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    var m = String(v || '').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return y + '-' + pad(+m[2]) + '-' + pad(+m[1]); }
    m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : null;
  }
  function toNum(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[€\s]/g, '');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s); return isNaN(n) ? null : n;
  }
  // rows: array di array (prima riga di intestazioni). Ritorna {items, skipped, error}
  function parseRows(rows) {
    var hr = -1, col = {};
    for (var i = 0; i < Math.min(rows.length, 15) && hr < 0; i++) {
      var low = (rows[i] || []).map(function (x) { return String(x == null ? '' : x).trim().toLowerCase(); });
      if (low.indexOf('fornitore') >= 0 && low.indexOf('totale') >= 0) {
        hr = i; col = { f: low.indexOf('fornitore'), d: low.indexOf('data'), n: low.indexOf('numero'), t: low.indexOf('tipo documento'), a: low.indexOf('totale') };
      }
    }
    if (hr < 0 || col.d < 0 || col.n < 0) return { items: [], skipped: [], error: 'Non trovo le colonne Fornitore, Data, Numero, Tipo documento, Totale: è proprio il file scaricato da Sistemi?' };
    var items = [], skipped = [];
    for (i = hr + 1; i < rows.length; i++) {
      var r = rows[i] || []; if (!String(r[col.f] == null ? '' : r[col.f]).trim()) continue;
      var d = toIso(r[col.d]), a = toNum(r[col.a]);
      if (!d || a === null) { skipped.push('riga ' + (i + 1) + ' (' + r[col.f] + ')'); continue; }
      var type = col.t >= 0 ? r[col.t] : '';
      var t = docType(type), amt = Math.round(Math.abs(a) * 100) / 100 * (t === 'Nota di credito' ? -1 : 1);
      items.push({ supplier: String(r[col.f]).trim(), date: d, number: String(r[col.n] == null ? '' : r[col.n]).trim(), amount: amt, rawType: String(type || ''), docType: t, parcella: /parcella/i.test(String(type || '')) });
    }
    return { items: items, skipped: skipped, error: null };
  }
  // invoices: [{supplier,inv_date,number,amount}], registry: [{supplier,inv_date,number,amount}]
  function classify(items, invoices, registry) {
    var known = invoices.concat(registry).map(function (x) { return { supplier: x.supplier, date: x.inv_date, number: x.number, amount: x.amount }; });
    var news = [], dups = [];
    items.forEach(function (e) {
      if (known.some(function (k) { return same(e, k); })) { dups.push(e); return; }
      var near = known.filter(function (k) { return supTok(k.supplier) === supTok(e.supplier) && cents(k.amount) === cents(e.amount); })[0];
      e.doubt = near ? 'Stesso importo di una fattura già presente (n. ' + near.number + ')' : '';
      news.push(e); known.push({ supplier: e.supplier, date: e.date, number: e.number, amount: e.amount });
    });
    return { news: news, dups: dups };
  }
  var api = { normNum: normNum, same: same, parseRows: parseRows, classify: classify, docType: docType, supTok: supTok, cents: cents };
  if (typeof module !== 'undefined') module.exports = api; else root.Importer = api;
})(this);
