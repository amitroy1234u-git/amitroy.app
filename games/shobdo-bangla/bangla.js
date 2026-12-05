/* শব্দ (বাংলা): a daily Bengali word game. Plain JavaScript, no libraries.
   Each tile holds one akshara: a consonant (with nukta / conjunct / vowel sign / ং ঃ ঁ),
   an independent vowel, or ৎ. Text is always NFC-normalised. */
(function () {
  'use strict';

  var LEN = 4, TRIES = 6;
  var ANSWERS = (window.SHOBDO_BN_ANSWERS || []).map(function (w) { return w.normalize('NFC'); });
  var EPOCH = Date.UTC(2026, 11, 5);            // #১ = 5 Dec 2026 (player's local date)
  var K_DAILY = 'shobdo-bn-daily-v1', K_STATS = 'shobdo-bn-stats-v1', K_HELP = 'shobdo-bn-help-seen';
  var FLIP = 320, STEP = 260;
  var EMOJI = { correct: '🟧', partial: '🔶', present: '🟦', absent: '⬛' };
  var PRAISE = ['অবিশ্বাস্য!', 'অসাধারণ!', 'দারুণ!', 'খুব ভালো!', 'বাহ্!', 'অল্পের জন্য!'];
  var RANK = { absent: 1, present: 2, partial: 3, correct: 4 };
  var STATE_NAME = { correct: 'ঠিক ঘরে', partial: 'ব্যঞ্জন ঠিক, কার আলাদা', present: 'অন্য ঘরে আছে', absent: 'শব্দে নেই' };

  var VOWELS = 'অআইঈউঊঋএঐওঔ';
  var CONS = 'কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ';
  var KARS = 'ািীুূৃেৈোৌ';
  var MODS = 'ঁংঃ';
  var HAS = '্', NUK = '়', KT = 'ৎ', NUKTA_OK = 'ডঢয';

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var BN_DIGITS = '০১২৩৪৫৬৭৮৯';
  function bn(n) { return String(n).replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; }); }
  function has(set, c) { return typeof c === 'string' && c.length > 0 && set.indexOf(c) !== -1; }

  /* ---------- pure logic ---------- */

  // Split text into aksharas. Returns [{text, base, open}] or null if the text is not well-formed.
  // With allowOpen, a trailing hasanta (unfinished conjunct) is allowed and marked open.
  function parse(s, allowOpen) {
    var ch = Array.from(String(s).normalize('NFC')), i = 0, units = [];
    while (i < ch.length) {
      var c = ch[i], u, base;
      if (has(CONS, c)) {
        u = c; base = c; i++;
        if (ch[i] === NUK) { if (!has(NUKTA_OK, c)) return null; u += NUK; base += NUK; i++; }
        while (ch[i] === HAS) {
          if (i + 1 >= ch.length) {
            if (!allowOpen) return null;
            units.push({ text: u + HAS, base: base, open: true });
            return units;
          }
          var nx = ch[i + 1];
          if (!has(CONS, nx)) return null;
          u += HAS + nx; i += 2;
          if (ch[i] === NUK) { if (!has(NUKTA_OK, nx)) return null; u += NUK; i++; }
        }
        if (has(KARS, ch[i])) { u += ch[i]; i++; }
      } else if (has(VOWELS, c)) {
        u = c; base = c; i++;
      } else if (c === KT) {
        units.push({ text: c, base: c }); i++;
        continue;
      } else {
        return null;
      }
      var seen = '';
      while (has(MODS, ch[i]) && seen.indexOf(ch[i]) === -1) { seen += ch[i]; u += ch[i]; i++; }
      units.push({ text: u, base: base });
    }
    return units;
  }

  function unitsOf(word) { return parse(word, false) || []; }

  // correct: same akshara, same spot. partial: same base letter in this spot, different form.
  // present: base letter is elsewhere in the word (each answer spot can be matched once).
  function score(g, a) {
    var res = [], used = [], i, j;
    for (i = 0; i < LEN; i++) if (g[i].text === a[i].text) { res[i] = 'correct'; used[i] = true; }
    for (i = 0; i < LEN; i++) if (!res[i] && !used[i] && g[i].base === a[i].base) { res[i] = 'partial'; used[i] = true; }
    for (i = 0; i < LEN; i++) {
      if (res[i]) continue;
      res[i] = 'absent';
      for (j = 0; j < LEN; j++) if (!used[j] && a[j].base === g[i].base) { res[i] = 'present'; used[j] = true; break; }
    }
    return res;
  }

  // ×N hint: the answer has this base letter more times than this guess has coloured.
  function hints(g, a, res) {
    var out = [0, 0, 0, 0], seen = {};
    for (var i = 0; i < LEN; i++) {
      var b = g[i].base;
      if (res[i] === 'absent' || seen[b]) continue;
      seen[b] = true;
      var total = 0, shown = 0;
      for (var j = 0; j < LEN; j++) {
        if (a[j].base === b) total++;
        if (g[j].base === b && res[j] !== 'absent') shown++;
      }
      if (total > shown) out[i] = total;
    }
    return out;
  }

  function dayIndex(d) {
    d = d || new Date();
    var n = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5);
    return n < 0 ? 0 : n;
  }
  function answerFor(day) { return ANSWERS[day % ANSWERS.length]; }
  function isGuess(w) { var u = parse(w, false); return !!u && u.length === LEN; }

  /* ---------- storage (never throws) ---------- */

  function load(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function getStats() {
    var s = load(K_STATS), ok = s && typeof s === 'object' && Array.isArray(s.dist) && s.dist.length === TRIES;
    if (!ok) s = { played: 0, wins: 0, streak: 0, max: 0, dist: [0, 0, 0, 0, 0, 0], lastPlayed: -99, lastWon: -99 };
    ['played', 'wins', 'streak', 'max', 'lastPlayed', 'lastWon'].forEach(function (f) {
      if (typeof s[f] !== 'number' || !isFinite(s[f])) s[f] = (f === 'lastPlayed' || f === 'lastWon') ? -99 : 0;
    });
    s.dist = s.dist.map(function (v) { return typeof v === 'number' && isFinite(v) ? v : 0; });
    return s;
  }
  function recordResult(day, won, tries) {
    var s = getStats();
    if (s.lastPlayed === day) return s;
    s.played++; s.lastPlayed = day;
    if (won) {
      s.wins++; s.dist[tries - 1]++;
      s.streak = (s.lastWon === day - 1) ? s.streak + 1 : 1;
      s.lastWon = day;
      if (s.streak > s.max) s.max = s.streak;
    } else {
      s.streak = 0;
    }
    save(K_STATS, s);
    return s;
  }
  function liveStreak(s, today) { return s.lastWon >= today - 1 ? s.streak : 0; }

  window.ShobdoBnTest = { parse: parse, score: score, hints: hints, dayIndex: dayIndex, answerFor: answerFor, isGuess: isGuess, recordResult: recordResult, getStats: getStats, liveStreak: liveStreak, bn: bn };

  /* ---------- DOM ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var board = $('board'), keysEl = $('keys'), endbar = $('endbar'), toasts = $('toasts'), announce = $('announce');
  if (!board || !keysEl || !ANSWERS.length) return;

  var rows = [], tiles = [];
  for (var r = 0; r < TRIES; r++) {
    var row = document.createElement('div');
    row.className = 'row'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'অনুমান ' + bn(r + 1));
    tiles[r] = [];
    for (var t = 0; t < LEN; t++) {
      var tile = document.createElement('div');
      tile.className = 'tile'; tile.setAttribute('data-state', 'empty');
      row.appendChild(tile); tiles[r][t] = tile;
    }
    board.appendChild(row); rows[r] = row;
  }

  var LAYOUT = [
    ['অ', 'আ', 'ই', 'ঈ', 'উ', 'ঊ', 'ঋ', 'এ', 'ঐ', 'ও', 'ঔ'],
    ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ'],
    ['ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন'],
    ['প', 'ফ', 'ব', 'ভ', 'ম', 'য', 'র', 'ল', 'শ', 'ষ'],
    ['স', 'হ', 'ড' + NUK, 'ঢ' + NUK, 'য' + NUK, KT, 'ং', 'ঃ', 'ঁ', HAS],
    ['া', 'ি', 'ী', 'ু', 'ূ', 'ৃ', 'ে', 'ৈ', 'ো', 'ৌ'],
    ['enter', 'back']
  ];
  var keyBtns = {};    // base letter -> button (consonants, vowels, ৎ)
  LAYOUT.forEach(function (letters, ri) {
    var kr = document.createElement('div'); kr.className = 'krow krow-' + (ri + 1);
    letters.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'key'; b.setAttribute('data-key', k); b.tabIndex = -1;
      if (k === 'enter') { b.textContent = 'জমা দিন'; b.classList.add('wide'); }
      else if (k === 'back') { b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M22 5H8.4L2 12l6.4 7H22V5zm-3.6 10.6L17 17l-3-3-3 3-1.4-1.4 3-3-3-3L11 8l3 3 3-3 1.4 1.4-3 3 3 3.2z"/></svg>'; b.setAttribute('aria-label', 'মুছুন'); b.classList.add('wide'); }
      else if (has(KARS, k) || has(MODS, k) || k === HAS) { b.textContent = '◌' + k; b.classList.add('mark'); b.setAttribute('aria-label', k === HAS ? 'হসন্ত' : k); }
      else { b.textContent = k; keyBtns[k] = b; }
      kr.appendChild(b);
    });
    keysEl.appendChild(kr);
  });

  /* ---------- game state ---------- */

  var mode = 'daily', game = null, locked = false, timers = [], lastPractice = '';

  function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function newGame(answer, guesses, day) {
    guesses = guesses || [];
    var won = guesses.indexOf(answer) !== -1;
    return { answer: answer, a: unitsOf(answer), guesses: guesses, keys: [], day: day, won: won, done: won || guesses.length >= TRIES };
  }
  function current() { return game.keys.join('').normalize('NFC'); }

  function startDaily() {
    clearTimers(); locked = false; mode = 'daily';
    var day = dayIndex(), saved = load(K_DAILY), answer = answerFor(day), guesses = [];
    if (saved && saved.day === day && Array.isArray(saved.guesses)) {
      for (var i = 0; i < saved.guesses.length && i < TRIES; i++) {
        var g = saved.guesses[i];
        if (!isGuess(g)) break;
        g = g.normalize('NFC');
        guesses.push(g);
        if (g === answer) break;
      }
    }
    game = newGame(answer, guesses, day);
    if (game.done) recordResult(day, game.won, game.guesses.length);
    renderAll();
  }

  function startPractice(word) {
    clearTimers(); locked = false; mode = 'practice';
    var w = word;
    if (!w) {
      var today = answerFor(dayIndex());
      do { w = ANSWERS[Math.floor(Math.random() * ANSWERS.length)]; } while ((w === today || w === lastPractice) && ANSWERS.length > 2);
    }
    lastPractice = w;
    game = newGame(w, [], null);
    renderAll();
  }

  function persist() { if (mode === 'daily') save(K_DAILY, { day: game.day, guesses: game.guesses }); }

  /* ---------- rendering ---------- */

  function renderAll() {
    var cur = parse(current(), true) || [];
    for (var r = 0; r < TRIES; r++) {
      rows[r].classList.remove('shake');
      var g = game.guesses[r], gu = g ? unitsOf(g) : null, res = gu ? score(gu, game.a) : null, hs = gu ? hints(gu, game.a, res) : null;
      for (var t = 0; t < LEN; t++) {
        var el = tiles[r][t];
        el.className = 'tile'; el.style.animationDelay = '';
        if (gu) setTile(el, gu[t].text, res[t], hs[t]);
        else if (r === game.guesses.length && cur[t]) setTile(el, cur[t].text, 'filled');
        else setTile(el, '', 'empty');
      }
    }
    paintKeys(game.guesses.length);
    $('mode-daily').setAttribute('aria-pressed', String(mode === 'daily'));
    $('mode-practice').setAttribute('aria-pressed', String(mode === 'practice'));
    $('daily-no').textContent = '#' + bn(dayIndex() + 1);
    renderEnd();
  }

  function renderRow() {
    var cur = parse(current(), true) || [], r = game.guesses.length;
    for (var t = 0; t < LEN; t++) {
      var el = tiles[r][t], before = el.textContent;
      if (cur[t]) setTile(el, cur[t].text, 'filled'); else setTile(el, '', 'empty');
      if (!reduceMotion && cur[t] && before !== el.textContent && t === cur.length - 1) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    }
  }

  function setTile(el, text, state, count) {
    el.textContent = text || '';
    el.setAttribute('data-state', state);
    if (count > 1) el.setAttribute('data-hint', '×' + bn(count)); else el.removeAttribute('data-hint');
    el.classList.toggle('long', !!text && Array.from(text).length > 3);
    var name = STATE_NAME[state];
    if (text && name) el.setAttribute('aria-label', text + ', ' + name + (count > 1 ? ', শব্দে ' + bn(count) + ' বার আছে' : ''));
    else el.removeAttribute('aria-label');
  }

  function paintKeys(uptoRow) {
    var best = {};
    for (var r = 0; r < uptoRow; r++) {
      var gu = unitsOf(game.guesses[r]), res = score(gu, game.a);
      for (var i = 0; i < LEN; i++) { var b = gu[i].base; if (!best[b] || RANK[res[i]] > RANK[best[b]]) best[b] = res[i]; }
    }
    Object.keys(keyBtns).forEach(function (k) {
      var st = best[k], n = 0;
      game.a.forEach(function (u) { if (u.base === k) n++; });
      if (st === 'partial') st = 'correct';            // the letter's spot is known
      if (st) keyBtns[k].setAttribute('data-state', st); else keyBtns[k].removeAttribute('data-state');
      if ((st === 'correct' || st === 'present') && n > 1) keyBtns[k].setAttribute('data-hint', '×' + bn(n));
      else keyBtns[k].removeAttribute('data-hint');
    });
  }

  function renderEnd() {
    endbar.innerHTML = '';
    var show = game.done || mode === 'practice';
    endbar.hidden = !show;
    if (!show) return;
    var msg = document.createElement('p');
    if (game.done) msg.innerHTML = game.won
      ? '<b>' + bn(game.guesses.length) + '/' + bn(TRIES) + '</b> চেষ্টায় সমাধান!'
      : 'শব্দটি ছিল <b>' + game.answer + '</b>।';
    else msg.textContent = 'অনুশীলন: যত খুশি শব্দ, পরিসংখ্যানে গোনা হয় না।';
    endbar.appendChild(msg);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sb-btn';
    if (mode === 'daily') { btn.textContent = 'পরিসংখ্যান ও শেয়ার'; btn.onclick = openStats; }
    else { btn.textContent = game.done ? 'পরের শব্দ' : 'নতুন শব্দ'; btn.onclick = function () { startPractice(); }; }
    endbar.appendChild(btn);
  }

  function toast(text, ms) {
    var el = document.createElement('div');
    el.className = 'toast'; el.textContent = text;
    toasts.prepend(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 300); }, ms || 1400);
  }

  /* ---------- input ---------- */

  function anyDialogOpen() { return !!document.querySelector('dialog[open]'); }
  var usingPointer = true;
  document.addEventListener('pointerdown', function () { usingPointer = true; }, true);

  function shake() {
    var row = rows[game.guesses.length];
    if (!reduceMotion && row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  }

  function addKey(k) {
    if (locked || game.done) return;
    k = String(k).normalize('NFC');
    var next = parse(current() + k, true);
    if (!next) {
      var prev = parse(current(), true) || [], last = prev[prev.length - 1];
      if (last && last.open) toast('হসন্তের পর একটি ব্যঞ্জনবর্ণ দিন');
      else if (has(KARS, k) && last && has(KARS, Array.from(last.text).pop())) toast('একটি অক্ষরে একটিই কার বসে');
      else if (has(KARS, k) || k === HAS) toast('আগে একটি ব্যঞ্জনবর্ণ দিন');
      else if (has(MODS, k)) toast('আগে একটি অক্ষর দিন');
      else toast('এখানে বসানো যাবে না');
      return;
    }
    if (next.length > LEN) { toast('চারটির বেশি অক্ষর নয়'); return; }
    game.keys.push(k);
    renderRow();
  }

  function removeKey() {
    if (locked || game.done || !game.keys.length) return;
    game.keys.pop();
    renderRow();
  }

  function reject(text) { toast(text); shake(); }

  function submit() {
    if (locked || game.done) return;
    var cur = parse(current(), true) || [];
    if (cur.length && cur[cur.length - 1].open) return reject('যুক্তবর্ণটি সম্পূর্ণ করুন');
    if (cur.length < LEN) return reject('চারটি অক্ষর লাগবে');
    var gu = parse(current(), false), w = gu.map(function (u) { return u.text; }).join('');
    var r = game.guesses.length, res = score(gu, game.a), hs = hints(gu, game.a, res), g = game;
    g.guesses.push(w); g.keys = [];
    g.won = w === g.answer; g.done = g.won || g.guesses.length >= TRIES;
    persist();
    if (g.done && mode === 'daily') recordResult(g.day, g.won, g.guesses.length);

    locked = true;
    var step = reduceMotion ? 0 : STEP, flip = reduceMotion ? 0 : FLIP;
    for (var i = 0; i < LEN; i++) (function (i) {
      var el = tiles[r][i];
      later(function () {
        if (flip) el.classList.add('flip');
        later(function () { setTile(el, gu[i].text, res[i], hs[i]); }, flip / 2);
        later(function () { el.classList.remove('flip'); }, flip);
      }, i * step);
    })(i);

    later(function () {
      locked = false;
      paintKeys(r + 1);
      announce.textContent = gu.map(function (u, i) { return u.text + ' ' + STATE_NAME[res[i]]; }).join(', ') + '।';
      if (!g.done) return;
      if (g.won) {
        toast(PRAISE[g.guesses.length - 1], 1800);
        if (!reduceMotion) tiles[r].forEach(function (el, i) { el.style.animationDelay = (i * 90) + 'ms'; el.classList.add('win'); });
      } else {
        toast(g.answer, 3500);
      }
      renderEnd();
      if (mode === 'daily') later(function () { if (game === g) openStats(); }, g.won ? 1900 : 2200);
    }, (LEN - 1) * step + flip + 20);
  }

  var latinHintShown = false;
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || anyDialogOpen()) return;
    var k = e.key, t = e.target;
    if (k === 'Tab') { usingPointer = false; return; }
    var onControl = !usingPointer && t && t.closest && t.closest('a, button, input, textarea, select, summary') && !t.closest('.key');
    if (k === 'Enter') {
      if (onControl || e.repeat) return;
      e.preventDefault(); submit();
    } else if (k === 'Backspace') {
      e.preventDefault(); removeKey();
    } else if (typeof k === 'string' && /^[ঀ-৿]+$/.test(k)) {
      e.preventDefault(); addKey(k);                 // a Bengali keyboard / input method
    } else if (/^[a-zA-Z]$/.test(k) && !latinHintShown) {
      latinHintShown = true; toast('নিচের বাংলা কিবোর্ড ব্যবহার করুন', 2200);
    }
  });

  keysEl.addEventListener('click', function (e) {
    var b = e.target.closest('.key');
    if (!b) return;
    b.blur();
    if (anyDialogOpen()) return;
    var k = b.getAttribute('data-key');
    if (k === 'enter') submit(); else if (k === 'back') removeKey(); else addKey(k);
  });

  /* ---------- dialogs ---------- */

  function openDialog(d) { if (d.open) return; if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
  function closeDialog(d) {
    if (d.id === 'dlg-help') save(K_HELP, 1);
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }
  Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (d) {
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-close]')) closeDialog(d); });
    d.addEventListener('close', function () {
      if (d.id === 'dlg-help') save(K_HELP, 1);
      if (d.id === 'dlg-stats') stopCountdown();
    });
  });

  var countdownId = null;
  function stopCountdown() { if (countdownId) clearInterval(countdownId); countdownId = null; }
  function tickCountdown() {
    var now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var s = Math.max(0, Math.floor((next - now) / 1000));
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    $('st-countdown').textContent = bn(pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60));
    if (game && mode === 'daily' && dayIndex() !== game.day) { stopCountdown(); closeDialog($('dlg-stats')); startDaily(); }
  }

  function openStats() {
    var s = getStats(), today = dayIndex();
    $('st-played').textContent = bn(s.played);
    $('st-win').textContent = bn(s.played ? Math.round(100 * s.wins / s.played) : 0);
    $('st-streak').textContent = bn(liveStreak(s, today));
    $('st-max').textContent = bn(s.max);
    var dist = $('st-dist'), top = Math.max.apply(null, s.dist.concat(1));
    var mine = mode === 'daily' && game.done && game.won ? game.guesses.length : 0;
    dist.innerHTML = '';
    s.dist.forEach(function (v, i) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="n">' + bn(i + 1) + '</span><span class="bar' + (mine === i + 1 ? ' mine' : '') + '" style="width:' + Math.max(8, Math.round(100 * v / top)) + '%">' + bn(v) + '</span>';
      dist.appendChild(li);
    });
    var dailyDone = mode === 'daily' && game.done;
    $('st-next').hidden = !dailyDone;
    stopCountdown();
    if (dailyDone) { tickCountdown(); countdownId = setInterval(tickCountdown, 1000); }
    openDialog($('dlg-stats'));
  }

  function shareText() {
    var lines = game.guesses.map(function (g) { return score(unitsOf(g), game.a).map(function (s) { return EMOJI[s]; }).join(''); });
    return 'শব্দ (বাংলা) #' + bn(game.day + 1) + ' ' + (game.won ? bn(game.guesses.length) : 'X') + '/' + bn(TRIES) + '\n\n' + lines.join('\n') + '\n\namitroy.app/games/shobdo-bangla/';
  }
  function copyFallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    ($('dlg-stats').open ? $('dlg-stats') : document.body).appendChild(ta);
    ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    return ok;
  }
  var shareReset = null;
  function shareFeedback(text) {
    var btn = $('btn-share');
    btn.textContent = text;
    clearTimeout(shareReset);
    shareReset = setTimeout(function () { btn.textContent = 'ফলাফল শেয়ার'; }, 2000);
  }
  $('btn-share').addEventListener('click', function () {
    if (mode !== 'daily' || !game.done) return;
    var text = shareText(), settled = false;
    var done = function () { if (!settled) { settled = true; shareFeedback('কপি হয়েছে!'); } };
    var fail = function () { if (!settled) { settled = true; shareFeedback(copyFallback(text) ? 'কপি হয়েছে!' : 'কপি করা গেল না'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fail);
      setTimeout(fail, 1500);
    } else fail();
  });

  $('btn-help').addEventListener('click', function () { openDialog($('dlg-help')); });
  $('btn-stats').addEventListener('click', openStats);
  $('mode-daily').addEventListener('click', function () { if (!locked && mode !== 'daily') startDaily(); });
  $('mode-practice').addEventListener('click', function () { if (!locked && mode !== 'practice') startPractice(); });

  function checkNewDay() { if (mode === 'daily' && !locked && game && dayIndex() !== game.day) startDaily(); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkNewDay(); });
  window.addEventListener('focus', checkNewDay);

  window.ShobdoBnTest.practiceWith = function (word) { startPractice(word.normalize('NFC')); };
  window.ShobdoBnTest.shareText = function () { return shareText(); };

  startDaily();
  if (!load(K_HELP) && !game.guesses.length) openDialog($('dlg-help'));
})();
