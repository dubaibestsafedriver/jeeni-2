// Small DOM helpers. All server text goes in through textContent, never innerHTML.
var $ = function (id) { return document.getElementById(id); };

function h(tag, attrs) {
  var n = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked') n.checked = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    });
  }
  for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
  return n;
}
function add(n, c) {
  if (c === null || c === undefined || c === false) return;
  if (Array.isArray(c)) { c.forEach(function (x) { add(n, x); }); return; }
  n.append(c.nodeType ? c : document.createTextNode(String(c)));
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

var ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  play: 'M7 4l13 8-13 8z',
  robot: 'M5 8h14v11H5zM12 4v4M9 13h.01M15 13h.01',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16h.01',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.5 7.5 0 000-2l2-1.5-2-3.4-2.3.9a7 7 0 00-1.7-1L15 3.5h-4l-.4 2.5a7 7 0 00-1.7 1l-2.3-.9-2 3.4 2 1.5a7.500 7.500 0 000 2l-2 1.500 2 3.400 2.300-.9a7 7 0 001.700 1l.4 2.500h4l.4-2.500a7 7 0 001.700-1l2.300.9 2-3.400z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  out: 'M9 4H5v16h4M16 8l4 4-4 4M20 12H9',
  refresh: 'M20 11a8 8 0 10-2 6M20 4v7h-7'
};
function icon(name) {
  var ns = 'http://www.w3.org/2000/svg';
  var s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'ic');
  var p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name] || '');
  s.appendChild(p);
  return s;
}

// Allow only http(s) links, so server text can never become a javascript: link.
function safeUrl(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : ''; }

function statusClass(s) {
  s = String(s || '').toLowerCase();
  if (/complete|live|verified|success|^ok|done/.test(s)) return 'st good';
  if (/fail|block|error|invalid|reject/.test(s)) return 'st bad';
  if (/pend|wait|partial|queue|limit|running|dry/.test(s)) return 'st mid';
  return 'st';
}

var toastTimer = null;
function toast(text, kind) {
  var t = $('toast');
  clearTimeout(toastTimer);
  t.textContent = text || '';
  t.className = 'toast ' + (kind || '') + (text ? ' show' : '');
  if (text) toastTimer = setTimeout(function () { t.className = 'toast'; }, kind === 'err' ? 12000 : 5000);
}

function methodLabel(m) {
  var L = { auto: 'Auto (agent chooses)', profile: 'Profile', directory: 'Directory', bookmark: 'Bookmark', blog_comment: 'Blog comment',
    forum_post: 'Forum post', guest_post: 'Guest post (research only)', author_profile: 'Author profile', community: 'Community',
    forum_profile: 'Forum profile', company_listing: 'Company listing', web2: 'Web 2.0' };
  return L[m] || String(m).replace(/_/g, ' ');
}

function fillSelect(sel, values, labelFn, keep) {
  var old = keep === undefined ? sel.value : keep;
  clear(sel);
  values.forEach(function (v) { var o = h('option', { value: v, text: labelFn ? labelFn(v) : v }); sel.appendChild(o); });
  if (values.indexOf(old) >= 0) sel.value = old;
}
