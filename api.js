// Talks to the existing Bridge (sheets_bridge.py). Same headers as callNgrok_() in Code.gs.
// The Bridge address comes from Remote.bridge() (signed remote config, or BRIDGE_URL from config.js).
// Returns { ok:true, data } or { ok:false, error, code }. Never throws.
var API = {
  async call(method, path, body, again) {
    var c = Auth.cred;
    if (!c || !c.key) return { ok: false, error: 'Please log in first', code: 401 };
    var headers = { 'X-Bridge-Key': c.key, 'ngrok-skip-browser-warning': 'true' };
    if (c.email) headers['X-Bridge-Email'] = c.email;
    var opt = { method: method, headers: headers, cache: 'no-store', redirect: 'error' };
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, BAP_CONFIG.TIMEOUT_MS);
    opt.signal = ctl.signal;
    var base = await Remote.bridge();
    try {
      var res = await fetch(base + path, opt);
      var text = await res.text(), data = null;
      try { data = JSON.parse(text); } catch (e) { data = null; }
      if (!data || typeof data !== 'object') {
        return { ok: false, code: res.status, error: 'No valid reply from the PC (code ' + res.status + '). The agent PC or the tunnel may be off.' };
      }
      if (res.status !== 200 || data.ok === false) {
        return { ok: false, code: res.status, error: Notes.en(data.error || 'Command did not reach the agent') + ' (code ' + res.status + ')' };
      }
      return { ok: true, data: data, code: 200 };
    } catch (e) {
      // The address may have changed: fetch the signed config again and retry ONCE on the new address.
      if (!again && BAP_CONFIG.CONFIG_URL) {
        clearTimeout(t);
        await Remote.load(true);
        var next = await Remote.bridge();
        if (next !== base) return API.call(method, path, body, true);
      }
      var why = e && e.name === 'AbortError' ? 'timeout' : 'no connection';
      return { ok: false, code: 0, offline: true, error: 'Could not connect to the agent PC (' + why + '). Check that the PC, the agent and the tunnel are on.' };
    } finally { clearTimeout(t); }
  },
  get(path) { return this.call('GET', path); },
  post(path, body) { return this.call('POST', path, body || {}); },

  // One method per existing Bridge route that a client may use (names match Code.gs).
  summary() { return this.get('/v1/summary'); },
  links() { return this.get('/v1/links'); },
  myProjects() { return this.get('/v1/my_projects'); },
  start(project, dry, limit, method, retry) {
    var b = { project: project, dry: dry !== false, limit: limit, method: method || 'auto' };
    if (retry === true) b.retry = true;       // also take sites that failed or were stopped before
    return this.post('/v1/start', b);
  },
  // Start that does not get stuck after a STOP: waits for the old windows to close, and offers to retry failed/stopped sites.
  async startSmart(project, dry, limit, method) {
    var r = await this.start(project, dry, limit, method);
    if (r.ok) return r;
    if (/no new site left/i.test(r.error) && typeof confirm === 'function' &&
        confirm('No new site is waiting.\n\nStart again with the sites that failed or were stopped earlier?')) return this.start(project, dry, limit, method, true);
    if (/still closing|already|busy/i.test(r.error)) {
      await new Promise(function (res) { setTimeout(res, 3000); });
      return this.start(project, dry, limit, method);
    }
    return r;
  },
  stop() { return this.post('/v1/stop', {}); },
  website(project, action) { return this.post('/v1/website', { project: project, action: action }); },
  approve(job, aid, ok, text) { return this.post('/v1/approve', { id: job, aid: aid, ok: ok === true, text: text }); },
  answer(id, values) { return this.post('/v1/answer', { id: id, values: values }); },
  cont(id) { return this.post('/v1/continue', { id: id }); },
  sitesList(project) { return this.post('/v1/sites_list', { project: project }); },
  // Needs the Bridge route /v1/sites_remove. Without it the panel only hides the site (see sites.js).
  sitesRemove(project, rows) { return this.post('/v1/sites_remove', { project: project, sites: rows.map(function (r) { return r.url + (r.method ? ' | ' + r.method : ''); }) }); },
  sitesSync(project, sites) { return this.post('/v1/sites_sync', { project: project, sites: sites }); },
  saveProject(p) { return this.post('/v1/project_save', p || {}); },
  deleteProject(project) { return this.post('/v1/project_delete', { project: project }); },
  openLogin(project) { return this.post('/v1/project_login', { project: project }); }
};
