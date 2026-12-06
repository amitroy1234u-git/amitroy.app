/* Interactive travel map for the Places page. Needs worldmap.js (outlines) and window.openPlace(file). */
(function () {
  'use strict';
  var M = window.WORLD_MAP, svg = document.getElementById('tmap-svg');
  if (!M || !svg) return;

  // photo, country, flag, lat, lon, outline name on the map (null = too small to draw), in Europe zoom?
  var PLACES = [
    ['usa.jpg', 'USA', '🇺🇸', 40.69, -74.04, 'United States of America', false],
    ['mexico.jpg', 'Mexico', '🇲🇽', 32.53, -117.02, 'Mexico', false],
    ['iceland.jpg', 'Iceland', '🇮🇸', 64.5, -20.5, 'Iceland', true],
    ['norway.jpg', 'Norway', '🇳🇴', 62.0, 9.5, 'Norway', true],
    ['finland.jpg', 'Finland', '🇫🇮', 60.17, 24.94, 'Finland', true],
    ['denmark.jpg', 'Denmark', '🇩🇰', 55.68, 12.59, 'Denmark', true],
    ['netherlands.jpg', 'Netherlands', '🇳🇱', 52.37, 4.90, 'Netherlands', true],
    ['france.jpg', 'France', '🇫🇷', 48.86, 2.35, 'France', true],
    ['switzerland.jpg', 'Switzerland', '🇨🇭', 46.55, 7.98, 'Switzerland', true],
    ['italy-rome.jpg', 'Italy', '🇮🇹', 44.2, 11.0, 'Italy', true],
    ['vatican.jpg', 'Vatican City', '🇻🇦', 41.90, 12.45, null, true],
    ['serbia.jpg', 'Serbia', '🇷🇸', 43.28, 20.82, 'Serbia', true],
    ['georgia.jpg', 'Georgia', '🇬🇪', 41.72, 44.79, 'Georgia', true],
    ['azerbaijan.jpg', 'Azerbaijan', '🇦🇿', 40.40, 49.87, 'Azerbaijan', true],
    ['uae.jpg', 'UAE', '🇦🇪', 25.11, 55.14, 'United Arab Emirates', false],
    ['oman.jpg', 'Oman', '🇴🇲', 21.6, 57.6, 'Oman', false],
    ['kenya-amboseli.jpg', 'Kenya', '🇰🇪', 0.3, 37.9, 'Kenya', false],
    ['tanzania.jpg', 'Tanzania', '🇹🇿', -6.4, 34.9, 'Tanzania', false],
    ['mauritius.jpg', 'Mauritius', '🇲🇺', -20.25, 57.55, null, false],
    ['south-korea.jpg', 'South Korea', '🇰🇷', 37.51, 127.06, 'South Korea', false],
    ['japan.jpg', 'Japan', '🇯🇵', 35.50, 138.80, 'Japan', false]
  ];
  var NS = 'http://www.w3.org/2000/svg';
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Equal Earth, same constants as the outline data
  var A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, MM = Math.sqrt(3) / 2;
  function proj(lat, lon) {
    var lam = lon * Math.PI / 180, phi = lat * Math.PI / 180;
    var t = Math.asin(MM * Math.sin(phi)), t2 = t * t, t6 = t2 * t2 * t2;
    var x = lam * Math.cos(t) / (MM * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
    var y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
    return [M.tx + M.s * x, M.ty - M.s * y];
  }
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function open(file) { if (typeof window.openPlace === 'function') window.openPlace(file); }

  /* ---------- views ---------- */
  var WORLD = { x: 0, y: 0, w: M.w, h: M.h };
  var eu = (function () {           // box around the Europe/Caucasus pins, same aspect as the world view
    var xs = [], ys = [];
    PLACES.forEach(function (p) { if (p[6]) { var q = proj(p[3], p[4]); xs.push(q[0]); ys.push(q[1]); } });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var w = (x1 - x0) * 1.22, h = w * M.h / M.w;
    if (h < (y1 - y0) * 1.3) { h = (y1 - y0) * 1.3; w = h * M.w / M.h; }
    return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w: w, h: h };
  })();
  var view = { x: WORLD.x, y: WORLD.y, w: WORLD.w, h: WORLD.h }, current = 'world';
  svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '));
  svg.style.aspectRatio = M.w + ' / ' + M.h;

  /* ---------- draw ---------- */
  var visitedByShape = {};
  PLACES.forEach(function (p) { if (p[5]) visitedByShape[p[5]] = p; });
  var land = el('g', { 'class': 'tm-land' }, svg);
  M.c.forEach(function (c) {
    var p = visitedByShape[c[0]];
    var path = el('path', { d: c[1], 'class': p ? 'tm-c tm-v' : 'tm-c' }, land);
    if (p) { path.setAttribute('data-file', p[0]); path.setAttribute('data-name', p[1]); }
  });

  var pinsG = el('g', { 'class': 'tm-pins' }, svg), pins = [];
  PLACES.forEach(function (p) {
    var q = proj(p[3], p[4]);
    var g = el('g', { 'class': 'tm-pin' + (p[6] ? ' tm-eu' : ''), 'data-file': p[0], 'data-name': p[1] }, pinsG);
    var hit = el('circle', { cx: q[0], cy: q[1], 'class': 'tm-hit' }, g);
    var dot = el('circle', { cx: q[0], cy: q[1], 'class': 'tm-dot' }, g);
    pins.push({ g: g, hit: hit, dot: dot, eu: p[6] });
  });
  var euCount = PLACES.filter(function (p) { return p[6]; }).length;
  var cq = proj(50.5, 16);
  var cluster = el('g', { 'class': 'tm-cluster', 'data-name': 'Europe: ' + euCount + ' countries, tap to zoom in' }, svg);
  var cCircle = el('circle', { cx: cq[0], cy: cq[1] }, cluster);
  var cText = el('text', { x: cq[0], y: cq[1], 'text-anchor': 'middle', 'dominant-baseline': 'central' }, cluster);
  cText.textContent = String(euCount);

  // keep pins the same size on screen at any zoom
  function sizeMarks() {
    var px = svg.getBoundingClientRect().width || 1000, u = view.w / px;   // user units per screen pixel
    var small = px < 560;
    pins.forEach(function (p) {
      p.dot.setAttribute('r', (small ? 5 : 6.5) * u);
      p.hit.setAttribute('r', (small ? 11 : 13) * u);
    });
    cCircle.setAttribute('r', (small ? 13 : 16) * u);
    cText.setAttribute('font-size', (small ? 12 : 14) * u);
    svg.style.setProperty('--u', u);
  }

  function applyView() {
    svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '));
    sizeMarks();
  }

  var anim = null, back = document.getElementById('tmap-back');
  function setView(name) {
    if (name === current && !anim) return;
    current = name;
    var target = name === 'europe' ? eu : WORLD, from = { x: view.x, y: view.y, w: view.w, h: view.h };
    svg.classList.toggle('is-europe', name === 'europe');
    if (back) back.hidden = name !== 'europe';
    if (anim) clearTimeout(anim);
    anim = null;
    if (reduceMotion) { view = { x: target.x, y: target.y, w: target.w, h: target.h }; applyView(); return; }
    // timer-driven (not requestAnimationFrame) so the zoom always finishes, even in throttled tabs
    var t0 = Date.now(), dur = 600;
    (function step() {
      var k = Math.min(1, (Date.now() - t0) / dur), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      view = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e };
      applyView();
      anim = k < 1 ? setTimeout(step, 16) : null;
    })();
  }

  /* ---------- interaction ---------- */
  var tip = document.getElementById('tmap-tip'), stage = svg.parentNode;
  function showTip(text, evt) {
    if (!tip) return;
    var r = stage.getBoundingClientRect();
    tip.textContent = text; tip.hidden = false;
    tip.style.left = (evt.clientX - r.left) + 'px';
    tip.style.top = (evt.clientY - r.top) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }

  svg.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var t = e.target.closest('[data-name]');
    if (t && svg.contains(t)) showTip(t.getAttribute('data-name'), e); else hideTip();
  });
  svg.addEventListener('pointerleave', hideTip);
  svg.addEventListener('click', function (e) {
    hideTip();
    if (e.target.closest('.tm-cluster')) { setView('europe'); return; }
    var t = e.target.closest('[data-file]');
    if (!t) { if (current === 'europe') setView('world'); return; }   // tap on the sea zooms back out
    // in the world view, a tap on a crowded Europe pin/country zooms in first
    var p = PLACES.filter(function (x) { return x[0] === t.getAttribute('data-file'); })[0];
    if (current === 'world' && p && p[6]) { setView('europe'); return; }
    open(t.getAttribute('data-file'));
  });

  if (back) back.addEventListener('click', function () { setView('world'); });

  // country buttons under the map (reliable on phones and for keyboards / screen readers)
  var chips = document.getElementById('tmap-chips');
  if (chips) {
    PLACES.slice().sort(function (a, b) { return a[1].localeCompare(b[1]); }).forEach(function (p) {
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.className = 'tmap-chip'; b.setAttribute('data-file', p[0]);
      b.innerHTML = '<span aria-hidden="true">' + p[2] + '</span> ' + p[1];
      b.addEventListener('click', function () { open(p[0]); });
      li.appendChild(b); chips.appendChild(li);
    });
  }
  var count = document.getElementById('tmap-count');
  if (count) count.textContent = String(PLACES.length);

  window.addEventListener('resize', sizeMarks);
  applyView();
  window.TravelMapTest = { places: PLACES, setView: setView, view: function () { return view; }, current: function () { return current; }, eu: eu };
})();
