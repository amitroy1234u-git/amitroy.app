/* Shobdo: a daily five-letter word game. Plain JavaScript, no libraries. */
(function () {
  'use strict';

  var LEN = 5, TRIES = 6;
  var ANSWERS = window.SHOBDO_ANSWERS || [];
  var VALID = new Set((window.SHOBDO_VALID || []).concat(ANSWERS));
  var EPOCH = Date.UTC(2026, 11, 4);           // Shobdo #1 = 4 Dec 2026 (player's local date)
  var K_DAILY = 'shobdo-daily-v1', K_STATS = 'shobdo-stats-v1', K_HELP = 'shobdo-help-seen';
  var FLIP = 320, STEP = 260;                  // reveal animation timings (ms)
  var EMOJI = { correct: '🟧', present: '🟦', absent: '⬛' };
  var PRAISE = ['Unbelievable!', 'Brilliant!', 'Excellent!', 'Well played!', 'Nice!', 'Just in time!'];
  var RANK = { absent: 1, present: 2, correct: 3 };

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- pure logic ---------- */

  // Two-pass scoring so repeated letters are handled correctly:
  // exact matches first, then "present" only while unmatched copies remain.
  function score(guess, answer) {
    var res = [], left = {}, i, c;
    for (i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (i = 0; i < LEN; i++) {
      if (res[i]) continue;
      c = guess[i];
      if (left[c] > 0) { res[i] = 'present'; left[c]--; }
      else res[i] = 'absent';
    }
    return res;
  }

  function countOf(word, c) { var n = 0; for (var i = 0; i < word.length; i++) if (word[i] === c) n++; return n; }

  // Repeated-letter hint: if the answer has a letter more times than this guess has coloured,
  // the first coloured copy of that letter gets the total count (e.g. 2 -> shown as "×2").
  function hints(guess, answer, res) {
    var out = [0, 0, 0, 0, 0], seen = {};
    for (var i = 0; i < LEN; i++) {
      var c = guess[i];
      if (res[i] === 'absent' || seen[c]) continue;
      seen[c] = true;
      var total = countOf(answer, c), shown = 0;
      for (var j = 0; j < LEN; j++) if (guess[j] === c && res[j] !== 'absent') shown++;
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
  function isWord(w) { return typeof w === 'string' && /^[a-z]{5}$/.test(w) && VALID.has(w); }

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
    if (s.lastPlayed === day) return s;        // each daily word counts once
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

  // Exposed for automated tests only.
  window.ShobdoTest = { score: score, hints: hints, dayIndex: dayIndex, answerFor: answerFor, isWord: isWord, recordResult: recordResult, getStats: getStats, liveStreak: liveStreak };

  /* ---------- DOM ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var board = $('board'), keysEl = $('keys'), endbar = $('endbar'), toasts = $('toasts'), announce = $('announce');
  if (!board || !keysEl || !ANSWERS.length) return;

  var rows = [], tiles = [];
  for (var r = 0; r < TRIES; r++) {
    var row = document.createElement('div');
    row.className = 'row'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Guess ' + (r + 1));
    tiles[r] = [];
    for (var t = 0; t < LEN; t++) {
      var tile = document.createElement('div');
      tile.className = 'tile'; tile.setAttribute('data-state', 'empty');
      row.appendChild(tile); tiles[r][t] = tile;
    }
    board.appendChild(row); rows[r] = row;
  }

  var keyBtns = {};
  [['q','w','e','r','t','y','u','i','o','p'], ['a','s','d','f','g','h','j','k','l'], ['enter','z','x','c','v','b','n','m','back']].forEach(function (letters) {
    var kr = document.createElement('div'); kr.className = 'krow';
    letters.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'key'; b.setAttribute('data-key', k); b.tabIndex = -1;
      if (k === 'enter') { b.textContent = 'Enter'; b.classList.add('wide'); }
      else if (k === 'back') { b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M22 5H8.4L2 12l6.4 7H22V5zm-3.6 10.6L17 17l-3-3-3 3-1.4-1.4 3-3-3-3L11 8l3 3 3-3 1.4 1.4-3 3 3 3.2z"/></svg>'; b.setAttribute('aria-label', 'Delete letter'); b.classList.add('wide'); }
      else { b.textContent = k; b.setAttribute('aria-label', k.toUpperCase()); keyBtns[k] = b; }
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
    return { answer: answer, guesses: guesses, current: '', day: day, won: won, done: won || guesses.length >= TRIES };
  }

  function startDaily() {
    clearTimers(); locked = false; mode = 'daily';
    var day = dayIndex(), saved = load(K_DAILY), answer = answerFor(day), guesses = [];
    if (saved && saved.day === day && Array.isArray(saved.guesses)) {
      for (var i = 0; i < saved.guesses.length && i < TRIES; i++) {
        if (!isWord(saved.guesses[i])) break;
        guesses.push(saved.guesses[i]);
        if (saved.guesses[i] === answer) break;
      }
    }
    game = newGame(answer, guesses, day);
    if (game.done) recordResult(day, game.won, game.guesses.length);   // safety net if a finish wasn't recorded
    renderAll();
  }

  function startPractice() {
    clearTimers(); locked = false; mode = 'practice';
    var today = answerFor(dayIndex()), w;
    do { w = ANSWERS[Math.floor(Math.random() * ANSWERS.length)]; } while ((w === today || w === lastPractice) && ANSWERS.length > 2);
    lastPractice = w;
    game = newGame(w, [], null);
    renderAll();
  }

  function persist() { if (mode === 'daily') save(K_DAILY, { day: game.day, guesses: game.guesses }); }

  /* ---------- rendering ---------- */

  function renderAll() {
    for (var r = 0; r < TRIES; r++) {
      rows[r].classList.remove('shake');
      var g = game.guesses[r], res = g ? score(g, game.answer) : null, hs = g ? hints(g, game.answer, res) : null;
      for (var t = 0; t < LEN; t++) {
        var el = tiles[r][t];
        el.className = 'tile'; el.style.animationDelay = '';
        if (g) { setTile(el, g[t], res[t], hs[t]); }
        else if (r === game.guesses.length && game.current[t]) { setTile(el, game.current[t], 'filled'); }
        else { setTile(el, '', 'empty'); }
      }
    }
    paintKeys(game.guesses.length);
    $('mode-daily').setAttribute('aria-pressed', String(mode === 'daily'));
    $('mode-practice').setAttribute('aria-pressed', String(mode === 'practice'));
    $('daily-no').textContent = '#' + (dayIndex() + 1);
    renderEnd();
  }

  function setTile(el, letter, state, count) {
    el.textContent = letter ? letter.toUpperCase() : '';
    el.setAttribute('data-state', state);
    if (count > 1) el.setAttribute('data-hint', '×' + count); else el.removeAttribute('data-hint');
    var name = { correct: 'correct spot', present: 'in the word, wrong spot', absent: 'not in the word' }[state];
    if (letter && name) el.setAttribute('aria-label', letter.toUpperCase() + ', ' + name + (count > 1 ? ', appears ' + count + ' times in the word' : ''));
    else el.removeAttribute('aria-label');
  }

  function paintKeys(uptoRow) {
    var best = {};
    for (var r = 0; r < uptoRow; r++) {
      var g = game.guesses[r], res = score(g, game.answer);
      for (var i = 0; i < LEN; i++) if (!best[g[i]] || RANK[res[i]] > RANK[best[g[i]]]) best[g[i]] = res[i];
    }
    Object.keys(keyBtns).forEach(function (k) {
      var st = best[k], n = countOf(game.answer, k);
      if (st) keyBtns[k].setAttribute('data-state', st); else keyBtns[k].removeAttribute('data-state');
      // once a letter has been found, the key also shows how many times it appears (if more than once)
      if ((st === 'correct' || st === 'present') && n > 1) keyBtns[k].setAttribute('data-hint', '×' + n);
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
      ? 'Solved in <b>' + game.guesses.length + '/' + TRIES + '</b>.'
      : 'The word was <b>' + game.answer.toUpperCase() + '</b>.';
    else msg.textContent = 'Practice: unlimited words, no stats.';
    endbar.appendChild(msg);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sb-btn';
    if (mode === 'daily') { btn.textContent = 'Stats & share'; btn.onclick = openStats; }
    else { btn.textContent = game.done ? 'Next word' : 'Skip to a new word'; btn.onclick = startPractice; }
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

  // Mouse/touch users who clicked a button (e.g. Practice) should still be able to press Enter
  // to submit a word; keyboard users who Tab to a control keep normal Enter behaviour.
  var usingPointer = true;
  document.addEventListener('pointerdown', function () { usingPointer = true; }, true);

  function addLetter(ch) {
    if (locked || game.done || game.current.length >= LEN) return;
    game.current += ch;
    var el = tiles[game.guesses.length][game.current.length - 1];
    setTile(el, ch, 'filled');
    if (!reduceMotion) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }

  function removeLetter() {
    if (locked || game.done || !game.current.length) return;
    game.current = game.current.slice(0, -1);
    setTile(tiles[game.guesses.length][game.current.length], '', 'empty');
  }

  function reject(text) {
    toast(text);
    var row = rows[game.guesses.length];
    if (!reduceMotion) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  }

  function submit() {
    if (locked || game.done) return;
    var w = game.current;
    if (w.length < LEN) return reject('Not enough letters');
    if (!isWord(w)) return reject('Not in word list');

    var r = game.guesses.length, res = score(w, game.answer), hs = hints(w, game.answer, res), g = game;
    g.guesses.push(w); g.current = '';
    g.won = w === g.answer; g.done = g.won || g.guesses.length >= TRIES;
    persist();
    if (g.done && mode === 'daily') recordResult(g.day, g.won, g.guesses.length);   // save before the animation

    locked = true;
    var step = reduceMotion ? 0 : STEP, flip = reduceMotion ? 0 : FLIP;
    for (var i = 0; i < LEN; i++) (function (i) {
      var el = tiles[r][i];
      later(function () {
        if (flip) el.classList.add('flip');
        later(function () { setTile(el, w[i], res[i], hs[i]); }, flip / 2);
        later(function () { el.classList.remove('flip'); }, flip);
      }, i * step);
    })(i);

    later(function () {
      locked = false;
      paintKeys(r + 1);
      announce.textContent = w.toUpperCase() + ': ' + res.map(function (s, i) { return w[i].toUpperCase() + ' ' + { correct: 'correct', present: 'wrong spot', absent: 'not in word' }[s] + (hs[i] > 1 ? ' (appears ' + hs[i] + ' times)' : ''); }).join(', ') + '.';
      if (!g.done) return;
      if (g.won) {
        toast(PRAISE[g.guesses.length - 1], 1800);
        if (!reduceMotion) tiles[r].forEach(function (el, i) { el.style.animationDelay = (i * 90) + 'ms'; el.classList.add('win'); });
      } else {
        toast(g.answer.toUpperCase(), 3500);
      }
      renderEnd();
      if (mode === 'daily') later(function () { if (game === g) openStats(); }, g.won ? 1900 : 2200);
    }, (LEN - 1) * step + flip + 20);
  }

  function handleKey(k) {
    if (k === 'enter') submit();
    else if (k === 'back') removeLetter();
    else if (/^[a-z]$/.test(k)) addLetter(k);
  }

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || anyDialogOpen()) return;
    var k = e.key, t = e.target;
    if (k === 'Tab') { usingPointer = false; return; }
    var onControl = !usingPointer && t && t.closest && t.closest('a, button, input, textarea, select, summary') && !t.closest('.key');
    if (k === 'Enter') {
      if (onControl || e.repeat) return;        // let Enter activate a focused link/button
      e.preventDefault(); submit();
    } else if (k === 'Backspace') {
      e.preventDefault(); removeLetter();
    } else if (/^[a-zA-Z]$/.test(k)) {
      e.preventDefault(); addLetter(k.toLowerCase());
    }
  });

  keysEl.addEventListener('click', function (e) {
    var b = e.target.closest('.key');
    if (!b) return;
    b.blur();
    if (anyDialogOpen()) return;
    handleKey(b.getAttribute('data-key'));
  });

  /* ---------- dialogs ---------- */

  function openDialog(d) {
    if (d.open) return;
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  function closeDialog(d) {
    if (d.id === 'dlg-help') save(K_HELP, 1);
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }
  Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (d) {
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-close]')) closeDialog(d);
    });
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
    $('st-countdown').textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
    if (game && mode === 'daily' && dayIndex() !== game.day) { stopCountdown(); closeDialog($('dlg-stats')); startDaily(); }
  }

  function openStats() {
    var s = getStats(), today = dayIndex();
    $('st-played').textContent = s.played;
    $('st-win').textContent = s.played ? Math.round(100 * s.wins / s.played) : 0;
    $('st-streak').textContent = liveStreak(s, today);
    $('st-max').textContent = s.max;
    var dist = $('st-dist'), top = Math.max.apply(null, s.dist.concat(1));
    var mine = mode === 'daily' && game.done && game.won ? game.guesses.length : 0;
    dist.innerHTML = '';
    s.dist.forEach(function (v, i) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="n">' + (i + 1) + '</span><span class="bar' + (mine === i + 1 ? ' mine' : '') + '" style="width:' + Math.max(8, Math.round(100 * v / top)) + '%">' + v + '</span>';
      dist.appendChild(li);
    });
    var dailyDone = mode === 'daily' && game.done;
    $('st-next').hidden = !dailyDone;
    stopCountdown();
    if (dailyDone) { tickCountdown(); countdownId = setInterval(tickCountdown, 1000); }
    openDialog($('dlg-stats'));
  }

  function shareText() {
    var lines = game.guesses.map(function (g) { return score(g, game.answer).map(function (s) { return EMOJI[s]; }).join(''); });
    return 'Shobdo #' + (game.day + 1) + ' ' + (game.won ? game.guesses.length : 'X') + '/' + TRIES + '\n\n' + lines.join('\n') + '\n\namitroy.app/games/shobdo/';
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
  // Feedback goes on the button itself: a toast would sit behind the modal dialog.
  var shareReset = null;
  function shareFeedback(text) {
    var btn = $('btn-share');
    btn.textContent = text;
    clearTimeout(shareReset);
    shareReset = setTimeout(function () { btn.textContent = 'Share result'; }, 2000);
  }
  $('btn-share').addEventListener('click', function () {
    if (mode !== 'daily' || !game.done) return;
    var text = shareText(), settled = false;
    var done = function () { if (!settled) { settled = true; shareFeedback('Copied!'); } };
    var fail = function () { if (!settled) { settled = true; shareFeedback(copyFallback(text) ? 'Copied!' : 'Could not copy'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fail);
      setTimeout(fail, 1500);                  // some browsers never settle the promise
    } else fail();
  });

  $('btn-help').addEventListener('click', function () { openDialog($('dlg-help')); });
  $('btn-stats').addEventListener('click', openStats);
  $('mode-daily').addEventListener('click', function () { if (!locked && mode !== 'daily') startDaily(); });
  $('mode-practice').addEventListener('click', function () { if (!locked && mode !== 'practice') startPractice(); });

  // A new day may start while the page is open (e.g. a tab left open overnight).
  function checkNewDay() { if (mode === 'daily' && !locked && game && dayIndex() !== game.day) startDaily(); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkNewDay(); });
  window.addEventListener('focus', checkNewDay);

  window.ShobdoTest.practiceWith = function (word) { startPractice(); game = newGame(word, [], null); renderAll(); };

  startDaily();
  if (!load(K_HELP) && !game.guesses.length) openDialog($('dlg-help'));
})();
