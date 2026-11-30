/* Karuchi Health - website dashboard (/inspectiondashboard)
 * Signs in with Google in the browser (no server) and reads:
 *   - Google Analytics 4 Data API  (visits, clicks, locations, age, gender, devices, sources, pages, events, realtime)
 *   - Google Search Console API     (search clicks, impressions, CTR, position, queries, URL inspection)
 * Only Google accounts with access to the GA4 property / Search Console site can see data.
 * ?demo=1 shows the layout with clearly labelled SAMPLE data.
 */
(function () {
  'use strict';
  var me = document.currentScript;
  var CLIENT = me.getAttribute('data-client'), PROPERTY = me.getAttribute('data-property'), SITE = me.getAttribute('data-sc');
  var SCOPES = 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly';
  var app = document.getElementById('dash-app');
  var DEMO = /[?&]demo=1/.test(location.search);
  var token = null, days = 28;

  /* ---------------- helpers ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString('en-IN'); };
  var pct = function (n) { return ((+n || 0) * 100).toFixed(1) + '%'; };
  var dur = function (s) { s = Math.round(+s || 0); return Math.floor(s / 60) + 'm ' + (s % 60) + 's'; };
  var ymd = function (d) { return d.toISOString().slice(0, 10); };
  var dayLabel = function (s) { s = String(s).replace(/-/g, ''); return s.slice(6, 8) + '/' + s.slice(4, 6); };

  function lineChart(el, labels, series) {
    var W = 720, H = 220, P = { l: 44, r: 12, t: 14, b: 26 };
    var max = Math.max(1, Math.max.apply(null, series.map(function (s) { return Math.max.apply(null, s.data.concat([0])); })));
    var nice = Math.pow(10, Math.floor(Math.log10(max))); max = Math.ceil(max / nice) * nice;
    var x = function (i) { return P.l + (labels.length < 2 ? 0 : i * (W - P.l - P.r) / (labels.length - 1)); };
    var y = function (v) { return H - P.b - v / max * (H - P.t - P.b); };
    var g = '';
    for (var k = 0; k <= 4; k++) { var v = max * k / 4; g += '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="dc-grid"/><text x="' + (P.l - 8) + '" y="' + (y(v) + 4) + '" class="dc-axis" text-anchor="end">' + fmt(v) + '</text>'; }
    var step = Math.max(1, Math.ceil(labels.length / 8));
    labels.forEach(function (l, i) { if (i % step === 0 || i === labels.length - 1) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" class="dc-axis" text-anchor="middle">' + esc(l) + '</text>'; });
    series.forEach(function (s, si) {
      var pts = s.data.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
      if (si === 0) g += '<polygon class="dc-area" points="' + P.l + ',' + y(0) + ' ' + pts + ' ' + x(s.data.length - 1) + ',' + y(0) + '"/>';
      g += '<polyline class="dc-line dc-line' + si + '" points="' + pts + '"/>';
    });
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dc-svg" role="img" aria-label="Trend chart">' + g + '</svg>' +
      '<div class="dc-legend">' + series.map(function (s, i) { return '<span><i class="dc-key dc-key' + i + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>';
  }
  function bars(el, rows, opts) {
    opts = opts || {};
    if (!rows.length) { el.innerHTML = '<p class="dc-empty">No data yet for this period.</p>'; return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
    el.innerHTML = '<ul class="dc-bars">' + rows.slice(0, opts.limit || 8).map(function (r) {
      return '<li><span class="dc-bl" title="' + esc(r[0]) + '">' + esc(r[0] || '(not set)') + '</span><span class="dc-bt"><i style="width:' + (r[1] / max * 100).toFixed(1) + '%"></i></span><span class="dc-bv">' + (opts.f || fmt)(r[1]) + '</span></li>';
    }).join('') + '</ul>';
  }
  function table(el, head, rows) {
    if (!rows.length) { el.innerHTML = '<p class="dc-empty">No data yet for this period.</p>'; return; }
    el.innerHTML = '<div class="dc-tw"><table class="dc-table"><thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (i ? ' class="num"' : '') + '>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  /* ---------------- layout ---------------- */
  function shell() {
    var card = function (id, title, wide) { return '<section class="dc-card' + (wide ? ' dc-wide' : '') + '"><h3>' + title + '</h3><div id="' + id + '" class="dc-body"><div class="dc-skel"></div></div></section>'; };
    app.innerHTML =
      '<div class="dc-bar">' +
        '<div class="dc-range" role="group" aria-label="Date range">' + [7, 28, 90].map(function (d) { return '<button type="button" data-d="' + d + '"' + (d === days ? ' class="on"' : '') + '>Last ' + d + ' days</button>'; }).join('') + '</div>' +
        '<div class="dc-actions"><span id="dc-live" class="dc-live"></span><button type="button" class="btn btn--outline" id="dc-refresh">Refresh</button>' + (DEMO ? '' : '<button type="button" class="btn btn--outline" id="dc-out">Sign out</button>') + '</div>' +
      '</div>' +
      (DEMO ? '<p class="dc-demo">SAMPLE DATA: this preview shows invented numbers so you can see the dashboard layout. Sign in to see your real data.</p>' : '') +
      '<div id="dc-kpis" class="dc-kpis"></div>' +
      '<div class="dc-grid">' +
        card('dc-trend', 'Visitors &amp; sessions per day', true) +
        card('dc-search-trend', 'Google Search: clicks &amp; impressions per day', true) +
        card('dc-country', 'Countries') + card('dc-region', 'States &amp; regions') + card('dc-city', 'Cities') +
        card('dc-age', 'Age groups') + card('dc-gender', 'Gender') + card('dc-device', 'Devices') +
        card('dc-source', 'Where visitors come from') + card('dc-events', 'Clicks &amp; actions') + card('dc-pages', 'Most visited pages') +
        card('dc-queries', 'Top Google search terms', true) +
        card('dc-inspect', 'URL inspection: is each page on Google?', true) +
      '</div>' +
      '<p class="dc-foot">Data: Google Analytics 4 and Google Search Console. Visitors who decline cookies are not counted. Age and gender appear only when Google has enough signed-in visitors. Search data is usually 2&ndash;3 days behind.</p>';
    app.querySelectorAll('.dc-range button').forEach(function (b) { b.onclick = function () { days = +b.dataset.d; app.querySelectorAll('.dc-range button').forEach(function (x) { x.classList.toggle('on', x === b); }); load(); }; });
    $('#dc-refresh').onclick = load;
    var out = $('#dc-out'); if (out) out.onclick = function () { if (token && window.google) google.accounts.oauth2.revoke(token, function () {}); token = null; signInView(); };
  }

  /* ---------------- data ---------------- */
  function api(url, body) {
    return fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || r.status); return j; }); });
  }
  function ga(reports) {
    return api('https://analyticsdata.googleapis.com/v1beta/properties/' + PROPERTY + ':batchRunReports', { requests: reports.map(function (r) {
      return { dateRanges: [{ startDate: days + 'daysAgo', endDate: 'today' }], dimensions: (r.d || []).map(function (n) { return { name: n }; }), metrics: r.m.map(function (n) { return { name: n }; }),
        orderBys: r.d && r.d[0] === 'date' ? [{ dimension: { dimensionName: 'date' } }] : [{ metric: { metricName: r.m[0] }, desc: true }], limit: r.limit || 10, dimensionFilter: r.filter };
    }) }).then(function (j) { return j.reports.map(function (rep) { return (rep.rows || []).map(function (row) { return (row.dimensionValues || []).map(function (v) { return v.value; }).concat(row.metricValues.map(function (v) { return +v.value; })); }); }); });
  }
  function sc(dimensions, limit) {
    var end = new Date(), start = new Date(Date.now() - days * 864e5);
    return api('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(SITE) + '/searchAnalytics/query', { startDate: ymd(start), endDate: ymd(end), dimensions: dimensions, rowLimit: limit || 10 })
      .then(function (j) { return j.rows || []; });
  }
  function fail(ids, e) { ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.innerHTML = '<p class="dc-err">' + esc(e.message || e) + '</p>'; }); }

  function load() {
    shell();
    var D = DEMO ? demo() : null;
    var gaP = DEMO ? Promise.resolve(D.ga) : ga([
      { m: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'averageSessionDuration', 'engagementRate'], limit: 1 },
      { d: ['date'], m: ['activeUsers', 'sessions'], limit: 100 },
      { d: ['country'], m: ['activeUsers'] }, { d: ['region'], m: ['activeUsers'] }, { d: ['city'], m: ['activeUsers'] },
    ]).then(function (a) { return ga([
      { d: ['userAgeBracket'], m: ['activeUsers'] }, { d: ['userGender'], m: ['activeUsers'] }, { d: ['deviceCategory'], m: ['activeUsers'] },
      { d: ['sessionSourceMedium'], m: ['sessions'] }, { d: ['eventName'], m: ['eventCount'], limit: 20 },
    ]).then(function (b) { return ga([{ d: ['pagePath'], m: ['screenPageViews'], limit: 12 }]).then(function (c) { return a.concat(b, c); }); }); });
    var scP = DEMO ? Promise.resolve(D.sc) : Promise.all([sc(['date'], 120), sc(['query'], 15), sc([], 1)]);

    gaP.then(function (r) {
      var t = r[0][0] || [0, 0, 0, 0, 0, 0], ev = {}; r[9].forEach(function (x) { ev[x[0]] = x[1]; });
      kpis('ga', [['Visitors', fmt(t[0])], ['New visitors', fmt(t[1])], ['Visits (sessions)', fmt(t[2])], ['Page views', fmt(t[3])], ['Avg. visit length', dur(t[4])], ['Engagement rate', pct(t[5])],
        ['WhatsApp clicks', fmt(ev.whatsapp_click)], ['Call clicks', fmt(ev.call_click)], ['Enquiries sent', fmt(ev.generate_lead)]]);
      lineChart($('#dc-trend'), r[1].map(function (x) { return dayLabel(x[0]); }), [{ name: 'Visitors', data: r[1].map(function (x) { return x[1]; }) }, { name: 'Sessions', data: r[1].map(function (x) { return x[2]; }) }]);
      bars($('#dc-country'), r[2]); bars($('#dc-region'), r[3]); bars($('#dc-city'), r[4]);
      bars($('#dc-age'), r[5].sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }));
      bars($('#dc-gender'), r[6]); bars($('#dc-device'), r[7]); bars($('#dc-source'), r[8]);
      var nice = { whatsapp_click: 'WhatsApp clicks', call_click: 'Call clicks', email_click: 'Email clicks', cta_click: 'Button clicks', generate_lead: 'Enquiries sent', page_view: 'Page views', scroll: 'Scrolled to bottom', click: 'Outbound link clicks', session_start: 'Visits started', first_visit: 'First visits', user_engagement: 'Engaged visits', file_download: 'Downloads', video_start: 'Video plays' };
      bars($('#dc-events'), r[9].map(function (x) { return [nice[x[0]] || x[0], x[1]]; }));
      bars($('#dc-pages'), r[10], { limit: 10 });
    }).catch(function (e) { fail(['dc-trend', 'dc-country', 'dc-region', 'dc-city', 'dc-age', 'dc-gender', 'dc-device', 'dc-source', 'dc-events', 'dc-pages'], e); kpis('ga', []); });

    scP.then(function (r) {
      var tot = r[2][0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
      kpis('sc', [['Google search clicks', fmt(tot.clicks)], ['Search impressions', fmt(tot.impressions)], ['Click-through rate', pct(tot.ctr)], ['Avg. search position', (tot.position || 0).toFixed(1)]]);
      lineChart($('#dc-search-trend'), r[0].map(function (x) { return dayLabel(x.keys[0]); }), [{ name: 'Clicks', data: r[0].map(function (x) { return x.clicks; }) }, { name: 'Impressions', data: r[0].map(function (x) { return x.impressions; }) }]);
      table($('#dc-queries'), ['Search term', 'Clicks', 'Impressions', 'CTR', 'Position'], r[1].map(function (x) { return [esc(x.keys[0]), fmt(x.clicks), fmt(x.impressions), pct(x.ctr), x.position.toFixed(1)]; }));
    }).catch(function (e) { fail(['dc-search-trend', 'dc-queries'], e); kpis('sc', []); });

    inspectView(D);
    if (!DEMO) api('https://analyticsdata.googleapis.com/v1beta/properties/' + PROPERTY + ':runRealtimeReport', { metrics: [{ name: 'activeUsers' }] })
      .then(function (j) { var n = j.rows ? +j.rows[0].metricValues[0].value : 0; $('#dc-live').innerHTML = '<i></i>' + n + ' on the site now'; }).catch(function () {});
    else $('#dc-live').innerHTML = '<i></i>3 on the site now';
  }
  var K = {};
  function kpis(part, list) {
    K[part] = list;
    var all = (K.ga || []).concat(K.sc || []);
    $('#dc-kpis').innerHTML = all.map(function (k) { return '<div class="dc-kpi"><span>' + k[0] + '</span><strong>' + k[1] + '</strong></div>'; }).join('');
  }

  /* URL inspection: one request per page in sitemap.xml, on demand */
  function inspectView(D) {
    var el = $('#dc-inspect');
    el.innerHTML = '<p class="dc-note">Checks every page in the sitemap with Google\'s URL Inspection tool.</p><button type="button" class="btn btn--copper" id="dc-inspect-run">Inspect all pages</button><div id="dc-inspect-out"></div>';
    $('#dc-inspect-run').onclick = function () {
      this.disabled = true; this.textContent = 'Checking...';
      var out = $('#dc-inspect-out');
      var urlsP = fetch('../sitemap.xml').then(function (r) { return r.text(); }).then(function (x) { return (x.match(/<loc>[^<]+<\/loc>/g) || []).map(function (l) { return l.slice(5, -6); }); });
      urlsP.then(function (urls) {
        var rows = [], i = 0;
        var next = function () {
          if (i >= urls.length) return Promise.resolve();
          var u = urls[i++];
          var p = DEMO ? Promise.resolve(D.inspect(u)) : api('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: u, siteUrl: SITE }).then(function (j) { return j.inspectionResult.indexStatusResult; });
          return p.then(function (s) { rows.push([u, s]); }, function (e) { rows.push([u, { verdict: 'ERROR', coverageState: e.message }]); }).then(function () { render(); return next(); });
        };
        var render = function () {
          table(out, ['Page', 'Status', 'Google says', 'Last crawled'], rows.map(function (r) {
            var s = r[1], ok = s.verdict === 'PASS';
            return ['<a href="' + esc(r[0]) + '" target="_blank" rel="noopener">' + esc(r[0].replace(/^https?:\/\/[^/]+/, '') || '/') + '</a>', '<span class="dc-pill ' + (ok ? 'ok' : s.verdict === 'NEUTRAL' ? 'mid' : 'bad') + '">' + (ok ? 'On Google' : s.verdict === 'NEUTRAL' ? 'Not yet' : 'Problem') + '</span>', esc(s.coverageState || ''), s.lastCrawlTime ? esc(s.lastCrawlTime.slice(0, 10)) : '&ndash;'];
          }));
        };
        return next().then(function () { $('#dc-inspect-run').textContent = 'Inspect again'; $('#dc-inspect-run').disabled = false; });
      });
    };
  }

  /* ---------------- sign-in ---------------- */
  function signInView(msg) {
    app.innerHTML = '<div class="dc-signin"><img src="../assets/logo/karuchi-mark-256.png" alt="" width="72" height="72">' +
      '<h2>Sign in to view the dashboard</h2><p>Use a Google account that has access to the Karuchi Health Google Analytics property and Search Console. The data stays private: it is loaded directly from Google into your browser.</p>' +
      (msg ? '<p class="dc-err">' + esc(msg) + '</p>' : '') +
      '<div class="btn-row" style="justify-content:center"><button type="button" class="btn btn--copper btn--lg" id="dc-signin">Sign in with Google</button><a class="btn btn--outline btn--lg" href="?demo=1">See a sample</a></div></div>';
    $('#dc-signin').onclick = function () {
      if (!window.google || !google.accounts) { signInView('Google sign-in could not load. Check your connection or ad blocker.'); return; }
      var tc = google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPES, callback: function (r) {
        if (r.error) { signInView('Sign-in failed: ' + r.error); return; }
        token = r.access_token; load();
      } });
      tc.requestAccessToken();
    };
  }
  function setupView() {
    app.innerHTML = '<div class="dc-signin"><h2>Dashboard almost ready</h2><p>Google Analytics is collecting data. To show it here, the website needs two settings from your Google account:</p>' +
      '<ol class="dc-steps"><li><strong>GA4 property number</strong> (Google Analytics &rarr; Admin &rarr; Property details) ' + (PROPERTY ? '&#10003;' : '&mdash; missing') + '</li>' +
      '<li><strong>Google sign-in Client ID</strong> (Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials) ' + (CLIENT ? '&#10003;' : '&mdash; missing') + '</li></ol>' +
      '<div class="btn-row" style="justify-content:center"><a class="btn btn--copper btn--lg" href="?demo=1">See the dashboard with sample data</a></div></div>';
  }

  /* ---------------- sample data (clearly labelled) ---------------- */
  function demo() {
    var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var dates = []; for (var i = days - 1; i >= 0; i--) dates.push(ymd(new Date(Date.now() - i * 864e5)).replace(/-/g, ''));
    var users = dates.map(function (d, i) { return Math.round(40 + i * 1.6 + rnd() * 30); });
    var sum = users.reduce(function (a, b) { return a + b; }, 0);
    return {
      ga: [[[sum, Math.round(sum * .78), Math.round(sum * 1.3), Math.round(sum * 3.4), 148, .61]],
        dates.map(function (d, i) { return [d, users[i], Math.round(users[i] * 1.3)]; }),
        [['Nigeria', 412], ['Kenya', 288], ['India', 201], ['Ethiopia', 164], ['Tanzania', 131], ['Ghana', 97], ['Uganda', 82], ['Cameroon', 55]],
        [['Lagos', 233], ['Nairobi County', 201], ['Delhi', 120], ['Addis Ababa', 118], ['Dar es Salaam', 96], ['Greater Accra', 74], ['Abuja FCT', 66], ['Central Region', 41]],
        [['Lagos', 214], ['Nairobi', 190], ['Addis Ababa', 112], ['New Delhi', 98], ['Dar es Salaam', 90], ['Accra', 70], ['Kampala', 61], ['Abuja', 58]],
        [['18-24', 96], ['25-34', 284], ['35-44', 322], ['45-54', 241], ['55-64', 133], ['65+', 61]],
        [['male', 598], ['female', 512]], [['mobile', 1104], ['desktop', 312], ['tablet', 48]],
        [['google / organic', 640], ['(direct) / (none)', 402], ['facebook.com / referral', 166], ['l.instagram.com / referral', 121], ['wa.me / referral', 74]],
        [['page_view', 4980], ['session_start', 1890], ['cta_click', 412], ['whatsapp_click', 236], ['scroll', 1120], ['call_click', 58], ['generate_lead', 41], ['email_click', 19]],
        [['/', 1820], ['/treatment-in-india-for-african-patients.html', 610], ['/cancer-care.html', 540], ['/contact.html', 380], ['/heart-surgery-india.html', 290], ['/kidney-transplant-india.html', 260], ['/blog/india-medical-visa-guide.html', 240], ['/faq.html', 210]]],
      sc: [dates.map(function (d, i) { return { keys: [d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6)], clicks: Math.round(8 + i * .6 + rnd() * 8), impressions: Math.round(160 + i * 9 + rnd() * 80) }; }),
        [['treatment in india from nigeria', 48, 910, .053, 8.2], ['cancer treatment in india cost', 31, 1840, .017, 14.6], ['india medical visa', 27, 2210, .012, 18.3], ['kidney transplant india donor rules', 22, 640, .034, 9.7], ['heart surgery in india for kenyans', 15, 420, .036, 11.2], ['karuchi health', 39, 52, .75, 1.0]]
          .map(function (q) { return { keys: [q[0]], clicks: q[1], impressions: q[2], ctr: q[3], position: q[4] }; }),
        [{ clicks: 412, impressions: 15890, ctr: .026, position: 12.4 }]],
      inspect: function (u) { var ok = !/thank|visa/.test(u); return { verdict: ok ? 'PASS' : 'NEUTRAL', coverageState: ok ? 'Submitted and indexed' : 'Discovered - currently not indexed', lastCrawlTime: ok ? ymd(new Date(Date.now() - 3 * 864e5)) : null }; },
    };
  }

  /* ---------------- start ---------------- */
  if (DEMO) { load(); return; }
  if (!CLIENT || !PROPERTY) { setupView(); return; }
  var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = function () { signInView(); }; s.onerror = function () { signInView('Google sign-in could not load.'); };
  document.head.appendChild(s); signInView();
})();
