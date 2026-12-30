/* ==========================================================================
   site.js: renders the page from portfolio.json and handles the motion.
   The terminal itself lives in app.js (AvinTerm).
   ========================================================================== */
(function () {
    'use strict';

    var data = window.portfolioData || {};
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var TZ = 'Asia/Kathmandu';

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function el(tag, cls, html) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (html != null) n.innerHTML = html;
        return n;
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* Monochrome logos for the toolkit. Simple Icons (CDN, used as a CSS mask so
       the logo takes the text colour) or Font Awesome brands. Anything without a
       real logo stays plain text. */
    var SI = 'https://cdn.jsdelivr.net/npm/simple-icons@16/icons/';
    var LOGOS = {
        'java': 'si:openjdk', 'javascript': 'si:javascript', 'python': 'si:python', 'shell': 'si:gnubash',
        'react': 'si:react', 'tailwindcss': 'si:tailwindcss', 'html/css': 'si:html5', 'electron': 'si:electron',
        'node.js': 'si:nodedotjs', 'express': 'si:express', 'mongodb': 'si:mongodb', 'postgresql': 'si:postgresql',
        'aws': 'fa:fab fa-aws', 'docker': 'si:docker', 'ci/cd': 'si:githubactions', 'git': 'si:git',
        'llms (gemini, gpt)': 'si:googlegemini', 'tensorflow': 'si:tensorflow', 'pytorch': 'si:pytorch',
        'esp32': 'si:espressif', 'raspberry pi': 'si:raspberrypi', 'arduino': 'si:arduino',
        '3d modeling': 'si:blender', 'linux': 'si:linux', 'selenium': 'si:selenium',
        'firebase': 'si:firebase', 'redis': 'si:redis', 'typescript': 'si:typescript', 'next.js': 'si:nextdotjs'
    };
    function toolChip(name, j) {
        var logo = LOGOS[name.toLowerCase()];
        var icon = '';
        if (logo && logo.indexOf('si:') === 0) {
            icon = '<i class="tool-logo" style="--logo:url(' + SI + logo.slice(3) + '.svg)" aria-hidden="true"></i>';
        } else if (logo) {
            icon = '<i class="tool-fa ' + logo.slice(3) + '" aria-hidden="true"></i>';
        }
        return '<button type="button" class="tool' + (icon ? '' : ' tool-plain') + '" data-tool="' + esc(name) + '" aria-pressed="false" style="--j:' + j + '">' + icon + esc(name) + '</button>';
    }

    /* ---------------- Content ---------------- */

    function renderText() {
        var c = data.contact || {};
        if (data.name) {
            document.title = data.name + ' | Portfolio';
            $('#hero-name').textContent = data.name;
            $('#footer-text').innerHTML = '&copy; ' + (data.footerYear || new Date().getFullYear()) + ' ' + esc(data.name);
            $('#about-avatar').alt = 'Portrait of ' + data.name;
        }
        if (data.alias) {
            $('#nav-alias').textContent = data.alias.toLowerCase();
            $('#terminal-title').textContent = 'terminal@' + data.alias.toLowerCase();
        }
        if (c.location) $('#hero-location').textContent = c.location;
        if (data.heroLine) $('#hero-title').innerHTML = data.heroLine;
        if (data.tagline) $('#hero-tagline').textContent = data.tagline;
        if (data.avatarUrl) $('#about-avatar').src = data.avatarUrl;
        if (data.resumeFile) $('#hero-resume-btn').href = data.resumeFile;
        if (data.githubProfileUrl) $('#gh-link').href = data.githubProfileUrl;
        if (c.email) {
            $('#email-link').href = 'mailto:' + c.email;
            $('#email-link').textContent = c.email;
        }

        // About
        var about = $('#about-text');
        about.innerHTML = '';
        (data.aboutParagraphs || []).forEach(function (p, i) {
            var para = el('p', null, p);
            para.setAttribute('data-reveal', '');
            para.style.setProperty('--d', (i * 0.08) + 's');
            about.appendChild(para);
        });

        var facts = [];
        if (c.location) facts.push(['Based in', c.location]);
        (data.stats || []).forEach(function (s) { facts.push([s.title, s.number]); });
        if (data.alias) facts.push(['Online as', '@' + data.alias.toLowerCase()]);
        $('#facts').innerHTML = facts.map(function (f) {
            return '<li data-reveal><span>' + esc(f[0]) + '</span><span>' + esc(f[1]) + '</span></li>';
        }).join('');

        // Toolkit spec sheet
        var skills = data.skills || {};
        $('#spec').innerHTML = Object.keys(skills).map(function (k, i) {
            var items = String(skills[k]).split(/,(?![^()]*\))/).map(function (s, j) { return toolChip(s.trim(), j); }).join('');
            return '<div class="spec-row" data-reveal style="--d:' + (i * 0.04) + 's">' +
                '<span class="spec-idx">' + String(i + 1).padStart(2, '0') + '</span>' +
                '<dt>' + esc(k) + '</dt><dd>' + items + '</dd></div>';
        }).join('');
        if (window.Toolkit) window.Toolkit.start($('#orbit'), $('#spec'), data.projects || {});

        // Socials
        var socials = [
            ['GitHub', 'fab fa-github', c.github],
            ['LinkedIn', 'fab fa-linkedin-in', c.linkedin],
            ['X / Twitter', 'fab fa-x-twitter', c.twitter],
            ['Instagram', 'fab fa-instagram', c.instagram]
        ].filter(function (s) { return s[2] && s[2].url; });
        $('#socials').innerHTML = socials.map(function (s, i) {
            return '<li data-reveal style="--d:' + (i * 0.06) + 's"><a href="' + esc(s[2].url) + '" target="_blank" rel="noopener">' +
                '<span class="s-label"><i class="' + s[1] + '"></i> ' + esc(s[0]) + '</span>' +
                '<i class="fas fa-arrow-up-right-from-square"></i></a></li>';
        }).join('');
    }

    /* ---------------- Work list ---------------- */

    function renderWork() {
        var list = $('#work-list');
        var projects = data.projects || {};
        var keys = Object.keys(projects);

        list.innerHTML = keys.map(function (key, i) {
            var p = projects[key];
            var idx = String(i + 1).padStart(2, '0');
            var tech = String(p.tech || '').split(',').slice(0, 3).map(function (t) { return t.trim(); }).join(' · ');
            var links = [];
            if (p.demo && p.demo !== 'N/A') links.push('<a href="' + esc(p.demo) + '" target="_blank" rel="noopener">Live site ↗</a>');
            if (p.github) links.push('<a href="' + esc(p.github) + '" target="_blank" rel="noopener">Source ↗</a>');
            if (!links.length) links.push('<span class="muted">Source is private. Happy to walk through it.</span>');

            var flow = (p.flow || []).length ? '<ol class="work-flow" aria-label="How it flows">' + p.flow.map(function (f, j) { return '<li style="--j:' + j + '">' + esc(f) + '</li>'; }).join('') + '</ol>' : '';

            return '<li class="work-item" data-reveal style="--d:' + (i * 0.05) + 's" data-kind="' + esc((p.kind || []).join(' ')) + '" data-image="' + esc(p.image || '') + '">' +
                '<button class="work-row" type="button" aria-expanded="false" aria-controls="wd-' + key + '">' +
                    '<span class="work-idx">' + idx + '</span>' +
                    '<span class="work-title">' + esc(p.name) + '</span>' +
                    '<span class="work-meta">' + esc(tech) + '</span>' +
                    '<span class="work-arrow"><i class="fas fa-plus"></i></span>' +
                '</button>' +
                '<div class="work-detail" id="wd-' + key + '" role="region"><div class="work-detail-inner"><div class="work-detail-grid">' +
                    '<div class="work-summary"><p class="work-lead">' + esc(p.summary || p.description) + '</p>' +
                        (p.how ? '<p>' + esc(p.how) + '</p>' : '') + flow +
                        (p.image ? '<img class="work-shot" src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">' : '') +
                    '</div>' +
                    '<div class="work-side">' +
                        (p.role ? '<p class="work-role"><span>Role</span>' + esc(p.role) + '</p>' : '') +
                        '<ul class="work-features">' + (p.features || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
                        '<div class="work-links">' + links.join('') + '</div>' +
                        '<p class="work-cmd">$ project ' + esc(key) + '</p>' +
                    '</div>' +
                '</div></div></div>' +
            '</li>';
        }).join('');

        // Expand / collapse (one open at a time)
        list.addEventListener('click', function (e) {
            var row = e.target.closest('.work-row');
            if (!row) return;
            var item = row.parentElement;
            var open = item.classList.contains('is-open');
            $$('.work-item.is-open', list).forEach(function (o) {
                o.classList.remove('is-open');
                $('.work-row', o).setAttribute('aria-expanded', 'false');
            });
            if (!open) {
                item.classList.add('is-open');
                row.setAttribute('aria-expanded', 'true');
                hidePreview();
            }
        });

        // Filters
        $$('.filter').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var f = btn.getAttribute('data-filter');
                $$('.filter').forEach(function (b) {
                    var on = b === btn;
                    b.classList.toggle('is-active', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                var shown = 0;
                $$('.work-item', list).forEach(function (item) {
                    var kinds = (item.getAttribute('data-kind') || '').split(' ');
                    var match = f === 'all' || kinds.indexOf(f) !== -1;
                    item.classList.toggle('is-hidden', !match);
                    if (!match) item.classList.remove('is-open');
                    if (match) {
                        $('.work-idx', item).textContent = String(++shown).padStart(2, '0');
                        if (!reduceMotion && item.animate) {
                            item.animate(
                                [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
                                { duration: 550, delay: shown * 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
                            );
                        }
                    }
                });
            });
        });

        setupPreview(list);
    }

    /* Floating preview image that trails the cursor over the work list */
    var preview, previewImg, hidePreview = function () {};
    function setupPreview(list) {
        preview = $('#preview');
        previewImg = $('img', preview);
        if (!finePointer || reduceMotion || !preview) return;

        var tx = 0, ty = 0, x = 0, y = 0, raf = null, active = false;

        function loop() {
            var dx = tx - x, dy = ty - y;
            x += dx * 0.14;
            y += dy * 0.14;
            var r = Math.max(-10, Math.min(10, dx * 0.06));
            preview.style.setProperty('--x', x + 'px');
            preview.style.setProperty('--y', y + 'px');
            preview.style.setProperty('--r', r + 'deg');
            if (active || Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) raf = requestAnimationFrame(loop);
            else raf = null;
        }
        function kick() { if (!raf) raf = requestAnimationFrame(loop); }

        list.addEventListener('mousemove', function (e) {
            tx = e.clientX + 40;
            ty = e.clientY;
            var item = e.target.closest('.work-item');
            var src = item && !item.classList.contains('is-open') && e.target.closest('.work-row') ? item.getAttribute('data-image') : '';
            if (src) {
                if (previewImg.getAttribute('src') !== src) previewImg.src = src;
                if (!active) { x = tx; y = ty; }
                active = true;
                preview.classList.add('is-on');
            } else {
                active = false;
                preview.classList.remove('is-on');
            }
            kick();
        });
        hidePreview = function () { active = false; preview.classList.remove('is-on'); };
        list.addEventListener('mouseleave', hidePreview);
        window.addEventListener('scroll', hidePreview, { passive: true });
    }

    /* ---------------- Experience + certificates ---------------- */

    function renderExperience() {
        var xp = data.experience || [];
        if (!xp.length) { $('#experience').style.display = 'none'; $('a[href="#experience"]').style.display = 'none'; return; }
        $('#xp').innerHTML = xp.map(function (x, i) {
            return '<li class="xp-row" data-reveal style="--d:' + (i * 0.06) + 's"><span class="xp-when">' + esc(x.when) + '</span>' +
                '<div class="xp-what"><h3>' + esc(x.title) + '</h3><p>' + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.org) + ' ↗</a>' : esc(x.org)) + '</p></div>' +
                '<ul class="xp-points">' + (x.points || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></li>';
        }).join('');

        fetch(data.certifications || 'docs/achievements.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
            var by = {}, box = $('#certs');
            (j.certifications || []).forEach(function (c) { if (c.verificationUrl) (by[c.issuer] = by[c.issuer] || []).push(c); });
            var issuers = Object.keys(by);
            if (!issuers.length) return;
            box.innerHTML = '<span class="xp-when">Certificates</span><div class="cert-groups">' + issuers.map(function (k) {
                return '<div data-reveal><h3>' + esc(k) + '</h3><ul>' + by[k].map(function (c) {
                    return '<li><a href="' + esc(c.verificationUrl) + '" target="_blank" rel="noopener">' + esc(c.title.replace(/^DeepLearning\.AI Course\s*-\s*/i, '')) + '<span>verify ↗</span></a></li>';
                }).join('') + '</ul></div>';
            }).join('') + '</div>';
            box.hidden = false;
            observeReveals(box);
        }).catch(function () { /* the terminal's `certs` command still explains */ });
    }

    /* ---------------- GitHub log ---------------- */

    var LANG = { JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', HTML: '#e34c26', CSS: '#563d7c',
        'Jupyter Notebook': '#DA5B0B', Java: '#b07219', 'C++': '#f34b7d', C: '#555555', Shell: '#89e051', Go: '#00ADD8', Swift: '#F05138' };

    function ago(iso) {
        var s = (Date.now() - new Date(iso).getTime()) / 1000;
        var units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
        for (var i = 0; i < units.length; i++) {
            var v = Math.floor(s / units[i][1]);
            if (v >= 1) return v + ' ' + units[i][0] + (v > 1 ? 's' : '') + ' ago';
        }
        return 'just now';
    }

    function renderLog(repos) {
        var ul = $('#gh-log');
        if (!repos || !repos.length) {
            ul.innerHTML = '<li class="log-empty">GitHub didn\'t answer just now. Everything is on <a href="' + esc(data.githubProfileUrl || 'https://github.com/avinrique') + '" target="_blank" rel="noopener">my profile</a>.</li>';
            return;
        }
        ul.innerHTML = repos.map(function (r, i) {
            var color = LANG[r.language] || 'var(--ink-3)';
            return '<li data-reveal style="--d:' + (i * 0.06) + 's"><a href="' + esc(r.html_url) + '" target="_blank" rel="noopener">' +
                '<span class="log-name">' + esc(r.name) + '<i class="fas fa-arrow-up-right-from-square"></i></span>' +
                '<span class="log-desc">' + esc(r.description || '') + '</span>' +
                '<span class="log-meta">' + (r.language ? '<span><span class="lang-dot" style="background:' + color + '"></span>' + esc(r.language) + '</span>' : '') +
                '<span>pushed ' + ago(r.pushed_at) + '</span></span>' +
                '</a></li>';
        }).join('');
        observeReveals(ul);
    }

    function loadGitHub() {
        var cfg = data.githubFeed || {};
        if (cfg.enabled === false) { $('#log').style.display = 'none'; $('a[href="#log"]').style.display = 'none'; return; }
        var user = data.username || 'avinrique';
        var count = cfg.count || 6;
        var exclude = cfg.exclude || [];
        var key = 'gh-log:' + user;

        try {
            var cached = JSON.parse(sessionStorage.getItem(key) || 'null');
            if (cached && Date.now() - cached.t < 30 * 60 * 1000) { renderLog(cached.repos); return; }
        } catch (e) { /* ignore */ }

        fetch('https://api.github.com/users/' + encodeURIComponent(user) + '/repos?sort=pushed&per_page=30', { headers: { Accept: 'application/vnd.github+json' } })
            .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(function (all) {
                var ok = all.filter(function (r) { return !r.fork && !r.archived && exclude.indexOf(r.name) === -1; });
                var described = ok.filter(function (r) { return r.description; });
                var repos = described.concat(ok.filter(function (r) { return !r.description; }))
                    .slice(0, count)
                    .sort(function (a, b) { return new Date(b.pushed_at) - new Date(a.pushed_at); })
                    .map(function (r) { return { name: r.name, description: r.description, language: r.language, pushed_at: r.pushed_at, html_url: r.html_url }; });
                try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), repos: repos })); } catch (e) { /* ignore */ }
                renderLog(repos);
            })
            .catch(function () { renderLog(null); });
    }

    /* ---------------- Clock, moon, reply hint ---------------- */

    function npTime() {
        var parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
        var h = parts.find(function (p) { return p.type === 'hour'; }).value;
        var m = parts.find(function (p) { return p.type === 'minute'; }).value;
        return { h: parseInt(h, 10) % 24, text: h + ':' + m };
    }

    function tickClock() {
        var t = npTime();
        $('#clock').textContent = t.text;
        var city = ((data.contact && data.contact.location) || 'Biratnagar').split(',')[0];
        var awake = t.h >= 8 && t.h < 23;
        $('#reply-hint').innerHTML = 'It\'s <b>' + t.text + '</b> in ' + esc(city) + ' right now' +
            (awake ? ', so I\'m probably around.' : '. I\'m probably asleep, so give me a few hours.');
    }

    // real positions from js/sky.js; the figures tick as things move
    function skyReadout() {
        var now = Date.now(), m = window.Sky.at(now).moon, sun = window.Sky.overhead(now).sun;
        $('#sky-moon').textContent = window.Sky.phaseName(m.elong) + ', ' + (m.lit * 100).toFixed(1) + '% lit, ' + Math.round(m.dist).toLocaleString('en') + ' km';
        $('#sky-sun').textContent = 'Overhead at ' + Math.abs(sun.lat).toFixed(2) + '°' + (sun.lat < 0 ? 'S' : 'N') + ' ' + Math.abs(sun.lon).toFixed(2) + '°' + (sun.lon < 0 ? 'W' : 'E');
    }

    /* ---------------- Motion ---------------- */

    // Split the hero headline into words that rise in, keeping inline tags like <em>
    function splitWords(node) {
        var i = 0;
        function walk(n) {
            Array.prototype.slice.call(n.childNodes).forEach(function (child) {
                if (child.nodeType === 3) {
                    var frag = document.createDocumentFragment();
                    child.textContent.split(/(\s+)/).forEach(function (part) {
                        if (!part) return;
                        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
                        var w = el('span', 'w');
                        var inner = el('span');
                        inner.textContent = part;
                        inner.style.setProperty('--i', i++);
                        w.appendChild(inner);
                        frag.appendChild(w);
                    });
                    n.replaceChild(frag, child);
                } else if (child.nodeType === 1) {
                    // wrap the whole inline element as one word
                    var w = el('span', 'w');
                    var inner = el('span');
                    inner.style.setProperty('--i', i++);
                    n.replaceChild(w, child);
                    inner.appendChild(child);
                    w.appendChild(inner);
                }
            });
        }
        walk(node);
    }

    function splitChars(node) {
        var text = node.textContent;
        node.setAttribute('aria-label', text);
        node.innerHTML = '<span class="section-title-mask" aria-hidden="true">' + text.split('').map(function (ch, i) {
            return ch === ' ' ? '<span class="sp"></span>' : '<span class="ch" style="--i:' + i + '">' + esc(ch) + '</span>';
        }).join('') + '</span>';
    }

    var io;
    function observeReveals(root) {
        if (reduceMotion || !('IntersectionObserver' in window)) {
            $$('[data-reveal], .section-head', root).forEach(function (n) { n.classList.add('is-in'); });
            return;
        }
        if (!io) {
            io = new IntersectionObserver(function (entries) {
                entries.forEach(function (en) {
                    if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
                });
            }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
        }
        $$('[data-reveal]:not(.is-in), .section-head:not(.is-in)', root).forEach(function (n) { io.observe(n); });
    }

    function setupScroll() {
        var bar = $('.topbar');
        var hero = $('.hero');
        var navLinks = $$('.topnav a');
        var sections = navLinks.map(function (a) { return $(a.getAttribute('href')); });
        var lastY = window.scrollY, ticking = false;

        function update() {
            var y = window.scrollY;
            var max = document.documentElement.scrollHeight - window.innerHeight;
            document.documentElement.style.setProperty('--progress', max > 0 ? (y / max).toFixed(4) : 0);
            bar.classList.toggle('is-scrolled', y > 40);
            var menuOpen = $('#topnav').classList.contains('is-open');
            bar.classList.toggle('is-hidden', !menuOpen && y > lastY && y > window.innerHeight * 0.6);
            document.body.classList.toggle('is-past-hero', y > hero.offsetHeight * 0.6);

            var current = -1;
            sections.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < window.innerHeight * 0.4) current = i; });
            navLinks.forEach(function (a, i) { a.classList.toggle('is-current', i === current); });

            lastY = y;
            ticking = false;
        }
        window.addEventListener('scroll', function () {
            if (!ticking) { requestAnimationFrame(update); ticking = true; }
        }, { passive: true });
        update();

        // Mobile menu
        var menuBtn = $('#menu-btn'), nav = $('#topnav');
        menuBtn.addEventListener('click', function () {
            var open = nav.classList.toggle('is-open');
            menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            menuBtn.textContent = open ? 'Close' : 'Menu';
        });
        navLinks.forEach(function (a) {
            a.addEventListener('click', function () {
                nav.classList.remove('is-open');
                menuBtn.setAttribute('aria-expanded', 'false');
                menuBtn.textContent = 'Menu';
            });
        });
    }

    function setupMagnetic() {
        if (!finePointer || reduceMotion) return;
        $$('.magnetic').forEach(function (b) {
            b.addEventListener('mousemove', function (e) {
                var r = b.getBoundingClientRect();
                var dx = e.clientX - (r.left + r.width / 2);
                var dy = e.clientY - (r.top + r.height / 2);
                b.style.transform = 'translate(' + dx * 0.18 + 'px,' + dy * 0.28 + 'px)';
            });
            b.addEventListener('mouseleave', function () { b.style.transform = ''; });
        });
    }

    // Stop drawing the earth while it is off-screen (saves battery)
    function setupEarthPause() {
        var fig = $('#earth-container');
        if (!fig || !('IntersectionObserver' in window)) return;
        new IntersectionObserver(function (entries) {
            var visible = entries[0].isIntersecting;
            if (window.earth3D) window.earth3D.paused = !visible;
        }).observe(fig);
        document.addEventListener('visibilitychange', function () {
            var b = fig.getBoundingClientRect();
            if (window.earth3D && !document.documentElement.matches('.doom-lock, .lunar-lock')) window.earth3D.paused = document.hidden || b.bottom < 0 || b.top > window.innerHeight;
        });
        // keep the canvas in proportion when the layout shifts (fonts loading, etc.)
        if ('ResizeObserver' in window) {
            new ResizeObserver(function () {
                var E = window.earth3D;
                if (!E || !E.renderer || !fig.offsetWidth || !fig.offsetHeight) return;
                E.camera.aspect = fig.offsetWidth / fig.offsetHeight;
                E.camera.updateProjectionMatrix();
                E.renderer.setSize(fig.offsetWidth, fig.offsetHeight);
            }).observe(fig);
        }
    }

    /* Replace the earth's hand-drawn continents with a dot-matrix map built
       from Natural Earth land outlines (world-atlas, 110m). If the fetch
       fails the original texture stays. */
    function upgradeEarthTexture() {
        var earth = window.earth3D;
        if (!earth || !earth.earth || typeof THREE === 'undefined') return;

        fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json')
            .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(function (topo) {
                var W = 2048, H = 1024;
                var mask = document.createElement('canvas');
                mask.width = W; mask.height = H;
                var m = mask.getContext('2d');

                // decode TopoJSON arcs (quantized, delta-encoded)
                var tf = topo.transform;
                var arcs = topo.arcs.map(function (arc) {
                    var x = 0, y = 0;
                    return arc.map(function (p) {
                        x += p[0]; y += p[1];
                        return [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]];
                    });
                });
                function ring(idx) {
                    var pts = [];
                    idx.forEach(function (i) {
                        var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
                        a.forEach(function (p, k) { if (k || !pts.length) pts.push(p); });
                    });
                    return pts;
                }
                function px(lon) { return (lon + 180) / 360 * W; }
                function py(lat) { return (90 - lat) / 180 * H; }

                m.fillStyle = '#fff';
                topo.objects.land.geometries.forEach(function (g) {
                    var polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
                    polys.forEach(function (poly) {
                        m.beginPath();
                        poly.forEach(function (r) {
                            var pts = ring(r);
                            // unwrap longitudes so rings crossing the antimeridian stay continuous
                            var un = [pts[0].slice()];
                            for (var k = 1; k < pts.length; k++) {
                                var lon = pts[k][0], prev = un[k - 1][0];
                                while (lon - prev > 180) lon -= 360;
                                while (lon - prev < -180) lon += 360;
                                un.push([lon, pts[k][1]]);
                            }
                            var span = Math.abs(un[un.length - 1][0] - un[0][0]);
                            if (span > 300) { // polar ring (Antarctica): close it along the pole
                                un.push([un[un.length - 1][0], -90], [un[0][0], -90]);
                            }
                            [-360, 0, 360].forEach(function (off) {
                                un.forEach(function (p, k) {
                                    var X = px(p[0] + off), Y = py(p[1]);
                                    if (k) m.lineTo(X, Y); else m.moveTo(X, Y);
                                });
                                m.closePath();
                            });
                        });
                        m.fill('evenodd');
                    });
                });

                var land = m.getImageData(0, 0, W, H).data;
                var tex = document.createElement('canvas');
                tex.width = W; tex.height = H;
                var t = tex.getContext('2d');
                t.fillStyle = '#100d09';
                t.fillRect(0, 0, W, H);

                // graticule
                t.strokeStyle = 'rgba(242, 163, 58, 0.16)';
                t.lineWidth = 1.5;
                for (var gx = 0; gx <= W; gx += W / 24) { t.beginPath(); t.moveTo(gx, 0); t.lineTo(gx, H); t.stroke(); }
                for (var gy = 0; gy <= H; gy += H / 12) { t.beginPath(); t.moveTo(0, gy); t.lineTo(W, gy); t.stroke(); }

                // land as dots, spaced so they stay round on the sphere
                var step = 11;
                t.fillStyle = '#f2a33a';
                for (var y = step / 2; y < H; y += step) {
                    var lat = 90 - y / H * 180;
                    var sx = step / Math.max(0.12, Math.cos(lat * Math.PI / 180));
                    for (var x = (y / step % 2) * sx / 2; x < W; x += sx) {
                        var i = ((y | 0) * W + (x | 0)) * 4;
                        if (land[i + 3] > 0) {
                            t.beginPath();
                            t.ellipse(x, y, 3.4 * sx / step, 3.4, 0, 0, Math.PI * 2);
                            t.fill();
                        }
                    }
                }

                var texture = new THREE.CanvasTexture(tex);
                texture.anisotropy = 4;
                var mat = earth.earth.material;
                mat.map = texture;
                mat.opacity = 1;
                mat.transparent = false;
                mat.emissiveMap = texture; // night side: the same dots, like embers
                mat.emissive.setHex(0x33210f);
                mat.needsUpdate = true;
            })
            .catch(function () { /* keep the built-in texture */ });

        // the real Moon: NASA's Lunar Reconnaissance Orbiter colour and elevation maps
        var NASA = 'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/svs/a000000/a004700/a004720/';
        var loader = new THREE.TextureLoader().setCrossOrigin('anonymous');
        loader.load(NASA + 'lroc_color_2k.jpg?w=1024&h=512', function (map) {
            loader.load(NASA + 'ldem_3_8bit.jpg?w=1024&h=512', function (relief) {
                var m = earth.moon.material;
                map.anisotropy = relief.anisotropy = 4;
                m.map = map; m.bumpMap = relief; m.bumpScale = 2.2; m.color.setHex(0xd8d2c6);
                m.needsUpdate = true;
            });
        });
    }

    // Used by the terminal's `show <project>`: scroll to the work list and open one
    window.openProject = function (key) {
        var item = document.querySelector('#wd-' + key);
        item = item && item.closest('.work-item');
        if (!item) return;
        var all = document.querySelector('.filter[data-filter="all"]');
        if (item.classList.contains('is-hidden') && all) all.click();
        if (!item.classList.contains('is-open')) item.querySelector('.work-row').click();
        item.classList.add('is-in');
        setTimeout(function () {
            var y = item.getBoundingClientRect().top + window.scrollY - 90;
            window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
        }, 60);
    };

    /* ---------------- Terminal shortcuts ---------------- */

    function openConsole() {
        var t = window.terminal;
        if (!t) return;
        t.resetPosition();
        t.showTerminal();
    }
    function toggleConsole() {
        var t = window.terminal;
        if (!t) return;
        if (t.terminalVisible && !t.isMinimized) t.hideTerminal();
        else openConsole();
    }

    function setupConsoleKeys() {
        $('#console-toggle').addEventListener('click', toggleConsole);
        $('#dare').addEventListener('click', function () { if (window.runDestroySequence) window.runDestroySequence(); });
        $('#go-lunar').addEventListener('click', function () { if (window.runLunar) window.runLunar(); });
        document.addEventListener('keydown', function (e) {
            var t = window.terminal;
            if (!t) return;
            var inTerm = e.target && e.target.id === 'avin-terminal-input';
            var typing = !inTerm && e.target && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);
            if (e.key === '`' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                toggleConsole();
            } else if (e.key === 'Escape' && t.terminalVisible) {
                t.hideTerminal();
                $('#console-toggle').focus();
            }
        });
    }

    function setupCopy() {
        var btn = $('#copy-email');
        btn.addEventListener('click', function () {
            var email = (data.contact && data.contact.email) || $('#email-link').textContent;
            var done = function () {
                btn.classList.add('is-done');
                btn.innerHTML = '<i class="fas fa-check"></i><span>Copied</span>';
                setTimeout(function () {
                    btn.classList.remove('is-done');
                    btn.innerHTML = '<i class="far fa-copy"></i><span>Copy</span>';
                }, 1800);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(email).then(done, function () { window.location.href = 'mailto:' + email; });
            } else {
                window.location.href = 'mailto:' + email;
            }
        });
    }

    /* ---------------- Boot ---------------- */

    document.addEventListener('DOMContentLoaded', function () {
        renderText();
        renderWork();
        renderExperience();
        splitWords($('#hero-title'));
        $$('[data-split]').forEach(splitChars);
        observeReveals(document);
        setupScroll();
        setupMagnetic();
        setupConsoleKeys();
        setupCopy();
        setupEarthPause();
        skyReadout();
        setInterval(function () { if (!document.hidden && window.scrollY < window.innerHeight) skyReadout(); }, 1000);
        tickClock();
        setInterval(tickClock, 20000);
        loadGitHub();
        window.addEventListener('load', upgradeEarthTexture);

        var go = function () { requestAnimationFrame(function () { document.body.classList.add('is-loaded'); }); };
        if (document.fonts && document.fonts.ready) {
            Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 900); })]).then(go);
        } else go();
    });
})();
