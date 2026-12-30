/* قاموس المصطلحات الإسلامية — app.js
   Clean, dependency-free, no innerHTML with untrusted data. */
(function () {
  'use strict';
  var G = window.GLOSSARY || { topics: [], terms: [], rules: [], classroom: [], stories: {}, alts: {}, altNote: {} };
  var K = { learned: 'ig:learned', saved: 'ig:saved', points: 'ig:points', font: 'ig:font', exams: 'ig:exams' };
  var AUDIO = { enabled: false, files: {}, w: {}, e: {} };

  /* ---------- storage ---------- */
  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  var state = {
    learned: read(K.learned, {}),
    saved: read(K.saved, {}),
    points: read(K.points, 0),
    exams: read(K.exams, {})
  };

  /* ---------- helpers ---------- */
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v; /* only with static, developer-authored markup */
      else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.keys(v).forEach(function (d) { n.dataset[d] = v[d]; });
      else n.setAttribute(k, v);
    });
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }
  function fixText(s){return String(s==null?'':s).replace(/\uFDFA/g,'(peace be upon him)');}
  /* wrap every latin run inside Arabic text with LRI (U+2066) / PDI (U+2069) so bidi keeps it in place */
  var LATIN_RUN = /[A-Za-z0-9][A-Za-z0-9'\u2019\-\. ]*[A-Za-z0-9]|[A-Za-z0-9]/g;
  function isoLatin(s) {
    return String(s == null ? '' : s).replace(LATIN_RUN, function (m) { return '\u2066' + m + '\u2069'; });
  }
  function noteNode(s) { return [document.createTextNode(isoLatin(fixText(s)))]; }
  function nuanceNode(t) {
    if (!t || !String(t.nuance || '').trim()) return null;
    return el('p', { class: 'nuance', dir: 'rtl' }, [
      el('b', { class: 'nuance-l', text: '⚠ فرق مهم: ' }),
      document.createTextNode(isoLatin(fixText(t.nuance)))
    ]);
  }
  function slugify(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, '-'); }
  function key(t) { return t.t + '/' + slugify(t.en); }
  function termUrl(slug) { return '#/term/' + slugify(slug); }
  function topicBySlug(s) { return G.topics.filter(function (x) { return x.slug === s; })[0] || null; }
  function termsOf(s) { return G.terms.filter(function (t) { return t.t === s; }); }
  function altsOf(t) { return (t.alts || (G.alts || {})[slugify(t.en)] || []).slice(0, 4); }
  function cambridge(w) {
    var s = String(w || '').trim();
    if (/^[A-Za-z'’-]+$/.test(s)) return 'https://dictionary.cambridge.org/us/dictionary/english/' + encodeURIComponent(s.toLowerCase());
    return 'https://dictionary.cambridge.org/search/english/direct/?q=' + encodeURIComponent(s);
  }
  function youglish(w) { return 'https://youglish.com/pronounce/' + encodeURIComponent(String(w || '').trim()) + '/english/us'; }
  function pct(a, b) { return b ? Math.round((a / b) * 1000) / 10 : 0; }
  function learnedCount(s) { return termsOf(s).filter(function (t) { return state.learned[key(t)]; }).length; }
  function addPoints(n) { state.points = (state.points || 0) + n; write(K.points, state.points); }

  function syllableParts(syll) {
    var s = String(syll || '');
    var parts = s.split(/[-·]/).filter(function (x) { return x.length; });
    return parts.map(function (p) {
      var letters = p.replace(/[^A-Za-z]/g, '');
      var stressed = letters.length > 1 && letters === letters.toUpperCase();
      return { text: p, stressed: stressed };
    });
  }
  function syllableNode(syll) {
    var wrap = el('div', { class: 'syl', dir: 'ltr' });
    syllableParts(syll).forEach(function (p, i) {
      if (i) wrap.appendChild(el('span', { text: '·' }));
      wrap.appendChild(p.stressed ? el('b', { text: p.text }) : el('span', { text: p.text }));
    });
    return wrap;
  }
  function plateNode(t, topic) {
    var parts = syllableParts(t.syll);
    var dots = el('div', { class: 'dots' });
    parts.forEach(function (p) {
      dots.appendChild(el('span', { class: 'dot' + (p.stressed ? ' on' : ''), style: 'width:' + (p.stressed ? '34px' : '16px') }));
    });
    return el('div', { class: 'plate', title: 'نمط الضغط: المقطع الملوّن هو المشدّد' }, [
      el('span', { class: 'ic', text: (topic && topic.icon) || '✦' }),
      dots
    ]);
  }

  /* ---------- audio (Achird clips land in audio/, manifest in audio.json) ---------- */
  var player = null;
  function loadAudio() {
    return fetch('audio.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.enabled) { AUDIO = j; AUDIO.files = j.files || {}; AUDIO.w = j.w || {}; AUDIO.e = j.e || {}; }
      })
      .catch(function () {});
  }
  function clipFor(kind, t) {
    if (!AUDIO.enabled) return null;
    var AUDIO_ALIAS = { 'the-all-powerful': 'almighty' };
    var akey = slugify(t.en);
    var seg = (kind === 'w' ? AUDIO.w : AUDIO.e)[akey];
    if (!seg && AUDIO_ALIAS[akey]) seg = (kind === 'w' ? AUDIO.w : AUDIO.e)[AUDIO_ALIAS[akey]];
    if (!seg) return null;
    var f = AUDIO.files[kind];
    if (f && typeof f === 'object') f = f[slugify(t.en)];
    if (!f) return null;
    return { file: f, start: seg[0], dur: seg[1] };
  }
  function play(kind, t, rate) {
    var clip = clipFor(kind, t);
    if (!clip) return;
    if (!player) { player = new Audio(); }
    try {
      if (player.src.indexOf(clip.file) === -1) player.src = clip.file;
      player.pause();
      player.playbackRate = rate || 1;
      player.currentTime = clip.start;
      var stopAt = clip.start + clip.dur;
      player.ontimeupdate = function () { if (player.currentTime >= stopAt) { player.pause(); player.ontimeupdate = null; } };
      player.play().catch(function () {});
    } catch (e) {}
  }
  /* per-sentence audio: files.s[slug] + s[slug][i] = [start, dur] */
  function clipForS(t, i) {
    if (!AUDIO.enabled) return null;
    var key = slugify(t.en);
    var files = AUDIO.files && AUDIO.files.s;
    var segs = AUDIO.s && AUDIO.s[key];
    if (!files || !segs) return null;
    var f = files[key];
    if (!f) return null;
    var seg = segs[i];
    if (!seg || seg.length < 2) return null;
    return { file: f, start: seg[0], dur: seg[1] };
  }
  function playClip(clip, rate) {
    if (!clip) return;
    if (!player) { player = new Audio(); }
    try {
      if (player.src.indexOf(clip.file) === -1) player.src = clip.file;
      player.pause();
      player.playbackRate = rate || 1;
      player.currentTime = clip.start;
      var stopAt = clip.start + clip.dur;
      player.ontimeupdate = function () { if (player.currentTime >= stopAt) { player.pause(); player.ontimeupdate = null; } };
      player.play().catch(function () {});
    } catch (e) {}
  }
  function sentAudioRow(t, i) {
    var clip = clipForS(t, i);
    if (!clip) return null;
    return el('span', { class: 'sentaudio' }, [
      el('button', { class: 'btn tiny', type: 'button', 'aria-label': 'اسمع الجملة', onclick: function () { playClip(clip, 1); }, text: '🔊' }),
      el('button', { class: 'btn tiny ghost', type: 'button', 'aria-label': 'اسمع الجملة ببطء', onclick: function () { playClip(clip, 0.7); }, text: '0.7×' })
    ]);
  }
  function audioRow(t, extra) {
    var row = el('div', { class: 'audiorow' });
    if (AUDIO.enabled && clipFor('w', t)) {
      row.appendChild(el('button', { class: 'btn small', type: 'button', 'aria-label': 'اسمع الكلمة', onclick: function () { play('w', t, 1); }, text: '▶ اسمع' }));
      row.appendChild(el('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'اسمع الكلمة ببطء', onclick: function () { play('w', t, 0.7); }, text: '▶ بطيء' }));
    }
    if (AUDIO.enabled && clipFor('e', t)) {
      row.appendChild(el('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'اسمع المثال', onclick: function () { play('e', t, 1); }, text: '▶ المثال' }));
    }
    if (extra) extra.forEach(function (n) { if (n) row.appendChild(n); });
    return row;
  }
  function cue(name) {
    if (!AUDIO.enabled || !AUDIO.cues || !AUDIO.cues[name]) return;
    try { var a = new Audio(AUDIO.cues[name]); a.volume = 0.55; a.play().catch(function () {}); } catch (e) {}
  }

  /* ---------- router ---------- */
  var main = document.getElementById('main');
  function go() {
    var hash = location.hash.replace(/^#\/?/, '');
    var parts = hash.split('/').filter(Boolean);
    var route = parts[0] || 'home';
    main.innerHTML = '';
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (route === 'home' || route === '') viewHome();
    else if (route === 'tracks') viewTracks();
    else if (route === 'track' && parts[1]) viewTrack(parts[1]);
    else if (route === 'cards' && parts[1]) viewCards(parts[1]);
    else if (route === 'exam' && parts[1]) viewExam(parts[1]);
    else if (route === 'glossary') viewGlossary(parts[1] || '');
    else if (route === 'term' && parts[1]) viewTerm(parts[1]);
    else if (route === 'rules') viewRules();
    else if (route === 'classroom') viewClassroom();
    else if (route === 'about') viewAbout();
    else if (route === 'progress') viewProgress();
    else if (route === 'files') viewFiles();
    else viewHome();
    var cur = { home: '#/', tracks: '#/tracks', track: '#/tracks', cards: '#/tracks', exam: '#/tracks', glossary: '#/glossary', term: '#/glossary', rules: '#/rules', classroom: '#/classroom', about: '#/about', progress: '#/progress', files: '#/files' }[route] || '#/';
    Array.prototype.forEach.call(document.querySelectorAll('#tabs a'), function (a) {
      if (a.getAttribute('href') === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    centerActiveTab();
    var ti = document.querySelector('.top-in');
    if (ti && ti.classList.contains('navopen')) {
      ti.classList.remove('navopen');
      var nb = document.getElementById('navToggle');
      if (nb) { nb.setAttribute('aria-expanded', 'false'); nb.textContent = '\u2630'; }
      setTopH();
    }
  }
  /* keep the current tab fully visible inside the mobile scroll strip */
  function centerActiveTab() {
    var nav = document.getElementById('tabs');
    if (!nav) return;
    var a = nav.querySelector('a[aria-current="page"]');
    if (!a) return;
    if (nav.scrollWidth <= nav.clientWidth + 1) { nav.scrollLeft = 0; return; }
    var nr = nav.getBoundingClientRect(), ar = a.getBoundingClientRect();
    var delta = (ar.left + ar.width / 2) - (nr.left + nr.width / 2);
    if (Math.abs(delta) > 1) {
      nav.scrollLeft += delta;
      var nr2 = nav.getBoundingClientRect(), ar2 = a.getBoundingClientRect();
      if (ar2.left < nr2.left - 1 || ar2.right > nr2.right + 1) nav.scrollLeft -= 2 * delta;
    }
  }
  window.addEventListener('hashchange', go);
  window.addEventListener('resize', centerActiveTab);
  window.addEventListener('load', function () { centerActiveTab(); setTimeout(centerActiveTab, 250); });

  /* ---------- topic covers ---------- */
  var TOPIC_IMG = {
    'aqeedah-creed': 'aqeedah', 'fiqh-and-worship': 'fiqh', 'hajj-rites': 'hero',
    'prophetic-biography': 'seerah', 'quranic-sciences': 'quran', 'hadith-sciences': 'hadith',
    'character-and-manners': 'akhlaq', 'family-and-transactions': 'muamalat',
    'contemporary-fiqh': 'fiqh', 'teacher-vocabulary': 'dawah'
  };
  function topicImg(slug) { return 'img/' + (TOPIC_IMG[slug] || 'hero') + '.webp'; }

  /* ---------- home ---------- */
  function trackCard(topic, i) {
    var n = termsOf(topic.slug).length;
    var done = learnedCount(topic.slug);
    return el('a', { class: 'track', href: '#/track/' + topic.slug }, [
      el('div', { class: 'cover' }, [
        el('img', { src: topicImg(topic.slug), alt: topic.ar, loading: 'lazy' }),
        el('span', { class: 'num', text: 'مسار ' + (i + 1) })
      ]),
      el('div', { class: 'body' }, [
        el('span', { class: 'en', text: topic.en }),
        el('h3', { text: topic.ar }),
        el('p', { text: topic.blurb_ar }),
        el('div', { class: 'meta' }, [
          el('span', { text: n + ' مصطلح' }),
          el('span', { class: 'bar' }, [el('i', { style: 'width:' + pct(done, n) + '%' })]),
          el('span', { text: pct(done, n) + '%' })
        ])
      ])
    ]);
  }
  function viewHome() {
    var total = G.terms.length;
    main.appendChild(el('section', { class: 'hero' }, [
      el('div', { class: 'hero-in' }, [
        el('div', {}, [
          el('h1', {}, [el('span', { text: 'قاموس المصطلحات ' }), el('em', { text: 'الإسلامية' })]),
          el('p', { class: 'en', text: 'Islamic Terms Glossary — pronunciation, meaning, alternatives, practice' }),
          el('p', { text: G.site.tagline_ar }),
          el('div', { class: 'cta' }, [
            el('a', { class: 'btn', href: '#/tracks', text: 'ابدأ من المسارات' }),
            el('a', { class: 'btn ghost', href: '#/glossary', text: 'تصفّح القاموس كامل' })
          ]),
          el('div', { class: 'stats' }, [
            el('div', { class: 'stat' }, [el('b', { text: String(total) }), el('span', { text: 'مصطلح' })]),
            el('div', { class: 'stat' }, [el('b', { text: String(G.topics.length) }), el('span', { text: 'مسار' })]),
            el('div', { class: 'stat' }, [el('b', { text: String(state.points || 0) }), el('span', { text: 'نقطة' })])
          ])
        ]),
        el('div', { class: 'hero-art' }, [el('img', { src: 'img/hero.webp', alt: 'لوحة هندسية إسلامية بألوان الكحلي والذهبي', loading: 'eager' })])
      ])
    ]));
    var sec = el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [
        el('h2', { text: 'المسارات' }),
        el('p', { text: 'كل مسار مجموعة مصطلحات شغالة مع بعض: قصة، بطاقات، صوت، امتحان، وكتاب PDF.' })
      ]),
      el('div', { class: 'grid tracks' }, G.topics.map(trackCard))
    ]);
    main.appendChild(sec);
  }

  /* ---------- tracks list ---------- */
  function viewTracks() {
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'كل المسارات' }), el('p', { text: G.topics.length + ' مسار — ' + G.terms.length + ' مصطلح' })]),
      el('div', { class: 'grid tracks' }, G.topics.map(trackCard))
    ]));
  }

  /* ---------- term card ---------- */
  function termCard(t, opts) {
    opts = opts || {};
    var topic = topicBySlug(t.t) || {};
    var k = key(t), isLearned = !!state.learned[k], isSaved = !!state.saved[k];
    var head = el('div', { class: 'term-top' }, [
      el('div', {}, [el('div', { class: 'w', dir: 'ltr', text: t.en }), el('div', { class: 'ar', text: t.ar })]),
      el('span', { class: 'chip', text: topic.ar || '' })
    ]);
    var altList = el('ul', { class: 'alts' });
    altsOf(t).forEach(function (a) {
      altList.appendChild(el('li', {}, [
        el('a', { href: cambridge(a), target: '_blank', rel: 'noopener noreferrer', text: a }),
        el('a', { href: youglish(a), target: '_blank', rel: 'noopener noreferrer', text: 'YouGlish', title: 'اسمع ناس حقيقيين بينطقوا الصيغة دي' })
      ]));
    });
    var note = (G.altNote || {})[slugify(t.en)];
    var links = el('div', { class: 'linkrow' }, [
      (t.cam ? el('a', { href: t.cam, target: '_blank', rel: 'noopener noreferrer', text: 'Cambridge ↗' }) : null),
      el('a', { href: t.yg || youglish(t.en), target: '_blank', rel: 'noopener noreferrer', text: 'YouGlish ↗' })
    ]);
    var footer = el('footer', {});
    var learnLabel = el('label', { class: 'learn' }, [
      el('input', { type: 'checkbox', checked: isLearned ? 'checked' : null, onchange: function (e) {
        if (e.target.checked) state.learned[k] = true; else delete state.learned[k];
        write(K.learned, state.learned); e.target.closest('.term').classList.toggle('learned', e.target.checked);
      } }),
      document.createTextNode('حفظته')
    ]);
    footer.appendChild(el('button', { class: 'btn small ghost', type: 'button', title: 'حفظ للمراجعة', text: isSaved ? '★' : '☆', onclick: function (e) {
      var b = e.currentTarget;
      if (state.saved[k]) { delete state.saved[k]; b.textContent = '☆'; } else { state.saved[k] = true; b.textContent = '★'; }
      write(K.saved, state.saved);
    } }));
    if (t.id) footer.appendChild(el('a', { href: '#/term/' + t.id, text: 'كل الجمل والشبكة ↗' }));
    footer.appendChild(learnLabel);
    var card = el('article', { class: 'term' + (isLearned ? ' learned' : ''), id: 'term-' + slugify(t.en) }, [
      head,
      audioRow(t),
      links,
      altList,
      plateNode(t, topic),
      el('p', { class: 'ex', dir: 'ltr', text: fixText(t.ex) }),
      el('div', { class: 'pron' }, [
        syllableNode(t.syll),
        (t.ipa && t.ipa_display !== false) ? el('div', { class: 'ipa', text: t.ipa }) : null,
        t.note ? el('p', { class: 'note' }, noteNode(t.note)) : null,
        nuanceNode(t),
        note ? el('p', { class: 'note', text: note }) : null
      ]),
      footer
    ]);
    if (opts.highlight) card.style.boxShadow = '0 0 0 3px var(--brass)';
    return card;
  }

  /* ---------- track view ---------- */
  function viewTrack(slug) {
    var topic = topicBySlug(slug);
    if (!topic) { main.appendChild(el('p', { class: 'empty', text: 'المسار غير موجود.' })); return; }
    var terms = termsOf(slug);
    var units = [1, 2].map(function (u) { return terms.filter(function (t) { return (t.u || 1) === u; }); }).filter(function (a) { return a.length; });
    var story = (G.stories || {})[slug];
    var done = learnedCount(slug);
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [
        el('div', {}, [
          el('h2', { text: topic.ar }),
          el('p', { class: 'ltr', text: topic.en })
        ]),
        el('p', { text: terms.length + ' مصطلح · ' + units.length + ' وحدات · ' + done + ' محفوظ (' + pct(done, terms.length) + '%)' })
      ]),
      el('div', { class: 'cta', style: 'display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px' }, [
        el('a', { class: 'btn', href: '#/cards/' + slug, text: '▶ ابدأ البطاقات' }),
        el('a', { class: 'btn gold', href: '#/exam/' + slug, text: '✎ امتحان المسار' }),
        el('a', { class: 'btn ghost', href: 'books/' + slug + '.pdf', target: '_blank', rel: 'noopener', text: '📄 كتاب المجموعة (PDF)' })
      ])
    ]));
    if (story) {
      main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [
        el('div', { class: 'story' }, [el('h3', { text: 'قصة المجموعة: ' + story.title }), el('p', { text: story.body })])
      ]));
    }
    main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [
      el('div', { class: 'units' }, units.map(function (u, i) {
        return el('div', { class: 'unit' }, [
          el('h4', { text: 'الوحدة ' + (i + 1) + ' — ' + u.length + ' مصطلحات' }),
          el('ol', {}, u.map(function (t) {
            return el('li', {}, [el('a', { href: '#/term/' + slugify(t.en), text: t.en + ' — ' + t.ar })]);
          }))
        ]);
      }))
    ]));
    main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'مصطلحات المسار' }), el('p', { text: 'اضغط أي مصطلح للتفاصيل، أو ابدأ البطاقات للتدريب.' })]),
      el('div', { class: 'grid terms' }, terms.map(function (t) { return termCard(t); }))
    ]));
  }

  /* ---------- glossary ---------- */
  var gState = { q: '', topic: '', hide: false, savedOnly: false };
  function viewGlossary(focusSlug, scrollTo) {
    var bar = el('div', { class: 'toolbar' }, [
      el('div', { class: 'row' }, [
        el('input', { type: 'search', placeholder: 'ابحث بالعربي أو الإنجليزي…', 'aria-label': 'بحث في القاموس', value: gState.q, oninput: function (e) { gState.q = e.target.value; renderList(); } }),
        el('select', { 'aria-label': 'تصفية بالمسار', onchange: function (e) { gState.topic = e.target.value; renderList(); } },
          [el('option', { value: '', text: 'كل المسارات' })].concat(G.topics.map(function (tp) {
            return el('option', { value: tp.slug, text: tp.ar, selected: gState.topic === tp.slug ? 'selected' : null });
          }))),
        el('label', { class: 'learn' }, [el('input', { type: 'checkbox', onchange: function (e) { gState.hide = e.target.checked; renderList(); } }), document.createTextNode('إخفاء اللي حفظته')]),
        el('label', { class: 'learn' }, [el('input', { type: 'checkbox', onchange: function (e) { gState.savedOnly = e.target.checked; renderList(); } }), document.createTextNode('المحفوظة فقط')])
      ])
    ]);
    var list = el('div', { class: 'grid terms', id: 'glist' });
    var count = el('p', { class: 'count', id: 'gcount' });
    main.appendChild(el('section', { class: 'block', style: 'padding-bottom:0' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'القاموس' }), el('p', { text: 'كل المصطلحات: النطق، البدائل، الملاحظة المصرية، والمثال.' })])
    ]));
    main.appendChild(bar);
    main.appendChild(el('div', { class: 'wrap', style: 'padding:14px 0 0' }, [count]));
    main.appendChild(list);
    function renderList() {
      var q = gState.q.trim().toLowerCase();
      var shown = G.terms.filter(function (t) {
        if (gState.topic && t.t !== gState.topic) return false;
        if (gState.hide && state.learned[key(t)]) return false;
        if (gState.savedOnly && !state.saved[key(t)]) return false;
        if (!q) return true;
        var hay = [t.en, t.ar, t.ex, t.note, t.ipa].concat(altsOf(t)).join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      });
      list.innerHTML = '';
      count.textContent = shown.length + ' من ' + G.terms.length + ' مصطلح';
      if (!shown.length) { list.appendChild(el('p', { class: 'empty', text: 'مفيش نتائج مطابقة.' })); return; }
      shown.forEach(function (t) { list.appendChild(termCard(t, { highlight: focusSlug && slugify(t.en) === slugify(focusSlug) })); });
      if (scrollTo && focusSlug) {
        var target = document.getElementById('term-' + slugify(focusSlug));
        if (target) target.scrollIntoView({ block: 'center' });
      }
    }
    renderList();
  }

  /* ---------- questions ---------- */
  function shuffle(a) {
    var arr = a.slice();
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  var KINDS = ['meaning', 'reverse', 'blank', 'distinguish', 'use', 'translate', 'explain', 'alt', 'stress'];
  var KIND_W = { meaning: 2, reverse: 2, alt: 1, blank: 2, distinguish: 2, use: 1, translate: 2, explain: 1, stress: 1 };
  function pickKind(counts, maxStress) {
    var bag = [];
    Object.keys(KIND_W).forEach(function (k) {
      if (k === 'stress' && (counts.stress || 0) >= (maxStress == null ? 1 : maxStress)) return;
      for (var i = 0; i < KIND_W[k]; i++) bag.push(k);
    });
    return bag[Math.floor(Math.random() * bag.length)];
  }
  function uniqOpts(list) {
    var seen = {}, out = [];
    list.forEach(function (o) {
      var t = String(o.text == null ? '' : o.text).trim();
      if (!t) return;
      var kk = t.toLowerCase();
      if (seen[kk]) return;
      seen[kk] = 1; out.push({ text: t, ar: o.ar || '', correct: !!o.correct, label: o.label || '' });
    });
    return out;
  }
  function sameTopic(term, pool) {
    return pool.filter(function (x) { return x !== term && x.t === term.t; });
  }
  function nearNeighbors(term, pool, n) {
    var a = shuffle(sameTopic(term, pool));
    var b = shuffle(pool.filter(function (x) { return x !== term && x.t !== term.t; }));
    return a.concat(b).slice(0, n);
  }
  function sentenceWithWord(t) {
    var w = String(t.en || '').trim();
    if (!w) return null;
    var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('\\b' + esc + '\\b', 'i');
    var hits = (t.sents || []).filter(function (s) { return String(s.x || '').trim() && re.test(s.x); });
    return hits.length ? { re: re, s: hits[0] } : null;
  }
  function sentenceWithArabic(t) {
    var ar = String(t.ar || '').trim();
    if (!ar) return null;
    var hits = (t.sents || []).filter(function (s) { return String(s.a || '').trim() && s.a.indexOf(ar) > -1; });
    return hits.length ? hits[0] : null;
  }
  function enAlts(t) {
    var trs = [].concat(t.translit || []).map(function (x) { return String(x || '').trim().toLowerCase(); }).filter(Boolean);
    var prim = String(t.en || '').toLowerCase();
    return (t.alts || []).filter(function (a) {
      var s = String(a || '').trim();
      if (!s) return false;
      var low = s.toLowerCase();
      return low !== prim && trs.indexOf(low) === -1;
    });
  }
  function makeQuestion(term, pool, kind) {
    var others = shuffle(pool.filter(function (x) { return x !== term; })).slice(0, 3);
    if (others.length < 3) return null;
    if (kind === 'meaning') {
      if (!String(term.en || '').trim()) return null;
      var mOpts = uniqOpts([term].concat(others).map(function (x) { return { text: x.en, ar: '', correct: x === term }; }));
      if (mOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'What is the English term for «' + term.ar + '»?',
        q_ar: 'ما المصطلح الإنجليزي المقابل لكلمة «' + term.ar + '»؟',
        options: shuffle(mOpts),
        explain: '«' + term.ar + '» = ' + term.en + '.'
      };
    }
    if (kind === 'reverse') {
      if (!String(term.ar || '').trim()) return null;
      var rOpts = uniqOpts([term].concat(others).map(function (x) { return { text: x.ar, ar: '', correct: x === term }; }));
      if (rOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'Which Arabic term matches «' + term.en + '»?',
        q_ar: 'أي مصطلح عربي يقابل «' + term.en + '»؟',
        options: shuffle(rOpts),
        explain: term.en + ' = ' + term.ar + '.'
      };
    }
    if (kind === 'blank') {
      var sw = sentenceWithWord(term);
      if (!sw) return null;
      var masked = sw.s.x.replace(sw.re, '____');
      var bOpts = uniqOpts([term].concat(others).map(function (x) { return { text: x.en, ar: '', correct: x === term }; }));
      if (bOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'Complete the sentence: ' + masked,
        q_ar: 'أكمل الجملة بالكلمة الصحيحة: ' + masked,
        options: shuffle(bOpts),
        explain: 'الجملة كاملة: ' + sw.s.x + (sw.s.a ? ' — ومعناها: ' + sw.s.a : '')
      };
    }
    if (kind === 'distinguish') {
      if (!String(term.meaning || '').trim()) return null;
      var near = nearNeighbors(term, pool, 3);
      if (near.length < 3) return null;
      var dOpts = uniqOpts([term].concat(near).map(function (x) { return { text: x.meaning, ar: '', correct: x === term }; }));
      if (dOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'Which description belongs to «' + term.en + '» and not to «' + near[0].en + '»?',
        q_ar: 'ما الفرق بين «' + term.ar + '» و«' + near[0].ar + '»؟ اختر الوصف الذي يخص الأول.',
        options: shuffle(dOpts),
        explain: '«' + term.ar + '»: ' + term.meaning + '. أما «' + near[0].ar + '»: ' + near[0].meaning + '.'
      };
    }
    if (kind === 'use') {
      var uS = sentenceWithArabic(term);
      if (!uS) return null;
      var uOpts = uniqOpts([term].concat(others).map(function (x) { return { text: x.en, ar: '', correct: x === term }; }));
      if (uOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'A student says: «' + uS.a + '» — which English term is being used?',
        q_ar: 'يقول الطالب في الحصة: «' + uS.a + '» — ما المصطلح الإنجليزي المستخدم؟',
        options: shuffle(uOpts),
        explain: 'المعنى: ' + uS.a + ' — أي ' + uS.x + '. المصطلح: ' + term.en + '.'
      };
    }
    if (kind === 'translate') {
      var trS = (term.sents || []).filter(function (s) { return String(s.a || '').trim() && String(s.x || '').trim(); });
      if (!trS.length) return null;
      var trNear = nearNeighbors(term, pool, 3).map(function (x) {
        var xs = (x.sents || []).filter(function (s) { return String(s.a || '').trim(); });
        return { text: xs.length ? xs[0].a : '', ar: '', correct: false };
      });
      var trOpts = uniqOpts([{ text: trS[0].a, ar: '', correct: true }].concat(trNear));
      if (trOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'Choose the correct Arabic translation: «' + trS[0].x + '»',
        q_ar: 'اختر الترجمة العربية الصحيحة للجملة: «' + trS[0].x + '»',
        options: shuffle(trOpts),
        explain: trS[0].x + ' = ' + trS[0].a
      };
    }
    if (kind === 'explain') {
      var eS = (term.sents || []).filter(function (s) { return String(s.x || '').trim(); });
      if (!eS.length || !String(term.meaning || '').trim()) return null;
      var eNear = nearNeighbors(term, pool, 3);
      if (eNear.length < 3) return null;
      var eOpts = uniqOpts([term].concat(eNear).map(function (x) { return { text: x.meaning, ar: '', correct: x === term }; }));
      if (eOpts.length < 3) return null;
      return {
        kind: kind,
        q_en: 'In «' + eS[0].x + '», what does «' + term.en + '» mean?',
        q_ar: 'في الجملة «' + eS[0].x + '» — ما معنى «' + term.en + '» من السياق؟',
        options: shuffle(eOpts),
        explain: '«' + term.en + '» هنا: ' + term.meaning + (eS[0].a ? '. ومعنى الجملة: ' + eS[0].a : '') + '.'
      };
    }
    if (kind === 'stress') {
      var ov = (G.stressQ || {})[term.id];
      if (ov) {
        return { kind: 'stress', q_en: ov.q_en, q_ar: ov.q_ar,
          options: shuffle(ov.options.map(function (o) { return { text: o.text, label: o.label, ar: '', correct: !!o.correct }; })),
          explain: ov.explain };
      }
      var parts = syllableParts(term.syll);
      if (parts.length < 3) return null;
      var seen = {}, sOpts = [];
      parts.forEach(function (p, idx) {
        var k = String(p.text).toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        sOpts.push({ text: p.text.toLowerCase(), label: 'المقطع ' + (idx + 1), ar: '', correct: !!p.stressed });
      });
      if (sOpts.length < 3) return null;
      if (!sOpts.some(function (o) { return o.correct; })) sOpts[0].correct = true;
      return {
        kind: kind,
        q_en: 'Where is the stress in «' + term.en + '»?',
        q_ar: 'أين موضع الضغط في «' + term.en + '»؟',
        options: shuffle(sOpts),
        explain: 'الضغط على «' + (parts.filter(function (p) { return p.stressed; })[0] || parts[0]).text + '» — ' + term.syll + '.'
      };
    }
    var altList = enAlts(term);
    if (!altList.length) return null;
    var aOpts = uniqOpts([{ text: altList[0], ar: '', correct: true }].concat(others.map(function (x) {
      var l = enAlts(x);
      return { text: l.length ? l[0] : x.en, ar: '', correct: false };
    })));
    if (aOpts.length < 3) return null;
    return {
      kind: 'alt',
      q_en: 'Which of these is a correct alternative translation of «' + term.ar + '»?',
      q_ar: 'أي بديل من هذه بديل صحيح لترجمة «' + term.ar + '»؟',
      options: shuffle(aOpts),
      explain: '«' + term.ar + '» = ' + term.en + '، ومن بدائلها: ' + altList.join(' / ') + '.'
    };
  }
  function buildQuestions(pool, n) {
    var out = [], guard = 0, counts = {}, seenSig = {};
    var order = shuffle(pool);
    while (out.length < n && guard < n * 30) {
      guard++;
      var term = order[out.length % order.length];
      var kind = pickKind(counts);
      var q = makeQuestion(term, pool, kind);
      if (q) {
        var sig = term.id + '|' + kind;
        if (seenSig[sig]) continue;
        seenSig[sig] = 1;
        counts[kind] = (counts[kind] || 0) + 1;
        out.push(q);
      }
    }
    return out;
  }
  function optionNode(opt, onPick) {
    var b = el('button', { class: 'opt', type: 'button' }, [el('span', { class: 'otxt', dir: 'auto', text: opt.text })]);
    if (opt.ar) b.appendChild(el('span', { class: 'oar', text: opt.ar }));
    b.addEventListener('click', function () { onPick(b, opt); });
    return b;
  }

  /* ---------- cards journey ---------- */
  var jr = { slug: null, idx: 0, deck: [], answered: {}, correct: 0, awarded: 0 };
  function buildDeck(slug) {
    var terms = termsOf(slug), deck = [], deckCounts = {};
    terms.forEach(function (t, i) {
      deck.push({ type: 'teach', term: t });
      if ((i + 1) % 4 === 0) {
        var q = makeQuestion(t, terms, pickKind(deckCounts));
        if (q) deck.push({ type: 'quiz', q: q, term: t });
      }
    });
    var fin = makeQuestion(terms[terms.length - 1], terms, 'meaning');
    if (fin) deck.push({ type: 'quiz', q: fin, term: terms[terms.length - 1] });
    deck.push({ type: 'done' });
    return deck;
  }
  function viewCards(slug) {
    var topic = topicBySlug(slug);
    if (!topic) { main.appendChild(el('p', { class: 'empty', text: 'المسار غير موجود.' })); return; }
    if (jr.slug !== slug) { jr = { slug: slug, idx: 0, deck: buildDeck(slug), answered: {}, correct: 0, awarded: 0 }; }
    var grid = el('div', { class: 'cardgrid', role: 'group', 'aria-label': 'التنقل بين البطاقات' });
    var stage = el('div', { class: 'bigcard' });
    var navRow = el('div', { class: 'navbtns' });
    var wrapEl = el('div', { class: 'journey' }, [
      el('div', { class: 'sec-head' }, [el('div', {}, [el('h2', { text: 'بطاقات: ' + topic.ar }), el('p', { class: 'count', text: 'بطاقة بعد بطاقة، وأسئلة في النص' })]),
        el('div', { class: 'pillrow' }, [el('span', { class: 'pill', text: 'النقاط: ' + (state.points || 0) })])]),
      grid, stage, navRow
    ]);
    main.appendChild(el('section', { class: 'block' }, [wrapEl]));
    function drawGrid() {
      grid.innerHTML = '';
      jr.deck.forEach(function (c, i) {
        if (c.type === 'done') return;
        var cls = 'cardgrid-btn';
        grid.appendChild(el('button', {
          type: 'button', class: (i === jr.idx ? 'cur ' : '') + (c.type === 'quiz' ? 'q' : '') + (jr.answered[i] ? ' done' : ''),
          text: c.type === 'quiz' ? '؟' : String(i + 1),
          onclick: function () { jr.idx = i; draw(); }
        }));
      });
    }
    function draw() {
      drawGrid();
      stage.innerHTML = '';
      var c = jr.deck[jr.idx];
      if (!c) return;
      if (c.type === 'teach') {
        var t = c.term;
        stage.appendChild(el('div', { class: 'count', text: 'بطاقة ' + (jr.idx + 1) + ' من ' + jr.deck.length }));
        stage.appendChild(el('h3', { text: t.en }));
        stage.appendChild(el('p', { class: 'ar', text: t.ar }));
        stage.appendChild(plateNode(t, topic));
        stage.appendChild(syllableNode(t.syll));
        stage.appendChild(el('div', { class: 'ipa', text: t.ipa }));
        stage.appendChild(el('p', { class: 'ex', dir: 'ltr', text: fixText(t.ex) }));
        stage.appendChild(el('p', { class: 'note', text: t.note }));
        var alt = altsOf(t);
        if (alt.length) stage.appendChild(el('p', { class: 'alts', text: 'بدائل: ' + alt.join(' · ') }));
        if (AUDIO.enabled && clipFor('w', t)) {
          stage.appendChild(el('button', { class: 'btn small', type: 'button', text: '▶ اسمع', onclick: function () { play('w', t); } }));
        }
      } else if (c.type === 'quiz') {
        var q = c.q;
        stage.appendChild(el('div', { class: 'count', text: 'سؤال سريع' }));
        var box = el('div', { class: 'qbox' }, [el('h4', { text: q.q_en }), el('p', { class: 'arq', text: isoLatin(q.q_ar) })]);
        var opts = el('div', { class: 'opts' });
        var fb = el('div', { class: 'fb', style: 'display:none' });
        q.options.forEach(function (o) {
          opts.appendChild(optionNode(o, function (btn, opt) {
            if (jr.answered[jr.idx]) return;
            jr.answered[jr.idx] = true;
            Array.prototype.forEach.call(opts.children, function (b2, bi) {
              if (q.options[bi].correct) b2.classList.add('right');
            });
            if (!opt.correct) btn.classList.add('wrong'); else { jr.correct++; addPoints(20); }
            fb.style.display = 'block';
            fb.textContent = (opt.correct ? '✅ صح. ' : '❌ غلط. ') + isoLatin(q.explain);
            drawGrid();
          }));
        });
        box.appendChild(opts);
        box.appendChild(fb);
        stage.appendChild(box);
      } else {
        stage.appendChild(el('div', { class: 'celebration', text: 'خلصت البطاقات — الحمد لله 🌟' }));
        stage.appendChild(el('p', { class: 'count', text: 'إجابات صح: ' + jr.correct + ' — نقاطك: ' + (state.points || 0) }));
        stage.appendChild(el('div', { class: 'cta', style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
          el('a', { class: 'btn', href: '#/exam/' + slug, text: 'امتحان المسار' }),
          el('a', { class: 'btn ghost', href: '#/track/' + slug, text: 'رجوع للمسار' })
        ]));
        cue('hamd');
      }
      navRow.innerHTML = '';
      navRow.appendChild(el('button', { class: 'btn ghost', type: 'button', text: '→ السابق', onclick: function () { if (jr.idx > 0) { jr.idx--; draw(); } } }));
      navRow.appendChild(el('button', { class: 'btn', type: 'button', text: 'التالي ←', onclick: function () { if (jr.idx < jr.deck.length - 1) { jr.idx++; draw(); } } }));
      navRow.appendChild(el('button', { class: 'btn ghost', type: 'button', text: '↺ من الأول', onclick: function () {
        if (window.confirm('نبدأ البطاقات من الأول؟')) { jr = { slug: slug, idx: 0, deck: buildDeck(slug), answered: {}, correct: 0, awarded: 0 }; draw(); }
      } }));
      if (c.type === 'teach' && jr.idx % 4 === 0 && !jr.awarded[jr.idx]) { jr.awarded[jr.idx] = true; addPoints(10); }
    }
    draw();
  }

  /* ---------- exam ---------- */
  var ESSAYS = {
    'aqeedah-creed': { q_en: 'Explain «tawhid» and «shirk» to a non-Arab student in class: what do you say in your own words, and which example do you use?', q_ar: 'اشرح «التوحيد» و«الشرك» لطالب أعجمي في الحصة: إيه اللي تقوله بكلامك، وإيه مثال تستخدمه؟', model: 'ابدأ بجملة واحدة: التوحيد إنك تعبد الله وحده، والشرك إنك تصرف حاجة من العبادة لغيره. مثال عملي: الدعاء — المسلم يدعو الله وحده؛ واللي يدعو ميتًا ويطلب منه حاجة وقع في الشرك. بعدها اسأل الطالب: «لو محتاج حاجة، تطلبها من مين؟» وده يثبّت المعنى أكتر من التعريف.' },
    'fiqh-and-worship': { q_en: 'Teach the five rulings (obligatory, recommended, permissible, disliked, forbidden) to a non-Arab student, one everyday example each.', q_ar: 'اشرح الأحكام الخمسة لطالب أعجمي في الحصة، ومع كل حكم مثال من حياته اليومية.', model: 'الفرض: الصلوات الخمس — لازم. المستحب: صيام الاثنين والخميس — بياخد ثواب لو عمله. المباح: اختيار نوع الأكل — مفيش ثواب ولا عقاب. المكروه: الكلام أثناء الوضوء بلا حاجة — الأفضل تتركه. الحرام: أكل مال الناس بالباطل — ممنوع. اسأل الطالب بعد كل حكم: «لو عملته هيحصل إيه؟» عشان يربط الحكم بالفعل.' },
    'hajj-rites': { q_en: 'Walk a non-Arab student through the rites of Hajj in order, in simple language.', q_ar: 'اشرح مناسك الحج بالترتيب لطالب أعجمي بكلام بسيط.', model: 'الإحرام من الميقات، ثم الطواف حول الكعبة سبعة أشواط، ثم السعي بين الصفا والمروة، ثم الوقوف بعرفة يوم ٩، ثم المبيت بمزدلفة، ثم رمي جمرة العقبة يوم النحر، ثم الحلق أو التقصير، ثم طواف الإفاضة. رتّبها على السبورة بالأرقام، واسأل الطالب يعيدها بترتيبها — الترتيب نفسه هو الدرس.' },
    'prophetic-biography': { q_en: 'Tell the story of the migration (hijrah) to a non-Arab student and explain why it starts the Islamic calendar.', q_ar: 'احكِ الهجرة لطالب أعجمي في الحصة، وبيّن ليه بقت بداية التقويم الإسلامي.', model: 'الهجرة انتقال النبي ﷺ وأصحابه من مكة إلى المدينة بعد الاضطهاد والمقاطعة، بعد بيعتي العقبة. اختار عمر بن الخطاب الهجرة بداية للتقويم لأنها فرّقت بين مرحلتين: الدعوة الفردية في مكة وبناء المجتمع في المدينة. اسأل الطالب: «ليه مش بداية النبوة؟» وده يفتح حوار عن معنى بناء المجتمع.' },
    'quranic-sciences': { q_en: 'Explain the difference between tilawah, hifz and tafsir to a non-Arab student, and how each supports the other.', q_ar: 'اشرح الفرق بين التلاوة والحفظ والتفسير لطالب أعجمي، وإزاي كل واحد يخدم التاني.', model: 'التلاوة تضبط النطق والتجويد، والحفظ يثبّت النص في الصدر، والتفسير يفهم المعنى والمراد. اضرب مثالًا بآية قصيرة: اقرأها (تلاوة)، ثم اطلب منه يرددها من غير النظر (حفظ)، ثم اشرح كلمة غريبة فيها (تفسير). الطالب اللي بيجمع الثلاثة يقرأ صح ويفهم صح ويثبت.' },
    'hadith-sciences': { q_en: 'Explain to a non-Arab student how scholars judge a hadith to be authentic, in simple steps.', q_ar: 'اشرح لطالب أعجمي إزاي العالم يحكم على الحديث إنه صحيح، بخطوات بسيطة.', model: 'خطوتين: السند والمتن. في السند: السلسلة متصلة، والرواة عدول ضابطون، ومفيش شذوذ ولا علة خفية. وفي المتن: مش مخالف للقرآن ولا لحديث أصح. لو الشرطين سليمين يبقى صحيح، ولو خفّ الضبط يبقى حسن، ولو اختل شرط يبقى ضعيف. اسأله: «لو واحد في السلسلة مجهول، الحكم إيه؟»' },
    'character-and-manners': { q_en: 'Explain «patience» to a non-Arab student and show how it appears in daily life.', q_ar: 'اشرح «الصبر» لطالب أعجمي في الحصة، وإزاي يبان في حياته اليومية.', model: 'الصبر حبس النفس على الطاعة وعن المعصية وعند البلاء. أمثلة من يومه: الاستمرار على المذاكرة، وكتمان الغضب وقت الخلاف، وعدم الشكوى للناس. ليه «نور»؟ لأنه يهدي صاحبه للقرار الصح وقت الضيق. اسأله عن موقف حصل له الأسبوع ده، وخليه يوصف مين صبر فيه.' },
    'family-and-transactions': { q_en: 'Explain to a non-Arab student why riba is forbidden while trade is lawful, with one example.', q_ar: 'اشرح لطالب أعجمي ليه الربا حرام والتجارة حلال، بمثال واحد.', model: 'التجارة فيها تبادل نفع ومخاطرة مشتركة وعمل، فربحها مقابل جهد. الربا زيادة مضمونة على رأس المال بلا عمل ولا مخاطرة، فبيفقر المدين ويجمّد المال عن الاستثمار. مثال: واحد يستلف ١٠٠ ويرد ١٢٠ بشرط — الزيادة دي ربا. أما يشتري بضاعة ويبيعها بربح — دي تجارة. اسأله يفرّق بين الحالتين بنفسه.' },
    'contemporary-fiqh': { q_en: 'Explain one contemporary fiqh term (e.g. «fatwa», «ijtihad», «maslaha») to a non-Arab student with a real-life example.', q_ar: 'اشرح مصطلح فقهي معاصر (زي «الفتوى» أو «الاجتهاد» أو «المصلحة») لطالب أعجمي بمثال من الواقع.', model: 'مثال بالفتوى: الفتوى حكم شرعي في واقعة معينة بيصدره مفتٍ مؤهل، ومش لازم تكون حكمًا عامًا. مثال واقعي: «حكم بيع التقسيط» — المفتي ينظر في العقد والشروط ويحكم في الحالة. اسأل الطالب: «إيه الفرق بين الفتوى والقضاء؟» — الفتوى تُخبر، والقضاء يُلزم.' },
    'teacher-vocabulary': { q_en: 'Show how you would use three classroom phrases to run a speaking activity with non-Arab students.', q_ar: 'اشرح إزاي تستخدم تلات عبارات من لغة الفصل عشان تدير نشاط كلام مع طلاب أعاجم.', model: 'اختار تلات: «افتح كتابك على صفحة…»، «اقرأ الجملة دي بصوت عالي»، «اسأل زميلك السؤال ده». ابدأ بالأولى لتحديد المهمة، والتانية لتشغيل النطق، والتالتة لتحويل الحصة لحوار ثنائي. النشاط: الطالب يقرأ الجملة، وبعدها يسأل زميله سؤال عن معناها، وبعدها يعيد المعنى بكلامه — بكده الحصة بقت كلام مش حفظ.' }
  };
  function viewExam(slug) {
    var topic = topicBySlug(slug);
    if (!topic) { main.appendChild(el('p', { class: 'empty', text: 'المسار غير موجود.' })); return; }
    var pool = termsOf(slug);
    var qs = buildQuestions(pool, 10);
    var answered = {}, score = 0, submitted = false;
    var essay = ESSAYS[slug] || null;
    var box = el('div', { class: 'journey' });
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('div', {}, [el('h2', { text: 'امتحان: ' + topic.ar }), el('p', { text: '١٠ أسئلة اختيار من متعدد + سؤال مقالي بإجابة نموذجية' })]),
        el('a', { class: 'btn ghost small', href: '#/track/' + slug, text: 'رجوع للمسار' })]),
      box
    ]));
    var resultBox = el('div', { class: 'story', style: 'display:none' });
    qs.forEach(function (q, qi) {
      var qEl = el('div', { class: 'qbox', style: 'margin-bottom:14px' }, [
        el('h4', {}, [el('span', { class: 'qn', text: (qi + 1) + '. ' }), el('span', { dir: 'ltr', text: q.q_en })]),
        el('p', { class: 'arq', text: q.q_ar })
      ]);
      var opts = el('div', { class: 'opts' });
      q.options.forEach(function (o) {
        opts.appendChild(optionNode(o, function (btn, opt) {
          if (answered[qi]) return;
          answered[qi] = opt;
          Array.prototype.forEach.call(opts.children, function (b2, bi) { if (q.options[bi].correct) b2.classList.add('right'); });
          if (!opt.correct) btn.classList.add('wrong'); else score++;
        }));
      });
      qEl.appendChild(opts);
      qEl.appendChild(el('div', { class: 'fb', style: 'display:none', text: isoLatin(q.explain) }));
      qEl.dataset.explain = '1';
      box.appendChild(qEl);
    });
    var essayBox = null;
    if (essay) {
      essayBox = el('div', { class: 'story', style: 'margin-top:6px' }, [
        el('h3', { text: 'السؤال المقالي' }),
        el('p', { class: 'ex', text: essay.q_en }),
        el('p', { text: essay.q_ar }),
        el('textarea', { rows: '5', placeholder: 'اكتب إجابتك هنا…', style: 'width:100%;font:inherit;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--card)' }),
        el('button', { class: 'btn small ghost', type: 'button', text: 'الإجابة النموذجية', onclick: function () { modelP.style.display = 'block'; } })
      ]);
      var modelP = el('p', { class: 'note', style: 'display:none;margin-top:10px', text: 'الإجابة النموذجية: ' + essay.model });
      essayBox.appendChild(modelP);
      box.appendChild(essayBox);
    }
    var submit = el('button', { class: 'btn gold', type: 'button', text: 'صحّح الامتحان', onclick: function () {
      if (submitted) return;
      submitted = true;
      Array.prototype.forEach.call(box.querySelectorAll('.qbox'), function (qEl, qi) {
        var q = qs[qi];
        Array.prototype.forEach.call(qEl.querySelectorAll('.opt'), function (b2, bi) { if (q.options[bi].correct) b2.classList.add('right'); });
        var fb = qEl.querySelector('.fb'); if (fb) { fb.style.display = 'block'; fb.textContent = isoLatin(q.explain); }
      });
      var pctScore = Math.round((score / qs.length) * 100);
      state.exams[slug] = Math.max(state.exams[slug] || 0, pctScore);
      write(K.exams, state.exams);
      addPoints(score * 5);
      resultBox.style.display = 'block';
      resultBox.innerHTML = '';
      resultBox.appendChild(el('h3', { text: 'النتيجة: ' + score + ' من ' + qs.length + ' (' + pctScore + '%)' }));
      resultBox.appendChild(el('p', { text: pctScore >= 80 ? 'ممتاز — المسار ده تمام. جرّب مسار تاني.' : 'كمّل المراجعة بالبطاقات وبعدها أعِد الامتحان.' }));
      resultBox.appendChild(el('div', { class: 'cta', style: 'display:flex;gap:10px;flex-wrap:wrap' }, [
        el('a', { class: 'btn', href: '#/cards/' + slug, text: 'مراجعة بالبطاقات' }),
        el('a', { class: 'btn ghost', href: '#/progress', text: 'تقدّمي' })
      ]));
      cue('hamd');
    } });
    box.appendChild(el('div', { class: 'navbtns' }, [submit]));
    box.appendChild(resultBox);
  }

  /* ---------- progress ---------- */
  function viewProgress() {
    var total = G.terms.length, done = G.terms.filter(function (t) { return state.learned[key(t)]; }).length;
    var savedN = G.terms.filter(function (t) { return state.saved[key(t)]; }).length;
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'تقدّمي' }), el('p', { text: 'كل حاجة محفوظة على جهازك بس، ومفيش أي حساب أو بيانات بتطلع من المتصفح.' })]),
      el('div', { class: 'story' }, [
        el('h3', { text: 'الإجمالي' }),
        el('p', { text: 'حفظت ' + done + ' من ' + total + ' مصطلح (' + pct(done, total) + '%) — نقاطك ' + (state.points || 0) + ' — المحفوظة للمراجعة ' + savedN }),
        el('div', { class: 'bar', style: 'height:12px' }, [el('i', { style: 'width:' + pct(done, total) + '%' })]),
        el('button', { class: 'btn ghost small', type: 'button', style: 'margin-top:12px', text: 'تصفير التقدّم', onclick: function () {
          if (!window.confirm('متأكد؟ هيتشال كل تقدّمك في القاموس.')) return;
          state.learned = {}; state.points = 0; state.exams = {};
          write(K.learned, {}); write(K.points, 0); write(K.exams, {}); go();
        } })
      ])
    ]));
    main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [
      el('div', { class: 'units' }, G.topics.map(function (tp) {
        var n = termsOf(tp.slug).length, d = learnedCount(tp.slug), ex = state.exams[tp.slug];
        return el('div', { class: 'unit' }, [
          el('h4', { text: tp.ar }),
          el('p', { class: 'count', text: d + '/' + n + ' مصطلح — ' + (ex !== undefined ? 'أفضل نتيجة امتحان ' + ex + '%' : 'لسه ما امتحنتش') }),
          el('div', { class: 'bar' }, [el('i', { style: 'width:' + pct(d, n) + '%' })]),
          el('div', { class: 'cta', style: 'display:flex;gap:8px;margin-top:10px' }, [
            el('a', { class: 'btn small', href: '#/track/' + tp.slug, text: 'افتح' }),
            el('a', { class: 'btn small ghost', href: '#/exam/' + tp.slug, text: 'امتحان' })
          ])
        ]);
      }))
    ]));
  }

  /* ---------- files ---------- */
  function viewFiles() {
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'كتب المجموعات (PDF)' }), el('p', { text: 'لكل مسار كتاب: المصطلحات + النطق + البدائل + القصة + الأسئلة.' })]),
      el('div', { class: 'units' }, G.topics.map(function (tp) {
        return el('div', { class: 'unit' }, [
          el('h4', { text: tp.ar }),
          el('p', { class: 'count', text: termsOf(tp.slug).length + ' مصطلح' }),
          el('div', { class: 'cta', style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, [
            el('a', { class: 'btn small', href: 'books/' + tp.slug + '.pdf', target: '_blank', rel: 'noopener', text: '📄 معاينة' }),
            el('a', { class: 'btn small ghost', href: 'books/' + tp.slug + '.pdf', download: '', text: '⬇ تحميل' })
          ])
        ]);
      }))
    ]));
  }


  /* ---------- term detail ---------- */
  function termById(v) {
    var x = String(v || '');
    return G.terms.filter(function (t) { return t.id === x; })[0] ||
      G.terms.filter(function (t) { return slugify(t.en) === slugify(x); })[0] || null;
  }
  function nameOf(id) {
    var t = termById(id);
    return t ? { id: t.id, en: t.en, ar: t.ar } : { id: id, en: id, ar: '' };
  }
  var LEVELS = ['A0/A1', 'A2', 'B1', 'B2'];
  function viewTerm(v) {
    var t = termById(v);
    if (!t) { main.appendChild(el('p', { class: 'empty', text: 'المصطلح غير موجود.' })); return; }
    var topic = topicBySlug(t.t) || {};
    var sentFilter = '';
    var wrap = el('div', { class: 'journey', style: 'max-width:820px' });
    main.appendChild(el('section', { class: 'block' }, [wrap]));
    wrap.appendChild(el('div', { class: 'sec-head' }, [
      el('div', {}, [el('h1', { class: 'termword', dir: 'ltr', text: t.en }), el('p', { class: 'ar', text: isoLatin(t.ar + (t.meaning ? ' — ' + t.meaning : '')) })]),
      el('a', { class: 'btn ghost small', href: '#/track/' + t.t, text: 'رجوع للمسار: ' + (topic.ar || '') })
    ]));
    wrap.appendChild(audioRow(t));
    /* links (alternatives) sit right under the audio buttons */
    var alts = altsOf(t);
    if (alts.length) {
      var ul = el('ul', { class: 'alts' });
      alts.forEach(function (a) {
        ul.appendChild(el('li', {}, [
          el('a', { href: youglish(a), target: '_blank', rel: 'noopener noreferrer', text: a, title: 'اسمع ناس حقيقيين بينطقوا الصيغة دي' }),
          el('span', { class: 'tag2', text: 'YouGlish' })
        ]));
      });
      wrap.appendChild(ul);
    }
    /* pronunciation details last, and always smaller than the word */
    var pron = el('div', { class: 'story', style: 'margin-bottom:14px' });
    if (t.syll || (t.ipa && t.ipa_display !== false)) {
      pron.appendChild(syllableNode(t.syll));
      if (t.ipa && t.ipa_display !== false) pron.appendChild(el('div', { class: 'ipa', text: t.ipa }));
      if (t.note) pron.appendChild(el('p', { class: 'note' }, noteNode(t.note)));
      var nz = nuanceNode(t); if (nz) pron.appendChild(nz);
    }
    wrap.appendChild(pron);

    /* graded sentences */
    var sentBox = el('div', { class: 'story', style: 'margin-bottom:14px' });
    var listBox = el('div', { style: 'display:grid;gap:8px;margin-top:10px' });
    var chips = el('div', { class: 'pillrow' });
    function drawSents() {
      listBox.innerHTML = '';
      var groups = {};
      (t.sents || []).forEach(function (s, i) { if (sentFilter && s.l !== sentFilter) return; (groups[s.l] = groups[s.l] || []).push({ s: s, i: i }); });
      var keys = Object.keys(groups);
      if (!keys.length) listBox.appendChild(el('p', { class: 'count', text: 'مفيش جمل في المستوى ده.' }));
      keys.sort(function (a, b) { return LEVELS.indexOf(a) - LEVELS.indexOf(b); }).forEach(function (lv) {
        listBox.appendChild(el('h4', { style: 'margin:8px 0 2px;color:var(--teal);font-family:Nunito,sans-serif', text: lv }));
        groups[lv].forEach(function (o) {
          var s = o.s, row = el('div', { class: 'sentrow' }, [
            el('p', { class: 'ex', style: 'margin:0', dir: 'ltr', text: fixText(s.x) }),
            sentAudioRow(t, o.i)
          ]);
          listBox.appendChild(row);
          if (s.a) listBox.appendChild(el('p', { class: 'exa', dir: 'rtl', text: s.a }));
        });
      });
    }
    [''].concat(LEVELS).forEach(function (lv) {
      chips.appendChild(el('button', {
        type: 'button', class: 'pill' + (sentFilter === lv ? ' on' : ''), text: lv || 'كل المستويات',
        style: sentFilter === lv ? 'background:var(--navy);color:#fff' : '',
        onclick: function (e) {
          sentFilter = lv;
          Array.prototype.forEach.call(chips.children, function (b) { b.style.background = ''; b.style.color = ''; });
          e.currentTarget.style.background = 'var(--navy)'; e.currentTarget.style.color = '#fff';
          drawSents();
        }
      }));
    });
    sentBox.appendChild(el('h3', { text: 'جمل متدرجة (' + (t.sents || []).length + ')' }));
    sentBox.appendChild(chips);
    sentBox.appendChild(listBox);
    drawSents();
    wrap.appendChild(sentBox);

    /* network */
    var net = t.net || { syn: [], ant: [], der: [], rel: [], col: [] };
    var netBox = el('div', { class: 'story' });
    netBox.appendChild(el('h3', { text: 'شبكة الكلمات' }));
    var rows = [['مرادفات', net.syn], ['أضداد', net.ant], ['مشتقات', net.der], ['مصطلحات مرتبطة', net.rel]];
    rows.forEach(function (r) {
      if (!r[1].length) return;
      var line = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0' }, [el('b', { text: r[0] + ': ', style: 'color:var(--navy)' })]);
      r[1].forEach(function (id) {
        var n = nameOf(id);
        line.appendChild(el('a', { class: 'pill', href: '#/term/' + n.id, text: n.en, style: 'text-decoration:none' }));
      });
      netBox.appendChild(line);
    });
    if (net.col && net.col.length) {
      var cl = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0' }, [el('b', { text: 'متلازمات: ', style: 'color:var(--navy)' })]);
      net.col.slice(0, 12).forEach(function (c) { cl.appendChild(el('span', { class: 'pill', style: 'direction:ltr', text: c })); });
      netBox.appendChild(cl);
    }
    netBox.appendChild(el('p', { class: 'count', style: 'margin-top:10px' }, [
      (t.cam ? el('a', { href: t.cam, target: '_blank', rel: 'noopener noreferrer', text: 'Cambridge ↗' }) : null),
      document.createTextNode('  ·  '),
      el('a', { href: youglish(t.en), target: '_blank', rel: 'noopener noreferrer', text: 'YouGlish ↗' })
    ]));
    wrap.appendChild(netBox);
  }

  /* ---------- rules ---------- */
  function viewRules() {
    var groups = { tajweed: 'التجويد', grammar: 'النحو والإعراب', maxim: 'قواعد فقهية', arabic: 'اللغة العربية', fiqh: 'الفقه' };
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'القواعد' }), el('p', { text: (G.rules || []).length + ' قاعدة، مربوطة بدروس المسارات.' })])
    ]));
    Object.keys(groups).forEach(function (k) {
      var items = (G.rules || []).filter(function (r) { return r.type === k; });
      if (!items.length) return;
      main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [
        el('h3', { style: 'color:var(--navy);margin-bottom:10px', text: groups[k] + ' (' + items.length + ')' }),
        el('div', { class: 'grid terms' }, items.map(function (r) {
          return el('article', { class: 'term' }, [
            el('div', { class: 'term-top' }, [
              el('div', {}, [el('div', { class: 'w', style: 'font-size:1.15rem', text: r.en }), el('div', { class: 'ar', text: r.ar })]),
              el('span', { class: 'chip', text: 'مستوى ' + (r.level || 1) })
            ]),
            r.explanation_ar ? el('p', { class: 'note', text: r.explanation_ar }) : null
          ]);
        }))
      ]));
    });
  }

  /* ---------- classroom language ---------- */
  function viewClassroom() {
    var items = G.classroom || [];
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'sec-head' }, [el('h2', { text: 'لغة الفصل' }), el('p', { text: items.length + ' عبارة يستخدمها معلم الأعاجم داخل الحلقة.' })])
    ]));
    var list = el('div', { class: 'grid terms' });
    items.forEach(function (c) {
      list.appendChild(el('article', { class: 'term' }, [
        el('div', { class: 'w', style: 'font-size:1.1rem', text: c.en }),
        el('p', { class: 'ar', text: c.ar }),
        el('div', { class: 'pillrow' }, [
          el('a', { class: 'pill', href: youglish(c.en), target: '_blank', rel: 'noopener noreferrer', text: 'YouGlish' }),
          el('a', { class: 'pill', href: cambridge(c.en), target: '_blank', rel: 'noopener noreferrer', text: 'Cambridge' })
        ])
      ]));
    });
    main.appendChild(el('section', { class: 'block', style: 'padding-top:0' }, [list]));
  }

  /* ---------- about ---------- */
  function viewAbout() {
    var S = G.site || {};
    main.appendChild(el('section', { class: 'block' }, [
      el('div', { class: 'story' }, [
        el('h2', { text: 'عن القاموس' }),
        el('p', { text: (S.tagline_ar || '') }),
        el('p', { text: 'عدد المصطلحات: ' + G.terms.length + ' — المسارات: ' + G.topics.length + ' — الجمل المتدرجة: ' + G.terms.reduce(function (a, t) { return a + (t.sents || []).length; }, 0) }),
        el('h3', { style: 'margin-top:18px', text: 'الفضل والحقوق' }),
        el('p', { text: S.credit || '' }),
        el('p', {}, [el('a', { href: S.credit_url || '#', target: '_blank', rel: 'noopener noreferrer', text: 'قاموس د. رشا للمصطلحات الإسلامية ↗' })]),
        el('p', { class: 'note', text: S.takedown || '' })
      ])
    ]));
  }


  /* ---------- boot-time chrome (CSS, nav, credit) ---------- */
  (function injectChrome() {
    var css = '.alts li{display:flex;flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.alts li a[title]{font-size:11px;padding:2px 7px;border-radius:6px;background:rgba(20,50,79,.07);color:#7a6a55;text-decoration:none;border:0;white-space:nowrap;font-family:Nunito,sans-serif}' +
      '.alts li a[title]:hover{background:rgba(20,50,79,.16);color:#14324f}' +
      '.pill{cursor:pointer}.pill:hover{background:var(--paper-2)}';
    var st = document.createElement('style');
    st.setAttribute('data-ig', 'chrome');
    st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);

    var nav = document.getElementById('tabs');
    if (nav && !nav.querySelector('a[href="#/rules"]')) {
      [['#/rules', 'القواعد'], ['#/classroom', 'لغة الفصل'], ['#/about', 'عن القاموس']].forEach(function (pair) {
        nav.appendChild(el('a', { href: pair[0], text: pair[1] }));
      });
    }
    var foot = document.querySelector('footer.site .wrap');
    var S = G.site || {};
    if (foot && S.credit && !foot.querySelector('.credit')) {
      foot.appendChild(el('p', { class: 'credit', style: 'margin:8px 0 0' }, [
        document.createTextNode(S.credit + ' '),
        el('a', { href: S.credit_url || '#', target: '_blank', rel: 'noopener noreferrer', text: S.credit_url || '' })
      ]));
      if (S.takedown) foot.appendChild(el('p', { style: 'margin:4px 0 0;font-size:.8rem', text: S.takedown }));
    }
  })();

  /* ---------- header height + mobile nav toggle ---------- */
  function setTopH() {
    var top = document.querySelector('.top');
    if (top) document.documentElement.style.setProperty('--topH', Math.round(top.getBoundingClientRect().height) + 'px');
  }
  (function wireNav() {
    var btn = document.getElementById('navToggle');
    var topIn = document.querySelector('.top-in');
    setTopH();
    if (!btn || !topIn) return;
    btn.addEventListener('click', function () {
      var open = topIn.classList.toggle('navopen');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? '\u2715' : '\u2630';
      setTopH();
    });
  })();
  window.addEventListener('resize', setTopH);
  window.addEventListener('load', setTopH);

  /* ---------- boot ---------- */
  var fs = read(K.font, 1);
  function applyFont() { document.documentElement.style.setProperty('--fs', String(fs)); }
  applyFont();
  document.getElementById('fsPlus').addEventListener('click', function () { fs = Math.min(1.35, Math.round((fs + 0.05) * 100) / 100); write(K.font, fs); applyFont(); });
  document.getElementById('fsMinus').addEventListener('click', function () { fs = Math.max(0.85, Math.round((fs - 0.05) * 100) / 100); write(K.font, fs); applyFont(); });
  loadAudio().then(go);
})();
