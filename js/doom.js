/* ==========================================================================
   doom.js: the `destroy` easter egg.

   Runs the show: fetches the film renderer (js/doom-film.js) and its satellite
   imagery on demand, plays the film full-screen with a tracking HUD and optional
   synthesised sound, switches the "CRT" off, then reboots and puts everything
   back. Esc aborts at any point, M toggles sound (off until asked for).

   Without WebGL2, or with reduced motion, it falls back to a text version.
   ========================================================================== */
(function () {
    'use strict';

    var run = null;      // the sequence in progress, if any
    var loading = null;  // promise for js/doom-film.js

    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

    function div(id, html) {
        var d = document.createElement('div');
        d.id = id;
        if (html) d.innerHTML = html;
        document.body.appendChild(d);
        run.nodes.push(d);
        return d;
    }

    function at(sec, fn) {
        var r = run;
        r.timers.push(setTimeout(function () { if (run === r && !r.done) fn(); }, sec * 1000));
    }

    function loadFilm() {
        if (window.DoomFilm) return Promise.resolve();
        if (!loading) {
            loading = new Promise(function (ok, no) {
                var s = document.createElement('script');
                s.src = 'js/doom-film.js';
                s.onload = ok;
                s.onerror = function () { loading = null; s.remove(); no(new Error('doom-film.js did not load')); };
                document.head.appendChild(s);
            });
        }
        return loading;
    }

    /* ---------- sound: all synthesised, nothing to download ---------- */

    function makeSound() {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        var ctx = new AC(), out = ctx.createGain(), comp = ctx.createDynamicsCompressor();
        out.gain.value = 0;
        comp.threshold.value = -16; comp.ratio.value = 6; comp.release.value = 0.35;
        out.connect(comp); comp.connect(ctx.destination);

        var len = ctx.sampleRate * 4, buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (var c = 0; c < 2; c++) {
            var d = buf.getChannelData(c), b = 0;
            for (var i = 0; i < len; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.2; } // brown noise
        }
        function noise(freq) {
            var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
            s.buffer = buf; s.loop = true; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = 0;
            s.connect(f); f.connect(g); g.connect(out); s.start(0, Math.random() * 3);
            return { f: f, g: g };
        }
        var wind = noise(300), rumble = noise(90);
        var drone = ctx.createGain(), low = ctx.createBiquadFilter();
        drone.gain.value = 0; low.type = 'lowpass'; low.frequency.value = 180; low.connect(drone); drone.connect(out);
        [36.7, 36.95, 55.1, 73.6].forEach(function (hz, i) {
            var o = ctx.createOscillator(), g = ctx.createGain();
            o.type = i < 2 ? 'sawtooth' : 'sine'; o.frequency.value = hz; g.gain.value = i < 2 ? 0.16 : 0.10;
            o.connect(g); g.connect(low); o.start();
        });

        function boom(size) {
            var t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
            o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.6);
            g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.95 * size, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 * size);
            o.connect(g); g.connect(out); o.start(t); o.stop(t + 5);
            var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), n = ctx.createGain();
            s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(70, t + 3.2);
            n.gain.setValueAtTime(1.3 * size, t); n.gain.exponentialRampToValueAtTime(0.0001, t + 3.9);
            s.connect(f); f.connect(n); n.connect(out); s.start(t, Math.random() * 0.05); s.stop(t + 4);
        }

        var prev = 0;
        function ease(p, v, k) { p.setTargetAtTime(v, ctx.currentTime, k || 0.08); }
        return {
            on: false,
            toggle: function () { this.on = !this.on; if (ctx.state === 'suspended') ctx.resume(); ease(out.gain, this.on ? 0.8 : 0, 0.05); return this.on; },
            // follow the film clock; fire one-shots as their moments go by
            follow: function (t, F) {
                var tau = t - F.IMPACT, brk = tau - F.BREAK;
                var near = tau < 0 ? clamp(1 + tau / F.IMPACT, 0, 1) : 0, hush = tau > -0.16 && tau < 0;
                ease(drone.gain, hush ? 0 : tau < 0 ? 0.10 + 0.5 * near * near : 0.35, hush ? 0.02 : 0.2);
                ease(low.frequency, 120 + 900 * near * near * near);
                ease(wind.g.gain, hush ? 0 : tau < 0 ? 0.9 * Math.pow(near, 5) : 0.16 * Math.exp(-tau * 0.3), hush ? 0.02 : 0.1);
                ease(wind.f.frequency, 200 + 2600 * Math.pow(near, 4));
                ease(rumble.g.gain, tau < 0 ? 0 : 0.55 * Math.exp(-tau * 0.25) + (brk > 0 ? 0.7 : 0), 0.15);
                if (prev < F.IMPACT && t >= F.IMPACT) boom(1);
                if (prev < F.IMPACT + F.BREAK && t >= F.IMPACT + F.BREAK) boom(0.6);
                if (prev < F.IMPACT + F.FLASH && t >= F.IMPACT + F.FLASH) boom(0.9);
                prev = t;
            },
            stop: function () { ease(out.gain, 0, 0.12); setTimeout(function () { ctx.close(); }, 700); }
        };
    }

    /* ---------- the sequence ---------- */

    // a phone has no M or Esc key, so its buttons just say what they do
    var touch = window.matchMedia('(hover: none)').matches;
    function keyed(k, text) { return touch ? text : k + ': ' + text; }

    function start() {
        var E = window.earth3D;
        run = { E: E, nodes: [], timers: [], done: false };
        var me = run;
        document.documentElement.classList.add('doom-lock');

        var veil = div('doom-veil');
        var canvas = document.createElement('canvas');
        canvas.id = 'doom-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.appendChild(canvas);
        run.nodes.push(canvas);
        var hud = div('doom-hud',
            '<div class="doom-log" role="status"></div>' +
            '<div class="doom-reticle"><span></span></div>' +
            '<div class="doom-abort"><button type="button" class="doom-mute">' + keyed('m', 'sound on') + '</button><button type="button" class="doom-esc">' + keyed('esc', 'abort') + '</button></div>');
        var crt = div('doom-crt', '<i class="crt-top"></i><i class="crt-bottom"></i><i class="crt-line"></i>');
        var boot = div('doom-boot', '<pre></pre>');
        var log = hud.querySelector('.doom-log'), mute = hud.querySelector('.doom-mute');
        var reticle = hud.querySelector('.doom-reticle'), label = reticle.querySelector('span');

        function say(text, cls) {
            var line = document.createElement('div');
            if (cls) line.className = cls;
            line.textContent = text;
            log.appendChild(line);
            while (log.children.length > 3) log.removeChild(log.firstChild);
            return line;
        }

        function toggleSound() {
            if (!me.film || me.stopped) return;
            me.sound = me.sound || makeSound();
            if (me.sound) mute.textContent = keyed('m', me.sound.toggle() ? 'sound off' : 'sound on');
        }
        run.keys = function (e) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
            if (e.key === 'm' || e.key === 'M') { e.preventDefault(); e.stopPropagation(); toggleSound(); }
        };
        mute.addEventListener('click', toggleSound);
        hud.querySelector('.doom-esc').addEventListener('click', function () { finish(false); });
        document.addEventListener('keydown', run.keys, true);
        requestAnimationFrame(function () { veil.classList.add('on'); hud.classList.add('on'); });

        function textVersion() {
            canvas.remove(); mute.remove(); log.innerHTML = '';
            say('PLANETARY DEFENCE NETWORK', 'doom-head');
            at(0.7, function () { say('object 2026-AV inbound. impact certain.'); });
            at(2.0, function () { say('impact.', 'doom-red'); });
            at(3.0, function () { crt.classList.add('off'); });
            at(4.0, function () { reboot(boot); });
        }

        if (typeof THREE === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { mute.remove(); at(0.4, textVersion); return; }
        if (E) E.paused = true; // hand the GPU over

        at(0.4, function () { say('PLANETARY DEFENCE NETWORK', 'doom-head'); });
        var small = Math.min(window.innerWidth, window.innerHeight) < 600 || (navigator.deviceMemory && navigator.deviceMemory <= 4);
        var bar = null;
        at(0.7, function () { bar = say('acquiring satellite imagery'); });

        loadFilm().then(function () {
            return window.DoomFilm.create(canvas, {
                small: small,
                cancelled: function () { return me.done; },
                onProgress: function (k) { if (bar) bar.textContent = 'acquiring satellite imagery  ' + Math.round(k * 100) + '%'; }
            });
        }).then(function (film) {
            if (!film) return;
            if (me.done) { film.dispose(); return; }
            me.film = film;
            play(film);
        }).catch(function (err) {
            if (me.done) return;
            console.warn('destroy: falling back to text,', err.message);
            textVersion();
        });

        function play(film) {
            // Pick a resolution this GPU can hold: time the heaviest stretch, then scale to fit.
            var vw = window.innerWidth, vh = window.innerHeight;
            var best = Math.min(window.devicePixelRatio || 1, 1920 / vw, small ? 1 : 2), scale = Math.min(best, 1);
            film.size(vw, vh, scale);
            var ms = film.cost();
            scale = clamp(scale * Math.sqrt(14 / Math.max(ms, 1)), Math.min(0.42, best), best);
            film.size(vw, vh, scale);
            me.resize = function () { vw = window.innerWidth; vh = window.innerHeight; film.size(vw, vh, scale); };
            window.addEventListener('resize', me.resize);

            log.innerHTML = '';
            canvas.classList.add('on');

            var cues = [
                [0.6, function () { say('object 2026-AV · class: rude · 700 km across'); }],
                [2.4, function () { say('intercept options: none'); }],
                [3.6, function () { say('probability of impact: 100%', 'doom-red'); }],
                [film.IMPACT, function () { log.innerHTML = ''; hud.classList.add('hit'); }],
                [film.IMPACT + 1.5, function () { hud.classList.remove('hit'); say('contact, Arabian Sea', 'doom-red'); }],
                [film.IMPACT + 3.0, function () { say('atmosphere: on fire'); }],
                [film.IMPACT + film.BREAK, function () { say('crust integrity: 41%', 'doom-red'); }],
                [film.IMPACT + film.BREAK + 2.2, function () { say('crust integrity: 3%', 'doom-red'); }],
                [film.IMPACT + film.FLASH + 0.28, function () { crt.classList.add('off'); }],
                [film.DURATION + 0.6, function () { me.stopped = true; canvas.style.visibility = 'hidden'; if (me.sound) { me.sound.stop(); me.sound = null; } reboot(boot); }]
            ];

            var t = 0, last = performance.now(), slow = 0, cuts = 0;
            (function frame(now) {
                if (me.done || me.stopped) return;
                me.raf = requestAnimationFrame(frame);
                var dt = Math.max(0, (now - last) / 1000);
                last = now;
                t += Math.min(dt, 0.1); // a hidden tab pauses the end of the world
                while (cues.length && t >= cues[0][0]) cues.shift()[1]();
                if (me.stopped) return;
                film.render(Math.min(t, film.DURATION));
                if (me.sound) me.sound.follow(t, film);

                // still too slow? give up some resolution, at most three times
                slow = slow * 0.92 + dt * 1000 * 0.08;
                if (t > 1.2 && slow > 34 && cuts < 3) { cuts++; slow = 18; scale = Math.max(0.36, scale * 0.78); film.size(vw, vh, scale); }

                var on = t > 2.0 && t < film.IMPACT - 0.55, p = on ? film.track(t) : null;
                on = on && p.front && !p.behind;
                reticle.classList.toggle('on', !!on);
                if (on) {
                    var left = film.IMPACT - t;
                    var box = Math.max(26, p.size * vh + 12), side = vw > 640 ? box + 12 : -box; // label: beside the box, or under it on a phone
                    reticle.style.setProperty('--r', box.toFixed(1) + 'px');
                    reticle.style.transform = 'translate(' + (p.x * vw).toFixed(1) + 'px,' + (p.y * vh).toFixed(1) + 'px)';
                    label.style.transform = vw > 640 ? '' : 'translateX(' + Math.max(0, 12 + box - p.x * vw).toFixed(1) + 'px)';
                    label.textContent = '2026-AV  ' + Math.round(p.range * 6371).toLocaleString('en') + ' km  T-' + left.toFixed(1) + 's';
                    reticle.classList.toggle('lock', left < 1.9);
                    reticle.classList.toggle('flip', p.x * vw + side + 200 > vw); // would run off the edge
                }
            })(last);
        }
    }

    /* ---------- reboot + restore ---------- */

    function reboot(boot) {
        var pre = boot.querySelector('pre');
        boot.classList.add('on');
        var lines = [
            ['AvinOS 26.12, recovering from planetary failure', 'h'],
            ['[ ok ] restoring earth from backup (last snapshot: 4.5 billion years ago)'],
            ['[ ok ] re-orbiting the moon'],
            ['[ ok ] relaunching 3 satellites'],
            ['[ ok ] reloading portfolio.json'],
            ['[warn] asteroid 2026-AV not found. probably for the best.', 'w'],
            [''],
            ['welcome back.', 'h']
        ];
        lines.forEach(function (l, i) {
            at(0.25 + i * 0.33, function () {
                var span = document.createElement('span');
                if (l[1]) span.className = l[1];
                span.textContent = l[0] + '\n';
                pre.appendChild(span);
            });
        });
        at(0.25 + lines.length * 0.33 + 0.6, function () { finish(true); });
    }

    function finish(completed) {
        if (!run || run.done) return;
        var r = run;
        r.done = true;
        r.timers.forEach(clearTimeout);
        cancelAnimationFrame(r.raf);
        document.removeEventListener('keydown', r.keys, true);
        if (r.resize) window.removeEventListener('resize', r.resize);
        if (r.sound) r.sound.stop();

        document.documentElement.classList.remove('doom-lock');
        r.nodes.forEach(function (n) { n.classList.add('fade'); });
        setTimeout(function () {
            if (r.film) r.film.dispose();
            r.nodes.forEach(function (n) { n.remove(); });
        }, 900);

        // hand the GPU back to the hero globe, if it is on screen
        var stage = document.getElementById('earth-container');
        if (r.E && stage) { var b = stage.getBoundingClientRect(); r.E.paused = b.bottom < 0 || b.top > window.innerHeight; }
        run = null;

        if (typeof window.showNotification === 'function') {
            window.showNotification(completed ? 'Earth restored' : 'Aborted',
                completed ? 'From a backup. Please don\'t do that again.' : 'Asteroid called off. Earth is fine.', 5000);
        }
    }

    window.runDestroySequence = function () {
        if (run) return false;
        if (window.terminal) window.terminal.hideTerminal();
        start();
        return true;
    };
})();
