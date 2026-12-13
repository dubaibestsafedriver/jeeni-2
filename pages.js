// My Pages & Details and My AI Keys. Same fields and rules as FullView.html. Secrets are write-only:
// typed keys/passwords are sent once and never stored or shown again by the extension.
var Pages = (function () {
  'use strict';
  var CATEGORIES = ['Restaurant / Cafe', 'Real Estate', 'Healthcare / Clinic', 'Dentist', 'Law Firm', 'E-commerce', 'Education', 'Travel & Tourism',
    'Automotive', 'Beauty & Salon', 'Fitness / Gym', 'Software / SaaS', 'Marketing Agency', 'Construction', 'Home Services', 'Finance / Insurance', 'Non-profit', 'Other'];
  var SOCIALS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['x', 'X (Twitter)'], ['youtube', 'YouTube'],
    ['pinterest', 'Pinterest'], ['tiktok', 'TikTok'], ['google_business', 'Google Business profile']];
  var MIX_KINDS = [['brand', 'Brand name', 'Acme Roofing'], ['url', 'Website address', 'acme.com'], ['generic', 'Generic', 'Visit website'],
    ['partial', 'Brand + keyword', 'Acme roofing dubai'], ['exact', 'Exact keyword', 'roof repair']];
  var SOON_TYPES = ['Editorial', 'Niche Edit', 'Resource Page', 'PR', 'HARO', 'Local Citation', 'Social Media', 'Image', 'Infographic', 'PDF', 'Press Release',
    'Broken Link', 'Podcast', 'Sponsor', 'Partner', 'UGC', 'Government', 'EDU', 'Classified', 'Review', 'Testimonial'];
  var AI_PROVIDERS = [['gemini', 'Google Gemini', 'AIza...'], ['openai', 'OpenAI', 'sk-...'], ['anthropic', 'Anthropic (Claude)', 'sk-ant-...']];

  var my = null, openName = '';
  function reset() { my = null; openName = ''; }
  // What a page still needs before the agent can work on it (the same required fields the form enforces).
  function missing(p) {
    var need = [['target_url', 'Page URL'], ['brand', 'Brand'], ['category', 'Category'], ['about', 'About'], ['keywords', 'Keywords'], ['country', 'Country'], ['city', 'City'], ['agent_email', 'Agent email']];
    return need.filter(function (n) { var v = p[n[0]]; return Array.isArray(v) ? !v.length : !String(v || '').trim(); }).map(function (n) { return n[1]; });
  }
  var arr = function (v) { return Array.isArray(v) ? v : []; };
  var joined = function (v, sep) { return Array.isArray(v) ? v.join(sep) : (v || ''); };

  function inp(value, type) { var i = h('input', { type: type || 'text' }); i.value = value === undefined || value === null ? '' : value; return i; }
  function area(value, rows, ph) { var t = h('textarea', { rows: rows, placeholder: ph || '' }); t.value = value || ''; return t; }
  function lab(text, node) { return h('div', null, h('label', { text: text }), node); }
  function sec(title, hint) { var s = h('div', null, h('h3', { text: title })); if (hint) s.appendChild(h('p', { class: 'note', text: hint })); return s; }
  function check(text, on) { var b = h('input', { type: 'checkbox', checked: !!on }); return { label: h('label', { class: 'chk' }, b, text), box: b }; }
  function chip(t, c) { return h('span', { class: 'chip ' + c, text: t }); }

  function load(after) {
    return API.myProjects().then(function (r) {
      if (!r.ok) { toast(r.error, 'err'); return; }
      my = r.data;
      if (after) after();
    });
  }

  /* ---------- AI keys ---------- */
  function aiCard() {
    var st = (my && my.ai_keys) || {}, inputs = {}, clears = {};
    var card = h('div', { class: 'box' }, h('h2', { text: 'My AI Keys (required to run the agent)' }),
      h('p', { class: 'note', text: 'Add your own key and the agent uses it for all your pages. The agent never uses the key of another client or of the owner. It is write-only: after saving, the key is never shown again. You see only the last 4 characters. Leave a box empty to keep what is saved.' }));
    AI_PROVIDERS.forEach(function (pr) {
      var s = st[pr[0]] || {}, i = inp('', 'password');
      i.autocomplete = 'new-password'; i.spellcheck = false; i.placeholder = s.set ? 'Type a new key to replace it' : pr[2];
      inputs[pr[0]] = i;
      card.appendChild(h('label', null, pr[1], h('span', { class: 'aiState ' + (s.set ? 'on' : 'off'), text: s.set ? 'Saved' + (s.hint ? ' ....' + s.hint : '') : 'Not set' })));
      card.appendChild(i);
      if (s.set) { clears[pr[0]] = check('Remove this key', false); card.appendChild(clears[pr[0]].label); }
    });
    card.appendChild(h('p', { class: 'note', text: 'Keys are kept only on the owner\'s PC where the agent runs. Do not share a key you are not allowed to use.' }));
    var sm = h('span', { class: 'saveMsg' }), btn = h('button', { class: 'btn blue', text: 'Save AI keys' });
    btn.onclick = function () {
      var vals = {}, clr = [];
      AI_PROVIDERS.forEach(function (pr) {
        var v = inputs[pr[0]].value.replace(/\s+/g, '');
        if (v) vals[pr[0]] = v; else if (clears[pr[0]] && clears[pr[0]].box.checked) clr.push(pr[0]);
      });
      if (!Object.keys(vals).length && !clr.length) { sm.textContent = 'Type a key or tick Remove first.'; sm.className = 'saveMsg err'; return; }
      btn.disabled = true; sm.textContent = 'Saving...'; sm.className = 'saveMsg';
      API.saveProject({ ai_only: true, ai_keys: vals, ai_clear: clr }).then(function (r) {
        btn.disabled = false;
        AI_PROVIDERS.forEach(function (pr) { inputs[pr[0]].value = ''; });
        if (r.ok) { if (r.data && r.data.ai_keys && my) my.ai_keys = r.data.ai_keys; toast('AI keys saved.', 'ok'); if (card.rebuild) card.rebuild(); }
        else { sm.textContent = r.error; sm.className = 'saveMsg err'; toast(r.error, 'err'); }
      });
    };
    card.appendChild(h('div', { class: 'saveBar' }, btn, sm));
    return card;
  }

  function aiView() {
    var root = h('div', null, h('p', { class: 'note', text: 'Loading...' }));
    function draw() { clear(root); var c = aiCard(); c.rebuild = draw; root.appendChild(c); }
    return { el: root, open: function () { load(draw); } };
  }

  /* ---------- page form ---------- */
  function pageForm(p, isNew, rebuild) {
    p = p || {};
    var card = isNew ? h('div', { class: 'cl' }) : h('details', { class: 'cl' });
    var shortName = p.name ? (String(p.name).indexOf('__') >= 0 ? String(p.name).split('__').slice(1).join('__') : String(p.name)) : '';
    if (isNew) card.appendChild(h('h2', { text: 'Create a new page' }));
    else { card.appendChild(h('summary', { text: (missing(p).length ? '\u26A0 ' : '\u2705 ') + shortName + (p.target_url ? '  |  ' + p.target_url : '') })); if (openName && openName === p.name) card.open = true; }
    var def = (my && my.default_anchor_mix) || { brand: 45, url: 25, generic: 15, partial: 10, exact: 5 };
    var exactMax = (my && my.exact_max) || 15, mixNow = p.anchor_mix || def, f = {};
    var row = function () { return h('div', { class: 'grid2' }, Array.prototype.slice.call(arguments)); };

    f.pg = inp(shortName); f.pg.placeholder = 'home, pricing, blog-post-1'; f.pg.readOnly = !isNew;
    f.url = inp(p.target_url, 'url'); f.url.placeholder = 'https://example.com/page';
    f.br = inp(p.brand); f.cat = inp(p.category); f.cat.setAttribute('list', 'catList'); f.cat.placeholder = 'Pick one or type your own';
    f.tag = inp(p.tagline); f.ab = area(p.about, 4, 'What the business does, who it helps, where it works');
    f.sv = area(joined(p.services, '\n'), 3, 'One service or product per line');
    f.yr = inp(p.year_founded); f.lang = inp(p.language); f.kw = area(joined(p.keywords, ', '), 3, 'roof repair, roofing company dubai');
    var s1 = sec('1. Page and business', 'The page that should receive the backlinks, and what the business is.');
    if (isNew) s1.appendChild(lab('Page name (short, no spaces) *', f.pg));
    s1.append(lab('Page URL (gets the backlinks) *', f.url), row(lab('Brand / business name *', f.br), lab('Category *', f.cat)), lab('Tagline (optional)', f.tag),
      lab('About the business *', f.ab), lab('Services or products (optional)', f.sv), row(lab('Year founded', f.yr), lab('Language', f.lang)), lab('Keywords * (comma separated)', f.kw));
    card.appendChild(s1);

    f.country = inp(p.country); f.state = inp(p.state); f.city = inp(p.city); f.zip = inp(p.postal_code); f.addr = inp(p.address);
    f.phone = inp(p.phone, 'tel'); f.wa = inp(p.whatsapp, 'tel'); f.cmail = inp(p.contact_email, 'email'); f.hours = inp(p.business_hours);
    var s2 = sec('2. Location and contact', 'Directories and listings ask for these. Only enter what you want published.');
    s2.append(row(lab('Country *', f.country), lab('State / region', f.state)), row(lab('City *', f.city), lab('Postal code', f.zip)), lab('Street address', f.addr),
      row(lab('Phone', f.phone), lab('WhatsApp', f.wa)), row(lab('Business email (public)', f.cmail), lab('Opening hours', f.hours)));
    card.appendChild(s2);

    f.fn = inp(p.first_name); f.ln = inp(p.last_name); f.dob = inp(p.birth_date, 'date');
    var s3 = sec('3. Profile name (optional)', 'Used when a site asks for a person behind the profile. Date of birth is only used if a site requires it.');
    s3.append(row(lab('First name', f.fn), lab('Last name', f.ln)), lab('Date of birth', f.dob));
    card.appendChild(s3);

    f.logo = inp(p.logo_url, 'url'); f.banner = inp(p.banner_url, 'url'); f.imgs = area(joined(p.image_urls, '\n'), 3, 'One image link per line (up to 10)');
    var s4 = sec('4. Logo and images (optional)', 'Links to images that are already online (https://). Files are not uploaded here.');
    s4.append(row(lab('Logo link', f.logo), lab('Banner link', f.banner)), lab('Other image links', f.imgs));
    card.appendChild(s4);

    f.soc = {};
    var s5 = sec('5. Social profiles (optional)', 'Full links to your business pages.');
    SOCIALS.forEach(function (s) { f.soc[s[0]] = inp(p.social && p.social[s[0]] ? p.social[s[0]] : '', 'url'); s5.appendChild(lab(s[1], f.soc[s[0]])); });
    card.appendChild(s5);

    f.mix = {};
    var tot = h('p', { class: 'note' });
    function updTotal() {
      var sum = 0; MIX_KINDS.forEach(function (m) { sum += Number(f.mix[m[0]].value) || 0; });
      var over = (Number(f.mix.exact.value) || 0) > exactMax;
      tot.textContent = 'Total: ' + sum + '% (must be 100)' + (over ? '. Exact keyword can be at most ' + exactMax + '%.' : '');
      tot.style.color = sum === 100 && !over ? 'var(--good)' : 'var(--bad)';
    }
    var s6 = sec('6. Anchor text mix', 'How the link text is spread. Exact keywords are limited to ' + exactMax + '% to avoid spam signals.');
    MIX_KINDS.forEach(function (m) {
      var i = inp(mixNow[m[0]] !== undefined ? mixNow[m[0]] : def[m[0]], 'number'); i.min = 0; i.max = 100; i.step = 1;
      i.addEventListener('input', updTotal); f.mix[m[0]] = i; s6.appendChild(lab(m[1] + ' % (e.g. ' + m[2] + ')', i));
    });
    f.an = area(joined(p.anchors, ', '), 2, 'Optional own anchor texts, comma separated');
    s6.append(tot, lab('Your own anchor texts (optional)', f.an));
    card.appendChild(s6); updTotal();

    f.vars = area(joined(p.about_variants, '\n'), 3, 'One different short description per line (up to 5)');
    card.appendChild(sec('7. Different wording (optional)', 'Short descriptions in your own words, one per line, so backlinks read differently.'));
    card.appendChild(f.vars);

    f.em = inp(p.agent_email, 'email'); f.em.placeholder = 'name@gmail.com';
    // The agent's browser runs on the owner's server: a client cannot see or choose it. The saved value (or the Bridge's first choice) is kept.
    var bl = arr(my && my.browsers).length ? my.browsers : ['chrome', 'msedge', 'firefox', 'chromium'];
    f.bs = h('select'); fillSelect(f.bs, bl, null, p.agent_browser && bl.indexOf(p.agent_browser) >= 0 ? p.agent_browser : bl[0]);
    f.pw = inp('', 'password'); f.pw.autocomplete = 'new-password';
    f.pw.placeholder = p.has_password ? 'A password is saved (type a new one to replace it)' : 'Optional: Gmail App Password';
    var clr = check('Remove the saved password', false);
    var s8 = sec('8. Agent email (for sign-ups)', 'The agent signs up on backlink sites with this email. It works on a secure server, so you never need to open a browser for it. Use an email made only for this business, not your personal one.');
    s8.append(lab('Email the agent uses for sign-ups *', f.em),
      h('a', { class: 'btn amber', href: 'https://myaccount.google.com/apppasswords', target: '_blank', rel: 'noopener noreferrer', style: 'margin-top:8px', text: 'Step 1: Create App Password (opens Google)' }),
      h('p', { class: 'note', text: 'Sign in to the agent email (2-Step Verification must be ON), name the password "jeeni 2" and copy the 16 letters. Never use your real Gmail password.' }),
      lab('Step 2: Paste the 16 letters (only if the agent must read verification emails)', f.pw),
      h('p', { class: 'note', text: 'Then press Save changes. It is write-only: nobody can see it again, not even the owner.' }));
    if (p.has_password) s8.appendChild(clr.label);
    s8.appendChild(h('p', { class: 'note', text: 'Without the App Password the agent can still build most backlinks. It only needs it to read email verification codes. It is used for this page only and is never shown to other clients.' }));
    card.appendChild(s8);

    var s10 = sec('9. Backlink types', 'Green types are ready and allowed on your plan. You choose the type when you press Start.');
    var chips = h('div', { class: 'chips' }), okm = arr(my && my.plan_methods);
    arr(my && my.agent_methods).forEach(function (m) { chips.appendChild(okm.indexOf(m) >= 0 ? chip(methodLabel(m), 'ok') : chip(methodLabel(m) + ' (upgrade)', 'no')); });
    SOON_TYPES.forEach(function (t) { chips.appendChild(chip(t + ' (soon)', '')); });
    s10.appendChild(chips); card.appendChild(s10);

    var sm = h('span', { class: 'saveMsg' });
    function say(t, k) { sm.textContent = t || ''; sm.className = 'saveMsg ' + (k || ''); }
    var save = h('button', { class: 'btn green', text: isNew ? 'Create page' : 'Save changes' });
    save.onclick = function () {
      var errs = [], first = null;
      [f.pg, f.url, f.br, f.cat, f.ab, f.kw, f.country, f.city, f.em].forEach(function (n) { n.classList.remove('bad'); });
      [[isNew, 'Page name', f.pg], [true, 'Page URL', f.url], [true, 'Brand', f.br], [true, 'Category', f.cat], [true, 'About', f.ab], [true, 'Keywords', f.kw],
        [true, 'Country', f.country], [true, 'City', f.city], [true, 'Agent email', f.em]].forEach(function (c) {
        if (c[0] && !String(c[2].value).trim()) { errs.push(c[1]); c[2].classList.add('bad'); first = first || c[2]; }
      });
      if (errs.length) { say('Please fill in: ' + errs.join(', '), 'err'); toast('Please fill in: ' + errs.join(', '), 'err'); first.focus(); return; }
      var mix = {}, sum = 0, bad = false;
      MIX_KINDS.forEach(function (m) { var v = Number(f.mix[m[0]].value); if (f.mix[m[0]].value === '' || Math.round(v) !== v || v < 0 || v > 100) bad = true; mix[m[0]] = v; sum += v; });
      if (bad) { say('Anchor percentages must be whole numbers from 0 to 100', 'err'); return; }
      if (sum !== 100) { say('Anchor percentages add up to ' + sum + ', they must add up to 100', 'err'); return; }
      if (mix.exact > exactMax) { say('Exact keyword anchors can be at most ' + exactMax + '%', 'err'); return; }
      var social = {}; SOCIALS.forEach(function (s) { social[s[0]] = f.soc[s[0]].value.trim(); });
      var t = function (n) { return n.value.trim(); };
      var payload = { page: isNew ? f.pg.value : p.name, target_url: t(f.url), brand: t(f.br), category: t(f.cat), tagline: t(f.tag), about: f.ab.value, services: f.sv.value,
        year_founded: t(f.yr), language: t(f.lang), keywords: f.kw.value, country: t(f.country), state: t(f.state), city: t(f.city), postal_code: t(f.zip), address: t(f.addr),
        phone: t(f.phone), whatsapp: t(f.wa), contact_email: t(f.cmail), business_hours: t(f.hours), first_name: t(f.fn), last_name: t(f.ln), birth_date: f.dob.value,
        logo_url: t(f.logo), banner_url: t(f.banner), image_urls: f.imgs.value, social: social, anchor_mix: mix, anchors: f.an.value, about_variants: f.vars.value,
        agent_email: t(f.em), agent_browser: f.bs.value };
      if (f.pw.value) payload.app_password = f.pw.value;
      if (clr.box.checked && !f.pw.value) payload.clear_password = true;
      save.disabled = true; say('Saving...');
      API.saveProject(payload).then(function (r) {
        save.disabled = false; f.pw.value = '';
        if (r.ok) {
          openName = (r.data && r.data.project) || '';
          rebuild(true);
          if (isNew && window.BAPApp && window.BAPApp.go && r.data && r.data.project) {
            toast('Page created. Now add the websites for it.', 'ok');
            window.BAPApp.setProject(r.data.project); window.BAPApp.go('sites');      // next step: Backlink Sites, with this page selected
          } else toast(isNew ? 'Page created.' : 'Saved.', 'ok');
        }
        else { say(r.error, 'err'); toast(r.error, 'err'); }
      });
    };
    var bar = h('div', { class: 'saveBar' }, save, sm);
    if (!isNew) {
      var del = h('button', { class: 'btn red', style: 'margin-left:auto', text: 'Delete this page' });
      del.onclick = function () {
        if (!confirm('Delete the page "' + shortName + '"? Its details are removed and the agent stops using it. This cannot be undone.')) return;
        del.disabled = true; say('Deleting...');
        API.deleteProject(p.name).then(function (r) {
          del.disabled = false;
          if (r.ok) { openName = ''; toast('Page deleted.', 'ok'); rebuild(true); } else { say(r.error, 'err'); toast(r.error, 'err'); }
        });
      };
      bar.appendChild(del);
    }
    card.appendChild(bar);
    return card;
  }

  function pagesView() {
    var root = h('div', null, h('p', { class: 'note', text: 'Loading...' }));
    function draw() {
      clear(root);
      var list = arr(my.projects), max = my.max_pages, dl = h('datalist', { id: 'catList' });
      CATEGORIES.forEach(function (c) { dl.appendChild(h('option', { value: c })); });
      root.append(dl, h('div', { class: 'box' }, h('h2', { text: 'My Pages & Details' }),
        h('p', { class: 'note', text: 'Add your own AI key first (AI Keys tab), then fill in one page and press Create page. Fields marked * are required. Your ' + (my.plan || '') + ' plan allows ' + (max || 'many') + ' page(s); you have ' + list.length + '. Delete a page you no longer need to free a slot.' })));
      list.forEach(function (p) { root.appendChild(pageForm(p, false, reload)); });
      if (!max || list.length < max) root.appendChild(pageForm(null, true, reload));
      else root.appendChild(h('p', { class: 'note', text: 'You reached your plan limit. Contact the owner on WhatsApp to add more pages.' }));
    }
    function reload(refreshSummary) { load(draw).then(function () { if (refreshSummary && window.BAPApp) window.BAPApp.refresh(); }); }
    return { el: root, open: function () { load(draw); } };
  }

  return { aiView: aiView, pagesView: pagesView, reset: reset, missing: missing };
})();
