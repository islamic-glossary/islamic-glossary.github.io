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
    var seg = (kind === 'w' ? AUDIO.w : AUDIO.e)[slugify(t.en)];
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
  function audioRow(t, extra) {
    var row = el('div', { class: 'audiorow' });
    if (AUDIO.enabled && clipFor('w', t)) {
      row.appendChild(el('button', { class: 'btn small', type: 'button', 'aria-label': 'اسمع الكلمة', onclick: function () { play('w', t, 1); }, text: '▶ اسمع' }));
      row.appendChild(el('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'اسمع الكلمة ببطء', onclick: function () { play('w', t, 0.7); }, text: '▶ بطيء' }));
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
  function makeQuestion(term, pool, kind) {
    var others = shuffle(pool.filter(function (x) { return x !== term; })).slice(0, 3);
    if (others.length < 3) return null;
    if (kind === 'meaning') {
      if (!String(term.en || '').trim() || others.some(function (x) { return !String(x.en || '').trim(); })) return null;
      return {
        kind: kind,
        q_en: 'What is the English term for «' + term.ar + '»?',
        q_ar: 'إيه المصطلح الإنجليزي المقابل لكلمة «' + term.ar + '»؟',
        options: shuffle([term].concat(others).map(function (x) {
          return { text: x.en, ar: x.ar, correct: x === term };
        })),
        explain: '«' + term.ar + '» = ' + term.en + ' — ' + term.ipa + ' — الضغط: ' + term.syll + '.'
      };
    }
    if (kind === 'reverse') {
      if (!String(term.ar || '').trim() || others.some(function (x) { return !String(x.ar || '').trim(); })) return null;
      return {
        kind: kind,
        q_en: 'Which Arabic term matches «' + term.en + '»?',
        q_ar: 'أي مصطلح عربي يقابل «' + term.en + '»؟',
        options: shuffle([term].concat(others).map(function (x) {
          return { text: x.ar, ar: '', correct: x === term };
        })),
        explain: term.en + ' = ' + term.ar + '. ' + term.note
      };
    }
    if (kind === 'stress') {
      var parts = syllableParts(term.syll);
      var stressed = parts.filter(function (p) { return p.stressed; })[0];
      var opts = parts.map(function (p) { return { text: p.text.toLowerCase(), ar: '', correct: stressed ? p.text === stressed.text : false }; });
      if (opts.length < 2) return null;
      return {
        kind: kind,
        q_en: 'Where is the stress in «' + term.en + '»?',
        q_ar: 'فين مكان الضغط في «' + term.en + '»؟',
        options: shuffle(opts),
        explain: 'الضغط على «' + (stressed ? stressed.text : term.syll) + '»: ' + term.syll + ' — ' + term.note
      };
    }
    if (kind === 'ipa') {
      if (!String(term.ipa || '').trim()) return null;
      var ipaPool = [term].concat(others).filter(function (x) { return String(x.ipa || '').trim(); });
      if (ipaPool.length < 3) return null;
      return {
        kind: kind,
        q_en: 'Which IPA transcription is correct for «' + term.en + '»?',
        q_ar: 'أي كتابة صوتية (IPA) صحيحة لكلمة «' + term.en + '»؟',
        options: shuffle(ipaPool.map(function (x) { return { text: x.ipa, ar: '', correct: x === term }; })),
        explain: term.en + ' = ' + term.ipa + ' — ' + term.note
      };
    }
    var alt = altsOf(term)[0];
    if (!alt) return null;
    return {
      kind: 'alt',
      q_en: 'Which of these is a correct alternative translation of «' + term.ar + '»?',
      q_ar: 'أي بديل من دول ترجمة صحيحة لـ«' + term.ar + '»؟',
      options: shuffle([{ text: alt, ar: '', correct: true }].concat(others.map(function (x) {
        return { text: altsOf(x)[0] || x.en, ar: '', correct: false };
      }))),
      explain: '«' + term.ar + '» = ' + term.en + '، ومن بدائلها: ' + altsOf(term).join(' / ') + '.'
    };
  }
  var KINDS = ['meaning', 'reverse', 'stress', 'ipa', 'alt'];
  function buildQuestions(pool, n) {
    var out = [], guard = 0;
    var order = shuffle(pool);
    while (out.length < n && guard < n * 12) {
      guard++;
      var term = order[out.length % order.length];
      var q = makeQuestion(term, pool, KINDS[Math.floor(Math.random() * KINDS.length)]);
      if (q) out.push(q);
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
    var terms = termsOf(slug), deck = [];
    terms.forEach(function (t, i) {
      deck.push({ type: 'teach', term: t });
      if ((i + 1) % 4 === 0) {
        var q = makeQuestion(t, terms, KINDS[i % KINDS.length]);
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
    aqeedah: { q_en: 'Explain the difference between monotheism and polytheism, with one example of each.', q_ar: 'اشرح الفرق بين التوحيد والشرك، ومع كل واحد مثال.', model: 'التوحيد هو إفراد الله بالعبادة والربوبية والأسماء والصفات، مثال: الدعاء والذبح لله وحده. الشرك هو صرف شيء من ذلك لغير الله، مثال: دعاء الأموات وطلب الحاجات منهم. القرآن سمّى التوحيد دين الأنبياء كلهم، وسمّى الشرك ظلمًا عظيمًا.' },
    fiqh: { q_en: 'Put the five rulings (obligatory, recommended, permissible, disliked, forbidden) in order with one example each.', q_ar: 'رتّب الأحكام الخمسة (فرض، مستحب، مباح، مكروه، حرام) ومع كل واحد مثال.', model: 'الفرض: الصلوات الخمس. المستحب: صيام الاثنين والخميس. المباح: اختيار نوع الطعام. المكروه: الكلام أثناء الوضوء بلا حاجة. الحرام: أكل مال الناس بالباطل. الحكم الشرعي هو خطاب الله المتعلق بأفعال المكلفين.' },
    seerah: { q_en: 'Describe the migration (hijrah) and why it marks the start of the Islamic calendar.', q_ar: 'احكِ الهجرة، وليه بقت بداية التاريخ الإسلامي.', model: 'الهجرة انتقال النبي ﷺ وأصحابه من مكة إلى المدينة بعد الاضطهاد والمقاطعة، بعد بيعتي العقبة. اختار عمر بن الخطاب الهجرة بداية للتقويم لأنها فرّقت بين مرحلتي الدعوة: الدعوة الفردية في مكة وبناء المجتمع في المدينة.' },
    quran: { q_en: 'What do tafsir, tilawah and hifz add to each other?', q_ar: 'إيه العلاقة بين التفسير والتلاوة والحفظ؟', model: 'التلاوة تضبط النطق والتجويد، والحفظ يثبّت النص في الصدر، والتفسير يفهم المعنى والمراد. الطالب اللي بيجمع الثلاثة يقرأ صح ويفهم صح ويثبت، وده اللي بيخليه يعلّم غيره بعد كده.' },
    hadith: { q_en: 'How do scholars judge a hadith to be authentic?', q_ar: 'إزاي العلماء يحكموا على الحديث إنه صحيح؟', model: 'بيبحثوا في السند: اتصال السلسلة، وعدالة الرواة وضبطهم، وخلوّه من الشذوذ والعلة. وبعدها يفحصوا المتن: عدم مخالفته للقرآن والحديث الأصح. لو السند والمتن سليمين يبقى صحيح، ولو خفّ الضبط يبقى حسن، ولو اختل شرط يبقى ضعيف.' },
    akhlaq: { q_en: 'Why is patience described as light, and how does it show in daily life?', q_ar: 'ليه الصبر «نور»، وإزاي يبان في الحياة اليومية؟', model: 'الصبر حبس النفس على الطاعة وعن المعصية وعند البلاء. يبان في الاستمرار على المذاكرة، وكتمان الغضب، وعدم الشكوى للناس. وهو نور لأنه يهدي صاحبه للقرار الصح وقت الضيق.' },
    muamalat: { q_en: 'Explain why riba is forbidden while trade is lawful.', q_ar: 'اشرح ليه الربا حرام والتجارة حلال.', model: 'التجارة فيها تبادل نفع ومخاطرة مشتركة وعمل، فربحها مقابل جهد. الربا زيادة مضمونة على رأس المال بلا عمل ولا مخاطرة، فبيفقر المدين ويجمّد المال عن الاستثمار. القرآن فرّق بينهما: «وأحل الله البيع وحرم الربا».' },
    dawah: { q_en: 'How do dialogue and tolerance work together in daʿwah?', q_ar: 'إزاي الحوار والتسامح يشتغلوا مع بعض في الدعوة؟', model: 'الحوار معناه إنك تسمع وتشرح بالحجة، والتسامح معناه إنك تحترم الإنسان وتكره الفكرة الضالة، مش تسيب دينك. النتيجة إن الناس تسمع، والقلوب تتفتح، والدعوة توصل بالكلمة الطيبة من غير إجبار.' }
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
        el('h4', {}, [el('span', { class: 'qn', text: (qi + 1) + '.' }), el('span', { dir: 'ltr', text: q.q_en })]),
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
    }
    wrap.appendChild(pron);

    /* graded sentences */
    var sentBox = el('div', { class: 'story', style: 'margin-bottom:14px' });
    var listBox = el('div', { style: 'display:grid;gap:8px;margin-top:10px' });
    var chips = el('div', { class: 'pillrow' });
    function drawSents() {
      listBox.innerHTML = '';
      var groups = {};
      (t.sents || []).forEach(function (s) { if (sentFilter && s.l !== sentFilter) return; (groups[s.l] = groups[s.l] || []).push(s); });
      var keys = Object.keys(groups);
      if (!keys.length) listBox.appendChild(el('p', { class: 'count', text: 'مفيش جمل في المستوى ده.' }));
      keys.sort(function (a, b) { return LEVELS.indexOf(a) - LEVELS.indexOf(b); }).forEach(function (lv) {
        listBox.appendChild(el('h4', { style: 'margin:8px 0 2px;color:var(--teal);font-family:Nunito,sans-serif', text: lv }));
        groups[lv].forEach(function (s) {
          listBox.appendChild(el('p', { class: 'ex', style: 'margin:0', dir: 'ltr', text: fixText(s.x) }));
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
