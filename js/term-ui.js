/* ==========================================================================
   term-ui.js: how AvinTerm presents things.

   Replaces the portfolio commands (help, about, skills, projects, project,
   contact, resume, commands) with compact, aligned output where every
   command shown is clickable, adds `show <project>`, `copy email`,
   "did you mean", inline ghost completion, Ctrl+L and Ctrl+C.

   Loaded after app.js, so window.terminal exists when this runs.
   ========================================================================== */
(function () {
    'use strict';

    var data = window.portfolioData || {};
    var TZ = 'Asia/Kathmandu';

    /* ---------- building blocks ---------- */

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // a quiet, clickable command reference (runs when clicked)
    function cmd(c, label) { return '<button type="button" class="t-cmd" data-cmd="' + esc(c) + '">' + esc(label || c) + '</button>'; }
    function link(url, label) { return '<a class="t-link" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label || url) + '</a>'; }
    function title(text, meta) {
        return '<div class="t-title"><span>' + esc(text) + '</span>' + (meta ? '<span>' + meta + '</span>' : '') + '</div>';
    }
    function kv(rows) {
        return '<dl class="t-kv">' + rows.filter(Boolean).map(function (r) {
            return '<dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd>';
        }).join('') + '</dl>';
    }
    function hint(html) { return '<p class="t-hint">' + html + '</p>'; }
    function label(text) { return '<div class="t-label">' + esc(text) + '</div>'; }
    function dots(list) { return list.map(esc).join('<span class="t-sep">·</span>'); }
    function block(html) { return '<div class="t-block">' + html + '</div>'; }
    function splitList(str) { return String(str || '').split(/,(?![^()]*\))/).map(function (x) { return x.trim(); }).filter(Boolean); }

    var KIND = { web: 'Web', ai: 'AI', hardware: 'Hardware', security: 'Security' };

    /* ---------- fuzzy matching ---------- */

    function lev(a, b) {
        var m = a.length, n = b.length, d = [];
        for (var i = 0; i <= m; i++) { d[i] = [i]; }
        for (var j = 1; j <= n; j++) d[0][j] = j;
        for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        return d[m][n];
    }
    function closest(word, pool, max) {
        word = word.toLowerCase();
        var best = null, score = Infinity;
        pool.forEach(function (p) {
            var s = lev(word, p.toLowerCase());
            if (p.toLowerCase().indexOf(word) === 0) s = Math.min(s, 1);
            if (s < score) { score = s; best = p; }
        });
        return score <= (max == null ? Math.max(2, Math.floor(word.length / 3)) : max) ? best : null;
    }

    function projects() { return data.projects || {}; }

    // accepts a key, a prefix, part of the name, or a typo
    function findProject(q) {
        var P = projects(), keys = Object.keys(P);
        q = (q || '').toLowerCase().trim();
        if (!q) return null;
        if (P[q]) return q;
        var hit = keys.filter(function (k) { return k.indexOf(q) === 0 || P[k].name.toLowerCase().indexOf(q) !== -1; });
        if (hit.length === 1) return hit[0];
        return closest(q, keys, 2);
    }

    // achievements.json, fetched once
    var achievements = null;
    function loadAchievements() {
        if (achievements) return Promise.resolve(achievements);
        return fetch(data.certifications || 'docs/achievements.json')
            .then(function (r) { return r.json(); })
            .then(function (j) {
                var real = function (list) { return (list || []).filter(function (x) { return x.title && !/^add (your|additional)/i.test(x.title); }); };
                achievements = { certs: real(j.certifications), comps: real(j.competitions), courses: real(j.courses) };
                return achievements;
            });
    }
    function certTitle(c) { return c.title.replace(/^DeepLearning\.AI Course\s*-\s*/i, ''); }

    /* ---------- commands ---------- */

    var C = {};

    C.help = function () {
        var rows = [
            ['about', 'about', 'who I am'], ['projects', 'projects', 'what I\'ve built'], ['project', 'project ‹name›', 'one project in detail'],
            ['skills', 'skills', 'tools I use'], ['certs', 'certs', 'certifications'], ['contact', 'contact', 'how to reach me'],
            ['resume', 'resume', 'the PDF'], ['show', 'show ‹name›', 'open a project on the page']
        ];
        return block(
            title('Help') +
            '<dl class="t-kv">' + rows.map(function (r) { return '<dt>' + cmd(r[0], r[1]) + '</dt><dd class="t-dim">' + esc(r[2]) + '</dd>'; }).join('') + '</dl>' +
            hint('Everything else: ' + cmd('commands') + '. Tab completes, ↑ recalls, Esc closes.')
        );
    };

    C.about = function () {
        var c = data.contact || {};
        var paras = (data.aboutParagraphs || []).map(function (p) { return '<p>' + p + '</p>'; }).join('');
        var facts = [['Based in', esc(c.location || '')]]
            .concat((data.stats || []).map(function (s) { return [s.title, esc(s.number)]; }))
            .concat([['Online as', '@' + esc((data.alias || '').toLowerCase())]]);
        return block(
            '<div class="t-name">' + esc(data.name || '') + '</div>' +
            '<div class="t-sub">' + esc(data.tagline || '') + '</div>' +
            '<div class="t-prose">' + paras + '</div>' +
            kv(facts) +
            hint('See ' + cmd('projects') + ', ' + cmd('skills') + ' or ' + cmd('contact') + '.')
        );
    };
    C.whoami = C.about;

    C.skills = function () {
        var S = data.skills || {};
        return block(
            title('Skills', Object.keys(S).length + ' areas') +
            kv(Object.keys(S).map(function (k) { return [k, dots(splitList(S[k]))]; }))
        );
    };

    C.projects = function (args) {
        var P = projects();
        var f = (args && args[0] || '').toLowerCase();
        var kinds = Object.keys(KIND);
        if (f && kinds.indexOf(f) === -1) f = closest(f, kinds, 3) || '';
        var keys = Object.keys(P).filter(function (k) { return !f || (P[k].kind || []).indexOf(f) !== -1; });
        var items = keys.map(function (k, i) {
            var p = P[k];
            var meta = (p.kind || []).map(function (x) { return KIND[x] || x; });
            if (p.demo && p.demo !== 'N/A') meta.push('live');
            return '<li><span class="t-num">' + String(i + 1).padStart(2, '0') + '</span><div>' +
                '<div class="t-row">' + cmd('project ' + k, p.name) + '<span class="t-meta">' + dots(meta) + '</span></div>' +
                '<p class="t-dim">' + esc(p.summary || p.description) + '</p></div></li>';
        }).join('');
        return block(
            title(f ? 'Projects · ' + KIND[f] : 'Projects', keys.length + ' total') +
            '<ol class="t-items">' + items + '</ol>' +
            hint('Click a name, or type ' + cmd('project ' + keys[0], 'project ' + keys[0]) + '. Filter: ' +
                kinds.map(function (k) { return cmd('projects ' + k, k); }).join(' ') + (f ? ' ' + cmd('projects', 'all') : '') + '.')
        );
    };

    C.project = function (args) {
        var P = projects(), keys = Object.keys(P);
        if (!args || !args.length) return C.projects([]);
        var q = args.join(' ');
        var k = findProject(q);
        if (!k) return block('<span class="avin-terminal-error">No project called "' + esc(q) + '".</span>' + hint('See ' + cmd('projects') + '.'));
        var p = P[k], i = keys.indexOf(k);
        var prev = keys[(i - 1 + keys.length) % keys.length], next = keys[(i + 1) % keys.length];
        var links = [];
        if (p.demo && p.demo !== 'N/A') links.push(['Live', link(p.demo)]);
        links.push(['Source', p.github ? link(p.github) : '<span class="t-dim">Private. Happy to walk through it.</span>']);
        return block(
            '<div class="t-name">' + esc(p.name) + '</div>' +
            '<div class="t-sub">' + dots((p.kind || []).map(function (x) { return KIND[x] || x; })) + '</div>' +
            '<div class="t-prose"><p>' + esc(p.summary || p.description) + '</p></div>' +
            (p.how ? '<div class="t-prose"><p class="t-dim">' + esc(p.how) + '</p></div>' : '') +
            ((p.flow || []).length ? '<p class="t-dim">' + p.flow.map(esc).join(' → ') + '</p>' : '') +
            ((p.features || []).length ? label('What it does') + '<ul class="t-list">' + p.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' : '') +
            label('Details') +
            kv((p.role ? [['Role', esc(p.role)]] : []).concat([['Stack', dots(splitList(p.tech))]], links)) +
            hint(cmd('show ' + k, 'Open on page') + '<span class="t-sep">·</span>' + cmd('project ' + prev, '← ' + P[prev].name) + '<span class="t-sep">·</span>' + cmd('project ' + next, P[next].name + ' →'))
        );
    };

    C.show = function (args) {
        var k = findProject((args || []).join(' '));
        if (!k) return block('<span class="avin-terminal-error">Which project?</span>' + hint('See ' + cmd('projects') + '.'));
        setTimeout(function () {
            if (window.terminal) window.terminal.hideTerminal();
            if (typeof window.openProject === 'function') window.openProject(k);
        }, 350);
        return '<span class="t-dim">Opening ' + esc(projects()[k].name) + ' on the page…</span>';
    };
    C.open = C.show;

    C.certs = function () {
        return loadAchievements().then(function (A) {
            if (!A.certs.length) return block(title('Certifications') + '<p class="t-dim">None listed yet.</p>');
            var groups = {};
            A.certs.forEach(function (c, i) { (groups[c.issuer] = groups[c.issuer] || []).push([c, i]); });
            var years = A.certs.map(function (c) { return c.date; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
            var html = Object.keys(groups).map(function (issuer) {
                return label(issuer + '  ·  ' + groups[issuer].length) + '<ol class="t-items">' + groups[issuer].map(function (ci) {
                    var c = ci[0], n = ci[1] + 1;
                    return '<li><span class="t-num">' + String(n).padStart(2, '0') + '</span><div>' +
                        '<div class="t-row">' + cmd('cert ' + n, certTitle(c)) +
                        (c.verificationUrl ? '<a class="t-link t-meta" href="' + esc(c.verificationUrl) + '" target="_blank" rel="noopener">verify ↗</a>' : '') + '</div>' +
                        (c.skills && c.skills.length ? '<p class="t-dim">' + dots(c.skills) + '</p>' : '') +
                        '</div></li>';
                }).join('') + '</ol>';
            }).join('');
            return block(title('Certifications', A.certs.length + ' · ' + years.join(', ')) + html + hint('Click one, or type ' + cmd('cert 1') + ', for the full details.'));
        });
    };
    C.certifications = C.certs;

    C.cert = function (args) {
        return loadAchievements().then(function (A) {
            var n = parseInt(args && args[0], 10);
            var c = A.certs[n - 1];
            if (!c) return block('<span class="avin-terminal-error">No certificate ' + esc(args && args[0] || '') + '.</span>' + hint('There are ' + A.certs.length + ': ' + cmd('certs') + '.'));
            var prev = n > 1 ? n - 1 : A.certs.length, next = n < A.certs.length ? n + 1 : 1;
            return block(
                '<div class="t-name">' + esc(certTitle(c)) + '</div>' +
                '<div class="t-sub">' + dots([c.issuer, c.date].filter(Boolean)) + '</div>' +
                (c.description ? '<div class="t-prose"><p>' + esc(c.description) + '</p></div>' : '') +
                kv([
                    c.skills && c.skills.length ? ['Covers', dots(c.skills)] : null,
                    c.credentialId ? ['Credential', '<span class="t-mono-dim">' + esc(c.credentialId) + '</span>'] : null,
                    c.verificationUrl ? ['Verify', link(c.verificationUrl, 'Open certificate ↗')] : null
                ]) +
                hint(cmd('cert ' + prev, '← previous') + '<span class="t-sep">·</span>' + cmd('cert ' + next, 'next →') + '<span class="t-sep">·</span>' + cmd('certs', 'all certifications'))
            );
        });
    };
    C.viewcert = function (args) {
        return loadAchievements().then(function (A) {
            var n = parseInt(args && args[0], 10), c = A.certs[n - 1];
            if (c && c.verificationUrl) window.open(c.verificationUrl, '_blank', 'noopener');
            return C.cert(args);
        });
    };

    C.achievements = function () {
        return loadAchievements().then(function (A) {
            if (!A.comps.length) return block(title('Achievements') + '<p class="t-dim">Nothing listed here yet. Certifications are under ' + cmd('certs') + '.</p>');
            return block(title('Achievements', A.comps.length) + '<ol class="t-items">' + A.comps.map(function (c, i) {
                return '<li><span class="t-num">' + String(i + 1).padStart(2, '0') + '</span><div><div class="t-row"><span class="t-strong">' + esc(c.title) + '</span><span class="t-meta">' + dots([c.position, c.date].filter(Boolean)) + '</span></div>' +
                    '<p class="t-dim">' + dots([c.organizer, c.prize].filter(Boolean)) + '</p></div></li>';
            }).join('') + '</ol>');
        });
    };
    C.courses = function () {
        return loadAchievements().then(function (A) {
            if (!A.courses.length) return block(title('Courses') + '<p class="t-dim">Nothing extra listed. Completed courses with certificates are under ' + cmd('certs') + '.</p>');
            return block(title('Courses', A.courses.length) + '<ol class="t-items">' + A.courses.map(function (c, i) {
                return '<li><span class="t-num">' + String(i + 1).padStart(2, '0') + '</span><div><div class="t-row"><span class="t-strong">' + esc(c.title) + '</span><span class="t-meta">' + esc(c.completionDate || '') + '</span></div>' +
                    '<p class="t-dim">' + dots([c.provider, c.duration, c.grade].filter(Boolean)) + '</p></div></li>';
            }).join('') + '</ol>');
        });
    };

    function npNow() {
        return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    }

    C.contact = function () {
        var c = data.contact || {};
        var rows = [['Email', '<a class="t-link" href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>']];
        [['github', 'GitHub'], ['linkedin', 'LinkedIn'], ['twitter', 'X'], ['instagram', 'Instagram']].forEach(function (k) {
            if (c[k[0]] && c[k[0]].url) rows.push([k[1], link(c[k[0]].url, c[k[0]].label)]);
        });
        rows.push(['Location', esc(c.location || '')]);
        rows.push(['Local time', npNow() + ' NPT']);
        return block(title('Contact') + kv(rows) + hint('Email is the fastest way. ' + cmd('copy email', 'Copy it') + '.'));
    };

    C.copy = function (args) {
        var what = (args && args[0] || '').toLowerCase();
        var email = (data.contact || {}).email;
        if (what !== 'email' || !email) return '<span class="avin-terminal-error">usage: copy email</span>';
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(email).then(
                function () { return '<span class="avin-terminal-success">Copied ' + esc(email) + '</span>'; },
                function () { return '<span class="avin-terminal-error">Clipboard blocked. It\'s ' + esc(email) + '</span>'; }
            );
        }
        return esc(email);
    };

    C.resume = function () {
        var f = data.resumeFile;
        if (!f) return '<span class="avin-terminal-error">No résumé on file.</span>';
        return block(title('Résumé') + kv([['PDF', link(f, f.split('/').pop())]]));
    };
    C.cv = C.resume;

    C.experience = function () {
        return block(
            title('Experience') +
            (data.experience || []).map(function (x) {
                return label(x.when + '  ·  ' + x.title) + '<p class="t-dim">' + esc(x.org) + '</p><ul class="t-list">' + (x.points || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
            }).join('') +
            kv((data.stats || []).map(function (s) { return [s.title, esc(s.number)]; })) +
            hint('The work itself is under ' + cmd('projects') + '; the full history is in the ' + cmd('resume') + '.')
        );
    };

    C.commands = function () {
        var groups = [
            ['Portfolio', ['about', 'projects', 'project', 'show', 'skills', 'certs', 'cert', 'contact', 'resume']],
            ['System', ['sysinfo', 'time', 'date', 'weather', 'news']],
            ['Camera', ['takepic', 'takepic_rear', 'showpics', 'clearpics', 'camera_info']],
            ['Shell', ['ls', 'cat', 'echo', 'clear', 'exit', 'version']],
            ['Fun', ['matrix', 'hacker', 'dance', 'rocket', 'coffee', 'unicorn', 'pizza', 'fortune', 'konami', 'secret', 'moon', 'destroy']]
        ];
        return block(
            title('Commands') +
            kv(groups.map(function (g) { return [g[0], g[1].map(function (c) { return cmd(c); }).join('<span class="t-sep">·</span>')]; })) +
            hint('Also: ' + cmd('hints') + ', ' + cmd('aliases') + ', ' + cmd('explore') + '.')
        );
    };

    /* ---------- not found ---------- */

    window.TermUI = {
        notFound: function (name, term) {
            var pool = Object.keys((term && term.config.commands) || {}).concat((term && term.availableCommands) || []);
            var guess = closest(name, pool.filter(function (v, i, a) { return a.indexOf(v) === i; }));
            return '<div class="t-block"><span class="avin-terminal-error">' + esc(name) + ': command not found.</span> <span class="t-dim">' +
                (guess ? 'Did you mean ' + cmd(guess) + '?' : 'Try ' + cmd('help') + '.') + '</span></div>';
        }
    };

    /* ---------- wire up ---------- */

    function init() {
        var t = window.terminal;
        if (!t) return;
        Object.keys(C).forEach(function (k) { t.config.commands[k] = C[k]; });
        ['show', 'open', 'copy', 'cv', 'whoami', 'cert', 'certifications'].forEach(function (k) { if (t.availableCommands.indexOf(k) === -1) t.availableCommands.push(k); });

        var input = t.terminalInput;
        var out = t.terminalOutput;

        // welcome line
        out.innerHTML = '<div class="avin-terminal-line"><p class="t-hint t-welcome">' + esc(data.name || '') +
            '\'s portfolio, as a shell. Try ' + cmd('about') + ', ' + cmd('projects') + ', ' + cmd('certs') + ' or ' + cmd('help') + '.</p></div>';

        // run a clicked command as if it had been typed
        function run(c) {
            input.value = c;
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            ghost.textContent = '';
            input.focus();
        }
        out.addEventListener('click', function (e) {
            var b = e.target.closest('.t-cmd');
            if (b) { e.preventDefault(); e.stopPropagation(); run(b.getAttribute('data-cmd')); }
        });

        // ghost completion: shows the rest of the best match after the caret
        var area = input.parentElement;
        var ghost = document.createElement('span');
        ghost.className = 't-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        area.appendChild(ghost);
        var measure = document.createElement('canvas').getContext('2d');

        function suggestion() {
            var v = input.value;
            if (!v || /\s$/.test(v) || input.selectionStart !== v.length) return '';
            var parts = v.split(' ');
            var pool;
            if (parts.length === 1) {
                pool = ['help', 'about', 'skills', 'projects', 'project', 'show', 'contact', 'resume', 'commands', 'certs', 'clear']
                    .concat(t.availableCommands);
            } else if (/^(project|show|open|demo|code)$/.test(parts[0]) && parts.length === 2) {
                pool = Object.keys(projects());
            } else if (parts[0] === 'projects' && parts.length === 2) {
                pool = Object.keys(KIND);
            } else return '';
            var last = parts[parts.length - 1].toLowerCase();
            if (!last) return '';
            for (var i = 0; i < pool.length; i++) {
                if (pool[i].toLowerCase().indexOf(last) === 0 && pool[i].length > last.length) return pool[i].slice(last.length);
            }
            return '';
        }
        function paintGhost() {
            var rest = suggestion();
            ghost.textContent = rest;
            if (!rest) return;
            var cs = getComputedStyle(input);
            measure.font = cs.fontSize + ' ' + cs.fontFamily;
            ghost.style.left = (input.offsetLeft + measure.measureText(input.value).width) + 'px';
            ghost.style.top = input.offsetTop + 'px';
            ghost.style.lineHeight = input.offsetHeight + 'px';
        }
        input.addEventListener('input', paintGhost);
        input.addEventListener('keyup', function (e) { if (e.key !== 'Enter') paintGhost(); });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowRight' && ghost.textContent && input.selectionStart === input.value.length) {
                e.preventDefault();
                input.value += ghost.textContent;
                ghost.textContent = '';
                paintGhost();
            } else if (e.key === 'Enter') {
                ghost.textContent = '';
            } else if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
                e.preventDefault();
                out.innerHTML = '';
            } else if (e.ctrlKey && (e.key === 'c' || e.key === 'C') && !window.getSelection().toString()) {
                e.preventDefault();
                var line = document.createElement('div');
                line.className = 'avin-terminal-line';
                line.innerHTML = '<span class="avin-terminal-command">' + esc(t.prompt ? t.prompt.textContent : '$') + '</span> ' + esc(input.value) + '<span class="t-dim">^C</span>';
                out.appendChild(line);
                input.value = '';
                ghost.textContent = '';
                t.scrollToBottom();
            }
        }, true);
    }

    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
})();
