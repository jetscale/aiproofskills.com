/* "Is my stack AI-proof?" - runs entirely in the browser; no data leaves the page. */
(function () {
  'use strict';
  var root = document.getElementById('tool');
  if (!root) return;
  var picker = document.getElementById('picker');
  var result = document.getElementById('result');
  var search = document.getElementById('q');
  var VAL = { low: 0, medium: 50, high: 100 };
  var LABEL = { low: 'Low exposure', medium: 'Medium exposure', high: 'High exposure' };
  var MARK = { low: '●', medium: '◆', high: '▲' };
  var data;
  var selected = new Set();

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function pct(x) { return (x * 100 < 1 ? (x * 100).toFixed(2) : (x * 100).toFixed(1)) + '%'; }

  function readUrl() {
    var s = new URLSearchParams(location.search).get('s');
    if (!s) return;
    var known = {};
    data.skills.forEach(function (k) { known[k.s] = true; });
    s.split(',').forEach(function (slug) { if (known[slug]) selected.add(slug); });
  }
  function writeUrl() {
    history.replaceState(null, '', selected.size ? location.pathname + '?s=' + Array.from(selected).join(',') : location.pathname);
  }

  function renderPicker() {
    picker.textContent = '';
    var byGroup = {};
    data.skills.forEach(function (k) { (byGroup[k.g] = byGroup[k.g] || []).push(k); });
    Object.keys(data.groups).forEach(function (g) {
      if (!byGroup[g]) return;
      var fs = el('fieldset', { 'data-group': g });
      fs.appendChild(el('legend', null, data.groups[g]));
      var box = el('div', { 'class': 'pick' });
      byGroup[g].forEach(function (k) {
        var id = 'sk-' + k.s;
        var lab = el('label', { 'for': id, 'data-name': k.n.toLowerCase() });
        var cb = el('input', { type: 'checkbox', id: id, value: k.s });
        cb.checked = selected.has(k.s);
        cb.addEventListener('change', function () {
          if (cb.checked) selected.add(k.s); else selected.delete(k.s);
          writeUrl();
          renderResult();
        });
        lab.appendChild(cb);
        lab.appendChild(el('span', null, k.n));
        lab.appendChild(el('span', { 'class': 'muted', 'aria-hidden': 'true' }, MARK[k.l]));
        box.appendChild(lab);
      });
      fs.appendChild(box);
      picker.appendChild(fs);
    });
  }

  function filter() {
    var q = search.value.trim().toLowerCase();
    var groups = picker.querySelectorAll('fieldset');
    Array.prototype.forEach.call(groups, function (fs) {
      var any = false;
      Array.prototype.forEach.call(fs.querySelectorAll('label'), function (lab) {
        var show = !q || lab.getAttribute('data-name').indexOf(q) !== -1;
        lab.hidden = !show;
        if (show) any = true;
      });
      fs.hidden = !any;
    });
  }

  function renderResult() {
    result.textContent = '';
    var chosen = data.skills.filter(function (k) { return selected.has(k.s); });
    if (!chosen.length) { result.appendChild(el('p', { 'class': 'muted' }, 'Pick at least one skill to see a result.')); return; }
    var w = 0, sum = 0;
    chosen.forEach(function (k) { w += k.j; sum += k.j * VAL[k.l]; });
    var idx = Math.round(sum / w);
    var verdict = idx < 35 ? 'Mostly resilient' : idx > 65 ? 'Highly exposed' : 'Mixed';
    result.appendChild(el('h2', null, 'Your stack: ' + verdict));
    result.appendChild(el('p', { 'class': 'big' }, 'Exposure index ' + idx + ' / 100'));
    result.appendChild(el('p', null, 'Demand-weighted across ' + chosen.length + ' skill' + (chosen.length > 1 ? 's' : '') + '. 0 means every skill is low exposure, 100 means every skill is high exposure. It describes your skills in today’s postings, not you.'));

    var counts = { low: 0, medium: 0, high: 0 };
    chosen.forEach(function (k) { counts[k.l]++; });
    result.appendChild(el('p', null, MARK.low + ' ' + counts.low + ' low   ' + MARK.medium + ' ' + counts.medium + ' medium   ' + MARK.high + ' ' + counts.high + ' high'));

    var top = chosen.slice().sort(function (a, b) { return b.j - a.j; }).slice(0, 3);
    result.appendChild(el('h3', null, 'Most demanded in your stack'));
    var ul = el('ul');
    top.forEach(function (k) {
      var li = el('li');
      li.appendChild(el('a', { href: '/skills/' + k.s + '/' }, k.n));
      li.appendChild(document.createTextNode(': ' + pct(k.p) + ' of ' + data.jobCount.toLocaleString('en-US') + ' postings, ' + LABEL[k.l].toLowerCase()));
      ul.appendChild(li);
    });
    result.appendChild(ul);

    var groups = {};
    chosen.forEach(function (k) { groups[k.g] = true; });
    var adj = data.skills.filter(function (k) { return k.l === 'low' && groups[k.g] && !selected.has(k.s); }).slice(0, 5);
    if (adj.length) {
      result.appendChild(el('h3', null, 'Low-exposure skills next to your stack'));
      var ul2 = el('ul');
      adj.forEach(function (k) {
        var li = el('li');
        li.appendChild(el('a', { href: '/skills/' + k.s + '/' }, k.n));
        li.appendChild(document.createTextNode(': ' + pct(k.p) + ' of postings (' + data.groups[k.g] + ')'));
        ul2.appendChild(li);
      });
      result.appendChild(ul2);
    }
    result.appendChild(el('p', { 'class': 'muted' }, 'Based on ' + data.jobCount.toLocaleString('en-US') + ' postings from ' + data.companyCount + ' employers, snapshot ' + data.generatedAt.slice(0, 10) + '. Exposure levels are our editorial estimate.'));

    result.appendChild(el('label', { 'for': 'share' }, 'Shareable link (contains only the skill names you ticked)'));
    var inp = el('input', { id: 'share', type: 'text', readonly: 'readonly' });
    inp.value = location.origin + location.pathname + '?s=' + Array.from(selected).join(',');
    inp.addEventListener('focus', function () { inp.select(); });
    result.appendChild(inp);
  }

  fetch(root.getAttribute('data-src'))
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (d) {
      data = d;
      readUrl();
      renderPicker();
      renderResult();
      search.addEventListener('input', filter);
    })
    .catch(function () {
      picker.textContent = '';
      picker.appendChild(el('p', { 'class': 'callout' }, 'Could not load the skill data. Please reload the page.'));
    });
})();
