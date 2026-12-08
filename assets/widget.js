/* Ava — "Never Miss a Customer" demo chat engine (med spa edition).
   100% client-side. No network calls, no tracking. Works from file:// .
   Test hooks: ?fast=1 skips delays; window.__maya exposes state + send(). */
(function () {
  'use strict';

  var qs = new URLSearchParams(location.search);
  var FAST = qs.get('fast') === '1';

  /* ---------- business profile (personalizable via ?biz= etc.) ---------- */
  var BIZ = {
    name:    qs.get('biz')     || 'Glow Haus Med Spa',
    tagline: qs.get('tagline') || 'Aesthetics & Wellness',
    city:    qs.get('city')    || 'Austin, TX',
    address: qs.get('addr') || qs.get('address') || '2412 S Congress Ave, Austin, TX 78704',
    phone:   qs.get('phone')   || '(512) 555-0164',
    host: 'Ava'
  };
  // short ref prefix from the name's initials, e.g. "Glow Haus" -> "GH", "Rose & Rye" -> "RR"
  BIZ.refPrefix = (BIZ.name.split(/\s+/).map(function (w) { return w.charAt(0); }).filter(function (c) { return /[A-Za-z]/.test(c); }).join('').slice(0, 2).toUpperCase()) || 'GH';

  /* apply personalization to the page */
  function personalize() {
    document.querySelectorAll('[data-biz="name"]').forEach(function (el) { el.textContent = BIZ.name; });
    document.querySelectorAll('[data-biz="tagline"]').forEach(function (el) { el.textContent = BIZ.tagline; });
    document.querySelectorAll('[data-biz="city"]').forEach(function (el) { el.textContent = BIZ.city; });
    document.querySelectorAll('[data-biz="address"]').forEach(function (el) { el.textContent = BIZ.address; });
    document.querySelectorAll('[data-biz="phone"]').forEach(function (el) { el.textContent = BIZ.phone; });
    /* tap-to-call binding (fleet standard, 2026-10-15): every tel: CTA follows ?phone=,
       digits-only in the href so an injected param can't smuggle markup/JS. */
    document.querySelectorAll('#call-cta, a[data-biz="phone"]').forEach(function (el) {
      el.setAttribute('href', 'tel:' + String(BIZ.phone).replace(/[^+\d]/g, ''));
    });
    document.querySelectorAll('[data-biz="host"]').forEach(function (el) { el.textContent = BIZ.host; });
    document.querySelectorAll('[data-biz="host-initial"]').forEach(function (el) { el.textContent = BIZ.host.charAt(0); });
    document.title = BIZ.name + ' — ' + BIZ.tagline + ' | ' + BIZ.city;
  }
  /* ---------- deep personalization: ?services= ?hours= ----------
     services: pipe-separated REAL service names -> rendered into the services grid (max 8).
     hours: pipe-separated "Day(s): time" pairs -> rendered into the hours table (max 6).
     Graceful fallback: the page keeps its built-in fictional content when a param is absent. */
  function dpEsc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function deepPersonalize() {
    var svc = qs.get('services');
    if (svc) {
      var items = svc.split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 8);
      var grid = document.querySelector('#services .menu-grid, #menu .menu-grid, #rooms .menu-grid, #practice .menu-grid, #services .cards');
      if (grid && items.length) {
        var isCards = grid.classList.contains('cards');
        grid.innerHTML = items.map(function (name) {
          var n = dpEsc(name);
          if (isCards) {
            return '<div class="card"><div class="ico">&#10003;</div><h3>' + n + '</h3>' +
              '<p>Offered at ' + dpEsc(BIZ.name) + ' &mdash; chat below for details &amp; pricing.</p></div>';
          }
          return '<div class="menu-card"><div class="cat">Service</div><h3>' + n + '</h3>' +
            '<p>Offered at ' + dpEsc(BIZ.name) + ' &mdash; ask ' + dpEsc(BIZ.host) + ' below for details &amp; pricing.</p></div>';
        }).join('');
      }
    }
    var hrs = qs.get('hours');
    if (hrs) {
      var rows = hrs.split('|').map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 6);
      var table = document.querySelector('table.hours') || document.querySelector('#visit table');
      if (table && rows.length) {
        var chatCell = null;
        Array.prototype.forEach.call(table.rows, function (r) {
          if (/chat/i.test(r.textContent) && r.cells[1]) chatCell = r.cells[1].innerHTML;
        });
        var html = rows.map(function (r) {
          var i = r.indexOf(':');
          var day = (i > 0 ? r.slice(0, i) : r).trim();
          var time = (i > 0 ? r.slice(i + 1) : '').trim();
          return '<tr><td>' + dpEsc(day) + '</td><td>' + dpEsc(time) + '</td></tr>';
        }).join('');
        if (chatCell) html += '<tr><td>Chat with ' + dpEsc(BIZ.host) + '</td><td>' + chatCell + '</td></tr>';
        table.innerHTML = html;
      }
    }
  }


  /* ---------- leads (localStorage only) ---------- */
  var LEAD_KEY = 'nmc_medspa_leads';
  var leads = [];
  try { leads = JSON.parse(localStorage.getItem(LEAD_KEY) || '[]'); } catch (e) { leads = []; }
  function saveLead(l) {
    l.at = new Date().toISOString(); l.biz = BIZ.name;
    leads.push(l);
    try { localStorage.setItem(LEAD_KEY, JSON.stringify(leads)); } catch (e) {}
    renderInbox(); /* keep the prospect-visible inbox panel live */
  }

  /* ---------- captured-leads inbox preview (prospect-visible panel) ----------
     The after-hours card promises "Saved to your dashboard" — this panel makes
     that claim visible on the page. Reads localStorage only, everything escaped. */
  var inboxEls = null;
  function inboxDom() {
    if (!inboxEls) {
      var panel = document.getElementById('inbox-panel');
      var list = document.getElementById('inbox-list');
      var toggle = document.getElementById('inbox-toggle');
      var count = document.getElementById('inbox-count');
      if (!panel || !list || !toggle) return null;
      inboxEls = { panel: panel, list: list, toggle: toggle, count: count };
    }
    return inboxEls;
  }
  function fmtLeadTime(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return iso || '';
      return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch (e) { return iso || ''; }
  }
  function renderInbox() {
    var dom = inboxDom();
    if (!dom) return;
    if (dom.count) dom.count.textContent = String(leads.length);
    if (!leads.length) {
      dom.list.innerHTML = '<div class="inbox-empty"><b>No leads yet</b> &mdash; try the &#127769; 11:42 PM after-hours flow in the chat &mdash; the captured lead will appear right here.</div>';
      return;
    }
    dom.list.innerHTML = leads.slice().reverse().map(function (l) {
      var when = l.at
        ? '<time datetime="' + escapeHtml(l.at) + '">' + escapeHtml(fmtLeadTime(l.at)) + '</time>'
        : '&mdash;';
      var detail = (l.details && l.details !== '—' && l.details !== '-')
        ? '<div class="lead-detail">&ldquo;' + escapeHtml(l.details) + '&rdquo;</div>'
        : '';
      return '<div class="lead-row">' +
        '<span class="lead-name">' + escapeHtml(l.name || '—') + '</span>' +
        '<span class="lead-tag">' + escapeHtml(l.topic || 'Lead') + '</span>' +
        '<span class="lead-phone">' + escapeHtml(l.phone || '—') + '</span>' +
        '<span class="lead-src">' + escapeHtml(l.source || '') + '</span>' +
        '<div class="lead-when">Captured ' + when + '</div>' +
        detail +
        '</div>';
    }).join('');
  }

  /* ---------- dom ---------- */
  var panel, msgs, chipsBox, input, bubble, unread, closeBtn;
  var opened = false, autoOpened = false, greeted = false;

  /* conversation state */
  var S = {
    mode: 'idle',          // idle | booking | afterhours | review | quiz | prepquiz | eventquiz | memberquiz | budgetquiz | skinquiz | hydrationquiz | giftquiz
    step: 0,
    booking: {},
    ah: {},
    quiz: {},
    prepquiz: {},
    eventquiz: {},
    memberquiz: {},
    budgetquiz: {},
    skinquiz: {},
    hydrationquiz: {},
    giftquiz: {},
    lastTopic: null
  };

  function $(id) { return document.getElementById(id); }

  function delay(ms) {
    return new Promise(function (res) { setTimeout(res, FAST ? 0 : ms); });
  }

  function scrollDown() { msgs.scrollTop = msgs.scrollHeight; }

  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html !== undefined) d.innerHTML = html;
    return d;
  }

  /* ---------- rendering ---------- */
  function addUser(text) {
    var row = el('div', 'mrow user');
    row.appendChild(el('div', 'bubble', escapeHtml(text)));
    msgs.appendChild(row); scrollDown();
  }

  function addBot(html, opts) {
    var row = el('div', 'mrow bot');
    row.appendChild(el('div', 'mavatar', BIZ.host.charAt(0)));
    var b = el('div', 'bubble', html);
    row.appendChild(b);
    msgs.appendChild(row);
    if (opts && opts.notice) b.classList.add('notice');
    scrollDown();
    return b;
  }

  function addNotice(html) {
    var row = el('div', 'mrow bot');
    row.appendChild(el('div', 'notice', html));
    row.style.maxWidth = '100%';
    msgs.appendChild(row); scrollDown();
  }

  function addDashCard(rows) {
    var row = el('div', 'mrow bot');
    var card = el('div', 'dashcard');
    card.appendChild(el('div', 'dl-head', '&#128203; Saved to your dashboard'));
    rows.forEach(function (r) {
      card.appendChild(el('div', 'dl-row', '<span>' + r[0] + ':</span> <b>' + escapeHtml(r[1]) + '</b>'));
    });
    row.appendChild(card);
    row.style.maxWidth = '100%';
    msgs.appendChild(row); scrollDown();
  }

  function showTyping() {
    var row = el('div', 'mrow bot', '');
    row.id = 'maya-typing-row';
    row.appendChild(el('div', 'mavatar', BIZ.host.charAt(0)));
    var b = el('div', 'bubble typing', '<i></i><i></i><i></i>');
    row.appendChild(b);
    msgs.appendChild(row); scrollDown();
  }
  function hideTyping() {
    var t = $('maya-typing-row');
    if (t) t.remove();
  }

  function setChips(list) {
    chipsBox.innerHTML = '';
    (list || []).forEach(function (c) {
      var btn = el('button', 'chip', c.label);
      btn.type = 'button';
      btn.addEventListener('click', function () { userSays(c.value || c.label, c.silent); });
      chipsBox.appendChild(btn);
    });
    scrollDown();
  }

  function showStars() {
    chipsBox.innerHTML = '';
    var wrap = el('div', 'stars-row');
    for (var i = 1; i <= 5; i++) {
      (function (n) {
        var s = el('button', 'star-btn', '&#11088;');
        s.type = 'button';
        s.setAttribute('aria-label', n + ' star' + (n > 1 ? 's' : ''));
        s.addEventListener('click', function () { pickStars(n); });
        wrap.appendChild(s);
      })(i);
    }
    chipsBox.appendChild(wrap);
    scrollDown();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- tap-to-call helper (fleet standard, 2026-10-16) ----------
     href is digits-and-plus-only (XSS-safe even from a hostile ?phone= param);
     the visible text reuses the normal phone escaping. */
  function callLinkHtml() {
    var href = 'tel:' + String(BIZ.phone).replace(/[^+\d]/g, '');
    return '<a class="call-link" href="' + escapeHtml(href) + '">&#128222; Call ' + escapeHtml(BIZ.phone) + '</a>';
  }

  /* ---------- bot speech ---------- */
  function say(html, chips, opts) {
    showTyping();
    var wait = Math.min(700 + html.length * 6, 1900);
    return delay(wait).then(function () {
      hideTyping();
      addBot(html);
      setChips(chips);
    });
  }

  function sayMany(items) {
    // items: [{html, chips, notice}]
    var p = Promise.resolve();
    items.forEach(function (it) {
      p = p.then(function () {
        showTyping();
        var wait = Math.min(600 + (it.html || '').length * 5, 1700);
        return delay(wait).then(function () {
          hideTyping();
          if (it.dash) { addDashCard(it.dash); }
          else if (it.notice) { addNotice(it.html); }
          else { addBot(it.html); }
          setChips(it.chips);
        });
      });
    });
    return p;
  }

  /* ---------- helpers ---------- */
  function makeRef() {
    var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    var r = '';
    for (var i = 0; i < 5; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
    return BIZ.refPrefix + '-' + r;
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* word-start keyword matching (proven 2026-10-03 standard): matches only at
     word starts so "foreclosure" no longer trips hours via "close",
     "separate" no longer trips review via "rate", "anywhere" no longer trips
     location via "where", and "scrow" no longer trips botox via "crow".
     Prefix keywords like 'schedul'/'reserv' still match; phrases keep
     word-start match. */
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function has(t) {
    var words = Array.prototype.slice.call(arguments, 1);
    return words.some(function (w) {
      return new RegExp('(^|[^a-z])' + escRe(w)).test(t);
    });
  }

  /* ---------- intent answers ---------- */
  function hoursHtml() {
    return '<b>Our hours:</b><br>Mon&ndash;Fri &middot; 9 AM &ndash; 7 PM<br>' +
      'Saturday &middot; 9 AM &ndash; 5 PM<br>Sunday &middot; closed<br><br>' +
      'Evening appointments are the first to go &mdash; want me to <b>book your free consultation</b>?';
  }

  function treatmentsHtml() {
    return 'Everything glow-related, under one roof. &#10024;<br><br>' +
      '<b>Most loved:</b><br>&middot; Botox &amp; Dysport &mdash; from <b>$12/unit</b><br>' +
      '&middot; Lip filler &mdash; from <b>$549</b><br>' +
      '&middot; Laser hair removal &mdash; from <b>$99/session</b><br>' +
      '&middot; Signature Glow facial &mdash; from <b>$129</b><br>' +
      '&middot; Glow Membership &mdash; <b>$149/mo</b><br><br>' +
      'Every plan starts with a <b>free consultation</b> &mdash; zero pressure. What are you curious about?';
  }

  function botoxHtml() {
    return 'Botox &amp; Dysport from <b>$12/unit</b> &mdash; most foreheads run 20&ndash;40 units. &#10024;<br><br>' +
      'Our philosophy: <b>natural, never frozen</b>. Every treatment starts with a <b>free consultation</b> where we map your facial movement first. Want me to book you in?';
  }

  function fillerHtml() {
    return 'Lip filler starts at <b>$549/syringe</b> &mdash; cheeks, under-eyes and jawline from there. &#128139;<br><br>' +
      'All by <b>expert injectors</b> under our licensed medical director, with a <b>free consultation</b> first so the plan fits your face &mdash; not a template. Shall I book your consult?';
  }

  function laserHtml() {
    return 'Laser hair removal from <b>$99/session</b>, with package pricing that brings it down further &mdash; safe for <b>all skin tones</b>, nearly painless. &#9889;<br><br>' +
      'Most areas need 6&ndash;8 sessions. Book a <b>free consultation</b> and we&rsquo;ll map your exact plan and price. Want in?';
  }

  function skinHtml() {
    return 'For skin that turns heads: our <b>Signature Glow facial from $129</b>, chemical peels from <b>$149</b>, and microneedling from <b>$249</b> for texture and acne scars. &#127748;<br><br>' +
      'Not sure what your skin needs? That&rsquo;s what the <b>free consultation</b> is for. Book one?';
  }

  function membershipHtml() {
    return 'The <b>Glow Membership &mdash; $149/mo</b>: a monthly facial or peel, <b>10% off all injectables</b>, and priority booking. &#128142;<br><br>' +
      'Members save the most on Botox touch-ups. Want me to book a <b>free consultation</b> to see if it fits?';
  }

  function consultHtml() {
    return 'Yes &mdash; <b>consultations are always free</b>. &#129309;<br><br>' +
      'You&rsquo;ll meet a real specialist, get an honest plan and exact pricing &mdash; <b>zero pressure, zero charge</b>. Shall I book yours?';
  }

  function defaultChips() {
    return [
      { label: '&#10024; Our treatments' },
      { label: '&#128197; Book a consultation' },
      { label: '&#127769; After-hours demo' },
      { label: '&#11088; Rate your visit' },
      { label: '&#129522; 60-sec glow quiz', value: 'quiz' },
      { label: '&#128203; 60-sec consult-prep quiz', value: 'prep quiz' },
      { label: '🎉 60-sec event-ready quiz', value: 'event quiz' },
      { label: '💎 60-sec membership quiz', value: 'membership quiz' },
      { label: '💰 60-sec budget quiz', value: 'budget quiz' },
      { label: '🧴 60-sec skin-type quiz', value: 'skin quiz' },
      { label: '💧 60-sec hydration quiz', value: 'hydration quiz' },
      { label: '🎁 60-sec gift-card quiz', value: 'gift card quiz' }
    ];
  }

  function greet() {
    greeted = true;
    return say(
      'Hi gorgeous! I\'m <b>' + escapeHtml(BIZ.host) + '</b>, ' + escapeHtml(BIZ.name) + '\'s aesthetic coordinator. &#10024;<br><br>' +
      'Ask me about <b>treatments</b>, <b>pricing</b> or <b>memberships</b> &mdash; or I can <b>book your free consultation</b> right now. What can I help with?',
      defaultChips()
    );
  }

  /* ---------- flows ---------- */
  var REASONS = ['Botox', 'Lip filler', 'Laser hair removal', 'Facial', 'Consultation', 'Membership'];

  function startBooking() {
    S.mode = 'booking'; S.step = 0; S.booking = {};
    return say('Wonderful &mdash; let\'s get you glowing. <b>What are you interested in?</b>',
      REASONS.map(function (r) { return { label: r }; }));
  }

  function bookingStep(text) {
    var t = text.toLowerCase().trim();
    if (S.step === 0) {
      var reason = 'Consultation';
      if (has(t, 'botox', 'dysport', 'wrinkle')) reason = 'Botox';
      if (has(t, 'lip', 'filler', 'juvederm')) reason = 'Lip filler';
      if (has(t, 'laser', 'hair removal')) reason = 'Laser hair removal';
      if (has(t, 'facial', 'peel', 'microneedling')) reason = 'Facial';
      if (has(t, 'member')) reason = 'Membership';
      S.booking.reason = reason; S.step = 1;
      return say('<b>' + escapeHtml(reason) + '</b> &mdash; excellent choice. <b>What\'s your name?</b>');
    }
    if (S.step === 1) {
      var name = text.trim();
      if (name.length < 2 || name.length > 40) {
        return say('And your <b>name</b> for the consultation?');
      }
      S.booking.name = name; S.step = 2;
      return say('Lovely to meet you, ' + escapeHtml(cap(name.split(' ')[0])) +
        '! Want a <b>text reminder</b> before your visit? Drop your number &mdash; or skip it.',
        [{ label: 'Skip', value: 'skip' }]);
    }
    if (S.step === 2) {
      var digits = t.replace(/\D/g, '');
      if (t !== 'skip' && digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(or tap Skip)</i>',
          [{ label: 'Skip', value: 'skip' }]);
      }
      if (t !== 'skip') S.booking.phone = text.trim();
      S.step = 3;
      return say('<b>Which day</b> works best for you?',
        [{ label: 'Tomorrow' }, { label: 'Thursday' }, { label: 'Friday' }, { label: 'Saturday' }]);
    }
    if (S.step === 3) {
      var day = 'Friday';
      if (has(t, 'tomorrow', 'today')) day = 'Tomorrow';
      else {
        var dm = t.match(/monday|tuesday|wednesday|thursday|friday|saturday|sunday/);
        if (dm) day = cap(dm[0]);
      }
      S.booking.day = day; S.step = 4;
      return say('<b>' + escapeHtml(day) + '</b> &mdash; perfect. <b>Morning or afternoon</b> &mdash; what time suits you?',
        [{ label: '10:00 AM' }, { label: '12:30 PM' }, { label: '3:00 PM' }, { label: '5:30 PM' }]);
    }
    if (S.step === 4) {
      var tm = t.match(/\d{1,2}(:\d{2})?\s*(am|pm)?/);
      if (!tm) {
        return say('What <b>time</b> should I hold for you? <i>(e.g. 3:00 PM)</i>',
          [{ label: '10:00 AM' }, { label: '3:00 PM' }, { label: '5:30 PM' }]);
      }
      var time = text.trim();
      if (!/am|pm/i.test(time)) time += ' PM';
      var ref = makeRef();
      S.booking.ref = ref;
      var line = '<b>&#9989; You\'re booked!</b><br><br><b>Free consultation</b> &middot; ' +
        escapeHtml(S.booking.reason) + ' &middot; ' + escapeHtml(S.booking.day) + ' at <b>' + escapeHtml(time) + '</b><br>Guest: <b>' + escapeHtml(S.booking.name) + '</b><br>' +
        'Reference: <span class="ref">' + ref + '</span><br><br>';
      if (S.booking.phone) line += 'We\'ll text your reminder. ';
      line += 'Come makeup-free if you can &mdash; we&rsquo;ll take great care of you. Anything else I can help with?<br><br>Prefer to talk it through? ' + callLinkHtml();
      S.mode = 'idle'; S.step = 0;
      return say(line, [{ label: '&#10024; Our treatments' }, { label: '&#128336; Hours & location' }]);
    }
  }

  function startAfterHours() {
    S.mode = 'afterhours'; S.step = 0; S.ah = {};
    return sayMany([
      {
        notice: true,
        html: '&#127769; <b>It\'s 11:42 PM</b> &mdash; we\'re closed right now, but I\'m ' + escapeHtml(BIZ.host) +
          ', ' + escapeHtml(BIZ.name) + '\'s aesthetic coordinator, and I\'m still here. <b>Glow curiosity doesn\'t keep office hours.</b>'
      },
      { html: 'Tell me your <b>name</b> and I\'ll make sure the morning team reaches out first thing &mdash; <b>consultation slots go fast</b>.' }
    ]);
  }

  function afterHoursStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      if (t.length < 2 || t.length > 40 || /\d/.test(t)) {
        return say('What <b>name</b> should I save this under?');
      }
      S.ah.name = t; S.step = 1;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> for the morning team to reach you?');
    }
    if (S.step === 1) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.ah.phone = t; S.step = 2;
      return say('Got it. And just between us &mdash; <b>what are you dreaming of changing?</b>',
        [{ label: 'Botox', value: 'Botox' }, { label: 'Lip filler', value: 'Lip filler' }, { label: 'Laser hair removal', value: 'Laser hair removal' }, { label: 'Skip', value: 'skip' }]);
    }
    if (S.step === 2) {
      S.ah.concern = (t === 'skip') ? 'General inquiry' : t;
      saveLead({ name: S.ah.name, phone: S.ah.phone, concern: S.ah.concern, topic: S.ah.concern, details: '—', source: 'after-hours 11:42 PM' });
      S.mode = 'idle'; S.step = 0;
      return sayMany([
        { html: '<b>&#9989; Saved!</b> The morning team will reach out <b>first thing</b> &mdash; consultation slots go fast, and now you&rsquo;re first in line. No need to wonder till 9 AM if anyone saw your message.' },
        {
          dash: [
            ['New lead', S.ah.name],
            ['Phone', S.ah.phone],
            ['Interested in', S.ah.concern],
            ['Captured', '11:42 PM (after hours)']
          ]
        },
        {
          html: 'That\'s the whole point &mdash; <b>every midnight glow-curious visitor becomes a morning consultation</b>, not a client lost to the spa down the street. Anything else tonight?',
          chips: defaultChips()
        }
      ]);
    }
  }

  function startReview() {
    S.mode = 'review'; S.step = 0;
    return say('We\'d love to hear it &mdash; <b>how was your visit?</b> Tap the stars:').then(function () {
      showStars();
    });
  }

  function pickStars(n) {
    chipsBox.innerHTML = '';
    addUser('\u2B50'.repeat(n));
    if (n === 5) {
      S.mode = 'idle';
      say('You just made our whole team glow! &#128525;<br><br>Would you <b>share that on Google</b>? It genuinely keeps a local spa like ours thriving.',
        [{ label: 'Not now', value: 'not now' }]).then(function () {
          var row = document.querySelector('#maya-msgs .mrow.bot:last-child .bubble');
          if (row) {
            var a = document.createElement('a');
            a.className = 'gbtn'; a.href = 'https://www.google.com/maps'; a.target = '_blank'; a.rel = 'noopener';
            a.textContent = '\u2B50 Leave a Google review';
            row.appendChild(document.createElement('br'));
            row.appendChild(a); scrollDown();
          }
        });
    } else {
      S.mode = 'review'; S.step = 1;
      say('Thank you for being honest &mdash; that\'s how we get better. <b>What could we do better</b> next time?');
    }
  }

  function reviewStep(text) {
    S.mode = 'idle'; S.step = 0;
    saveLead({ name: '(review feedback)', phone: '\u2014', topic: 'Private feedback', details: text.trim(), source: 'review routing' });
    return say('<b>Noted &mdash; truly.</b> Our spa director will personally follow up on this.<br><br>' +
      'We\'d love a second chance to earn those last stars. Can I book you a free consultation?',
      [{ label: '&#128197; Book a consultation' }, { label: 'No thanks', value: 'no thanks' }]);
  }

  /* ---------- 60-sec glow quiz (lead-capture pilot, fleet pattern 2026-10-21) ----------
     HONESTY (hard rule): Ava NEVER invents treatment results, prices, before/afters,
     or availability — the quiz promises a personalized treatment-plan recommendation
     for the visitor's concern, never fabricated specifics. */
  var QUIZ_CONCERNS = ['Fine lines & wrinkles', 'Dark spots', 'Acne & breakouts', 'Dull, tired skin', 'Unwanted hair'];
  var QUIZ_TREATMENTS = ['Botox', 'Fillers', 'Laser', 'Facials', 'Not sure yet'];
  var QUIZ_TIMELINES = ['ASAP', 'This month', 'In 1–3 months', 'Just exploring'];

  function canonChoice(t, options) {
    var tl = t.toLowerCase();
    for (var i = 0; i < options.length; i++) {
      if (tl === options[i].toLowerCase()) return options[i];
    }
    return t.trim().slice(0, 60); /* free text accepted, length-capped */
  }

  function startQuiz() {
    S.mode = 'quiz'; S.step = 0; S.quiz = {};
    return say('<b>&#129522; The 60-second glow quiz!</b><br><br>' +
      'Three quick questions and I&rsquo;ll build your <b>glow profile</b> &mdash; then I&rsquo;ll put together a <b>personalized treatment-plan recommendation</b> for your skin concern. No spam, no guesswork.<br><br>' +
      '<b>First: what&rsquo;s your top skin concern?</b>',
      QUIZ_CONCERNS.map(function (c) { return { label: c }; }));
  }

  function quizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.quiz.concern = canonChoice(t, QUIZ_CONCERNS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.quiz.concern) + '</b>. &#129522;<br><br><b>Which treatment</b> are you most curious about?',
        QUIZ_TREATMENTS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.quiz.treatment = canonChoice(t, QUIZ_TREATMENTS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.quiz.treatment) + '</b> it is. &#129522;<br><br><b>When</b> are you thinking of starting?',
        QUIZ_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 2) {
      S.quiz.timeline = canonChoice(t, QUIZ_TIMELINES); S.step = 3;
      return say('Love it. &#129522;<br><br><b>What&rsquo;s your name</b> for the glow profile?');
    }
    if (S.step === 3) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the glow profile?');
      }
      S.quiz.name = t; S.step = 4;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your treatment-plan recommendation to?');
    }
    if (S.step === 4) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.quiz.phone = t;
      return finishQuiz();
    }
  }

  function finishQuiz() {
    var q = S.quiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Glow quiz — qualified lead',
      details: 'Concern ' + q.concern + ' · Treatment ' + q.treatment + ' · Timeline ' + q.timeline,
      source: 'glow quiz'
    });
    S.mode = 'idle'; S.step = 0; S.quiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#129522;<br><br>Here&rsquo;s your glow profile:' },
      {
        dash: [
          ['Concern', q.concern],
          ['Treatment', q.treatment],
          ['Timeline', q.timeline]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized treatment-plan recommendation</b> for your concern and send it to your number &mdash; built around your skin, not a generic package. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec consult-prep quiz (fleet second-quiz port, 2026-10-27) ----------
     HONESTY (hard rule): Ava NEVER invents treatment results, prices, before/afters,
     outcomes, or availability — the quiz promises a personalized consultation plan
     built around the visitor's priority, plus what to bring to the first visit,
     never fabricated specifics. */
  var PREP_PRIORS = ['First time', 'A few times', 'Regular client'];
  var PREP_PRIORITIES = ['Natural results', 'Fastest results', 'Lowest downtime', 'Best value'];

  function startPrepQuiz() {
    S.mode = 'prepquiz'; S.step = 0; S.prepquiz = {};
    return say('<b>&#128203; The 60-second consult-prep quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>consult-prep profile</b> &mdash; then I&rsquo;ll put together a <b>personalized consultation plan</b> built around what matters most to you, plus what to bring to your first visit. No spam, no guesswork.<br><br>' +
      '<b>First: have you had med-spa treatments before?</b>',
      PREP_PRIORS.map(function (c) { return { label: c }; }));
  }

  function prepQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.prepquiz.prior = canonChoice(t, PREP_PRIORS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.prepquiz.prior) + '</b>. &#128203;<br><br><b>What matters most</b> for your visit?',
        PREP_PRIORITIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.prepquiz.priority = canonChoice(t, PREP_PRIORITIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.prepquiz.priority) + '</b> it is. &#128203;<br><br><b>What&rsquo;s your name</b> for the consult-prep profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the consult-prep profile?');
      }
      S.prepquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your consultation plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.prepquiz.phone = t;
      return finishPrepQuiz();
    }
  }

  function finishPrepQuiz() {
    var q = S.prepquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Consult-prep quiz — qualified lead',
      details: 'Prior ' + q.prior + ' · Priority ' + q.priority,
      source: 'consult-prep quiz'
    });
    S.mode = 'idle'; S.step = 0; S.prepquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> &#128203;<br><br>Here&rsquo;s your consult-prep profile:' },
      {
        dash: [
          ['Prior', q.prior],
          ['Priority', q.priority]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized consultation plan</b> built around your priority and send it to your number &mdash; plus what to bring (a list of the products you use now, makeup-free if you can), so your first visit is all signal, no guesswork. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec event-ready quiz (fleet third-quiz port, 2026-11-03) ----------
     HONESTY (hard rule): Ava NEVER invents treatment results, prices, before/afters,
     outcomes, availability, dates held, or guarantees — the quiz promises a
     personalized event-ready plan built around the visitor's occasion + timeline,
     and the specialist confirms the actual treatment timing on the free
     consultation call, never fabricated specifics. */
  var EVENT_OCCASIONS = ['Wedding', 'Photoshoot', 'Vacation', 'Big night out'];
  var EVENT_TIMELINES = ['This week', 'This month', 'In 1–3 months', 'Just exploring'];

  function startEventQuiz() {
    S.mode = 'eventquiz'; S.step = 0; S.eventquiz = {};
    return say('<b>🎉 The 60-second event-ready quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>event-ready profile</b> &mdash; then I&rsquo;ll put together a <b>personalized event-ready plan</b> built around your occasion and timeline. On your <b>free consultation call</b>, the specialist will confirm the actual treatment timing for you. No spam, no guesswork.<br><br>' +
      '<b>First: what&rsquo;s the occasion?</b>',
      EVENT_OCCASIONS.map(function (c) { return { label: c }; }));
  }

  function eventQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.eventquiz.occasion = canonChoice(t, EVENT_OCCASIONS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.eventquiz.occasion) + '</b>. 🎉<br><br><b>When</b> is it happening?',
        EVENT_TIMELINES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.eventquiz.timeline = canonChoice(t, EVENT_TIMELINES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.eventquiz.timeline) + '</b> it is. 🎉<br><br><b>What&rsquo;s your name</b> for the event-ready profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the event-ready profile?');
      }
      S.eventquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your event-ready plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.eventquiz.phone = t;
      return finishEventQuiz();
    }
  }

  function finishEventQuiz() {
    var q = S.eventquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Event-ready quiz — qualified lead',
      details: 'Occasion ' + q.occasion + ' · Timeline ' + q.timeline,
      source: 'event quiz'
    });
    S.mode = 'idle'; S.step = 0; S.eventquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 🎉<br><br>Here&rsquo;s your event-ready profile:' },
      {
        dash: [
          ['Occasion', q.occasion],
          ['Timeline', q.timeline]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized event-ready plan</b> built around your occasion and timeline and send it to your number &mdash; and on your <b>free consultation call</b>, the specialist will confirm the actual treatment timing for you. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec membership quiz (fleet fourth-quiz port, 2026-11-08) ----------
     HONESTY (hard rule): Ava NEVER invents membership prices, discounts, results,
     before/afters, availability, or guarantees — the quiz promises a personalized
     membership plan built around the visitor's goal + visit frequency, with an
     exact written quote AT THE VISIT, never fabricated specifics. */
  var MEMBERSHIP_GOALS = ['Monthly treatments', 'Botox savings', 'Regular facials', 'Self-care routine'];
  var MEMBERSHIP_FREQUENCIES = ['Weekly', 'Every 2 weeks', 'Monthly', 'Every few months'];

  function startMembershipQuiz() {
    S.mode = 'memberquiz'; S.step = 0; S.memberquiz = {};
    return say('<b>💎 The 60-second membership quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>membership profile</b> &mdash; then I&rsquo;ll put together a <b>personalized membership plan</b> built around your goal and how often you visit. At your visit, you&rsquo;ll get the <b>exact written quote</b> &mdash; no guesswork, no pressure.<br><br>' +
      '<b>First: what&rsquo;s your main membership goal?</b>',
      MEMBERSHIP_GOALS.map(function (c) { return { label: c }; }));
  }

  function membershipQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.memberquiz.goal = canonChoice(t, MEMBERSHIP_GOALS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.memberquiz.goal) + '</b>. 💎<br><br><b>How often</b> do you see yourself visiting?',
        MEMBERSHIP_FREQUENCIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.memberquiz.frequency = canonChoice(t, MEMBERSHIP_FREQUENCIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.memberquiz.frequency) + '</b> it is. 💎<br><br><b>What&rsquo;s your name</b> for the membership profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the membership profile?');
      }
      S.memberquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your membership plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.memberquiz.phone = t;
      return finishMembershipQuiz();
    }
  }

  function finishMembershipQuiz() {
    var q = S.memberquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Membership quiz — qualified lead',
      details: 'Goal ' + q.goal + ' · Frequency ' + q.frequency,
      source: 'membership quiz'
    });
    S.mode = 'idle'; S.step = 0; S.memberquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 💎<br><br>Here&rsquo;s your membership profile:' },
      {
        dash: [
          ['Goal', q.goal],
          ['Frequency', q.frequency]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized membership plan</b> built around your goal and how often you visit and send it to your number &mdash; and <b>at your visit</b>, you&rsquo;ll get the <b>exact written quote</b> before anything is booked. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec budget quiz (fleet fifth-quiz port, 2026-11-13) ----------
     HONESTY (hard rule): Ava NEVER invents prices, discounts, results,
     before/afters, availability, or guarantees — the quiz promises a personalized
     plan matched to the visitor's OWN stated budget, with an exact written quote
     AT THE VISIT, never fabricated specifics. The budget ranges are the visitor's
     answer choices, not prices quoted by Ava. */
  var BUDGET_RANGES = ['Under $100', '$100–$250', '$250–$500', '$500+'];
  var BUDGET_PRIORITIES = ['One signature treatment', 'A little of everything', 'Best value membership', 'Just this visit'];

  function startBudgetQuiz() {
    S.mode = 'budgetquiz'; S.step = 0; S.budgetquiz = {};
    return say('<b>💰 The 60-second budget quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>budget profile</b> &mdash; then I&rsquo;ll put together a <b>personalized plan matched to your budget</b>. At your visit, you&rsquo;ll get the <b>exact written quote</b> &mdash; no guesswork, no pressure.<br><br>' +
      '<b>First: what&rsquo;s your budget for this visit?</b>',
      BUDGET_RANGES.map(function (c) { return { label: c }; }));
  }

  function budgetQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.budgetquiz.budget = canonChoice(t, BUDGET_RANGES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.budgetquiz.budget) + '</b>. 💰<br><br><b>What matters most</b> for this visit?',
        BUDGET_PRIORITIES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.budgetquiz.priority = canonChoice(t, BUDGET_PRIORITIES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.budgetquiz.priority) + '</b> it is. 💰<br><br><b>What&rsquo;s your name</b> for the budget profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the budget profile?');
      }
      S.budgetquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your budget plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.budgetquiz.phone = t;
      return finishBudgetQuiz();
    }
  }

  function finishBudgetQuiz() {
    var q = S.budgetquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Budget quiz — qualified lead',
      details: 'Budget ' + q.budget + ' · Priority ' + q.priority,
      source: 'budget quiz'
    });
    S.mode = 'idle'; S.step = 0; S.budgetquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 💰<br><br>Here&rsquo;s your budget profile:' },
      {
        dash: [
          ['Budget', q.budget],
          ['Priority', q.priority]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized plan matched to your budget</b> and send it to your number &mdash; and <b>at your visit</b>, you&rsquo;ll get the <b>exact written quote</b> before anything is booked. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec skin-type quiz (fleet seventh-quiz port, 2026-11-19) ----------
     HONESTY (hard rule): Ava NEVER invents prices, results, before/afters,
     availability, or guarantees — the quiz promises a personalized skin plan
     matched to the visitor's OWN stated skin type + goal, with an exact
     written quote AT THE VISIT, never fabricated specifics. The skin types
     and goals are the visitor's answer choices, not a diagnosis by Ava. */
  var SKIN_TYPES = ['Oily', 'Dry', 'Combination', 'Sensitive'];
  var SKIN_GOALS = ['Clear breakouts', 'Deep hydration', 'Even tone & glow', 'Smooth fine lines'];

  function startSkinQuiz() {
    S.mode = 'skinquiz'; S.step = 0; S.skinquiz = {};
    return say('<b>🧴 The 60-second skin-type quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>skin-type profile</b> &mdash; then I&rsquo;ll put together a <b>personalized skin plan matched to your skin type and goal</b>. At your visit, you&rsquo;ll get the <b>exact written quote</b> &mdash; no guesswork, no pressure.<br><br>' +
      '<b>First: what&rsquo;s your skin type?</b>',
      SKIN_TYPES.map(function (c) { return { label: c }; }));
  }

  function skinQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.skinquiz.skintype = canonChoice(t, SKIN_TYPES); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.skinquiz.skintype) + '</b>. 🧴<br><br><b>What&rsquo;s your main skin goal?</b>',
        SKIN_GOALS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.skinquiz.goal = canonChoice(t, SKIN_GOALS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.skinquiz.goal) + '</b> it is. 🧴<br><br><b>What&rsquo;s your name</b> for the skin-type profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the skin-type profile?');
      }
      S.skinquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your skin plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.skinquiz.phone = t;
      return finishSkinQuiz();
    }
  }

  function finishSkinQuiz() {
    var q = S.skinquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Skin-type quiz — qualified lead',
      details: 'Skin ' + q.skintype + ' · Goal ' + q.goal,
      source: 'skin quiz'
    });
    S.mode = 'idle'; S.step = 0; S.skinquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 🧴<br><br>Here&rsquo;s your skin-type profile:' },
      {
        dash: [
          ['Skin type', q.skintype],
          ['Goal', q.goal]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized skin plan matched to your skin type and goal</b> and send it to your number &mdash; and <b>at your visit</b>, you&rsquo;ll get the <b>exact written quote</b> before anything is booked. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec hydration quiz (fleet eighth-quiz port, 2026-12-03) ----------
     HONESTY (hard rule): Ava NEVER invents prices, results, before/afters,
     outcomes, availability, guarantees, or slots held — the quiz promises a
     personalized hydration plan matched to the visitor's OWN stated hydration
     level + boost, plus what to expect at the free consultation, with an exact
     written quote AT THE VISIT, never fabricated specifics. The hydration
     levels and boosts are the visitor's answer choices, not a diagnosis by Ava. */
  var HYDRATION_LEVELS = ['Dry & tight', 'Oily yet dehydrated', 'Dull & tired', 'Comfortable & balanced'];
  var HYDRATION_BOOSTS = ['HydraFacial', 'IV hydration drip', 'Daily skincare routine', 'Not sure yet'];

  function startHydrationQuiz() {
    S.mode = 'hydrationquiz'; S.step = 0; S.hydrationquiz = {};
    return say('<b>💧 The 60-second hydration quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>hydration profile</b> &mdash; then I&rsquo;ll put together a <b>personalized hydration plan matched to your skin&rsquo;s hydration level and goal</b>. At your visit, you&rsquo;ll get the <b>exact written quote</b> &mdash; no guesswork, no pressure.<br><br>' +
      '<b>First: how does your skin feel most days?</b>',
      HYDRATION_LEVELS.map(function (c) { return { label: c }; }));
  }

  function hydrationQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.hydrationquiz.level = canonChoice(t, HYDRATION_LEVELS); S.step = 1;
      return say('Got it &mdash; <b>' + escapeHtml(S.hydrationquiz.level) + '</b>. 💧<br><br><b>What would boost your hydration most?</b>',
        HYDRATION_BOOSTS.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.hydrationquiz.boost = canonChoice(t, HYDRATION_BOOSTS); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.hydrationquiz.boost) + '</b> it is. 💧<br><br><b>What&rsquo;s your name</b> for the hydration profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the hydration profile?');
      }
      S.hydrationquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your hydration plan to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.hydrationquiz.phone = t;
      return finishHydrationQuiz();
    }
  }

  function finishHydrationQuiz() {
    var q = S.hydrationquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Hydration quiz — qualified lead',
      details: 'Hydration ' + q.level + ' · Boost ' + q.boost,
      source: 'hydration quiz'
    });
    S.mode = 'idle'; S.step = 0; S.hydrationquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 💧<br><br>Here&rsquo;s your hydration profile:' },
      {
        dash: [
          ['Hydration level', q.level],
          ['Boost', q.boost]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized hydration plan matched to your skin&rsquo;s hydration level and goal</b> and send it to your number &mdash; and at your <b>free consultation</b>, the specialist will talk you through what to expect, then give you the <b>exact written quote at the visit</b> before anything is booked. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- 60-sec gift-card quiz (fleet eighth-quiz port, 2026-12-08) ----------
     HONESTY (hard rule): Ava NEVER invents gift-card denominations, prices,
     results, before/afters, outcomes, availability, guarantees, or slots
     held — the quiz promises a personalized gift recommendation matched to
     the visitor's OWN stated recipient + what they'd love, plus what to
     expect at the free consultation, with an exact written quote AT THE
     VISIT, never fabricated specifics. The recipients and gift options are
     the visitor's answer choices, not prices quoted by Ava. */
  var GIFT_RECIPIENTS = ['My partner', 'My best friend', 'My mom', 'Myself — treat me!'];
  var GIFT_LOVES = ['A glow facial', 'Botox or filler', 'Laser hair removal', 'Let them choose'];

  function startGiftQuiz() {
    S.mode = 'giftquiz'; S.step = 0; S.giftquiz = {};
    return say('<b>🎁 The 60-second gift-card quiz!</b><br><br>' +
      'Two quick questions and I&rsquo;ll build your <b>gift profile</b> &mdash; then I&rsquo;ll put together a <b>personalized gift recommendation matched to who it&rsquo;s for and what they&rsquo;d love</b>. At your visit, you&rsquo;ll get the <b>exact written quote</b> &mdash; no guesswork, no pressure.<br><br>' +
      '<b>First: who&rsquo;s the gift for?</b>',
      GIFT_RECIPIENTS.map(function (c) { return { label: c }; }));
  }

  function giftQuizStep(text) {
    var t = text.trim();
    if (S.step === 0) {
      S.giftquiz.giftee = canonChoice(t, GIFT_RECIPIENTS); S.step = 1;
      return say('Lovely choice &mdash; <b>' + escapeHtml(S.giftquiz.giftee) + '</b> will adore it. 🎁<br><br><b>What would they love most?</b>',
        GIFT_LOVES.map(function (x) { return { label: x }; }));
    }
    if (S.step === 1) {
      S.giftquiz.love = canonChoice(t, GIFT_LOVES); S.step = 2;
      return say('Noted &mdash; <b>' + escapeHtml(S.giftquiz.love) + '</b> it is. 🎁<br><br><b>What&rsquo;s your name</b> for the gift profile?');
    }
    if (S.step === 2) {
      if (t.length < 2 || t.length > 40) {
        return say('And your <b>name</b> for the gift profile?');
      }
      S.giftquiz.name = t; S.step = 3;
      return say('Thanks, ' + escapeHtml(cap(t.split(' ')[0])) + '! And the best <b>number</b> to send your gift recommendation to?');
    }
    if (S.step === 3) {
      var digits = t.replace(/\D/g, '');
      if (digits.length < 7) {
        return say('Hmm, that doesn\'t look like a complete number &mdash; mind double-checking it? <i>(digits only is fine)</i>');
      }
      S.giftquiz.phone = t;
      return finishGiftQuiz();
    }
  }

  function finishGiftQuiz() {
    var q = S.giftquiz;
    saveLead({
      name: q.name,
      phone: q.phone,
      topic: 'Gift-card quiz — qualified lead',
      details: 'Gift for ' + q.giftee + ' · They\'d love ' + q.love,
      source: 'gift card quiz'
    });
    S.mode = 'idle'; S.step = 0; S.giftquiz = {};
    return sayMany([
      { html: '<b>&#9989; Quiz complete!</b> 🎁<br><br>Here&rsquo;s your gift profile:' },
      {
        dash: [
          ['Gift for', q.giftee],
          ['They\'d love', q.love]
        ]
      },
      {
        html: 'I&rsquo;ll put together a <b>personalized gift recommendation matched to who it&rsquo;s for and what they&rsquo;d love</b> and send it to your number &mdash; and at your <b>free consultation</b>, the specialist will talk you through what to expect, then give you the <b>exact written quote at the visit</b> before anything is booked. ' +
          'That&rsquo;s the whole point &mdash; <b>every visitor becomes a consultation</b>, not a missed customer. Anything else I can help with?',
        chips: defaultChips()
      }
    ]);
  }

  /* ---------- main router ---------- */
  function route(text) {
    var t = text.toLowerCase().trim();

    if (S.mode === 'booking') return bookingStep(text);
    if (S.mode === 'afterhours') return afterHoursStep(text);
    if (S.mode === 'quiz') return quizStep(text);
    if (S.mode === 'prepquiz') return prepQuizStep(text);
    if (S.mode === 'eventquiz') return eventQuizStep(text);
    if (S.mode === 'memberquiz') return membershipQuizStep(text);
    if (S.mode === 'budgetquiz') return budgetQuizStep(text);
    if (S.mode === 'skinquiz') return skinQuizStep(text);
    if (S.mode === 'hydrationquiz') return hydrationQuizStep(text);
    if (S.mode === 'giftquiz') return giftQuizStep(text);
    if (S.mode === 'review' && S.step === 1) return reviewStep(text);

    if (has(t, 'book', 'appoint', 'schedul')) return startBooking();
    if (has(t, 'after hour', 'after-hour', 'closed', 'late night', 'midnight', '11:42')) return startAfterHours();
    if (has(t, 'review', 'rate', 'stars', 'feedback')) return startReview();
    /* 60-sec glow quiz: word-start keywords only — verified 2026-10-22 that NO
       med-spa router keyword starts with 'qui', so the chip value 'quiz' can
       never be hijacked (the word-start 'buy' prefix bug class caught on
       real-estate, 2026-10-20, does not apply here). */
    /* 60-sec consult-prep quiz: trigger BEFORE the glow-quiz trigger — the chip
       value 'prep quiz' contains 'quiz', so the glow quiz's word-start 'quiz'
       match would otherwise hijack it into the glow quiz (the real-estate
       'buy'/'buyer' bug class, 2026-10-20). Bare 'prep' alone triggers nothing. */
    /* 60-sec event-ready quiz: trigger BEFORE both the prep-quiz and glow-quiz
       triggers — the chip value 'event quiz' contains 'quiz', so the glow
       quiz's word-start 'quiz' match would otherwise hijack it (the
       real-estate 'buy'/'buyer' bug class, 2026-10-20). Bare 'event' alone
       triggers nothing: it matches no 'event quiz' phrase and falls through
       to the graceful fallback. No existing med-spa router keyword starts
       with 'event' (audited 2026-11-03). */
    /* 60-sec membership quiz: trigger FIRST, before the event-quiz, prep-quiz
       AND glow-quiz triggers — the chip value 'membership quiz' contains 'quiz',
       so the glow quiz's word-start 'quiz' match would otherwise hijack it (the
       real-estate 'buy'/'buyer' bug class, 2026-10-20). ROUTER AUDIT 2026-11-08:
       the only med-spa keywords starting with 'mem'/'member' are the membership
       INFO branch ('membership', 'member', 'monthly plan') and the booking
       reason check ('member') — both sit AFTER the quiz triggers, so bare
       'membership' / 'member' still reach the $149/mo membership info, never
       the quiz; bare 'membership quiz' can only land here. No keyword starts
       with 'member' before the quiz triggers. */
    /* 60-sec budget quiz: trigger FIRST, before the membership-quiz, event-quiz,
       prep-quiz AND glow-quiz triggers — the chip value 'budget quiz' contains
       'quiz', so the glow quiz's word-start 'quiz' match would otherwise hijack
       it (the real-estate 'buy'/'buyer' bug class, 2026-10-20). ROUTER AUDIT
       2026-11-13: NO existing router keyword matches bare 'budget' — the
       pricing branch keywords ('price', 'cost', 'how much', 'expensive',
       'cheap', '$$', 'fee') share no substring with 'budget', and no other
       branch keyword starts with 'budg', so bare 'budget' still falls through
       to the graceful fallback, exactly as before; only the exact phrase
       'budget quiz' lands here. */
    /* 60-sec skin-type quiz: trigger FIRST, before the budget-quiz,
       membership-quiz, event-quiz, prep-quiz AND glow-quiz triggers — the chip
       value 'skin quiz' contains 'quiz', so the glow quiz's word-start 'quiz'
       match would otherwise hijack it (the real-estate 'buy'/'buyer' bug
       class, 2026-10-20). ROUTER AUDIT 2026-11-19: NO existing router keyword
       matches bare 'skin' — the skin-info branch keywords ('facial', 'peel',
       'microneedling', 'acne scar', 'dark spot', 'glow') share no substring
       with it, the booking reason check has no 'skin', and the glow quiz's
       own chip labels ('Dull, tired skin') are not router keywords — so bare
       'skin', 'skin type', 'oily skin', 'dry skin' and 'my skin is oily'
       still fall through to the graceful fallback, exactly as before; only
       the exact phrase 'skin quiz' lands here. NOTE: 'skin quiz' was REMOVED
       from the glow-quiz trigger below — it was a glow alias until 2026-11-19
       and would now be dead code behind this trigger. */
    /* 60-sec hydration quiz: trigger FIRST, before the skin-quiz,
       budget-quiz, membership-quiz, event-quiz, prep-quiz AND glow-quiz
       triggers — the chip value 'hydration quiz' contains 'quiz', so the glow
       quiz's word-start 'quiz' match would otherwise hijack it (the
       real-estate 'buy'/'buyer' bug class, 2026-10-20). ROUTER AUDIT
       2026-12-03: NO existing router keyword matches bare 'hydration' — no
       keyword starts with 'hydr', and the nearest lookalikes ('hour',
       'human', 'how much') share no substring with it, so bare 'hydration',
       'hydrated skin', 'my skin is dehydrated' and 'i need hydration' still
       fall through to the graceful fallback, exactly as before; only the exact
       phrase 'hydration quiz' lands here. The skin quiz's Q2 goal label
       ('Deep hydration') is a chip label, not a router keyword — no
       collision. Losers audited: anti-aging (blurs into glow Q1 'Fine lines
       & wrinkles' + botox branch), laser/facial/lip/peel/botox (bare word
       hits its own info branch; Q1 blurs into that branch + booking reasons),
       acne (duplicates glow Q1 'Acne & breakouts' + skin Q2 'Clear
       breakouts'), body (no body service in demo copy — weak service-fit),
       wedding (duplicates event Q1 occasion 'Wedding'), wellness (vague;
       blurs into membership goal 'Self-care routine' + tagline). */
    /* 60-sec gift-card quiz: trigger FIRST, before the hydration-quiz,
       skin-quiz, budget-quiz, membership-quiz, event-quiz, prep-quiz AND
       glow-quiz triggers — the chip value 'gift card quiz' contains 'quiz',
       so the glow quiz's word-start 'quiz' match would otherwise hijack it
       (the real-estate 'buy'/'buyer' bug class, 2026-10-20). Aliases 'gift
       quiz' + 'gift-card quiz' ride the same trigger. ROUTER AUDIT
       2026-12-08: NO existing router keyword matches bare 'gift' or 'gift
       card' — the word appears ZERO times in widget.js, no keyword starts
       with 'gift'/'card', so bare 'gift', 'gift card', 'gift-card', 'my gift
       card', 'i want a gift card' and 'a gift for my mom' still fall through
       to the graceful fallback, exactly as before; only the exact phrases
       'gift card quiz' / 'gift quiz' / 'gift-card quiz' land here. No quiz
       Q1/Q2 chip label, booking reason, or info branch mentions gifts, so
       the topic blurs into nothing. Losers audited: IV/drip (blurs into
       hydration Q2 chip 'IV hydration drip'); microneedling / chemical-peel
       (bare word hits the skin-info branch); waxing / massage / couples
       (no such service in demo copy — weak service-fit, same class as the
       2026-12-03 'body' rejection); holiday / bridesmaid (blur into event
       Q1 'Wedding'); new-client / first-visit (blur into prep Q1 'First
       time'); self-care (blurs into membership goal 'Self-care routine');
       hair (blurs into laser info + booking reason 'Laser hair removal');
       spa-day / maintenance / recovery / jawline (router-clean but vague,
       Q1/Q2 would duplicate event occasions, membership frequencies, or
       booking reasons; gift-card wins on distinctness + service fit).
       Re-confirmed 2026-12-03 rejections: anti-aging, laser, acne, facial,
       lip, body, peel, botox, wedding, wellness. */
    if (has(t, 'gift card quiz', 'gift quiz', 'gift-card quiz')) return startGiftQuiz();
    if (has(t, 'hydration quiz')) return startHydrationQuiz();
    if (has(t, 'skin quiz')) return startSkinQuiz();
    if (has(t, 'budget quiz')) return startBudgetQuiz();
    if (has(t, 'membership quiz', 'member quiz')) return startMembershipQuiz();
    if (has(t, 'event quiz', 'event-ready quiz', 'event ready quiz')) return startEventQuiz();
    if (has(t, 'prep quiz', 'consult prep quiz', 'consultation prep quiz')) return startPrepQuiz();
    if (has(t, 'quiz', 'glow quiz', 'find my treatment', 'treatment match', 'match quiz')) return startQuiz();
    if (has(t, 'botox', 'dysport', 'wrinkle', 'forehead lines', 'crow')) return say(botoxHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'lip filler', 'lip', 'filler', 'juvederm', 'cheek filler', 'under-eye', 'under eye')) return say(fillerHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'laser', 'hair removal')) return say(laserHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'facial', 'peel', 'microneedling', 'acne scar', 'dark spot', 'glow')) return say(skinHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'membership', 'member', 'monthly plan')) return say(membershipHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'consult')) return say(consultHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'hour', 'open', 'close', 'when do you', 'what time')) return say(hoursHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'where', 'address', 'location', 'direction', 'park', 'find you')) {
      return say('Find us at <b>' + escapeHtml(BIZ.address) + '</b> &mdash; easy in-and-out in ' + escapeHtml(BIZ.city) + ', free parking right outside. &#128205;<br><br>' + callLinkHtml() + ' &mdash; we&rsquo;re happy to help anytime.',
        [{ label: '&#128197; Book a consultation' }]);
    }
    if (has(t, 'treatment', 'service', 'offer', 'do you do', 'price list', 'menu')) return say(treatmentsHtml(), [{ label: '&#128197; Book a consultation' }]);
    if (has(t, 'price', 'cost', 'how much', 'expensive', 'cheap', '$$', 'fee')) return say('Honest pricing, in writing: Botox from <b>$12/unit</b>, lip filler from <b>$549</b>, laser hair removal from <b>$99/session</b>, Signature Glow facial from <b>$129</b>, membership <b>$149/mo</b>. Consultations are <b>always free</b>. &#10024;', [{ label: '&#10024; Our treatments' }]);
    if (has(t, 'human', 'person', 'real person', 'call you', 'phone number', 'speak to', 'esthetician', 'injector')) return say('Of course &mdash; ' + callLinkHtml() + ' during open hours and a real human picks up. But honestly? I can handle <b>consultations, treatments, and pricing</b> right here, even at 2 AM. &#128521;', defaultChips());
    if (has(t, 'thank', 'thanks', 'thx', 'great', 'awesome', 'perfect')) return say('Anytime! That\'s what I\'m here for. &#10024;', defaultChips());
    if (has(t, 'bye', 'goodbye', 'see you', 'later')) { S.mode = 'idle'; return say('Stay radiant &mdash; see you soon at ' + escapeHtml(BIZ.name) + '! &#10024;'); }
    if (/\b(hi+|hello|hey+|hola|yo)\b/.test(t) || has(t, 'good morning', 'good evening')) return say('Hey hey! &#128075; What can I do for you &mdash; <b>treatments</b>, <b>pricing</b>, or shall I <b>book your free consultation</b>?', defaultChips());
    if (has(t, 'no thanks', 'not now', 'nope', "i'm good", 'im good')) { S.mode = 'idle'; return say('No worries at all! I\'m here whenever you need me. &#10024;', defaultChips()); }

    /* graceful fallback — never dead-ends */
    S.lastTopic = text;
    return say('Great question &mdash; let me have the team confirm that for you. &#128172;<br><br>Meanwhile, can I help with a <b>consultation</b>, our <b>treatments</b>, or <b>pricing</b>?',
      [{ label: '&#128197; Book a consultation' }, { label: '&#10024; Our treatments' }, { label: '&#128336; Hours & location' }]);
  }

  function userSays(text, silent) {
    if (!text || !text.trim()) return Promise.resolve();
    text = text.trim();
    setChips([]);
    if (!silent) addUser(text);
    return route(text);
  }

  /* ---------- open / close ---------- */
  function openPanel(silent) {
    opened = true;
    panel.classList.add('open');
    bubble.classList.add('hidden');
    unread.classList.add('hidden');
    if (!greeted && !silent) greet();
  }
  function closePanel() {
    opened = false;
    panel.classList.remove('open');
    bubble.classList.remove('hidden');
  }

  function init() {
    panel = $('maya-panel'); msgs = $('maya-msgs'); chipsBox = $('maya-chips');
    input = $('maya-input'); bubble = $('maya-bubble'); unread = $('maya-unread'); closeBtn = $('maya-close');
    personalize();
    deepPersonalize();

    /* bubble click greets normally; hero CTA passes silent=true to skip straight to booking */
    bubble.addEventListener('click', function () { openPanel(); });
    closeBtn.addEventListener('click', closePanel);
    $('maya-send').addEventListener('click', function () { userSays(input.value); input.value = ''; input.focus(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { userSays(input.value); input.value = ''; }
    });

    /* hero CTA opens widget straight into booking */
    document.querySelectorAll('[data-action="book"]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        openPanel(true); /* silent: goes straight to booking, no greeting */
        setTimeout(function () { if (S.mode === 'idle') startBooking(); }, FAST ? 50 : 600);
      });
    });

    /* captured-leads inbox toggle (prospect-visible "Saved to your dashboard") */
    var idom = inboxDom();
    if (idom) {
      renderInbox();
      idom.toggle.addEventListener('click', function () {
        var isHidden = idom.panel.hasAttribute('hidden');
        if (isHidden) { idom.panel.removeAttribute('hidden'); renderInbox(); }
        else { idom.panel.setAttribute('hidden', ''); }
        idom.toggle.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      });
    }

    /* proactive nudge — once, ~8s in */
    setTimeout(function () {
      if (!opened && !autoOpened) {
        autoOpened = true;
        unread.classList.remove('hidden');
        bubble.classList.add('hidden');
        panel.classList.add('open');
        opened = true;
        if (!greeted) greet();
      }
    }, FAST ? 600 : 8000);

    /* test hooks */
    window.__maya = {
      BIZ: BIZ, S: S,
      send: function (t) { openPanel(); return userSays(t); },
      open: openPanel, close: closePanel,
      pickStars: pickStars,
      saveLead: saveLead,
      renderInbox: renderInbox,
      getLeads: function () { return leads; },
      clearLeads: function () { leads = []; try { localStorage.removeItem(LEAD_KEY); } catch (e) {} renderInbox(); }
    };
    window.__getLeads = function () { return leads; };
    window.__clearLeads = function () { leads = []; try { localStorage.removeItem(LEAD_KEY); } catch (e) {} renderInbox(); };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
