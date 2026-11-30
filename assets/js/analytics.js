/* Karuchi Health - privacy-first Google Analytics 4 with cookie consent and click tracking.
 * Loaded on every page as <script src=".../analytics.js" data-ga4="G-XXXX" defer>.
 * Nothing is loaded or stored until the visitor clicks "Accept" (Google Consent Mode v2, basic mode).
 * Tracked events (see the dashboard): whatsapp_click, call_click, email_click, cta_click, generate_lead, file_download.
 */
(function () {
  'use strict';
  var me = document.currentScript || document.querySelector('script[data-ga4]');
  var ID = me && me.getAttribute('data-ga4');
  if (!ID || /^inspectiondashboard/.test(document.body.getAttribute('data-page') || '')) return; // team dashboard is not tracked
  var KEY = 'kh-consent', root = (me.getAttribute('src') || '').replace(/assets\/js\/analytics\.js.*$/, '');
  var store = { get: function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } }, set: function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} } };

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });

  var loaded = false;
  function load() {
    if (loaded) return; loaded = true;
    // ad_storage lets Google signals add aggregated age/gender/interest reports; ads personalisation stays off
    gtag('consent', 'update', { analytics_storage: 'granted', ad_storage: 'granted' });
    gtag('js', new Date());
    gtag('config', ID, { page_type: document.body.getAttribute('data-page') || '' });
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ID);
    document.head.appendChild(s);
  }

  /* ---- consent banner ---- */
  function banner() {
    if (document.querySelector('.consent')) return;
    var b = document.createElement('div');
    b.className = 'consent'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Cookie consent');
    b.innerHTML = '<p>We use Google Analytics cookies (including Google signals, for anonymous age-range and interest reports) to understand how visitors use this website and improve it. We do not show or personalise ads. <a href="' + root + 'privacy-policy.html">Privacy policy</a></p>' +
      '<div class="consent-btns"><button type="button" class="btn btn--outline" data-c="no">Decline</button><button type="button" class="btn btn--copper" data-c="yes">Accept</button></div>';
    b.addEventListener('click', function (e) {
      var c = e.target.getAttribute('data-c'); if (!c) return;
      store.set(c === 'yes' ? 'granted' : 'denied'); b.remove();
      if (c === 'yes') load();
    });
    document.body.appendChild(b);
  }
  var choice = store.get();
  if (choice === 'granted') load(); else if (choice !== 'denied') banner();
  document.addEventListener('click', function (e) {               // "Cookie settings" link in the footer
    if (e.target.closest('[data-cookie-settings]')) { e.preventDefault(); banner(); }
  });

  /* ---- events ---- */
  function where(el) {
    var s = el.closest('header, footer, .action-bar, .hero, .cta-band, section');
    if (!s) return 'page';
    if (s.matches('header')) return 'header'; if (s.matches('footer')) return 'footer'; if (s.matches('.action-bar')) return 'mobile_bar';
    if (s.matches('.hero, .page-hero')) return 'hero'; if (s.matches('.cta-band') || s.querySelector('.cta-band')) return 'cta_band';
    return (s.getAttribute('aria-labelledby') || s.id || s.className.split(' ')[0] || 'section');
  }
  function send(name, params) { if (loaded) gtag('event', name, params); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a, button'); if (!a) return;
    var href = a.getAttribute('href') || '', label = (a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60), loc = where(a);
    if (/^tel:/.test(href)) send('call_click', { link_location: loc });
    else if (/wa\.me|whatsapp/.test(href)) send('whatsapp_click', { link_location: loc, link_text: label });
    else if (/^mailto:/.test(href)) send('email_click', { link_location: loc });
    else if (/\.(pdf|docx?)$/i.test(href)) send('file_download', { file_name: href.split('/').pop() });
    else if (a.classList.contains('btn')) send('cta_click', { link_location: loc, link_text: label, link_url: href });
  }, true);
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'enquiry-form' && e.target.checkValidity()) {
      var t = e.target.querySelector('[name="treatment"]');
      send('generate_lead', { form_name: 'enquiry', method: e.target.getAttribute('data-endpoint') ? 'form' : 'whatsapp', treatment: t ? t.value.slice(0, 60) : '' });
    }
  }, true);
})();
