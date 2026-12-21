/* ==========================================================================
   doom.js: the `destroy` easter egg.

   Takes over the screen with the hero globe, tracks an incoming asteroid,
   shatters the planet into burning shards, switches the "CRT" off, then
   reboots and puts everything back. Esc aborts at any point.

   Uses window.earth3D (Earth3D in app.js) and Three.js r128.
   ========================================================================== */
(function () {
    'use strict';

    var run = null; // the sequence in progress, if any

    /* ---------- small helpers ---------- */

    function rand(a, b) { return a + Math.random() * (b - a); }
    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function easeInCubic(t) { return t * t * t; }

    function div(id, html) {
        var d = document.createElement('div');
        d.id = id;
        if (html) d.innerHTML = html;
        document.body.appendChild(d);
        run.nodes.push(d);
        return d;
    }

    function at(sec, fn) {
        run.timers.push(setTimeout(function () { if (run && !run.done) fn(); }, sec * 1000));
    }

    // per-frame effect; fn(dt, t) returns false when finished
    function every(fn) { run.effects.push({ fn: fn, t: 0 }); }

    function addToScene(obj) { run.E.scene.add(obj); run.objects.push(obj); return obj; }

    var texCache = {};
    function glow(key, stops) {
        if (texCache[key]) return texCache[key];
        var c = document.createElement('canvas');
        c.width = c.height = 128;
        var g = c.getContext('2d');
        var grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        stops.forEach(function (s) { grd.addColorStop(s[0], s[1]); });
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return (texCache[key] = new THREE.CanvasTexture(c));
    }
    function dotTex() { return glow('dot', [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]); }
    function fireTex() { return glow('fire', [[0, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,196,110,0.95)'], [0.45, 'rgba(242,110,30,0.45)'], [1, 'rgba(120,30,0,0)']]); }

    function sprite(tex, scale, opacity) {
        var s = new THREE.Sprite(new THREE.SpriteMaterial({
            map: tex, transparent: true, opacity: opacity == null ? 1 : opacity,
            blending: THREE.AdditiveBlending, depthWrite: false
        }));
        s.scale.set(scale, scale, 1);
        return s;
    }

    /* A pool of glowing particles that fade out (fading = colour to black,
       which is invisible under additive blending). */
    function particles(count, size) {
        var geo = new THREE.BufferGeometry();
        var pos = new Float32Array(count * 3);
        var col = new Float32Array(count * 3);
        for (var i = 0; i < count; i++) pos[i * 3 + 1] = 1e5; // parked out of view
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        var pts = new THREE.Points(geo, new THREE.PointsMaterial({
            size: size, map: dotTex(), vertexColors: true, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
        }));
        pts.frustumCulled = false;
        var live = [];
        for (var k = 0; k < count; k++) live.push({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), hot: 1 });
        var next = 0;
        return {
            points: pts,
            emit: function (p, v, life, hot) {
                var q = live[next];
                next = (next + 1) % count;
                q.p.copy(p); q.v.copy(v); q.life = q.max = life; q.hot = hot == null ? 1 : hot;
            },
            update: function (dt, drag) {
                var any = false;
                for (var i = 0; i < count; i++) {
                    var q = live[i];
                    if (q.life <= 0) { pos[i * 3 + 1] = 1e5; continue; }
                    any = true;
                    q.life -= dt;
                    q.v.multiplyScalar(drag);
                    q.p.addScaledVector(q.v, dt);
                    var k = clamp(q.life / q.max, 0, 1);
                    pos[i * 3] = q.p.x; pos[i * 3 + 1] = q.p.y; pos[i * 3 + 2] = q.p.z;
                    // white-hot -> amber -> deep red -> gone
                    col[i * 3] = k * q.hot;
                    col[i * 3 + 1] = Math.pow(k, 1.6) * 0.62 * q.hot;
                    col[i * 3 + 2] = Math.pow(k, 3) * 0.3 * q.hot;
                }
                geo.attributes.position.needsUpdate = true;
                geo.attributes.color.needsUpdate = true;
                return any;
            }
        };
    }

    /* ---------- scene pieces ---------- */

    function makeAsteroid() {
        var geo = new THREE.IcosahedronGeometry(13, 2);
        var p = geo.attributes.position;
        var v = new THREE.Vector3();
        for (var i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            var d = v.clone().normalize();
            // smooth lumpy shape: same direction -> same offset, so faces stay closed
            var f = 1 + 0.22 * Math.sin(3.1 * d.x + 1.3) * Math.sin(2.7 * d.y + 0.4) * Math.sin(3.7 * d.z + 2.1) +
                0.1 * Math.sin(8.3 * d.x) * Math.sin(7.1 * d.y + 1.7) + 0.06 * Math.sin(13 * d.z + 0.5);
            v.multiplyScalar(f);
            p.setXYZ(i, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        var rock = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
            color: 0x4a4038, emissive: 0x2a0c00, shininess: 4, flatShading: true
        }));
        var group = new THREE.Group();
        group.add(rock);
        var halo = sprite(fireTex(), 70, 0.9);
        group.add(halo);
        group.userData = { rock: rock, halo: halo };
        return group;
    }

    /* The planet comes apart into its own dot-matrix: every land dot (and a
       sprinkling of ocean) becomes a particle. A wave runs out from the impact
       point: dots glow as it reaches them, then lift off. */
    function makeDust(E, impactDir, R) {
        var L = window.__earthLand;
        var q = E.earth.quaternion;
        var N = 16000, golden = Math.PI * (3 - Math.sqrt(5));
        var base = [], vel = [], delay = [], tint = [];
        var d = new THREE.Vector3();
        for (var i = 0; i < N; i++) {
            var y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
            d.set(Math.cos(th) * r, y, Math.sin(th) * r); // earth-local direction
            var land;
            if (L) {
                var phi = Math.atan2(d.z, -d.x); if (phi < 0) phi += Math.PI * 2;
                var px = Math.min(L.W - 1, Math.floor(phi / (Math.PI * 2) * L.W));
                var py = Math.min(L.H - 1, Math.floor(Math.acos(clamp(d.y, -1, 1)) / Math.PI * L.H));
                land = L.data[(py * L.W + px) * 4 + 3] > 0;
            } else land = Math.random() < 0.3;
            if (!land && Math.random() > 0.16) continue;
            var w = d.clone().applyQuaternion(q);              // world direction
            var dot = w.dot(impactDir);
            base.push(w.clone().multiplyScalar(R * 1.01));
            delay.push((1 - dot) * 0.5 + Math.random() * 0.1);
            vel.push(w.clone().multiplyScalar(rand(22, 70) + Math.pow(Math.max(0, dot), 2) * rand(70, 160))
                .add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(12)));
            tint.push(land ? [1, 0.64, 0.23] : [0.32, 0.19, 0.08]);
        }
        var n = base.length;
        var pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
        var cur = base.map(function (b) { return b.clone(); });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        var pts = new THREE.Points(geo, new THREE.PointsMaterial({
            size: 5.4, map: dotTex(), vertexColors: true, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
        }));
        pts.frustumCulled = false;

        return {
            points: pts,
            update: function (dt, t) {
                for (var i = 0; i < n; i++) {
                    var tt = t - delay[i], k, heat;
                    if (tt < 0) {
                        cur[i].copy(base[i]);
                        heat = Math.max(0, 1 + tt / 0.25);        // glows as the wave arrives
                        k = 1;
                    } else {
                        vel[i].multiplyScalar(Math.pow(0.55, dt));
                        cur[i].addScaledVector(vel[i], dt);
                        heat = Math.max(0, 1 - tt / 0.6);
                        k = clamp(1 - (tt - 1.4) / 1.8, 0, 1);
                    }
                    var c = tint[i];
                    col[i * 3] = k * (c[0] + (1 - c[0]) * heat);
                    col[i * 3 + 1] = k * (c[1] + (0.9 - c[1]) * heat);
                    col[i * 3 + 2] = k * (c[2] + (0.65 - c[2]) * heat);
                    pos[i * 3] = cur[i].x; pos[i * 3 + 1] = cur[i].y; pos[i * 3 + 2] = cur[i].z;
                }
                geo.attributes.position.needsUpdate = true;
                geo.attributes.color.needsUpdate = true;
                return t < 4.2;
            }
        };
    }

    // Solid, lumpy chunks of crust (real 3D rocks, glowing hot at first)
    function makeRocks(impactDir, R) {
        var mat = new THREE.MeshPhongMaterial({
            color: 0x6b5a48, emissive: 0xff5a14, emissiveIntensity: 0.7, flatShading: true, shininess: 4, transparent: true
        });
        var group = new THREE.Group();
        var rocks = [];
        for (var i = 0; i < 42; i++) {
            var geo = new THREE.IcosahedronGeometry(1, 1);
            var p = geo.attributes.position, v = new THREE.Vector3();
            var a = [rand(2, 4), rand(2, 4), rand(2, 4)], ph = [rand(0, 6), rand(0, 6), rand(0, 6)], flat = rand(0.55, 0.95);
            for (var j = 0; j < p.count; j++) {
                v.fromBufferAttribute(p, j);
                var f = 1 + 0.32 * Math.sin(a[0] * v.x + ph[0]) * Math.sin(a[1] * v.y + ph[1]) * Math.sin(a[2] * v.z + ph[2]);
                p.setXYZ(j, v.x * f, v.y * f * flat, v.z * f);
            }
            geo.computeVertexNormals();
            var m = new THREE.Mesh(geo, mat);
            var dir = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
            var dot = dir.dot(impactDir);
            m.scale.setScalar(rand(3, 11));
            m.position.copy(dir).multiplyScalar(R * rand(0.7, 0.95));
            m.visible = false;
            group.add(m);
            rocks.push({
                m: m, delay: (1 - dot) * 0.45 + rand(0.05, 0.2),
                vel: dir.multiplyScalar(rand(26, 80) + Math.pow(Math.max(0, dot), 2) * rand(50, 120)),
                spin: new THREE.Vector3(rand(-2, 2), rand(-2, 2), rand(-2, 2))
            });
        }
        return {
            group: group,
            update: function (dt, t) {
                mat.emissiveIntensity = Math.max(0.05, 0.7 * Math.exp(-t * 1.1));
                mat.opacity = clamp(1 - (t - 2.8) / 1.4, 0, 1);
                rocks.forEach(function (r) {
                    if (t < r.delay) return;
                    r.m.visible = true;
                    r.vel.multiplyScalar(Math.pow(0.7, dt));
                    r.m.position.addScaledVector(r.vel, dt);
                    r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
                });
                return t < 4.2;
            }
        };
    }

    /* ---------- the sequence ---------- */

    function start() {
        var E = window.earth3D;
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        run = { E: E, nodes: [], timers: [], effects: [], objects: [], done: false, hidden: [] };
        document.documentElement.classList.add('doom-lock');

        var veil = div('doom-veil');
        var hud = div('doom-hud',
            '<div class="doom-log"></div>' +
            '<div class="doom-reticle"><span></span></div>' +
            '<div class="doom-abort">esc to abort</div>');
        var flash = div('doom-flash');
        var crt = div('doom-crt', '<i class="crt-top"></i><i class="crt-bottom"></i><i class="crt-line"></i>');
        var boot = div('doom-boot', '<pre></pre>');
        var log = hud.querySelector('.doom-log');
        var reticle = hud.querySelector('.doom-reticle');
        var reticleLabel = reticle.querySelector('span');

        function say(text, cls) {
            var line = document.createElement('div');
            if (cls) line.className = cls;
            line.textContent = text;
            log.appendChild(line);
        }

        document.addEventListener('keydown', onKey, true);
        requestAnimationFrame(function () { veil.classList.add('on'); hud.classList.add('on'); });

        var have3D = E && E.scene && E.earth && typeof THREE !== 'undefined' && !reduce;
        if (!have3D) {
            // No WebGL scene (or reduced motion): keep it to the text version
            at(0.4, function () { say('PLANETARY DEFENCE NETWORK', 'doom-head'); });
            at(1.0, function () { say('object 2026-AV inbound. impact certain.'); });
            at(2.2, function () { say('IMPACT', 'doom-red'); flash.classList.add('on'); });
            at(3.0, function () { crt.classList.add('off'); });
            at(4.0, function () { reboot(boot); });
            return;
        }

        // Stage: pull the hero globe full-screen
        var stage = document.getElementById('earth-container');
        run.stage = stage;
        run.cam = E.camera.position.clone();
        stage.classList.add('doom-stage');
        window.dispatchEvent(new Event('resize'));
        E.paused = false;

        // Loop
        var last = performance.now();
        (function loop(now) {
            if (!run || run.done) return;
            var dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            E.paused = false;
            run.effects = run.effects.filter(function (fx) { fx.t += dt; return fx.fn(dt, fx.t) !== false; });
            run.raf = requestAnimationFrame(loop);
        })(last);

        // HUD chatter
        at(0.5, function () { say('PLANETARY DEFENCE NETWORK', 'doom-head'); });
        at(0.9, function () { say('object 2026-AV · class: rude · 31.4 km/s'); });
        at(1.3, function () { say('intercept options: none'); });
        at(1.7, function () { say('probability of impact: 100%', 'doom-red'); });

        // Asteroid run
        var travel = 3.4;
        var impactDir = new THREE.Vector3(-0.42, 0.36, 0.83).normalize();
        var R = (E.earth.geometry.parameters && E.earth.geometry.parameters.radius) || 110;
        var target = impactDir.clone().multiplyScalar(R + 6);
        var from = new THREE.Vector3(-640, 360, -40);
        var rock, trail;

        at(1.4, function () {
            rock = addToScene(makeAsteroid());
            rock.position.copy(from);
            trail = particles(700, 10);
            addToScene(trail.points);
            reticle.classList.add('on');
            var prev = from.clone();
            var screen = new THREE.Vector3();

            every(function (dt, t) {
                var k = clamp(t / travel, 0, 1);
                prev.copy(rock.position);
                rock.position.lerpVectors(from, target, easeInCubic(k) * 0.55 + k * 0.45);
                rock.rotation.x += dt * 2.2;
                rock.rotation.y += dt * 1.4;
                rock.userData.halo.material.opacity = 0.5 + 0.5 * k;
                rock.userData.halo.scale.setScalar(70 + 70 * k);

                var vel = rock.position.clone().sub(prev).divideScalar(Math.max(dt, 1e-3));
                var back = vel.clone().normalize().multiplyScalar(-1);
                for (var i = 0; i < 9; i++) {
                    var jitter = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(9);
                    trail.emit(rock.position.clone().add(jitter), back.clone().multiplyScalar(rand(20, 70)).add(jitter), rand(0.5, 1.1), 1);
                }
                trail.update(dt, 0.97);

                // reticle follows the rock on screen
                screen.copy(rock.position).project(E.camera);
                reticle.style.transform = 'translate(' + ((screen.x + 1) / 2 * window.innerWidth) + 'px,' + ((1 - screen.y) / 2 * window.innerHeight) + 'px)';
                var remain = Math.max(0, travel - t);
                reticleLabel.textContent = '2026-AV  ' + Math.round(remain * 101250).toLocaleString() + ' km  T-' + remain.toFixed(1) + 's';
                reticle.classList.toggle('lock', remain < 1.2);

                if (k >= 1) { impact(); return false; }
            });
        });

        function impact() {
            run.E.scene.remove(rock);
            reticle.classList.remove('on');
            log.innerHTML = '';
            say('IMPACT', 'doom-red doom-big');
            flash.classList.add('on');
            setTimeout(function () { flash.classList.remove('on'); }, 90);

            // keep the trail fading out
            every(function (dt) { return trail.update(dt, 0.95); });

            // camera shake
            var amp = 14;
            every(function (dt, t) {
                amp *= Math.pow(0.08, dt);
                E.camera.position.set(run.cam.x + rand(-1, 1) * amp, run.cam.y + rand(-1, 1) * amp, run.cam.z);
                if (t > 2.6) { E.camera.position.copy(run.cam); return false; }
            });

            // fireball at the impact point
            var fire = addToScene(sprite(fireTex(), 40, 1));
            fire.position.copy(target);
            every(function (dt, t) {
                fire.scale.setScalar(40 + t * 420);
                fire.material.opacity = Math.max(0, 1 - t / 1.3);
                return t < 1.3;
            });

            // two shockwaves: one along the surface, one facing the camera
            [[0, 'surface'], [0.12, 'screen']].forEach(function (cfg) {
                setTimeout(function () {
                    if (!run || run.done) return;
                    var ring = addToScene(new THREE.Mesh(
                        new THREE.RingGeometry(0.965, 1, 128),
                        new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
                    ));
                    ring.position.copy(target);
                    if (cfg[1] === 'surface') ring.lookAt(target.clone().multiplyScalar(2));
                    else ring.lookAt(E.camera.position);
                    every(function (dt, t) {
                        var s = 10 + Math.pow(t, 0.6) * (cfg[1] === 'surface' ? 330 : 520);
                        ring.scale.set(s, s, s);
                        ring.material.opacity = Math.max(0, 0.9 * (1 - t / 1.6));
                        return t < 1.6;
                    });
                }, cfg[0] * 1000);
            });

            // debris thrown off the surface
            var debris = particles(900, 6);
            addToScene(debris.points);
            for (var i = 0; i < 900; i++) {
                var v = impactDir.clone().multiplyScalar(rand(30, 260))
                    .add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(rand(20, 140)));
                debris.emit(target, v, rand(1.2, 3.2), rand(0.7, 1.2));
            }
            every(function (dt) { return debris.update(dt, 0.985); });

            // the planet comes apart: crust heats, dots lift off in a wave, core collapses and flashes
            setTimeout(function () {
                if (!run || run.done) return;
                say('core breach', 'doom-red');
                var R = (E.earth.geometry.parameters && E.earth.geometry.parameters.radius) || 110;
                E.earth.visible = false;
                (E.satellites || []).forEach(function (s) { if (s.group) { s.group.visible = false; run.hidden.push(s.group); } });

                // the planet's dark body, which shrinks and glows as it collapses
                var body = addToScene(new THREE.Mesh(
                    new THREE.SphereGeometry(R * 0.985, 64, 48),
                    new THREE.MeshPhongMaterial({ color: 0x15110c, emissive: 0xd9480f, emissiveIntensity: 0.12, shininess: 2 })
                ));
                var dust = makeDust(E, impactDir, R);
                addToScene(dust.points);
                var rocks = makeRocks(impactDir, R);
                addToScene(rocks.group);
                var light = addToScene(new THREE.PointLight(0xff8a3a, 0, 1400));
                var core = addToScene(sprite(fireTex(), 10, 0));
                var flashed = false;

                every(function (dt, t) {
                    dust.update(dt, t);
                    rocks.update(dt, t);
                    // body: heats up, then collapses between 0.35s and 1.3s
                    var c = clamp((t - 0.35) / 0.95, 0, 1);
                    body.scale.setScalar(Math.max(0.001, 1 - c * c * c));
                    body.material.emissiveIntensity = 0.12 + 0.9 * c * c; // dark, glows only as it is crushed
                    body.visible = c < 1;
                    if (c >= 1 && !flashed) {
                        flashed = true;
                        flash.classList.add('on');
                        setTimeout(function () { flash.classList.remove('on'); }, 60);
                    }
                    // core flash after the collapse
                    var f = t - 1.3;
                    if (f > 0) {
                        core.scale.setScalar(60 + f * 620);
                        core.material.opacity = Math.max(0, 1 - f / 1.3);
                        light.intensity = Math.max(0, 4 * Math.exp(-f * 1.4));
                    } else {
                        light.intensity = t * 1.2;
                    }
                    return t < 4.3;
                });
            }, 350);

            setTimeout(function () { if (run && !run.done) say('planet integrity: 0%', 'doom-red'); }, 1900);

            // CRT off, then reboot
            setTimeout(function () { if (run && !run.done) crt.classList.add('off'); }, 4400);
            setTimeout(function () { if (run && !run.done) reboot(boot); }, 5500);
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

    function onKey(e) {
        if (e.key === 'Escape' && run && !run.done) {
            e.preventDefault();
            e.stopPropagation();
            finish(false);
        }
    }

    function finish(completed) {
        if (!run || run.done) return;
        var r = run;
        r.done = true;
        r.timers.forEach(clearTimeout);
        cancelAnimationFrame(r.raf);
        document.removeEventListener('keydown', onKey, true);

        var E = r.E;
        if (E && E.scene) {
            r.objects.forEach(function (o) { E.scene.remove(o); });
            if (E.earth) E.earth.visible = true;
            r.hidden.forEach(function (g) { g.visible = true; });
            if (r.cam) E.camera.position.copy(r.cam);
        }
        if (r.stage) {
            r.stage.classList.remove('doom-stage');
            window.dispatchEvent(new Event('resize'));
        }
        document.documentElement.classList.remove('doom-lock');

        r.nodes.forEach(function (n) { n.classList.add('fade'); });
        setTimeout(function () { r.nodes.forEach(function (n) { n.remove(); }); }, 900);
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
