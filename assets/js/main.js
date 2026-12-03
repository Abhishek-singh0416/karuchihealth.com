/* Karuchi Health - site behaviour and motion. No dependencies. */
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.remove('no-js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };

  /* header state + scroll progress + parallax (one rAF-throttled scroll handler) */
  var header = document.querySelector('.site-header');
  var bar = document.querySelector('.scroll-progress');
  var para = [].slice.call(document.querySelectorAll('[data-parallax]'));
  var ticking = false;
  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    if (header) header.classList.toggle('is-scrolled', y > 10);
    if (bar) { var h = doc.scrollHeight - window.innerHeight; bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, y / h) : 0) + ')'; }
    if (!reduce) para.forEach(function (el) {
      var r = el.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      var k = parseFloat(el.getAttribute('data-parallax')) || .15;
      el.style.transform = 'translate3d(0,' + ((r.top + r.height / 2 - window.innerHeight / 2) * -k).toFixed(1) + 'px,0)';
    });
    ticking = false;
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; raf(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* mobile navigation */
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('main-nav');
  function setNav(open) {
    document.body.classList.toggle('nav-open', open);
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
  }
  if (toggle && nav) {
    toggle.addEventListener('click', function () { setNav(!document.body.classList.contains('nav-open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setNav(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setNav(false); });
    window.addEventListener('resize', function () { if (window.innerWidth > 1199) setNav(false); });
  }

  /* headline: split into words for the staggered reveal */
  document.querySelectorAll('.split-words').forEach(function (h) {
    if (reduce) return;
    var i = 0;
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var s = document.createElement('span'); s.className = 'w'; s.style.setProperty('--i', i++); s.textContent = part; frag.appendChild(s);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    })(h);
  });

  /* reveal-on-scroll with automatic stagger inside .stagger groups */
  document.querySelectorAll('.stagger').forEach(function (g) {
    [].slice.call(g.querySelectorAll('.reveal')).forEach(function (el, i) { el.style.setProperty('--d', (i % 4) * 110); });
  });
  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && items.length && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* hero background video: right file for the screen, paused when off-screen,
     poster only for reduced motion or data-saver users */
  var video = document.querySelector('.hero-video');
  if (video) {
    var saveData = navigator.connection && navigator.connection.saveData;
    var portrait = window.matchMedia('(max-width: 900px)').matches;
    if (portrait && video.dataset.posterPortrait) video.poster = video.dataset.posterPortrait;
    if (!reduce && !saveData) {
      // start the video only after the page has loaded, so it never competes with first paint
      var startVideo = function () {
        video.src = portrait ? video.dataset.portrait : video.dataset.landscape;
        video.muted = true;
        var play = function () { var p = video.play(); if (p && p.catch) p.catch(function () {}); };
        if ('IntersectionObserver' in window) {
          new IntersectionObserver(function (en) { en[0].isIntersecting ? play() : video.pause(); }, { threshold: .1 }).observe(video);
        } else play();
        document.addEventListener('visibilitychange', function () { document.hidden ? video.pause() : play(); });
      };
      var idle = window.requestIdleCallback || function (f) { setTimeout(f, 200); };
      if (document.readyState === 'complete') idle(startVideo); else window.addEventListener('load', function () { idle(startVideo); });
    }
  }

  /* section clips (hospital, consultation...): load and play only while visible */
  var clips = [].slice.call(document.querySelectorAll('video.clip'));
  if (clips.length && 'IntersectionObserver' in window && !reduce && !(navigator.connection && navigator.connection.saveData)) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (en.isIntersecting) {
          if (!v.src && v.dataset.src) { v.src = v.dataset.src; v.muted = true; }
          var p = v.play(); if (p && p.catch) p.catch(function () {});
        } else v.pause();
      });
    }, { rootMargin: '200px 0px', threshold: .15 });
    clips.forEach(function (v) { cio.observe(v); });
  }

  /* journey: sticky image follows the step in view */
  var journey = document.querySelector('.journey');
  if (journey) {
    var steps = [].slice.call(journey.querySelectorAll('.journey-steps li'));
    var imgs = [].slice.call(journey.querySelectorAll('.jv-frame img'));
    var frame = journey.querySelector('.jv-frame');
    var setStep = function (n) {
      steps.forEach(function (s) { s.classList.toggle('is-active', +s.dataset.step === n); });
      imgs.forEach(function (im) { im.classList.toggle('is-active', +im.dataset.step === n); });
      if (frame) frame.style.setProperty('--step', n);
    };
    if ('IntersectionObserver' in window) {
      var sio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) setStep(+en.target.dataset.step); });
      }, { rootMargin: '-45% 0px -45% 0px' });
      steps.forEach(function (s) { sio.observe(s); });
    }
    steps.forEach(function (s) { s.addEventListener('mouseenter', function () { setStep(+s.dataset.step); }); });
  }

  /* cursor spotlight on cards */
  if (!reduce && window.matchMedia('(hover: hover)').matches) {
    document.querySelectorAll('.card.spot').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        c.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
  }

  /* enquiry form:
     - if data-endpoint is set, POST as JSON to it (Formspree / Web3Forms / CRM)
     - otherwise open WhatsApp with the enquiry pre-filled, so no enquiry is ever lost */
  var form = document.getElementById('enquiry-form');
  if (form) {
    var status = form.querySelector('.form-status');
    var show = function (msg, ok) {
      status.textContent = msg;
      status.className = 'form-status is-visible ' + (ok ? 'is-ok' : 'is-error');
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var data = {};
      new FormData(form).forEach(function (v, k) { data[k] = v; });
      if (data.website) return; // honeypot
      var endpoint = form.getAttribute('data-endpoint');
      var btn = form.querySelector('button[type="submit"]');
      if (endpoint) {
        btn.disabled = true;
        fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data) })
          .then(function (r) { if (!r.ok) throw new Error(r.status); window.location.href = form.getAttribute('data-success') || 'thank-you.html'; })
          .catch(function () { btn.disabled = false; show('Sorry, your enquiry could not be sent. Please message us on WhatsApp or email us instead.', false); });
        return;
      }
      var lines = [
        'Hello Karuchi Health, I would like a free treatment plan.',
        'Name: ' + (data.name || ''),
        'Country: ' + (data.country || ''),
        'Email: ' + (data.email || ''),
        'Phone / WhatsApp: ' + (data.phone || ''),
        'Enquiry for: ' + (data.for || ''),
        'Treatment / condition: ' + (data.treatment || ''),
        'Preferred language: ' + (data.language || ''),
        'Message: ' + (data.message || '')
      ];
      var wa = form.getAttribute('data-whatsapp');
      window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
      show('WhatsApp has opened with your enquiry. Press send, then attach your medical reports in the same chat.', true);
    });
  }

  /* "Upload medical reports" forms: get the patient's details AND files to our team.
     wa.me links can only carry text, never attachments, so:
       - with data-upload (a Google Apps Script web app, see tools/reports-upload/), the files are uploaded to
         the company's private Google Drive and emailed to the team as attachments; WhatsApp then opens with
         the patient's details plus the link to the uploaded reports;
       - without it, or if the upload fails, WhatsApp opens with the details and the patient attaches the files
         in the chat (on phones that support it, a button shares the chosen files straight to WhatsApp).
     Messages to the team are always in English; on-screen text comes from data-* attributes (one per language). */
  var fmtSize = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; };
  var MAX_BYTES = 25 * 1048576;
  var readB64 = function (f) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { rej(r.error); };
      r.readAsDataURL(f);
    });
  };
  [].slice.call(document.querySelectorAll('.reports-form')).forEach(function (rf) {
    var input = rf.querySelector('input[type="file"]');
    var list = rf.querySelector('.file-list');
    var zone = rf.querySelector('.dropzone');
    var st = rf.querySelector('.form-status');
    var shareBtn = rf.querySelector('.share-files');
    var bar = rf.querySelector('.upload-progress');
    var waOpen = rf.querySelector('.wa-open');
    var steps = rf.querySelector('.wa-steps');
    var patient = '';
    var submitBtn = rf.querySelector('button[type="submit"]');
    var msg = function (k) { return rf.getAttribute('data-msg-' + k) || ''; };
    var say = function (text, ok) { st.textContent = text; st.className = 'form-status is-visible ' + (ok ? 'is-ok' : 'is-error'); };
    var files = function () { return input && input.files ? [].slice.call(input.files) : []; };
    var render = function () {
      if (!list) return;
      list.innerHTML = '';
      files().forEach(function (f) {
        var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
        a.textContent = f.name; b.textContent = fmtSize(f.size); li.appendChild(a); li.appendChild(b); list.appendChild(li);
      });
    };
    var progress = function (p) {
      if (!bar) return;
      bar.hidden = p == null;
      if (p != null) { bar.firstElementChild.style.width = p + '%'; say(msg('uploading').replace('{p}', Math.round(p)), true); }
    };
    if (input) input.addEventListener('change', render);
    if (zone) {
      ['dragenter', 'dragover'].forEach(function (t) { zone.addEventListener(t, function () { zone.classList.add('is-over'); }); });
      ['dragleave', 'drop'].forEach(function (t) { zone.addEventListener(t, function () { zone.classList.remove('is-over'); setTimeout(render, 0); }); });
    }
    // open (or re-use) the WhatsApp tab; if the browser blocked it, show a button the patient can tap
    var openWa = function (win, text) {
      var url = 'https://wa.me/' + rf.getAttribute('data-whatsapp') + '?text=' + encodeURIComponent(text);
      if (waOpen) waOpen.href = url;
      if (win && !win.closed) { try { win.location.href = url; return; } catch (x) { /* fall through */ } }
      var w = window.open(url, '_blank', 'noopener');
      if (!w && waOpen) waOpen.focus();
    };
    rf.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!rf.checkValidity()) { rf.reportValidity(); return; }
      var d = {};
      new FormData(rf).forEach(function (v, k) { if (typeof v === 'string') d[k] = v; });
      if (d.website) return; // honeypot
      var uploadUrl = rf.getAttribute('data-upload');
      var fl = files();
      var total = fl.reduce(function (n, f) { return n + f.size; }, 0);
      var head = [
        'Hello Karuchi Health, I would like to send my medical reports for a free review.',
        'Name: ' + (d.name || ''),
        'Country: ' + (d.country || ''),
        'Phone / WhatsApp: ' + (d.phone || ''),
        'Condition / treatment: ' + (d.treatment || ''),
        'Website language: ' + (rf.getAttribute('data-lang') || 'English')
      ];
      var tail = d.message ? ['Message: ' + d.message] : [];
      var plain = function () {
        return head.concat([fl.length ? 'Reports (' + fl.length + '): ' + fl.map(function (f) { return f.name; }).join(', ') + ' - attaching them in this chat.' : 'Reports: I will attach them in this chat.'], tail).join('\n');
      };
      // step 1: the chat opens with the details; step 2 (shown below the form): the files themselves go
      // into that chat through the phone's / computer's share menu, or with the 📎 icon where sharing isn't available
      var whatsappOnly = function (win, note) {
        openWa(win, plain());
        var canShare = fl.length && navigator.canShare && (function () { try { return navigator.canShare({ files: fl }); } catch (x) { return false; } })();
        rf.classList.toggle('can-share', !!canShare);
        rf.classList.remove('is-shared');
        if (steps) { steps.hidden = false; rf.setAttribute('data-step', '2'); }
        if (note) say(note, false); else st.className = 'form-status';
      };
      patient = d.name || '';
      if (window.gtag) window.gtag('event', 'generate_lead', { method: uploadUrl && fl.length ? 'reports_upload' : 'whatsapp_reports', files: fl.length });

      if (!uploadUrl || !fl.length) { whatsappOnly(null); return; }
      if (total > MAX_BYTES) { say(msg('too-big'), false); return; }

      // open the tab now, while we still have the click (browsers block pop-ups opened later)
      var win = window.open('', '_blank');
      try { if (win) { win.opener = null; win.document.title = 'WhatsApp'; win.document.body.style.font = '16px system-ui, sans-serif'; win.document.body.textContent = msg('uploading').replace('{p}', '…'); } } catch (x) { /* ignore */ }
      if (submitBtn) submitBtn.disabled = true;
      progress(3);
      var shown = 3, timer = null;
      Promise.all(fl.map(readB64)).then(function (data) {
        progress(shown = 15);
        // the upload itself: Apps Script only accepts "simple" requests (no pre-flight), so no real
        // upload-progress events; estimate progress from size (about 1 MB/s) and finish on the reply
        var est = Math.max(3000, total / 1048576 * 1000 * 1.4);
        var t0 = Date.now();
        timer = setInterval(function () { shown = Math.min(95, 15 + 80 * (1 - Math.exp(-(Date.now() - t0) / est))); progress(shown); }, 250);
        return fetch(uploadUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            name: d.name || '', country: d.country || '', phone: d.phone || '', treatment: d.treatment || '',
            message: d.message || '', lang: rf.getAttribute('data-lang') || 'English', page: location.pathname, website: d.website || '',
            files: fl.map(function (f, i) { return { name: f.name, type: f.type || 'application/octet-stream', data: data[i] }; })
          })
        }).then(function (r) { return r.json(); });
      }).then(function (res) {
        clearInterval(timer);
        if (!res || !res.ok) throw new Error((res && res.error) || 'upload failed');
        progress(100);
        var links = ['Reports uploaded (' + fl.length + ' files, ' + fmtSize(total) + '): ' + (res.folder || '')];
        openWa(win, head.concat(links, tail).join('\n'));
        say(msg('uploaded'), true);
        rf.classList.remove('can-share');
        if (steps) steps.hidden = true;
        if (window.gtag) window.gtag('event', 'reports_uploaded', { files: fl.length });
      }).catch(function () {
        clearInterval(timer);
        progress(null);
        whatsappOnly(win, msg('upload-fail'));
      }).then(function () {
        if (submitBtn) submitBtn.disabled = false;
        setTimeout(function () { if (bar) bar.hidden = true; }, 1500);
      });
    });
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var fl = files();
      if (!fl.length || !navigator.share) return;
      shareBtn.classList.remove('is-attn');
      navigator.share({ files: fl, title: 'Medical reports', text: 'Medical reports' + (patient ? ' of ' + patient : '') + ' for Karuchi Health' })
        .then(function () {
          rf.classList.add('is-shared'); rf.removeAttribute('data-step');
          say(msg('shared-ok'), true);
          if (window.gtag) window.gtag('event', 'reports_shared_whatsapp', { files: fl.length });
        })
        .catch(function () { /* closed the share menu: the button stays for another try */ });
    });
    // coming back from WhatsApp after step 1: point at step 2
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || rf.getAttribute('data-step') !== '2' || !steps || steps.hidden) return;
      var target = rf.classList.contains('can-share') ? shareBtn : steps;
      if (target) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (target === shareBtn) shareBtn.classList.add('is-attn'); }
    });
  });

  /* e-Medical Visa check: pick a nationality, see the visa route and how to fly to India.
     Each <option> carries its visa route (data-k) and region (data-r); the wording sits once on the container. */
  [].slice.call(document.querySelectorAll('.visa-check')).forEach(function (vc) {
    var sel = vc.querySelector('select'), out = vc.querySelector('.visa-result');
    if (!sel || !out) return;
    var texts = {}, flights = {};
    try { texts = JSON.parse(vc.getAttribute('data-texts') || '{}'); flights = JSON.parse(vc.getAttribute('data-flights') || '{}'); } catch (x) { /* ignore */ }
    var show = function () {
      var o = sel.options[sel.selectedIndex];
      if (!o || !o.value) { out.removeAttribute('data-kind'); out.innerHTML = ''; out.textContent = vc.getAttribute('data-empty') || ''; return; }
      var t = texts[o.getAttribute('data-k')] || texts.check || {};
      out.setAttribute('data-kind', t.c || 'check');
      out.innerHTML = '';
      var s = document.createElement('strong'); s.textContent = (t.t || '').replace('{country}', o.textContent);
      var p = document.createElement('span'); p.textContent = (t.d || '').replace('{country}', o.textContent);
      out.appendChild(s); out.appendChild(p);
      var fl = flights[o.getAttribute('data-r')];
      if (fl) { var f = document.createElement('span'); f.className = 'vr-flight'; f.textContent = '✈ ' + fl; out.appendChild(f); }
    };
    sel.addEventListener('change', show);
    show();
  });

  /* language menu: close when clicking elsewhere or pressing Escape */
  var ls = document.querySelector('.lang-switch');
  if (ls) {
    document.addEventListener('click', function (e) { if (ls.open && !ls.contains(e.target)) ls.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ls.open = false; });
  }

  /* current year */
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
