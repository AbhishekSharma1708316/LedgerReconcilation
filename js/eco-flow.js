/* ═══════════════════════════════════════════════════════════════════
   ECOSYSTEM FLOW
   The connector paths used to be hardcoded coordinates while the three
   cards are sized by their own text — so the lines only met the cards
   at one exact width and drifted apart everywhere else.

   This measures where the cards and the core actually are, then draws
   each connector from the card's edge to the core's edge. Re-runs on
   resize, so it stays aligned at every size.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var eco = document.querySelector('.eco');
  if (!eco) return;

  var svg   = eco.querySelector('.eco__svg');
  var core  = eco.querySelector('.eco__core');
  var lines = eco.querySelectorAll('.eco__line');
  var dots  = eco.querySelectorAll('.eco__dot');
  var cards = eco.querySelectorAll('.node');
  if (!svg || !core || !lines.length || !cards.length) return;

  var VB_W = 480, VB_H = 490;   // must match the svg viewBox

  /* where a straight line from the rect's centre to (tx,ty) leaves the rect */
  function edgePoint(r, tx, ty) {
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    var dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    var sx = dx ? (r.w / 2) / Math.abs(dx) : Infinity;
    var sy = dy ? (r.h / 2) / Math.abs(dy) : Infinity;
    var t = Math.min(sx, sy);
    return { x: cx + dx * t, y: cy + dy * t };
  }

  function draw() {
    var box = eco.getBoundingClientRect();
    if (!box.width || !box.height) return;

    // convert a client rect into viewBox coordinates
    function toVB(el) {
      var b = el.getBoundingClientRect();
      return {
        x: (b.left - box.left) / box.width * VB_W,
        y: (b.top - box.top) / box.height * VB_H,
        w: b.width / box.width * VB_W,
        h: b.height / box.height * VB_H
      };
    }

    var c = toVB(core);
    var ccx = c.x + c.w / 2, ccy = c.y + c.h / 2;
    var cr = Math.min(c.w, c.h) / 2;

    for (var i = 0; i < lines.length && i < cards.length; i++) {
      var r = toVB(cards[i]);
      var start = edgePoint(r, ccx, ccy);

      // stop on the core's rim rather than at its centre
      var vx = start.x - ccx, vy = start.y - ccy;
      var len = Math.sqrt(vx * vx + vy * vy) || 1;
      var end = { x: ccx + (vx / len) * cr, y: ccy + (vy / len) * cr };

      // a gentle bow so the three lines don't read as a hard star
      var mx = (start.x + end.x) / 2, my = (start.y + end.y) / 2;
      var bow = len * 0.13;
      var cpx = mx + (-vy / len) * bow, cpy = my + (vx / len) * bow;

      var d = 'M' + start.x.toFixed(1) + ' ' + start.y.toFixed(1) +
              ' Q' + cpx.toFixed(1) + ' ' + cpy.toFixed(1) +
              ' ' + end.x.toFixed(1) + ' ' + end.y.toFixed(1);

      lines[i].setAttribute('d', d);
      // keep the draw-in animation honest about the new length
      try { lines[i].style.setProperty('--len', Math.ceil(lines[i].getTotalLength())); } catch (e) {}
      if (dots[i]) dots[i].style.offsetPath = "path('" + d + "')";
    }
  }

  var t = null;
  function schedule() { clearTimeout(t); t = setTimeout(draw, 90); }

  if (document.readyState === 'complete') draw();
  else window.addEventListener('load', draw);
  draw();

  window.addEventListener('resize', schedule, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
})();

/* ── pause decorative loops while their section is offscreen ──────── */
(function () {
  'use strict';
  if (!('IntersectionObserver' in window)) return;

  var zones = document.querySelectorAll('.eco, .board, .txn, .statement');
  if (!zones.length) return;

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      e.target.classList.toggle('anim-idle', !e.isIntersecting);
    });
  }, { rootMargin: '160px 0px' });

  [].forEach.call(zones, function (z) { io.observe(z); });
})();
