// Tiny chart + CSV helpers (no libraries). All text goes in through textContent / createTextNode.
var Charts = (function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var PALETTE = ['#7c3aed', '#db2777', '#f59e0b', '#06b6d4', '#10b981', '#6366f1'];

  function parseDate(s) {
    if (!s) return null;
    var t = String(s).trim(), d = new Date(t.replace(' ', 'T'));
    if (isNaN(d.getTime())) d = new Date(t);
    return isNaN(d.getTime()) ? null : d;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function svgEl(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Bars: live links per day for the last n days.
  function byDay(links, n) {
    n = n || 14;
    var days = [], counts = {}, i, now = new Date();
    for (i = n - 1; i >= 0; i--) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); days.push(d); counts[dayKey(d)] = 0; }
    var total = 0;
    (links || []).forEach(function (l) {
      var d = parseDate(l.date); if (!d) return;
      var k = dayKey(d); if (counts[k] !== undefined) { counts[k]++; total++; }
    });
    var W = 300, H = 110, top = 14, base = 92, bw = W / n, max = 1;
    days.forEach(function (d) { max = Math.max(max, counts[dayKey(d)]); });
    var s = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chartSvg', role: 'img', 'aria-label': 'Live links per day, last ' + n + ' days: ' + total });
    days.forEach(function (d, idx) {
      var c = counts[dayKey(d)], bh = c ? Math.max(3, (c / max) * (base - top)) : 1, x = idx * bw + 2;
      s.appendChild(svgEl('rect', { x: x, y: base - bh, width: bw - 4, height: bh, rx: 2, style: 'fill:' + (c ? 'var(--brand)' : 'var(--line)') }));
      if (c) s.appendChild(svgEl('text', { x: x + (bw - 4) / 2, y: base - bh - 3, 'text-anchor': 'middle', 'font-size': 9, style: 'fill:var(--ink)' }, String(c)));
    });
    s.appendChild(svgEl('text', { x: 2, y: 106, 'font-size': 9, style: 'fill:var(--muted)' }, (days[0].getMonth() + 1) + '/' + days[0].getDate()));
    s.appendChild(svgEl('text', { x: W - 2, y: 106, 'text-anchor': 'end', 'font-size': 9, style: 'fill:var(--muted)' }, 'Today'));
    return { el: s, total: total };
  }

  // Horizontal bars: items = [{label, value}]
  function hbars(items) {
    var wrap = h('div', { class: 'hbars' }), max = 1;
    items.forEach(function (x) { max = Math.max(max, x.value); });
    items.forEach(function (x) {
      var fill = h('div', { class: 'hbf' }); fill.style.width = Math.round(x.value / max * 100) + '%';
      wrap.appendChild(h('div', { class: 'hb' }, h('span', { class: 'hbl', text: x.label }), h('div', { class: 'hbt' }, fill), h('span', { class: 'hbv', text: x.value })));
    });
    return wrap;
  }

  // One stacked bar + legend: items = [{label, value}] (values are percentages)
  function stack(items) {
    var bar = h('div', { class: 'stack' }), legend = h('div', { class: 'legend' });
    items.forEach(function (x, i) {
      if (!(x.value > 0)) return;
      var seg = h('div', { class: 'seg', title: x.label + ' ' + x.value + '%' }); seg.style.width = x.value + '%'; seg.style.background = PALETTE[i % PALETTE.length];
      bar.appendChild(seg);
      var dot = h('i'); dot.style.background = PALETTE[i % PALETTE.length];
      legend.appendChild(h('span', null, dot, x.label + ' ' + x.value + '%'));
    });
    return h('div', null, bar, legend);
  }

  // CSV download. Cells starting with = + - @ get a leading quote so Excel never runs them as formulas.
  function cell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function toCsv(header, rows) {
    return [header].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n');
  }
  function downloadCsv(filename, header, rows) {
    var blob = new Blob(['\ufeff' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  return { parseDate: parseDate, dayKey: dayKey, byDay: byDay, hbars: hbars, stack: stack, toCsv: toCsv, downloadCsv: downloadCsv };
})();
