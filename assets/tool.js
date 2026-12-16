/* "Is my stack AI-proof?" - guided 3-step check. Runs in the browser; only the optional GitHub import
   contacts api.github.com (directly from the browser, on click). Nothing is sent to us. */
(function () {
  'use strict';
  var root = document.getElementById('tool');
  if (!root) return;
  var $ = function (id) { return document.getElementById(id); };
  var IMPACT = { low: 'Mostly human work', medium: 'AI-assisted', high: 'Heavily AI-assisted', ai: 'AI skill itself' };
  // Common spellings -> our skill names (used only when that skill exists in the data).
  var ALIASES = {
    'js': 'JavaScript', 'javascript': 'JavaScript', 'ts': 'TypeScript', 'k8s': 'Kubernetes', 'golang': 'Go',
    'postgres': 'PostgreSQL', 'postgresql': 'PostgreSQL', 'psql': 'PostgreSQL', 'gcp': 'GCP', 'google cloud': 'GCP',
    'amazon web services': 'AWS', 'ms azure': 'Azure', 'reactjs': 'React', 'react.js': 'React', 'nodejs': 'Node.js',
    'node': 'Node.js', 'vue': 'Vue', 'vuejs': 'Vue', 'ml': 'Machine Learning', 'llm': 'LLMs', 'genai': 'LLMs',
    'ci/cd': 'CI/CD', 'cicd': 'CI/CD', 'tf': 'Terraform', 'hcl': 'Terraform', 'dockerfile': 'Docker',
    'jupyter notebook': 'Python', 'shell': 'Bash', 'powershell': 'PowerShell', 'c#': 'C#', 'csharp': 'C#',
    'c++': 'C++', 'cpp': 'C++', 'objective-c': 'Objective-C', 'sfdc': 'Salesforce', 'mssql': 'SQL Server'
  };
  var data, bySlug = {}, byLower = {}, selected = [];

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function pct(x) { return (x * 100 < 1 ? (x * 100).toFixed(1) : Math.round(x * 100)) + '%'; }
  function oneIn(p) { return p > 0 ? '1 in ' + Math.max(1, Math.round(1 / p)).toLocaleString('en-US') : 'rarely'; }
  function tier(r) { return r <= 20 ? 'Very high demand' : r <= 80 ? 'Solid demand' : 'Niche demand'; }
  function resolve(name) {
    var k = String(name).trim().toLowerCase();
    if (!k) return null;
    if (byLower[k]) return byLower[k];
    if (ALIASES[k] && byLower[ALIASES[k].toLowerCase()]) return byLower[ALIASES[k].toLowerCase()];
    var nodot = k.replace(/[.\s]/g, '');
    return byLower[nodot] || null;
  }
  function add(slug) { if (bySlug[slug] && selected.indexOf(slug) < 0) selected.push(slug); }
  function setMany(slugs, replace) {
    if (replace) selected = [];
    slugs.forEach(add);
    update();
  }
  function update() { writeUrl(); renderStack(); renderAlso(); renderResult(); }

  function readUrl() {
    var q = new URLSearchParams(location.search);
    (q.get('s') || '').split(',').forEach(function (s) { if (s) add(s); });
    var role = q.get('role');
    if (role) data.roles.forEach(function (r) { if (r.s === role) r.k.forEach(add); });
    var from = q.get('from');
    if (from === 'github') showTab('github');
    if (from === 'paste') showTab('paste');
  }
  function writeUrl() {
    history.replaceState(null, '', selected.length ? location.pathname + '?s=' + selected.join(',') : location.pathname);
  }

  // ---- step 1: tabs
  var TABS = ['role', 'github', 'paste'];
  function showTab(id) {
    TABS.forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', t === id ? 'true' : 'false');
      $('p-' + t).hidden = t !== id;
    });
  }
  TABS.forEach(function (t) { $('tab-' + t).addEventListener('click', function () { showTab(t); }); });

  function renderRoles() {
    var ul = $('rolelist');
    data.roles.forEach(function (r) {
      var li = el('li'), b = el('button', { type: 'button' }, r.n);
      b.addEventListener('click', function () { setMany(r.k, true); $('st2').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  // GitHub import: public repos only, unauthenticated API (60 requests/hour per IP).
  $('ghgo').addEventListener('click', function () {
    var u = $('gh').value.trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//, '').split('/')[0];
    var msg = $('ghmsg');
    if (!/^[A-Za-z0-9-]{1,39}$/.test(u)) { msg.textContent = 'Please enter a valid GitHub username.'; return; }
    msg.textContent = 'Reading public repositories…';
    fetch('https://api.github.com/users/' + encodeURIComponent(u) + '/repos?per_page=100&sort=pushed', { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) {
        if (r.status === 404) throw new Error('No GitHub user with that name.');
        if (r.status === 403) throw new Error('GitHub rate limit reached; try again in an hour or use another option.');
        if (!r.ok) throw new Error('GitHub answered ' + r.status + '.');
        return r.json();
      })
      .then(function (repos) {
        var count = {};
        repos.filter(function (x) { return !x.fork; }).forEach(function (x) {
          [x.language].concat(x.topics || []).forEach(function (t) {
            if (!t) return;
            var k = resolve(String(t).replace(/-/g, ' ')) || resolve(t);
            if (k) count[k] = (count[k] || 0) + 1;
          });
        });
        var found = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 12);
        if (!found.length) { msg.textContent = 'No skills we track found in the public repositories. Try your role or CV instead.'; return; }
        msg.textContent = 'Found ' + found.length + ' skill' + (found.length > 1 ? 's' : '') + ' in ' + repos.length + ' repositories. Adjust them in step 2.';
        setMany(found, true);
      })
      .catch(function (e) { msg.textContent = e.message || 'Could not reach GitHub.'; });
  });

  // CV / LinkedIn paste: match names and aliases as whole words, locally.
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  $('cvgo').addEventListener('click', function () {
    var text = $('cv').value;
    var found = [];
    var terms = data.skills.map(function (k) { return [k.n, k.s, false]; });
    Object.keys(ALIASES).forEach(function (a) { var t = byLower[ALIASES[a].toLowerCase()]; if (t) terms.push([a, t, true]); });
    terms.forEach(function (pair) {
      var name = pair[0];
      if (name.length < 2) return; // single letters (R, C) are too ambiguous in free text
      var short = name.length <= 2 && !pair[2];
      var re = new RegExp('(^|[^A-Za-z0-9+#.])' + escRe(name) + '(?![A-Za-z0-9+#])', short ? '' : 'i');
      if (re.test(text) && found.indexOf(pair[1]) < 0) found.push(pair[1]);
    });
    $('cvmsg').textContent = found.length ? 'Found ' + found.length + ' skills. Adjust them in step 2.' : 'No skills we track found. Try adding them in step 2.';
    if (found.length) setMany(found, true);
  });

  // ---- step 2: stack chips, search, suggestions
  function renderStack() {
    var ul = $('stack');
    ul.textContent = '';
    if (!selected.length) { ul.appendChild(el('li', { 'class': 'muted empty' }, 'No skills yet.')); return; }
    selected.forEach(function (slug) {
      var k = bySlug[slug], li = el('li');
      li.appendChild(el('span', null, k.n));
      var x = el('button', { type: 'button', 'aria-label': 'Remove ' + k.n }, '×');
      x.addEventListener('click', function () { selected.splice(selected.indexOf(slug), 1); update(); });
      li.appendChild(x); ul.appendChild(li);
    });
  }
  function renderSugg() {
    var q = $('q').value.trim().toLowerCase(), ul = $('sugg');
    ul.textContent = '';
    if (!q) return;
    data.skills.filter(function (k) { return selected.indexOf(k.s) < 0 && k.n.toLowerCase().indexOf(q) !== -1; }).slice(0, 8).forEach(function (k) {
      var li = el('li'), b = el('button', { type: 'button' }, '+ ' + k.n);
      b.addEventListener('click', function () { add(k.s); $('q').value = ''; ul.textContent = ''; update(); $('q').focus(); });
      li.appendChild(b); ul.appendChild(li);
    });
  }
  $('q').addEventListener('input', renderSugg);
  $('q').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { var b = $('sugg').querySelector('button'); if (b) { e.preventDefault(); b.click(); } }
  });

  function nextSkills(n) {
    var score = {}, why = {};
    selected.forEach(function (slug) {
      (bySlug[slug].co || []).forEach(function (c) {
        if (selected.indexOf(c[0]) >= 0 || !bySlug[c[0]]) return;
        score[c[0]] = (score[c[0]] || 0) + c[1];
        if (!why[c[0]] || c[1] > why[c[0]][1]) why[c[0]] = [slug, c[1]];
      });
    });
    return Object.keys(score).sort(function (a, b) { return score[b] - score[a]; }).slice(0, n).map(function (s) { return { s: s, why: why[s] }; });
  }
  function renderAlso() {
    var box = $('also');
    box.textContent = '';
    var nx = nextSkills(6);
    if (!nx.length) return;
    box.appendChild(el('p', { 'class': 'pick-h' }, 'Often used with your stack (click to add):'));
    var ul = el('ul', { 'class': 'sugg' });
    nx.forEach(function (x) {
      var li = el('li'), b = el('button', { type: 'button' }, '+ ' + bySlug[x.s].n);
      b.addEventListener('click', function () { add(x.s); update(); });
      li.appendChild(b); ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  // ---- step 3: plain answer
  function renderResult() {
    var res = $('result');
    res.textContent = '';
    var chosen = selected.map(function (s) { return bySlug[s]; });
    if (!chosen.length) { res.appendChild(el('p', { 'class': 'muted' }, 'Start with step 1 to see your answer.')); return; }
    var hi = chosen.filter(function (k) { return k.r <= 20; }).length;
    var heavy = chosen.filter(function (k) { return k.l === 'high'; });
    var human = chosen.filter(function (k) { return k.l === 'low' || k.l === 'ai'; });
    var headline = hi >= Math.ceil(chosen.length / 2) ? 'Your stack is in strong demand.' : hi ? 'Your stack has some high-demand skills.' : 'Your stack is mostly specialist.';
    res.appendChild(el('h3', { 'class': 'answer' }, headline));
    var advice = heavy.length > chosen.length / 2
      ? 'Most of your skills are heavily AI-assisted: employers increasingly expect AI tools on top of them. Your edge is design, review and owning results, plus one of the skills below.'
      : human.length > chosen.length / 2
        ? 'Most of your skills are still mostly human work: steady ground. Adding an AI-related skill below keeps you ahead.'
        : 'Your mix is balanced: some skills are being reshaped by AI, others are steady. The skills below strengthen it most.';
    res.appendChild(el('p', null, advice));

    var tbl = el('table');
    var th = el('thead'), tr = el('tr');
    ['Skill', 'Demand', 'In job ads', 'AI impact'].forEach(function (h) { tr.appendChild(el('th', { scope: 'col' }, h)); });
    th.appendChild(tr); tbl.appendChild(th);
    var tb = el('tbody');
    chosen.slice().sort(function (a, b) { return a.r - b.r; }).forEach(function (k) {
      var r = el('tr'), name = el('th', { scope: 'row' });
      name.appendChild(el('a', { href: '/skills/' + k.s + '/' }, k.n));
      r.appendChild(name);
      r.appendChild(el('td', null, tier(k.r)));
      r.appendChild(el('td', null, oneIn(k.p)));
      var td = el('td'); td.appendChild(el('span', { 'class': 'badge lvl-' + k.l }, IMPACT[k.l])); r.appendChild(td);
      tb.appendChild(r);
    });
    tbl.appendChild(tb); res.appendChild(tbl);

    var nx = nextSkills(3);
    if (nx.length) {
      res.appendChild(el('h3', null, 'Your best next skills'));
      var ol = el('ol', { 'class': 'next' });
      nx.forEach(function (x) {
        var li = el('li');
        li.appendChild(el('a', { href: '/skills/' + x.s + '/' }, bySlug[x.s].n));
        li.appendChild(document.createTextNode(': asked for in ' + pct(x.why[1]) + ' of job ads that want ' + bySlug[x.why[0]].n + ' (' + tier(bySlug[x.s].r).toLowerCase() + ', ' + IMPACT[bySlug[x.s].l].toLowerCase() + ').'));
        ol.appendChild(li);
      });
      res.appendChild(ol);
    }
    res.appendChild(el('p', { 'class': 'muted' }, 'Based on ' + data.jobCount.toLocaleString('en-US') + ' job ads from ' + data.companyCount + ' employers, snapshot ' + data.generatedAt.slice(0, 10) + '. Describes skills in job ads, not you.'));
    res.appendChild(el('label', { 'for': 'share' }, 'Link to this result (contains only the skill names)'));
    var inp = el('input', { id: 'share', type: 'text', readonly: 'readonly' });
    inp.value = location.origin + location.pathname + '?s=' + selected.join(',');
    inp.addEventListener('focus', function () { inp.select(); });
    res.appendChild(inp);
  }

  fetch(root.getAttribute('data-src'))
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (d) {
      data = d;
      data.skills.forEach(function (k) { bySlug[k.s] = k; byLower[k.n.toLowerCase()] = k.s; byLower[k.n.toLowerCase().replace(/[.\s]/g, '')] = byLower[k.n.toLowerCase().replace(/[.\s]/g, '')] || k.s; });
      renderRoles();
      readUrl();
      update();
    })
    .catch(function () { $('result').textContent = 'Could not load the skill data. Please reload the page.'; });
})();
