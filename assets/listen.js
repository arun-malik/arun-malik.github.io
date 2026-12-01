/* Listen to this page.
 * Plays a pre-recorded narration when the page declares one (<meta name="listen-audio" content="narration.mp3">),
 * otherwise reads the article with the best voice the browser has: paragraph by paragraph, with pauses after
 * headings and paragraphs, skipping charts, tables, code and source lists, highlighting what is being read.
 * Used by action-bar.js through window.BlogListen.bind({ listen, pause, stop, row }). */
(function () {
  'use strict';
  if (window.BlogListen) return;

  var SKIP = 'pre, table, svg, script, style, button, select, nav, header, footer, details, .references, .ref-list, ' +
    '.data-sources, .chart-hint, .ds-chart, .ds-data, .chart-figure figcaption, .page-toolbar, .breadcrumb-bar, .share-popup, .giscus, ' +
    '.listen-extras, .crumb, .sr-only, .visually-hidden, [aria-hidden="true"], [hidden]';
  var BLOCKS = 'h1, h2, h3, h4, h5, p, li, blockquote, figcaption, dt, dd, .chart-title';
  var RATES = [0.9, 1, 1.15, 1.3, 1.5];
  var ICON_PAUSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> Pause';
  var ICON_RESUME = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg> Resume';
  var synth = window.speechSynthesis;

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem('listen.' + k); localStorage.setItem('listen.' + k, v); } catch (e) { return null; }
  }

  // --- voices -------------------------------------------------------------------------------------
  function voiceScore(v) {
    var n = v.name;
    if (!/^en/i.test(v.lang)) return -1;
    var s = 0;
    if (/AvaMultilingual/i.test(n)) s += 200;           // preferred default
    else if (/EmmaMultilingual/i.test(n)) s += 190;
    if (/Natural|Neural/i.test(n)) s += 100;            // Edge online voices (Aria, Jenny, Guy ...)
    if (/Premium|Enhanced/i.test(n)) s += 80;           // Apple downloaded voices
    if (/^Google/i.test(n)) s += 60;                    // Chrome
    if (/Online/i.test(n)) s += 10;
    if (/Samantha|Ava|Allison|Susan|Zoe|Evan|Nathan|Serena|Daniel|Karen|Moira|Tessa|Fiona/i.test(n)) s += 30;
    if (/David|Zira|Mark|Hazel|George|Heera|Ravi|eSpeak|Fred|Albert|Bad News|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Junior|Ralph|Kathy|Princess|Grandma|Grandpa|Rocko|Shelley|Sandy|Flo|Eddy|Reed/i.test(n)) s -= 60;
    if (/en[-_]US/i.test(v.lang)) s += 6; else if (/en[-_](GB|AU|IE|CA|NZ)/i.test(v.lang)) s += 4;
    if (v.default) s += 3;
    return s;
  }
  function englishVoices() {
    return synth.getVoices().filter(function (v) { return /^en/i.test(v.lang); })
      .sort(function (a, b) { return voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name); });
  }
  function pickVoice() {
    var list = englishVoices(), saved = store('voice');
    return list.find(function (v) { return v.name === saved; }) || list[0] || null;
  }

  // --- text ---------------------------------------------------------------------------------------
  function clean(t) {
    return t
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\[\d+(?:[,\u2013-]\s*\d+)*\]/g, '')
      .replace(/\be\.g\.,?/gi, 'for example,').replace(/\bi\.e\.,?/gi, 'that is,').replace(/\betc\./gi, 'et cetera.')
      .replace(/\bvs\.?(?=\s)/gi, 'versus').replace(/\s&\s/g, ' and ')
      .replace(/(\d)\s?x\b/g, '$1 times').replace(/~\s?(?=\d)/g, 'about ')
      .replace(/\s?(?:->|\u2192)\s?/g, ' to ')
      .replace(/\s?[\u2014\u2013]\s?/g, ', ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/\s+/g, ' ').trim();
  }
  function textOf(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll(SKIP).forEach(function (x) { x.remove(); });
    c.querySelectorAll('.so-what > span').forEach(function (x) { x.textContent += ': '; });
    return clean(c.textContent || '');
  }
  // Same block id as narrate.py key(): first 32 letters and digits of the visible text, lowercased.
  function blockKey(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll(SKIP).forEach(function (x) { x.remove(); });
    return (c.textContent || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
  }
  function sentences(t) {
    // Split only where punctuation is followed by a space, so 92.2% and v2026.11.27 stay whole.
    var parts = t.split(/(?<=[.!?]["'\u201D\u2019)\]]*)\s+(?=["'\u201C(]?[A-Z0-9])/), out = [], buf = '';
    parts.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      if (buf && (buf + ' ' + p).length > 220) { out.push(buf); buf = ''; }
      buf = buf ? buf + ' ' + p : p;
    });
    if (buf) out.push(buf);
    // Very long sentences: split at commas or semicolons so online voices do not time out.
    return out.reduce(function (acc, s) {
      while (s.length > 280) {
        var cut = Math.max(s.lastIndexOf(', ', 240), s.lastIndexOf('; ', 240));
        if (cut < 80) cut = s.lastIndexOf(' ', 240);
        acc.push(s.slice(0, cut + 1)); s = s.slice(cut + 1).trim();
      }
      if (s) acc.push(s);
      return acc;
    }, []);
  }
  function contentRoot() {
    return document.querySelector('.article-content') || document.querySelector('main article') || document.querySelector('article') ||
      document.querySelector('main') || document.body;
  }
  function buildChunks(root) {
    var chunks = [], h1 = document.querySelector('h1');
    var els = Array.prototype.filter.call(root.querySelectorAll(BLOCKS), function (el) {
      return !el.closest(SKIP) && !el.querySelector(BLOCKS) && el.getClientRects().length;
    });
    if (h1 && !root.contains(h1) && !h1.closest(SKIP)) els.unshift(h1);
    els.forEach(function (el) {
      var t = textOf(el);
      if (!t) return;
      var heading = /^H\d$/.test(el.tagName) || el.classList.contains('chart-title') || el.classList.contains('insight-n');
      if (el.classList.contains('chart-title')) t = 'Chart: ' + t;
      if (heading && !/[.!?:]$/.test(t)) t += '.';
      var ss = sentences(t);
      ss.forEach(function (s, i) {
        chunks.push({ text: s, el: el, pause: i < ss.length - 1 ? 60 : heading ? 550 : el.tagName === 'LI' ? 220 : 380 });
      });
    });
    return chunks;
  }

  // --- styles -------------------------------------------------------------------------------------
  function injectCss() {
    if (document.getElementById('listen-css')) return;
    var s = document.createElement('style');
    s.id = 'listen-css';
    s.textContent = '.listen-now{background:rgba(59,130,246,.12);box-shadow:0 0 0 6px rgba(59,130,246,.12);border-radius:4px;transition:background .3s,box-shadow .3s}' +
      '.listen-extras{display:inline-flex;gap:.4rem;align-items:center}' +
      '.listen-extras select{max-width:200px;background:var(--bg-secondary,#f9fafb);border:1px solid var(--border,#e5e7eb);border-radius:6px;padding:.45rem .5rem;font-size:.8125rem;font-family:-apple-system,sans-serif;color:var(--text-secondary,#6b7280)}' +
      '@media (max-width:640px){.listen-extras select{max-width:120px}}';
    document.head.appendChild(s);
  }

  // --- controller ---------------------------------------------------------------------------------
  function bind(o) {
    injectCss();
    var audioSrc = (document.querySelector('meta[name="listen-audio"]') || {}).content;
    var rate = parseFloat(store('rate')) || 1;
    if (RATES.indexOf(rate) < 0) rate = 1;

    var extras = document.createElement('span');
    extras.className = 'listen-extras';
    extras.hidden = true;
    var speedBtn = document.createElement('button');
    speedBtn.className = 'ab-btn';
    speedBtn.title = 'Reading speed';
    var voiceSel = document.createElement('select');
    voiceSel.setAttribute('aria-label', 'Voice');
    extras.appendChild(speedBtn);
    if (!audioSrc) { extras.appendChild(voiceSel); o.pause.title = 'Tip: click any paragraph to jump there'; }
    o.stop.after(extras);

    function showSpeed() { speedBtn.textContent = rate + 'x'; }
    showSpeed();
    var current = null, userScrolled = 0;
    function watchScroll() {
      ['wheel', 'touchmove', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { userScrolled = Date.now(); }, { passive: true }); });
    }
    function mark(el) {
      if (current === el) return;
      if (current) current.classList.remove('listen-now');
      current = el;
      if (!el) return;
      el.classList.add('listen-now');
      var r = el.getBoundingClientRect();
      if (Date.now() - userScrolled > 5000 && (r.top < 70 || r.bottom > window.innerHeight - 40)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    function setState(s) {
      o.listen.style.display = s === 'idle' ? '' : 'none';
      o.pause.style.display = s === 'idle' ? 'none' : '';
      o.stop.style.display = s === 'idle' ? 'none' : '';
      o.pause.innerHTML = s === 'paused' ? ICON_RESUME : ICON_PAUSE;
      extras.hidden = s === 'idle';
      document.documentElement.classList.toggle('listen-reading', s !== 'idle');
    }

    // Pre-recorded narration (data stories: narrate.py writes narration.mp3 plus narration.json with block start times)
    if (audioSrc) {
      var audio = new Audio(audioSrc), marks = [], blocks = [], at = -1;
      audio.preload = 'none';
      fetch(audioSrc.replace(/\.mp3$/, '.json')).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
        if (!m || !m.blocks) return;
        var els = Array.prototype.filter.call(contentRoot().querySelectorAll(BLOCKS), function (el) { return !el.closest(SKIP) && !el.querySelector(BLOCKS); });
        if (!contentRoot().contains(document.querySelector('h1'))) els.unshift(document.querySelector('h1'));
        var from = 0;
        m.blocks.forEach(function (b) {
          for (var i = from; i < els.length; i++) {
            if (els[i] && blockKey(els[i]) === b.key) { marks.push(b.t); blocks.push(els[i]); from = i + 1; return; }
          }
        });
      }).catch(function () {});
      audio.addEventListener('timeupdate', function () {
        var i = marks.length - 1;
        while (i >= 0 && marks[i] > audio.currentTime + 0.05) i--;
        if (i !== at) { at = i; mark(blocks[i] || null); }
      });
      audio.onended = function () { mark(null); setState('idle'); };
      o.listen.addEventListener('click', function () { audio.playbackRate = rate; audio.play(); setState('playing'); });
      o.pause.addEventListener('click', function () { if (audio.paused) { audio.play(); setState('playing'); } else { audio.pause(); setState('paused'); } });
      o.stop.addEventListener('click', function () { audio.pause(); audio.currentTime = 0; mark(null); at = -1; setState('idle'); });
      speedBtn.addEventListener('click', function () { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; store('rate', rate); audio.playbackRate = rate; showSpeed(); });
      document.addEventListener('click', function (e) {
        if (o.listen.style.display !== 'none' || e.target.closest('a, button, select, input, summary, .page-toolbar')) return;
        var el = e.target.closest(BLOCKS), i = el ? blocks.indexOf(el) : -1;
        if (i >= 0) { audio.currentTime = marks[i]; if (audio.paused) { audio.play(); setState('playing'); } }
      });
      watchScroll();
      return;
    }

    // Browser speech
    var chunks = [], idx = 0, gen = 0, state = 'idle', voice = null, timer = null;
    function fillVoices() {
      var list = englishVoices();
      voice = pickVoice();
      voiceSel.innerHTML = '';
      var groups = {};
      list.forEach(function (v) {
        var g = voiceScore(v) >= 50 ? 'Natural voices' : 'More voices';
        if (!groups[g]) { groups[g] = document.createElement('optgroup'); groups[g].label = g; }
        var opt = document.createElement('option');
        var accent = (v.lang.split(/[-_]/)[1] || '').toUpperCase();
        opt.value = v.name;
        opt.textContent = v.name.replace(/^(Microsoft|Google)\s+/, '').replace(/\s+-\s+English.*$/, '').replace(/\s*Online\s*/, ' ')
          .replace(/Multilingual/, ' Multilingual')
          .replace(/\s*\(Natural\)/, '').replace(/\s+/g, ' ').trim() + (accent ? ' (' + accent + ')' : '');
        if (voice && v.name === voice.name) opt.selected = true;
        groups[g].appendChild(opt);
      });
      ['Natural voices', 'More voices'].forEach(function (g) { if (groups[g]) voiceSel.appendChild(groups[g]); });
      voiceSel.style.display = list.length > 1 ? '' : 'none';
    }
    fillVoices();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', fillVoices);
    watchScroll();
    function halt() { gen++; clearTimeout(timer); synth.cancel(); }
    function finish() { halt(); mark(null); state = 'idle'; setState('idle'); }
    function speakNext() {
      if (idx >= chunks.length) return finish();
      var my = gen, c = chunks[idx], u = new SpeechSynthesisUtterance(c.text);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = rate;
      u.pitch = 1;
      u.onend = function () {
        if (my !== gen) return;
        idx++;
        timer = setTimeout(function () { if (my === gen) speakNext(); }, c.pause / rate);
      };
      u.onerror = function (e) {
        if (my !== gen || e.error === 'interrupted' || e.error === 'canceled') return;
        idx++; speakNext();
      };
      mark(c.el);
      synth.speak(u);
    }
    function playFrom(i) {
      halt();
      idx = Math.max(0, Math.min(i, chunks.length - 1));
      state = 'playing';
      setState('playing');
      speakNext();
    }

    o.listen.addEventListener('click', function () {
      chunks = buildChunks(contentRoot());
      if (!chunks.length) return;
      fillVoices();
      playFrom(0);
    });
    // Pause by cancelling and restarting the current sentence: speechSynthesis.pause() is unreliable on Android and with online voices.
    o.pause.addEventListener('click', function () {
      if (state === 'paused') { playFrom(idx); return; }
      halt(); state = 'paused'; setState('paused');
    });
    o.stop.addEventListener('click', finish);
    speedBtn.addEventListener('click', function () {
      rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
      store('rate', rate); showSpeed();
      if (state === 'playing') playFrom(idx);
    });
    voiceSel.addEventListener('change', function () {
      store('voice', voiceSel.value);
      voice = pickVoice();
      if (state === 'playing') playFrom(idx);
    });
    document.addEventListener('click', function (e) {
      if (state === 'idle' || e.target.closest('a, button, select, input, summary, .page-toolbar')) return;
      var el = e.target.closest(BLOCKS);
      if (!el) return;
      for (var i = 0; i < chunks.length; i++) if (chunks[i].el === el || el.contains(chunks[i].el)) { playFrom(i); return; }
    });
    window.addEventListener('pagehide', halt);
    setState('idle');
  }

  window.BlogListen = { bind: bind, _score: voiceScore, _chunks: function () { return buildChunks(contentRoot()); }, _clean: clean };
})();
