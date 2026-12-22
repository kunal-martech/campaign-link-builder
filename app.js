/* Campaign Link Builder: browser glue only. All logic lives in links.js (CampaignLinks). */
(function () {
  'use strict';

  var STORE_KEY = 'clb.convention.v1';
  var MAX_ROWS = 500;
  var CSV_BUILD_COLS = ['url', 'source', 'medium', 'campaign', 'term', 'content', 'tagged_url', 'channel', 'status', 'issues'];
  var CSV_AUDIT_COLS = ['url', 'source', 'medium', 'campaign', 'channel', 'status', 'issues'];
  // CSV uses the same status words and issue format as cli.js.
  var CSV_STATUS = { OK: 'ok', Warnings: 'warning', Error: 'error' };
  function issueText(issues) {
    return issues.map(function (x) { return x.severity + ': ' + (x.message || x.code); }).join(' | ');
  }

  var SAMPLE_BUILD = [
    'url,source,medium,campaign,term,content',
    'https://example.com/spring,Facebook,paid social,Spring Sale 2026,,carousel ad',
    'https://example.com/spring,newsletter,email,Spring Sale 2026,,header button',
    'example.com/pricing,google,cpc,Brand Search,running shoes,headline a',
    'http://example.com/blog?ref=nav#top,linkedin,social,Launch Week,,',
    'https://example.com/offer,newsletter,cpc,,,'
  ].join('\n');

  var SAMPLE_AUDIT = [
    'https://example.com/spring?utm_source=facebook&utm_medium=paid_social&utm_campaign=spring-sale',
    'https://example.com/spring?utm_source=Facebook&utm_medium=Paid Social&utm_campaign=Spring_Sale',
    'https://example.com/pricing?utm_source=google&utm_medium=cpc',
    'https://example.com/blog#top?utm_source=newsletter&utm_medium=email&utm_campaign=launch',
    'https://example.com/about',
    'https://example.com/promo?utm_source=email&utm_source=newsletter&utm_medium=email&utm_campaign=promo',
    'http://example.com/old?utm_source=bing&utm_medium=cpc&utm_campaign=brand'
  ].join('\n');

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    return n;
  }

  function clear(node) { while (node.firstChild) { node.removeChild(node.firstChild); } }

  var CL = window.CampaignLinks;
  if (!CL) { $('load-error').hidden = false; return; }

  /* ---------- convention ---------- */
  var convention = loadConvention();

  function loadConvention() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }
    return CL.normalizeConvention(saved && typeof saved === 'object' ? saved : {});
  }

  function fillConventionForm(c) {
    var radios = document.getElementsByName('separator');
    for (var i = 0; i < radios.length; i++) { radios[i].checked = radios[i].value === c.separator; }
    $('conv-lowercase').checked = !!c.lowercase;
    $('conv-sources').value = c.allowedSources.join('\n');
    $('conv-mediums').value = c.allowedMediums.join('\n');
    $('conv-enforce').value = c.enforceAllowed;
  }

  function splitList(text) {
    return text.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function readConventionForm() {
    var sep = '-';
    var radios = document.getElementsByName('separator');
    for (var i = 0; i < radios.length; i++) { if (radios[i].checked) { sep = radios[i].value; } }
    return CL.normalizeConvention({
      separator: sep,
      lowercase: $('conv-lowercase').checked,
      allowedSources: splitList($('conv-sources').value),
      allowedMediums: splitList($('conv-mediums').value),
      enforceAllowed: $('conv-enforce').value
    });
  }

  function setConvStatus(msg, isErr) {
    var s = $('conv-status');
    s.textContent = msg;
    s.className = 'status' + (isErr ? ' err' : '');
  }

  fillConventionForm(convention);

  $('convention-form').addEventListener('submit', function (e) {
    e.preventDefault();
    convention = readConventionForm();
    fillConventionForm(convention);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(convention));
      setConvStatus('Convention saved in this browser.');
    } catch (err) {
      setConvStatus('Applied for this session, but your browser blocked saving.', true);
    }
  });

  $('conv-reset').addEventListener('click', function () {
    convention = CL.normalizeConvention({});
    fillConventionForm(convention);
    try { localStorage.removeItem(STORE_KEY); } catch (err) { /* ignore */ }
    setConvStatus('Reset to defaults.');
  });

  /* ---------- tabs ---------- */
  var tabs = [$('tab-build'), $('tab-audit')];

  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) { tab.focus(); }
  }

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t, false); });
    t.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') { next = tabs[(i + 1) % tabs.length]; }
      else if (e.key === 'ArrowLeft') { next = tabs[(i - 1 + tabs.length) % tabs.length]; }
      else if (e.key === 'Home') { next = tabs[0]; }
      else if (e.key === 'End') { next = tabs[tabs.length - 1]; }
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  /* ---------- shared rendering ---------- */
  function statusOf(issues) {
    var s = 'OK';
    for (var i = 0; i < issues.length; i++) {
      if (issues[i].severity === 'error') { return 'Error'; }
      if (issues[i].severity === 'warning') { s = 'Warnings'; }
    }
    return s;
  }

  function badge(status) {
    var cls = status === 'OK' ? 'ok' : (status === 'Error' ? 'err' : 'warn');
    return el('span', 'badge ' + cls, status);
  }

  function issuesCell(issues) {
    var td = el('td');
    if (!issues.length) { td.textContent = 'None'; return td; }
    var ul = el('ul', 'issues');
    issues.forEach(function (it) {
      var li = el('li');
      var label = it.severity === 'error' ? 'Error' : (it.severity === 'warning' ? 'Warning' : 'Note');
      li.appendChild(el('span', 'sev sev-' + (it.severity || 'info'), label + ': '));
      li.appendChild(document.createTextNode((it.field ? it.field + ': ' : '') + (it.message || it.code || '')));
      ul.appendChild(li);
    });
    td.appendChild(ul);
    return td;
  }

  function renderListIssues(container, listIssues) {
    clear(container);
    if (!listIssues || !listIssues.length) { return; }
    var box = el('div', 'list-issues');
    box.appendChild(el('h4', null, 'Issues across the whole list'));
    var ul = el('ul', 'issues');
    listIssues.forEach(function (it) {
      var li = el('li');
      var label = it.severity === 'error' ? 'Error' : (it.severity === 'warning' ? 'Warning' : 'Note');
      li.appendChild(el('span', 'sev sev-' + (it.severity || 'info'), label + ': '));
      li.appendChild(document.createTextNode(it.message || it.code || ''));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    container.appendChild(box);
  }

  function renderSummary(node, s) {
    node.textContent = s.total + ' link' + (s.total === 1 ? '' : 's') + ': ' +
      s.ok + ' OK, ' + s.warnings + ' with warnings, ' + s.errors + ' with errors.';
  }

  function setNote(node, shown, total) {
    if (total > shown) {
      node.textContent = 'Showing ' + shown + ' of ' + total + ' — download CSV for all.';
      node.hidden = false;
    } else { node.hidden = true; node.textContent = ''; }
  }

  var liveTimer = null;
  function announce(msg) {
    var live = $('copy-live');
    live.textContent = '';
    window.setTimeout(function () { live.textContent = msg; }, 30);
    window.clearTimeout(liveTimer);
    liveTimer = window.setTimeout(function () { live.textContent = ''; }, 2500);
  }

  function fallbackCopy(text) {
    var ta = el('textarea', 'copy-fallback');
    ta.value = text;
    ta.setAttribute('aria-hidden', 'true');
    ta.tabIndex = -1;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text, btn) {
    function done(ok) {
      announce(ok ? 'Copied' : 'Copy failed. Select the link and copy it manually.');
      if (ok) {
        var old = btn.textContent;
        btn.textContent = 'Copied';
        window.setTimeout(function () { btn.textContent = old; }, 1500);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else { done(fallbackCopy(text)); }
  }

  function downloadCSV(name, rows, cols) {
    var csv = '﻿' + CL.toCSV(rows, cols);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function setMsg(id, text, isErr) {
    var n = $(id);
    n.textContent = text;
    n.className = 'status' + (isErr ? ' err' : '');
  }

  /* ---------- build ---------- */
  var lastBuild = null;

  function runBuild() {
    var text = $('build-input').value;
    $('build-out').hidden = true;
    lastBuild = null;
    if (!text.trim()) { setMsg('build-msg', 'Paste some rows first, or click "Load sample".', true); return; }
    var parsed;
    try { parsed = CL.parseTable(text); } catch (e) {
      setMsg('build-msg', 'Could not read that input. Check the quotes and try again.', true); return;
    }
    if (parsed.errors && parsed.errors.length) {
      setMsg('build-msg', 'Could not read the input: ' + parsed.errors.join(' '), true); return;
    }
    if (!parsed.rows.length) { setMsg('build-msg', 'No data rows found. Add at least one row below the header.', true); return; }
    var res;
    try { res = CL.buildLinks(parsed.rows, convention); } catch (e) {
      setMsg('build-msg', 'Something went wrong while building links. Check your input and try again.', true); return;
    }
    lastBuild = res;
    setMsg('build-msg', 'Done.');
    renderSummary($('build-summary'), res.summary);
    renderListIssues($('build-list-issues'), res.listIssues);

    var tbody = $('build-table').tBodies[0];
    clear(tbody);
    var shown = Math.min(res.results.length, MAX_ROWS);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < shown; i++) {
      var r = res.results[i];
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i + 1)));
      var st = el('td'); st.appendChild(badge(statusOf(r.issues))); tr.appendChild(st);
      var u = el('td', 'url');
      if (r.url) {
        u.appendChild(el('code', null, r.url));
        var b = el('button', 'btn small', 'Copy');
        b.type = 'button';
        b.setAttribute('aria-label', 'Copy link ' + (i + 1));
        (function (link, btn) { btn.addEventListener('click', function () { copyText(link, btn); }); })(r.url, b);
        u.appendChild(b);
      } else { u.textContent = 'No link built'; }
      tr.appendChild(u);
      tr.appendChild(el('td', null, r.channel || ''));
      tr.appendChild(issuesCell(r.issues));
      frag.appendChild(tr);
    }
    tbody.appendChild(frag);
    setNote($('build-note'), shown, res.results.length);
    $('build-out').hidden = false;
  }

  function buildCsvRows(res) {
    return res.results.map(function (r) {
      var inp = r.input || {};
      return {
        url: inp.url || '', source: inp.source || '', medium: inp.medium || '', campaign: inp.campaign || '',
        term: inp.term || '', content: inp.content || '',
        tagged_url: r.url || '', channel: r.channel || '', status: CSV_STATUS[statusOf(r.issues)],
        issues: issueText(r.issues)
      };
    });
  }

  $('build-go').addEventListener('click', runBuild);
  $('build-sample').addEventListener('click', function () {
    $('build-input').value = SAMPLE_BUILD;
    setMsg('build-msg', 'Sample loaded. Click "Build links".');
  });
  $('build-csv').addEventListener('click', function () {
    if (lastBuild) { downloadCSV('campaign-links.csv', buildCsvRows(lastBuild), CSV_BUILD_COLS); }
  });
  $('build-file').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) { return; }
    var reader = new FileReader();
    reader.onload = function () {
      $('build-input').value = String(reader.result || '');
      setMsg('build-msg', 'Loaded ' + f.name + ' (read locally). Click "Build links".');
    };
    reader.onerror = function () { setMsg('build-msg', 'Could not read that file.', true); };
    reader.readAsText(f);
    e.target.value = '';
  });

  /* ---------- audit ---------- */
  var lastAudit = null;

  function runAudit() {
    var text = $('audit-input').value;
    $('audit-out').hidden = true;
    lastAudit = null;
    if (!text.trim()) { setMsg('audit-msg', 'Paste some links first, or click "Load sample".', true); return; }
    var res;
    try { res = CL.auditUrls(text, convention); } catch (e) {
      setMsg('audit-msg', 'Something went wrong while checking links. Check your input and try again.', true); return;
    }
    if (!res.results.length) { setMsg('audit-msg', 'No links found. Put one link per line.', true); return; }
    lastAudit = res;
    setMsg('audit-msg', 'Done.');
    renderSummary($('audit-summary'), res.summary);
    renderListIssues($('audit-list-issues'), res.listIssues);

    var tbody = $('audit-table').tBodies[0];
    clear(tbody);
    var shown = Math.min(res.results.length, MAX_ROWS);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < shown; i++) {
      var r = res.results[i];
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i + 1)));
      var st = el('td'); st.appendChild(badge(statusOf(r.issues))); tr.appendChild(st);
      var u = el('td', 'url'); u.appendChild(el('code', null, r.url)); tr.appendChild(u);
      tr.appendChild(el('td', null, r.channel || ''));
      tr.appendChild(issuesCell(r.issues));
      frag.appendChild(tr);
    }
    tbody.appendChild(frag);
    setNote($('audit-note'), shown, res.results.length);
    $('audit-out').hidden = false;
  }

  $('audit-go').addEventListener('click', runAudit);
  $('audit-sample').addEventListener('click', function () {
    $('audit-input').value = SAMPLE_AUDIT;
    setMsg('audit-msg', 'Sample loaded. Click "Audit links".');
  });
  $('audit-csv').addEventListener('click', function () {
    if (!lastAudit) { return; }
    var rows = lastAudit.results.map(function (r) {
      return {
        url: r.url, source: r.params.utm_source || '', medium: r.params.utm_medium || '',
        campaign: r.params.utm_campaign || '', channel: r.channel || '', status: CSV_STATUS[statusOf(r.issues)],
        issues: issueText(r.issues)
      };
    });
    downloadCSV('audited-links.csv', rows, CSV_AUDIT_COLS);
  });
})();
