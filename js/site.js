/* ═══════════════════════════════════════════════════════════════════
   RECONCILER AI — SITE BEHAVIOUR
   The rail (a live table of contents), one orchestrated hero moment,
   quiet reveals, and the forms. No scroll listeners, no rAF loops,
   no cursor input, no animation libraries.
   Progressive: if this file fails, the page is fully readable and
   every link still works.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var body = document.body;

  /* ── the one moment ────────────────────────────────────────────── */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { body.classList.add('ready'); });
  });

  /* ── the rail: emphasis follows what you are reading ───────────── */
  /* One observer over [data-rail] sections. rootMargin collapses the
     viewport to a 10% band across the middle; whichever section
     crosses it is active. Hysteresis: an active item stays active
     until another one enters, so short sections do not flicker.     */
  var railItems = [].slice.call(document.querySelectorAll('.rail__i[data-for]'));
  if (railItems.length) {
    var byKey = {};
    railItems.forEach(function (el) { byKey[el.getAttribute('data-for')] = el; });

    var pageItem = document.querySelector('.rail__i[aria-current="page"]');
    var current = null;

    var setActive = function (key) {
      if (!key || key === current) return;
      var el = byKey[key];
      if (!el) return;
      railItems.forEach(function (i) { i.classList.remove('on'); });
      el.classList.add('on');
      current = key;
    };

    var sections = [].slice.call(document.querySelectorAll('[data-rail]'));
    if (sections.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        var best = null, ratio = 0;
        entries.forEach(function (en) {
          if (en.isIntersecting && en.intersectionRatio >= ratio) {
            ratio = en.intersectionRatio;
            best = en.target.getAttribute('data-rail');
          }
        });
        if (best) setActive(best);
        /* no else — hysteresis keeps the last active item lit */
      }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
      sections.forEach(function (s) { io.observe(s); });
    }

    /* on an inner page the current page stays lit until a section wins */
    if (pageItem && !current) {
      pageItem.classList.add('on');
      current = pageItem.getAttribute('data-for');
    }
  }

  /* ── quiet reveals — opacity and 12px, no stagger chains ───────── */
  var targets = [].slice.call(document.querySelectorAll('.rv'));
  if (reduce || !('IntersectionObserver' in window)) {
    targets.forEach(function (el) { el.classList.add('in'); });
  } else {
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        rio.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    targets.forEach(function (el) {
      if (el.getBoundingClientRect().top < innerHeight * 0.92) el.classList.add('in');
      else rio.observe(el);
    });
  }

  /* ── figures count up once, then stay put ──────────────────────── */
  var fmt = function (n, dec) {
    return n.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  };
  var figs = [].slice.call(document.querySelectorAll('[data-count]'));
  if (figs.length) {
    var run = function (el) {
      var to = parseFloat(el.getAttribute('data-count'));
      var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
      if (isNaN(to)) return;
      if (reduce) { el.textContent = fmt(to, dec); return; }
      var t0 = null;
      var step = function (ts) {
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / 900);
        el.textContent = fmt(to * (1 - Math.pow(1 - p, 3)), dec);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if ('IntersectionObserver' in window) {
      var fio = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { run(e.target); fio.unobserve(e.target); } });
      }, { threshold: 0.4 });
      figs.forEach(function (el) { fio.observe(el); });
    } else figs.forEach(run);
  }

  /* ── the published month (social object) ───────────────────────── */
  var month = document.getElementById('month');
  if (month) {
    var pub = [0, 2, 3, 5, 7, 9, 10, 12, 14, 16, 17, 19];
    var sch = [21, 23, 24, 26, 28, 30, 31, 33, 35, 37, 38, 40];
    for (var c = 0; c < 42; c++) {
      var i = document.createElement('i');
      if (pub.indexOf(c) > -1) i.className = 'on';
      else if (sch.indexOf(c) > -1) i.className = 'mid';
      month.appendChild(i);
    }
  }

  /* ── mobile menu ───────────────────────────────────────────────── */
  var burger = document.getElementById('burger');
  if (burger) {
    burger.addEventListener('click', function () {
      var open = body.classList.toggle('menu');
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    document.addEventListener('click', function (e) {
      if (body.classList.contains('menu') && e.target.closest && e.target.closest('.sheet a')) {
        body.classList.remove('menu');
        burger.setAttribute('aria-expanded', 'false');
      }
    });
    addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && body.classList.contains('menu')) {
        body.classList.remove('menu');
        burger.setAttribute('aria-expanded', 'false');
        burger.focus();
      }
    });
  }

  /* ── forms ─────────────────────────────────────────────────────── */
  var EJS = { publicKey: 'WxI8pdKErb6UQSwl6', serviceID: 'service_383opz7', templateID: 'template_tmf97a1' };
  var mailReady = false;
  try { if (window.emailjs) { emailjs.init({ publicKey: EJS.publicKey }); mailReady = true; } } catch (e) {}

  var isEmail = function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()); };
  var last = 0;
  var slow = function () { var n = Date.now(); if (n - last < 20000) return true; last = n; return false; };
  var say = function (el, t, k) { if (el) { el.textContent = t; el.className = 'msg ' + (k || ''); } };
  var send = function (p) {
    if (!mailReady || !window.emailjs) return Promise.reject(new Error('offline'));
    return emailjs.send(EJS.serviceID, EJS.templateID, p);
  };
  var FALL = 'Did not send. Email connect@reconcilerai.com instead.';

  var cf = document.getElementById('contactForm');
  if (cf) {
    var msg = document.getElementById('cfMsg');
    var btn = document.getElementById('cfSubmit');
    cf.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = cf.querySelector('#cfName'), mail = cf.querySelector('#cfEmail'), text = cf.querySelector('#cfMessage');
      [name, mail, text].forEach(function (f) { f.classList.remove('invalid'); });
      if (cf.querySelector('#cfHp').value) { say(msg, 'Sent.', 'ok'); return; }
      var bad = null;
      if (!text.value.trim()) { text.classList.add('invalid'); bad = 'Add a line about what you need.'; }
      if (!isEmail(mail.value)) { mail.classList.add('invalid'); bad = 'Enter an email we can reply to.'; }
      if (!name.value.trim()) { name.classList.add('invalid'); bad = 'Add your name.'; }
      if (bad) { say(msg, bad, 'err'); var f0 = cf.querySelector('.invalid'); if (f0) f0.focus(); return; }
      if (slow()) { say(msg, 'Just sent — give it a moment.', 'err'); return; }
      btn.disabled = true; say(msg, 'Sending…');
      send({
        from_name: name.value.trim(), reply_to: mail.value.trim(),
        company: (cf.querySelector('#cfCompany') || {}).value || '—',
        division: (cf.querySelector('#cfService') || {}).value || '—',  // EmailJS template variable — do not rename
        message: text.value.trim()
      }).then(function () { cf.reset(); say(msg, 'Sent. We reply within one working day.', 'ok'); })
        .catch(function () { say(msg, FALL, 'err'); })
        .then(function () { btn.disabled = false; });
    });
  }

  var wf = document.getElementById('waitForm');
  if (wf) {
    var wmsg = document.getElementById('waitMsg');
    var wbtn = document.getElementById('waitSubmit');
    wf.addEventListener('submit', function (e) {
      e.preventDefault();
      if (wf.querySelector('#waitHp').value) { say(wmsg, 'Added.', 'ok'); return; }
      var mail2 = wf.querySelector('#waitEmail');
      mail2.classList.remove('invalid');
      if (!isEmail(mail2.value)) { mail2.classList.add('invalid'); say(wmsg, 'Enter a valid email.', 'err'); mail2.focus(); return; }
      if (slow()) { say(wmsg, 'Just sent — give it a moment.', 'err'); return; }
      wbtn.disabled = true; say(wmsg, 'Adding…');
      send({
        from_name: 'Reconciler waitlist', reply_to: mail2.value.trim(),
        company: (wf.querySelector('#waitSize') || {}).value || '—',
        division: 'Reconciler — waitlist',
        message: 'Files most often: ' + ((wf.querySelector('#waitFiles') || {}).value || '—')
      }).then(function () { wf.reset(); say(wmsg, 'On the list. We write once, at launch.', 'ok'); })
        .catch(function () { say(wmsg, FALL, 'err'); })
        .then(function () { wbtn.disabled = false; });
    });
  }

  /* ── consent (DPDP) ────────────────────────────────────────────── */
  var bar = document.getElementById('cookie');
  if (bar) {
    var KEY = 'rai-consent', stored = null;
    try { stored = localStorage.getItem(KEY); } catch (e) {}
    var analytics = function () { /* consent-gated analytics hook */ };
    var closeBar = function (v) {
      bar.classList.remove('up');
      try { localStorage.setItem(KEY, v); } catch (e) {}
      if (v === 'yes') analytics();
    };
    if (!stored) setTimeout(function () { bar.classList.add('up'); }, 1400);
    else if (stored === 'yes') analytics();
    var y = document.getElementById('ckYes'), n = document.getElementById('ckNo');
    if (y) y.addEventListener('click', function () { closeBar('yes'); });
    if (n) n.addEventListener('click', function () { closeBar('no'); });
  }
})();
