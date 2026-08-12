/* ═══════════════════════════════════════════════════════════════════
   NAV DOCK
   Scroll down  → the top panel minimises (existing .stuck behaviour)
   Past the hero → it docks to a left-side vertical rail
   Scroll back up → the top panel returns

   Interior pages only (body[data-dock="on"]). The homepage keeps its
   top bar throughout. Desktop only; mobile keeps the burger menu.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var body = document.body;
  if (!body || body.getAttribute('data-dock') !== 'on') return;

  var nav = document.getElementById('nav');
  var rail = document.querySelector('.railnav');
  if (!nav || !rail) return;

  var DOCK_AT = 420;    // px scrolled before the rail takes over
  var RELEASE = 300;    // scroll back above this and the top bar returns
  var docked = false;
  var ticking = false;

  function apply() {
    var y = window.pageYOffset || document.documentElement.scrollTop;

    // minimise the top panel as soon as the page moves
    nav.classList.toggle('stuck', y > 8);

    // dock / undock with hysteresis so it can't flicker at the boundary
    if (!docked && y > DOCK_AT) {
      docked = true;
      body.classList.add('docked');
    } else if (docked && y < RELEASE) {
      docked = false;
      body.classList.remove('docked');
    }
    ticking = false;
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(apply);
    }
  }

  // mark the current page in the rail
  var here = location.pathname.split('/').pop() || 'index.html';
  [].forEach.call(rail.querySelectorAll('a[href]'), function (a) {
    var target = a.getAttribute('href').split('/').pop().split('#')[0];
    if (target && target === here) a.setAttribute('aria-current', 'page');
  });

  body.classList.add('dock-ready');
  window.addEventListener('scroll', onScroll, { passive: true });
  apply();

  // if the burger menu opens, always show the top bar so the two
  // navigation surfaces are never fighting each other
  var burger = document.getElementById('burger');
  if (burger) {
    burger.addEventListener('click', function () {
      body.classList.remove('docked');
      docked = false;
    });
  }
})();
