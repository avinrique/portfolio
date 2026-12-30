/* ==========================================================================
   toolkit.js: the orbit beside the toolkit list.

   Every skill in portfolio.json circles slowly. How close it sits to the middle
   comes from the data: the more projects use it, the tighter its ring. Point at
   a tool (here or in the list) and the orbit eases to a stop, lines join it to
   the tools it was used with, and the projects are named.

   A project counts for a skill if its `tech` mentions it (see ALSO) or if its
   `uses` list names it.
   ========================================================================== */
window.Toolkit = (function () {
    'use strict';

    // skill -> words in a project's `tech` that also mean it
    var ALSO = {
        'javascript': ['mern stack', 'node.js', 'electron'], 'react': ['mern stack'], 'node.js': ['mern stack'], 'express': ['mern stack'], 'mongodb': ['mern stack'],
        'shell': ['bash', 'shell scripts'], 'linux': ['debian'], 'html/css': ['web ui'], 'llms (gemini, gpt)': ['llms', 'openai', 'ollama', 'genai']
    };
    var SHORT = { 'azure': 'Az', 'deep learning': 'DL', 'tts/stt': 'TTS', 'penetration testing': 'PT', 'network security': 'NS', 'cis benchmarks': 'CIS', 'attiny85': 'AT', 'iot': 'IoT', 'robotics': 'Ro', 'automation': 'Au' };
    var TILT = 0.60, LEAN = -9 * Math.PI / 180;

    function low(s) { return String(s).trim().toLowerCase(); }
    function esc(s) { var d = document.createElement('i'); d.textContent = s; return d.innerHTML; }

    function usage(skill, projects) {
        var k = low(skill), words = [k].concat(ALSO[k] || []);
        return Object.keys(projects).filter(function (id) {
            var p = projects[id], tech = String(p.tech || '').split(',').map(low);
            return (p.uses || []).map(low).indexOf(k) >= 0 || tech.some(function (t) { return words.indexOf(t) >= 0; });
        });
    }

    function start(box, list, projects) {
        var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var chips = Array.prototype.slice.call(list.querySelectorAll('[data-tool]'));
        if (!box || !chips.length) return;

        box.innerHTML = '<div class="orbit-stage"><svg aria-hidden="true"><path></path></svg><div class="orbit-sun" aria-hidden="true"></div></div><p class="orbit-say" aria-live="polite"></p>';
        var stage = box.firstChild, svg = stage.querySelector('svg'), wires = svg.firstChild, say = box.lastChild;

        var tools = chips.map(function (chip) {
            var name = chip.dataset.tool, icon = chip.querySelector('i'), node = document.createElement('div');
            node.className = 'orb' + (icon ? '' : ' orb-text');
            node.innerHTML = '<span class="orb-disc">' + (icon ? icon.outerHTML : esc(SHORT[low(name)] || name.slice(0, 2))) + '</span><span class="orb-name">' + esc(name) + '</span>';
            stage.appendChild(node);
            return { name: name, chip: chip, node: node, used: usage(name, projects) };
        });

        // rings, from the middle out: used in 3 or more projects, 2, 1, and also in the bag
        var rings = [[], [], [], []];
        tools.forEach(function (t) { rings[t.used.length >= 3 ? 0 : t.used.length === 2 ? 1 : t.used.length === 1 ? 2 : 3].push(t); });
        rings = rings.filter(function (r) { return r.length; });
        rings.forEach(function (r, i) {
            var line = document.createElement('div');
            line.className = 'orbit-ring';
            stage.insertBefore(line, svg);
            r.line = line;
            r.speed = 2 * Math.PI / (70 + i * 38); // inner rings go round faster, as they should
            r.forEach(function (t, j) { t.ring = i; t.at = j / r.length * 2 * Math.PI + i * 1.9; });
        });

        var W = 0, H = 0, pace = 1, born = calm ? 1 : 0, picked = null, pinned = false, seen = false, raf = 0, last = 0;
        function size() {
            W = stage.clientWidth; H = stage.clientHeight;
            svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            var most = Math.min(W / 2 - 26, (H / 2 - 28) / TILT / 1.04), least = most * 0.30;
            rings.forEach(function (r, i) {
                r.r = rings.length < 2 ? most : least + (most - least) * i / (rings.length - 1);
                r.line.style.width = r.r * 2 + 'px'; r.line.style.height = r.r * 2 * TILT + 'px';
            });
        }

        function rest() {
            say.innerHTML = '<b>' + Object.keys(projects).length + ' projects</b> The closer to the middle, the more of them use it.';
        }
        function pick(t, pin) {
            if (pinned && !pin) return;
            if (picked === t && !pin) return;
            pinned = !!pin && !(pinned && picked === t);
            picked = pin && !pinned ? null : t;
            box.classList.toggle('has-pick', !!picked);
            tools.forEach(function (o) {
                var near = !!picked && o !== picked && o.used.some(function (p) { return picked.used.indexOf(p) >= 0; });
                o.near = near;
                o.node.classList.toggle('is-on', o === picked); o.node.classList.toggle('is-near', near);
                o.chip.classList.toggle('is-on', o === picked); o.chip.classList.toggle('is-near', near);
                o.chip.setAttribute('aria-pressed', o === picked && pinned ? 'true' : 'false');
            });
            if (!picked) { rest(); return; }
            say.innerHTML = '<b>' + esc(picked.name) + '</b> ' + (picked.used.length ? 'Used in ' + picked.used.map(function (p) { return '<button type="button" data-open="' + p + '">' + esc(projects[p].name) + '</button>'; }).join(', ') : 'I know it, though none of the projects above use it.');
        }
        rest();

        tools.forEach(function (t) {
            [t.node, t.chip].forEach(function (n) {
                n.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') pick(t); });
                n.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !pinned) pick(null); });
                n.addEventListener('click', function (e) {
                    e.stopPropagation();
                    pick(t, true);
                    if (n === t.chip && picked && (box.getBoundingClientRect().bottom < 80 || box.getBoundingClientRect().top > window.innerHeight - 120)) box.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
                });
            });
            t.chip.addEventListener('focus', function () { if (t.chip.matches(':focus-visible')) pick(t); });
            t.chip.addEventListener('blur', function () { if (!pinned) pick(null); });
        });
        say.addEventListener('click', function (e) { var b = e.target.closest('[data-open]'); if (b && window.openProject) window.openProject(b.dataset.open); });
        document.addEventListener('click', function (e) { if (pinned && !box.contains(e.target)) { pinned = false; pick(null); } });

        function draw(now) {
            raf = seen ? requestAnimationFrame(draw) : 0;
            var dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now;
            if (!calm) { born = Math.min(1, born + dt / 2.2); pace += ((picked ? 0 : 1) - pace) * (1 - Math.exp(-dt * 4)); } else pace = 0;
            var cl = Math.cos(LEAN), sl = Math.sin(LEAN);
            rings.forEach(function (r, i) {
                var k = Math.max(0, Math.min(1, born * 1.5 - i * 0.14)), grow = 1 - Math.pow(1 - k, 4);
                r.line.style.transform = 'translate(-50%,-50%) rotate(' + LEAN + 'rad) scale(' + grow.toFixed(4) + ')';
                r.line.style.opacity = grow;
                r.forEach(function (t) {
                    t.at += r.speed * dt * pace;
                    var a = t.at - (1 - grow) * 2.2, x = Math.cos(a) * r.r * grow, y = Math.sin(a) * r.r * TILT * grow, z = Math.sin(a);
                    t.x = W / 2 + x * cl - y * sl; t.y = H / 2 + x * sl + y * cl;
                    t.grow = (t.grow || 1) + ((t === picked ? 1.28 : 1) - (t.grow || 1)) * (calm ? 1 : 1 - Math.exp(-dt * 10));
                    t.node.style.transform = 'translate(' + t.x.toFixed(2) + 'px,' + t.y.toFixed(2) + 'px) scale(' + ((0.86 + 0.14 * z) * t.grow * (0.4 + 0.6 * grow)).toFixed(4) + ')';
                    t.node.style.zIndex = t === picked ? 60 : Math.round(20 + z * 15);
                    t.node.style.setProperty('--far', (0.66 + 0.34 * (z * 0.5 + 0.5)) * grow);
                });
            });
            wires.setAttribute('d', picked ? tools.filter(function (t) { return t.near; }).map(function (t) {
                // bow each line gently towards the middle
                var mx = (picked.x + t.x) / 2 * 0.75 + W / 2 * 0.25, my = (picked.y + t.y) / 2 * 0.75 + H / 2 * 0.25;
                return 'M' + picked.x.toFixed(1) + ' ' + picked.y.toFixed(1) + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + t.x.toFixed(1) + ' ' + t.y.toFixed(1);
            }).join('') : wires.getAttribute('d') || '');
        }

        size();
        if ('ResizeObserver' in window) new ResizeObserver(size).observe(stage); else window.addEventListener('resize', size);
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (en) {
                seen = en[0].isIntersecting;
                if (seen && !raf) { last = 0; raf = requestAnimationFrame(draw); }
            }, { threshold: 0.15 }).observe(stage);
        } else { seen = true; raf = requestAnimationFrame(draw); }
    }

    return { start: start, usage: usage };
})();
