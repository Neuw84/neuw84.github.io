/* acmanjon.es — motion (GSAP + ScrollTrigger) and the contour-map hero. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasGsap = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  var animate = hasGsap && !reduce;

  // Without animation, drop the hidden start states so everything is simply visible.
  if (!animate) root.classList.remove('js');

  document.getElementById('year').textContent = new Date().getFullYear();

  // Remember an explicit language choice so the home page does not redirect against it.
  var langLink = document.querySelector('.site-nav a.lang');
  if (langLink) langLink.addEventListener('click', function () {
    try { localStorage.setItem('lang', langLink.getAttribute('hreflang')); } catch (e) {}
  });

  /* ------------------------------------------------------------------ *
   * Contour map: a drifting noise field drawn as isolines (marching
   * squares). The terrain rises under the pointer.
   * ------------------------------------------------------------------ */
  var contours = (function () {
    var canvas = document.getElementById('contours');
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext('2d');
    var hero = canvas.parentElement;
    var CELL = 15, LEVELS = 13;
    var w = 0, h = 0, cols = 0, rows = 0, field = new Float32Array(0);
    var color = '#a9793f';
    var pointer = { x: -9999, y: -9999, amp: 0 };

    // Small seeded gradient noise (2D Perlin).
    var perm = new Uint8Array(512);
    (function () {
      var p = [], i, j, t, seed = 84;
      for (i = 0; i < 256; i++) p[i] = i;
      for (i = 255; i > 0; i--) {
        seed = (seed * 16807) % 2147483647;
        j = seed % (i + 1);
        t = p[i]; p[i] = p[j]; p[j] = t;
      }
      for (i = 0; i < 512; i++) perm[i] = p[i & 255];
    })();
    function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
    function grad(hash, x, y) {
      switch (hash & 7) {
        case 0: return x + y; case 1: return x - y;
        case 2: return -x + y; case 3: return -x - y;
        case 4: return x; case 5: return -x;
        case 6: return y; default: return -y;
      }
    }
    function noise(x, y) {
      var X = Math.floor(x), Y = Math.floor(y);
      x -= X; y -= Y; X &= 255; Y &= 255;
      var u = fade(x), v = fade(y);
      var a = perm[X] + Y, b = perm[X + 1] + Y;
      var n00 = grad(perm[a], x, y), n10 = grad(perm[b], x - 1, y);
      var n01 = grad(perm[a + 1], x, y - 1), n11 = grad(perm[b + 1], x - 1, y - 1);
      var nx0 = n00 + u * (n10 - n00), nx1 = n01 + u * (n11 - n01);
      return nx0 + v * (nx1 - nx0);
    }

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = hero.clientWidth; h = hero.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / CELL) + 1;
      rows = Math.ceil(h / CELL) + 1;
      field = new Float32Array(cols * rows);
      color = getComputedStyle(root).getPropertyValue('--contour').trim() || color;
    }

    function draw(t) {
      var x, y, i, k, s = 0.0052 * CELL;
      var px = pointer.x / CELL, py = pointer.y / CELL, amp = pointer.amp;
      for (y = 0; y < rows; y++) {
        for (x = 0; x < cols; x++) {
          var v = noise(x * s + t * 0.035, y * s - t * 0.012) +
                  0.45 * noise(x * s * 2.3 - t * 0.05, y * s * 2.3 + t * 0.03 + 40);
          if (amp > 0.001) {
            var dx = x - px, dy = y - py;
            v += amp * Math.exp(-(dx * dx + dy * dy) / 90);
          }
          field[y * cols + x] = v;
        }
      }

      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';

      // Two passes: regular contours, then heavier "index" contours every 4th level.
      for (var pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (y = 0; y < rows - 1; y++) {
          for (x = 0; x < cols - 1; x++) {
            i = y * cols + x;
            var a = field[i], b = field[i + 1], c = field[i + cols + 1], d = field[i + cols];
            var lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
            var k0 = Math.ceil((lo + 1.1) / 2.4 * LEVELS), k1 = Math.floor((hi + 1.1) / 2.4 * LEVELS);
            for (k = k0; k <= k1; k++) {
              if ((k % 4 === 0) !== (pass === 1)) continue;
              var L = k / LEVELS * 2.4 - 1.1;
              var idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
              if (idx === 0 || idx === 15) continue;
              var X0 = x * CELL, Y0 = y * CELL;
              var tx = X0 + CELL * (L - a) / (b - a), ty = Y0;                 // top edge
              var rx = X0 + CELL, ry = Y0 + CELL * (L - b) / (c - b);          // right edge
              var bx = X0 + CELL * (L - d) / (c - d), by = Y0 + CELL;          // bottom edge
              var lx = X0, ly = Y0 + CELL * (L - a) / (d - a);                 // left edge
              switch (idx) {
                case 1: case 14: ctx.moveTo(lx, ly); ctx.lineTo(bx, by); break;
                case 2: case 13: ctx.moveTo(bx, by); ctx.lineTo(rx, ry); break;
                case 3: case 12: ctx.moveTo(lx, ly); ctx.lineTo(rx, ry); break;
                case 4: case 11: ctx.moveTo(tx, ty); ctx.lineTo(rx, ry); break;
                case 6: case 9: ctx.moveTo(tx, ty); ctx.lineTo(bx, by); break;
                case 7: case 8: ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); break;
                case 5: ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); ctx.moveTo(bx, by); ctx.lineTo(rx, ry); break;
                case 10: ctx.moveTo(lx, ly); ctx.lineTo(bx, by); ctx.moveTo(tx, ty); ctx.lineTo(rx, ry); break;
              }
            }
          }
        }
        ctx.lineWidth = pass ? 1.5 : 0.8;
        ctx.globalAlpha = pass ? 0.75 : 0.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    resize();
    draw(0);
    return { canvas: canvas, hero: hero, resize: resize, draw: draw, pointer: pointer };
  })();

  if (contours) {
    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { contours.resize(); if (!animate) contours.draw(0); }, 120);
    });
    var scheme = window.matchMedia('(prefers-color-scheme: dark)');
    if (scheme.addEventListener) scheme.addEventListener('change', function () { contours.resize(); contours.draw(0); });
  }

  /* ------------------------------------------------------------------ *
   * GitHub repositories
   * ------------------------------------------------------------------ */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function loadRepos() {
    var box = document.getElementById('repos');
    return fetch('https://api.github.com/users/Neuw84/repos?per_page=100')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (repos) {
        repos.sort(function (a, b) { return (b.stargazers_count || 0) - (a.stargazers_count || 0); });
        repos.slice(0, 6).forEach(function (repo) {
          var card = el('a', 'repo');
          card.href = repo.html_url; card.target = '_blank'; card.rel = 'noopener';
          card.appendChild(el('h3', '', repo.name));
          card.appendChild(el('p', '', repo.description || ''));
          var meta = el('span', 'meta mono');
          meta.appendChild(el('span', '', '★ ' + repo.stargazers_count));
          if (repo.language) meta.appendChild(el('span', '', repo.language));
          card.appendChild(meta);
          box.appendChild(card);
        });
        return box.children;
      })
      .catch(function () {
        box.appendChild(el('p', 'repos-note', box.dataset.error || 'Unable to load repositories right now — they are all on github.com/Neuw84.'));
        return [];
      });
  }
  var reposReady = loadRepos();

  if (!animate) return;

  /* ------------------------------------------------------------------ *
   * Motion
   * ------------------------------------------------------------------ */
  var gsap = window.gsap, ScrollTrigger = window.ScrollTrigger;
  gsap.registerPlugin(ScrollTrigger);

  // Hero: name rises word by word, the rest follows.
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .to('.hero h1 .w > span', { y: 0, duration: 1.2, stagger: 0.09 }, 0.1)
    .fromTo('.hero [data-reveal]', { y: 18 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.08 }, 0.45)
    .fromTo('.print', { rotate: -5, scale: 0.94 }, { rotate: 2.2, scale: 1, duration: 1.4 }, 0.45)
    .from('#contours', { opacity: 0, duration: 2, ease: 'power1.out' }, 0);

  // Contours drift while the hero is on screen; a hill follows the pointer.
  if (contours) {
    var DRIFT = 0.4; // speed of the terrain drift; 1 was the original pace
    var clock = { t: 0 }, running = true, last = 0;
    ScrollTrigger.create({
      trigger: contours.hero, start: 'top bottom', end: 'bottom top',
      onToggle: function (self) { running = self.isActive; }
    });
    gsap.ticker.add(function (time) {
      if (!running || document.hidden || time - last < 1 / 32) return;
      clock.t += Math.min(time - last, 0.1) * DRIFT;
      last = time;
      contours.draw(clock.t);
    });
    var toX = gsap.quickTo(contours.pointer, 'x', { duration: 0.9, ease: 'power3.out' });
    var toY = gsap.quickTo(contours.pointer, 'y', { duration: 0.9, ease: 'power3.out' });
    contours.hero.addEventListener('pointermove', function (e) {
      var r = contours.canvas.getBoundingClientRect();
      if (contours.pointer.x < -999) { contours.pointer.x = e.clientX - r.left; contours.pointer.y = e.clientY - r.top; }
      toX(e.clientX - r.left); toY(e.clientY - r.top);
      gsap.to(contours.pointer, { amp: 0.55, duration: 0.6, overwrite: 'auto' });
    });
    contours.hero.addEventListener('pointerleave', function () {
      gsap.to(contours.pointer, { amp: 0, duration: 1.4, overwrite: 'auto' });
    });
    // The photo print leans slightly as the hero scrolls away.
    gsap.to('.print', {
      yPercent: -10, ease: 'none',
      scrollTrigger: { trigger: contours.hero, start: 'top top', end: 'bottom top', scrub: 0.6 }
    });
  }

  // Section content fades up in batches as it enters.
  function revealOnScroll(targets) {
    gsap.set(targets, { y: 26 });
    ScrollTrigger.batch(targets, {
      start: 'top 88%', once: true,
      onEnter: function (batch) {
        // After a jump (nav link, reload mid-page) everything above arrives in the same
        // batch: show that at once so only what is on screen takes part in the stagger.
        var passed = [], visible = [];
        batch.forEach(function (n) { (n.getBoundingClientRect().bottom < 0 ? passed : visible).push(n); });
        if (passed.length) gsap.set(passed, { opacity: 1, y: 0, overwrite: true });
        gsap.to(visible, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.09, overwrite: true });
      }
    });
  }
  revealOnScroll(gsap.utils.toArray('main [data-reveal]').filter(function (n) { return !n.closest('.hero'); }));

  // Pipeline: packets travel down the rail and light each stage as they pass.
  (function () {
    var flow = document.querySelector('.flow');
    if (!flow) return;
    var stages = gsap.utils.toArray('.flow li');
    var tl;
    function build() {
      if (tl) tl.kill();
      flow.querySelectorAll('.packet').forEach(function (p) { p.remove(); });
      var first = stages[0], lastStage = stages[stages.length - 1];
      var travel = lastStage.offsetTop - first.offsetTop;
      if (travel <= 0) return;
      var D = 4.2, PACKETS = 3;
      tl = gsap.timeline({
        repeat: -1,
        scrollTrigger: { trigger: flow, start: 'top bottom', end: 'bottom top', toggleActions: 'play pause resume pause' }
      });
      for (var p = 0; p < PACKETS; p++) {
        var packet = document.createElement('i');
        packet.className = 'packet';
        flow.appendChild(packet);
        var at = p * D / PACKETS;
        tl.fromTo(packet, { y: 0, opacity: 0 }, { y: travel, duration: D, ease: 'none' }, at)
          .to(packet, { opacity: 1, duration: 0.2 }, at)
          .to(packet, { opacity: 0, duration: 0.2 }, at + D - 0.2);
        stages.forEach(function (li) {
          var hit = at + D * (li.offsetTop - first.offsetTop) / travel;
          tl.fromTo(li.querySelector('.node'), { scale: 0 }, { scale: 1, duration: 0.18, ease: 'power2.out' }, hit)
            .to(li.querySelector('.node'), { scale: 0, duration: 0.7, ease: 'power2.in' }, hit + 0.18);
        });
      }
      // pad so the loop length is a whole number of packet intervals
      tl.to({}, { duration: 0.001 }, PACKETS * D / PACKETS + D - 0.001);
    }
    build();
    ScrollTrigger.addEventListener('refreshInit', build);
  })();

  // Experience: the route line draws itself as you scroll through it.
  if (document.querySelector('.route-rail i')) {
    gsap.fromTo('.route-rail i', { scaleY: 0 }, {
      scaleY: 1, ease: 'none',
      scrollTrigger: { trigger: '.route', start: 'top 75%', end: 'bottom 60%', scrub: 0.5 }
    });
  }

  // Repo cards arrive asynchronously.
  reposReady.then(function (cards) {
    cards = Array.prototype.slice.call(cards);
    if (!cards.length) return;
    gsap.set(cards, { opacity: 0 });
    revealOnScroll(cards);
    ScrollTrigger.refresh();
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
})();
