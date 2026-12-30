/* ==========================================================================
   lunar.js: the `lunar` command (also `moon`, `luna`).

   One continuous shot. It opens on the Moon exactly as it is lit right now,
   pulls back past the Earth, lets the next month run at one day per second,
   then returns to the present and stays there, live, until closed.

   Positions, lighting and the Moon's wobble come from js/sky.js. Sizes are to
   scale; the distance is shortened. Imagery (NASA LRO colour and elevation,
   Earth by day and night, about 2.6 MB) loads only when this runs.
   ========================================================================== */
(function () {
    'use strict';

    var NASA = 'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/svs/a000000/a004700/a004720/';
    var EARTH = 'https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/img/';
    var MOON_R = 0.2727, DAY = 86400000, RAD = Math.PI / 180;
    var HOLD = 7, PULL = 9, RAMP = 5, BACK = 9; // seconds
    var LAP = Sky.SYNODIC / DAY + RAMP;         // one day per second, plus easing in and out
    var LAP0 = HOLD + PULL - 1.5, LAP1 = LAP0 + LAP, END = LAP1 + BACK - 1;
    var run = null;

    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function ease(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); }
    function mix(a, b, k) { return a + (b - a) * k; }
    function wrap180(d) { return ((d % 360) + 540) % 360 - 180; }
    // seconds into the lap -> days: speeds up gently, holds one day per second, slows down gently
    function days(t) {
        var ramp = function (x) { return RAMP * (x * x * x - x * x * x * x / 2); };
        t = clamp(t, 0, LAP);
        if (t < RAMP) return ramp(t / RAMP);
        if (t > LAP - RAMP) return LAP - RAMP - ramp((LAP - t) / RAMP);
        return t - RAMP / 2;
    }
    function day(ms, opts) { return new Intl.DateTimeFormat('en-GB', opts || { day: 'numeric', month: 'long', year: 'numeric' }).format(ms); }

    /* ---------- shaders ---------- */

    var VERT = 'varying vec2 vUv; varying vec3 vL, vW; void main(){ vUv = uv; vL = normalize(position); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    var GRADE = 'vec3 grade(vec3 c){ c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }';

    var MOON_FRAG = [
        'uniform sampler2D uMap, uRelief; uniform vec3 uSun; uniform float uShine, uDim, uDeep; uniform mat3 uRot; varying vec2 vUv; varying vec3 vL, vW;', GRADE,
        'float hgt(vec2 p){ return texture2D(uRelief, p).r; }',
        'void main(){',
        '  vec3 n = normalize(vL), E = normalize(cross(vec3(0., 1., 0.), n)), N = cross(n, E);',
        '  float cl = max(.12, length(n.xz)); vec2 e = vec2(1.1 / 1024., 1.1 / 512.);',
        // slope of the ground, from the elevation map and a wider look to hide its 8-bit steps
        '  float gx = (hgt(vUv + vec2(e.x, 0.)) - hgt(vUv - vec2(e.x, 0.))) * .65 + (hgt(vUv + vec2(e.x * 2.4, 0.)) - hgt(vUv - vec2(e.x * 2.4, 0.))) * .146;',
        '  float gy = (hgt(vUv + vec2(0., e.y)) - hgt(vUv - vec2(0., e.y))) * .65 + (hgt(vUv + vec2(0., e.y * 2.4)) - hgt(vUv - vec2(0., e.y * 2.4))) * .146;',
        '  vec3 alb = pow(texture2D(uMap, vUv).rgb, vec3(2.2)); float lum = dot(alb, vec3(.3, .6, .1));',
        '  vec3 g = uRot * normalize(n - uDeep * (gx / (2. * e.x * 6.2832 * cl) * E + gy / (2. * e.y * 3.1416) * N));',
        '  vec3 G = uRot * n, V = normalize(cameraPosition - vW);',
        '  float mu0 = max(0., dot(g, uSun)), mu = max(.05, dot(G, V)), up = dot(G, uSun);',
        // regolith scatters straight back: no soft falloff towards the edge, as on the real full moon
        '  float lit = 2.1 * mu0 / (mu0 + mu) * smoothstep(-.03, .10, up) * mix(1., .72 + .28 * mu, .5);',
        '  alb = mix(vec3(lum), alb, .75) * mix(.55, 1.12, smoothstep(.08, .62, lum));',
        '  vec3 col = alb * lit * vec3(1.02, .985, .93) * 1.08;',
        '  col += alb * uShine * max(0., dot(G, normalize(-vW)) * .8 + .2) * vec3(.55, .75, 1.05);', // sunlight bounced off the Earth
        '  gl_FragColor = vec4(grade(col) * uDim, uDim);',
        '}'].join('\n');

    var EARTH_FRAG = [
        'uniform sampler2D uDay, uNight; uniform vec3 uSun; uniform mat3 uRot; uniform float uTime, uReal; varying vec2 vUv; varying vec3 vL, vW;', GRADE,
        'float h1(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
        'float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y), mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }',
        'float fbm(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * vn(p); p = p * 2.07 + 3.1; a *= .5; } return v; }',
        'float cloud(vec3 n){ vec3 p = n * vec3(2.3, 4.6, 2.3) + 7. + uTime * .004; float w = fbm(p), x = fbm(p * 1.9 + w * 2.6), f = fbm(p * 4.3 + vec3(x * 2.2, w, -x * 2.)); float band = .06 * cos(n.y * 11.) - .05 * exp(-pow((abs(n.y) - .42) / .12, 2.)); return smoothstep(.50, .86, x * .62 + f * .46 + band) * (.55 + .7 * f); }',
        'void main(){',
        '  vec3 n = normalize(vL), G = uRot * n, V = normalize(cameraPosition - vW), H = normalize(uSun + V); float g = dot(G, uSun);',
        '  vec3 d = pow(texture2D(uDay, vUv).rgb, vec3(2.2)), c = pow(texture2D(uNight, vUv).rgb, vec3(2.2));',
        '  if (uReal < .5) { gl_FragColor = vec4(grade(d * (max(0., g) * 2.4 + .08)), 1.); return; }',
        '  float sea = smoothstep(.0, .03, d.b - max(d.r, d.g) * .95), cl = clamp(cloud(n), 0., 1.);',
        '  vec3 sun = 2.6 * exp(-vec3(.05, .12, .29) / (max(g, 0.) + .085)) * smoothstep(-.05, .10, g);',
        '  vec3 col = pow(d, vec3(1.12)) * 1.15 * (sun * max(0., g) + vec3(.006, .010, .020));',
        '  col += sea * sun * (pow(max(0., dot(G, H)), 160.) * .10 + pow(max(0., dot(G, H)), 26.) * .018) * (1. - cl);',
        '  col += vec3(1., .66, .34) * max(0., dot(c, vec3(.4, .4, .2)) - .035) * 3.0 * smoothstep(.05, -.12, g) * (1. - cl * .8);',
        '  col = mix(col, vec3(.62) * sun * (.25 + .75 * max(0., g + .1)) + vec3(.004, .005, .007), cl * .92);',
        '  float rim = pow(1. - max(0., dot(G, V)), 3.2); col += vec3(.18, .42, 1.) * rim * .75 * smoothstep(-.18, .45, g);',
        '  gl_FragColor = vec4(grade(col), 1.);',
        '}'].join('\n');

    var AIR_FRAG = 'uniform vec3 uSun; varying vec2 vUv; varying vec3 vL, vW; void main(){ vec3 n = normalize(vW), V = normalize(cameraPosition - vW); float a = pow(smoothstep(0., .34, -dot(n, V)), 3.4) * smoothstep(-.28, .5, dot(n, uSun)); gl_FragColor = vec4(vec3(.30, .58, 1.) * a, a); }';
    var PATH_FRAG = 'uniform float uHead, uShow, uBody; varying vec2 vUv; varying vec3 vL, vW; void main(){ float b = uHead - vUv.x, a = .20 + step(0., b) * (.20 + .75 * exp(-b * 7.)); a *= uShow * smoothstep(uBody * .9, uBody * 1.5, abs(b)); gl_FragColor = vec4(vec3(1., .74, .40) * a, a); }';

    /* ---------- textures ---------- */

    function image(url) {
        return new Promise(function (ok, no) {
            var timer = setTimeout(function () { no(new Error('slow')); }, 12000);
            new THREE.TextureLoader().setCrossOrigin('anonymous').load(url, function (t) { clearTimeout(timer); ok(t); }, undefined, function () { clearTimeout(timer); no(new Error('image')); });
        });
    }
    function flat(v) { var t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; }

    /* ---------- the scene ---------- */

    function build(canvas) {
        var T = THREE, renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
        renderer.setClearColor(0x030304, 1);
        renderer.autoClear = false;
        var scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.05, 900), eye = new T.PerspectiveCamera(3, 1, 0.5, 60);
        eye.layers.set(1);
        var sun = { value: new T.Vector3(1, 0, 0) };
        var junk = [];
        function mat(frag, uniforms, more) {
            uniforms.uSun = sun;
            var m = new T.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: frag, uniforms: uniforms }, more || {}));
            junk.push(m); return m;
        }
        function mesh(g, m) { junk.push(g); var o = new T.Mesh(g, m); scene.add(o); return o; }
        var glow = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };

        var moon = mesh(new T.SphereGeometry(MOON_R, 160, 96), mat(MOON_FRAG, { uMap: { value: null }, uRelief: { value: flat(128) }, uShine: { value: 0 }, uDim: { value: 1 }, uDeep: { value: 0.019 }, uRot: { value: new T.Matrix3() } }));
        moon.layers.enable(1);
        var earth = mesh(new T.SphereGeometry(1, 128, 80), mat(EARTH_FRAG, { uDay: { value: null }, uNight: { value: flat(0) }, uTime: { value: 0 }, uReal: { value: 0 }, uRot: { value: new T.Matrix3() } }));
        var air = mesh(new T.SphereGeometry(1.045, 96, 64), mat(AIR_FRAG, {}, Object.assign({ side: T.BackSide }, glow)));
        earth.visible = air.visible = false;

        // stars: mostly faint, a few bright, slightly warm or cool. Seeded, so the sky never jumps
        var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        var sp = [], sc = [];
        for (var i = 0; i < 2600; i++) {
            var z = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z), b = 0.20 + 0.80 * Math.pow(rnd(), 5), w = rnd() * 0.25;
            sp.push(r * Math.cos(a) * 400, z * 400, r * Math.sin(a) * 400); sc.push(b, b * (1 - w * 0.4), b * (1 - w));
        }
        var sg = new T.BufferGeometry(), sm = new T.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, depthWrite: false });
        sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
        scene.add(new T.Points(sg, sm)); junk.push(sg, sm);

        return {
            renderer: renderer, scene: scene, cam: cam, eye: eye, sun: sun, moon: moon, earth: earth, air: air, junk: junk, glow: glow, mat: mat, mesh: mesh,
            dispose: function () {
                junk.forEach(function (j) { if (j.uniforms) Object.keys(j.uniforms).forEach(function (k) { var v = j.uniforms[k].value; if (v && v.isTexture && !v.shared) v.dispose(); }); j.dispose(); });
                renderer.dispose();
                if (renderer.forceContextLoss) renderer.forceContextLoss();
            }
        };
    }

    /* ---------- the sequence ---------- */

    function start() {
        var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var me = run = { done: false, nodes: [] };
        document.documentElement.classList.add('lunar-lock');
        if (window.earth3D) window.earth3D.paused = true; // hand the GPU over

        var root = document.createElement('div');
        root.id = 'lunar';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'The Moon, now and over the next month');
        root.innerHTML = '<canvas aria-hidden="true"></canvas><div class="lunar-wait">finding the Moon</div>' +
            '<div class="lunar-marks" aria-hidden="true"></div>' +
            '<div class="lunar-eye" aria-hidden="true"><span>seen from Earth</span></div>' +
            '<div class="lunar-text"><p class="lunar-when"></p><h2 class="lunar-phase"><span></span></h2><p class="lunar-data"></p><p class="lunar-note"></p></div>' +
            '<div class="lunar-keys"><button type="button" class="lunar-again">again</button><button type="button" class="lunar-close">' + (window.matchMedia('(hover: none)').matches ? 'close' : 'esc: close') + '</button></div>' +
            '<i class="lunar-bar"></i>';
        document.body.appendChild(root);
        me.root = root;
        var q = function (s) { return root.querySelector(s); };
        var when = q('.lunar-when'), phase = q('.lunar-phase'), dataLine = q('.lunar-data'), note = q('.lunar-note'), eyeRing = q('.lunar-eye'), bar = q('.lunar-bar'), marks = q('.lunar-marks');

        me.keys = function (e) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
            else if (e.key === '`') { e.preventDefault(); e.stopPropagation(); }
        };
        document.addEventListener('keydown', me.keys, true);
        q('.lunar-close').addEventListener('click', finish);
        requestAnimationFrame(function () { root.classList.add('on'); q('.lunar-close').focus({ preventScroll: true }); });

        var S;
        try { S = build(q('canvas')); } catch (err) { finish(); if (window.showNotification) window.showNotification('Lunar', 'This needs WebGL, which this browser has turned off.', 5000); return; }
        me.scene = S;

        // imagery: the Moon first, the Earth while we look at it. Each has a stand-in from the hero globe
        var hero = window.earth3D, earthReady = false, moonReady = false;
        function shared(t) { if (t) t.shared = true; return t; }
        function tune(t) { t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; return t; }
        image(NASA + 'lroc_color_2k.jpg?w=2048&h=1024').then(tune).catch(function () { return hero && hero.moon ? shared(hero.moon.material.map) : flat(150); }).then(function (t) {
            S.moon.material.uniforms.uMap.value = t; moonReady = true;
        });
        image(NASA + 'ldem_3_8bit.jpg?w=1024&h=512').then(tune).then(function (t) { S.moon.material.uniforms.uRelief.value = t; }).catch(function () { /* smooth moon */ });
        Promise.all([image(EARTH + 'earth-blue-marble.jpg').then(tune), image(EARTH + 'earth-night.jpg').then(tune)]).then(function (t) {
            var u = S.earth.material.uniforms; u.uDay.value = t[0]; u.uNight.value = t[1]; u.uReal.value = 1;
        }).catch(function () { S.earth.material.uniforms.uDay.value = hero && hero.earth ? shared(hero.earth.material.map) : flat(60); }).then(function () { earthReady = true; });

        /* ---------- layout ---------- */
        var vw, vh, tall, gap, ratio = Math.min(window.devicePixelRatio || 1, 2), ring = { x: 0, y: 0, s: 0 };
        function size() {
            vw = window.innerWidth; vh = window.innerHeight; tall = vw / vh < 0.9;
            gap = tall ? 3.1 : 4.5; // the shortened Earth-Moon distance, in Earth radii
            S.renderer.setPixelRatio(ratio); S.renderer.setSize(vw, vh, false);
            S.cam.aspect = vw / vh;
            var b = eyeRing.getBoundingClientRect(); ring = { x: b.left, y: vh - b.bottom, s: b.width };
        }
        size();
        me.resize = function () { size(); if (S.path) layPath(); };
        window.addEventListener('resize', me.resize);

        /* ---------- the month ahead ---------- */
        var t0 = Date.now(), AZ = 180, camSide, labels = [];
        function place(f) { return new THREE.Vector3(f.moon[0], f.moon[1], f.moon[2]).multiplyScalar(gap * f.sky.moon.dist / 384400); }
        function layPath() {
            if (S.path) { S.scene.remove(S.path); S.path.geometry.dispose(); }
            var pts = [];
            for (var i = 0; i <= 240; i++) pts.push(place(Sky.frame(t0 + i / 240 * Sky.SYNODIC, AZ)));
            var curve = new THREE.CatmullRomCurve3(pts);
            curve.getPointAt = curve.getPoint; curve.getTangentAt = curve.getTangent; // step by time, not by length
            S.pathMat = S.pathMat || S.mat(PATH_FRAG, { uHead: { value: 0 }, uShow: { value: 0 }, uBody: { value: 0.01 } }, S.glow);
            S.pathMat.uniforms.uBody.value = MOON_R / (2 * Math.PI * gap); // stop at the Moon's edge
            S.path = S.mesh(new THREE.TubeGeometry(curve, 720, tall ? 0.008 : 0.0075, 6, false), S.pathMat);
        }
        function begin() {
            t0 = Date.now();
            layPath();
            // watch from about 55 degrees off the Sun, on whichever side swings well clear of the Moon
            var el = Sky.at(t0).moon.elong, a = wrap180(55 - el), b = wrap180(-55 - el);
            camSide = Math.min(Math.abs(a), Math.abs(b)) < 50 ? (Math.abs(a) > Math.abs(b) ? a : b) : (Math.abs(a) < Math.abs(b) ? a : b);
            marks.innerHTML = '';
            labels = [[0, 'New'], [90, 'First quarter'], [180, 'Full'], [270, 'Last quarter']].map(function (p) {
                var ms = Sky.next(t0, p[0]), d = document.createElement('div');
                d.innerHTML = '<b>' + p[1] + '</b>' + day(ms, { day: 'numeric', month: 'short' });
                marks.appendChild(d);
                return { el: d, ms: ms, at: function () { return place(Sky.frame(ms, AZ)); } };
            });
        }
        begin();

        /* ---------- every frame ---------- */
        var clock = calm ? END : 0, drift = 0, last = 0, slow = 0, shown = '', T = THREE;
        var v = new T.Vector3(), moonAt = new T.Vector3(), qE = new T.Quaternion(), qM = new T.Quaternion(), qb = new T.Quaternion(), look = new T.Vector3(), north = new T.Vector3();
        function quat(o, a) { return o.set(a[0], a[1], a[2], a[3]); }

        q('.lunar-again').addEventListener('click', function () { clock = 0; begin(); root.classList.remove('is-live'); });

        me.raf = requestAnimationFrame(function frame(now) {
            if (me.done) return;
            me.raf = requestAnimationFrame(frame);
            var dt = clamp((now - (last || now)) / 1000, 0, 0.1); last = now;
            if (!moonReady) return;
            root.classList.add('is-ready');
            if (!calm) clock = Math.min(clock + Math.min(dt, 0.05), earthReady ? END : Math.max(clock, HOLD - 0.05));
            drift += dt;
            slow = slow * 0.95 + dt * 50;
            if (drift > 3 && slow > 30 && ratio > 1) { ratio = 1; slow = 0; size(); }

            // when are we, and where is everything
            var real = Date.now(), inLap = clock > LAP0 && clock < LAP1, gone = days(clock - LAP0), home = ease(LAP1 - 0.5, LAP1 + 4.5, clock);
            var past = clock >= LAP0, simMs = past && home < 1 ? t0 + gone * DAY : real;
            var f = Sky.frame(simMs, AZ, past && home < 1 ? turned(simMs, gone) : null);
            moonAt.copy(place(f)); quat(qE, f.earthQ); quat(qM, f.moonQ);
            if (home > 0 && home < 1) { // slide from the end of the month back to the present
                var r = Sky.frame(real, AZ);
                moonAt.lerp(place(r), home); qE.slerp(quat(qb, r.earthQ), home); qM.slerp(quat(qb, r.moonQ), home);
            }
            S.moon.position.copy(moonAt); S.moon.quaternion.copy(qM); S.earth.quaternion.copy(qE);
            var mu = S.moon.material.uniforms, eu = S.earth.material.uniforms;
            mu.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(qM));
            eu.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(qE));
            S.sun.value.set(f.sun[0], f.sun[1], f.sun[2]);
            mu.uShine.value = 0.030 * (1 - f.sky.moon.lit);
            eu.uTime.value = drift;

            // the camera: close on the Moon, round the Earth and out, and home again
            var u = clock < LAP1 ? ease(HOLD, HOLD + PULL, clock) : 1 - ease(LAP1, END, clock), raw = clock < LAP1 ? clamp((clock - HOLD) / PULL, 0, 1) : 1 - clamp((clock - LAP1) / (END - LAP1), 0, 1);
            var swing = ease(0, 0.80, raw), out = ease(0.06, 1, raw), turn = ease(0.30, 0.95, raw);
            var mAz = Math.atan2(-moonAt.z, moonAt.x) / RAD, mEl = Math.asin(moonAt.y / moonAt.length()) / RAD;
            var startAz = inLap || (clock >= LAP1) ? homeAz() : mAz;
            var near = gap - 1.42, far = tall ? 3.8 / (Math.tan(15 * RAD) * S.cam.aspect) : Math.max(12.6, 5.5 / (Math.tan(15 * RAD) * S.cam.aspect));
            var lapK = clamp((clock - LAP0) / LAP, 0, 1), az = mix(mix(startAz, mAz, clock >= LAP1 ? 1 - swing : 0), startAz + camSide + 26 * (ease(0, 1, lapK) - 0.5) * (swing), swing);
            var pos = Sky.dir(az, mix(mEl, tall ? 36 : 18, swing)), dist = mix(1.42 + 0.10 * Math.sin(drift * 0.10), far, out);
            S.cam.position.set(pos[0], pos[1], pos[2]).multiplyScalar(dist);
            north.set.apply(north, Sky.turn([Math.sin(-f.sky.eps * RAD / 2), 0, 0, Math.cos(f.sky.eps * RAD / 2)], [0, 1, 0])).applyAxisAngle(v.set(0, 1, 0), (AZ - f.sky.sun.lon) * RAD);
            S.cam.up.copy(north).lerp(v.set(0, 1, 0), swing).normalize();
            look.copy(moonAt).multiplyScalar(1 - turn);
            var fill = tall ? 0.36 * S.cam.aspect / 0.46 : 0.56; // how much of the frame height the Moon takes, close up
            S.cam.fov = mix(2 * Math.atan(MOON_R / (near * fill)) / RAD, 30, out);
            S.cam.updateProjectionMatrix();
            S.cam.lookAt(look);
            // leave room for the words
            S.cam.setViewOffset(vw, vh, tall ? 0 : -vw * 0.13 * (1 - turn), vh * (tall ? 0.06 : 0.12 * turn), vw, vh);

            S.earth.visible = S.air.visible = earthReady && raw > 0.02;
            S.pathMat.uniforms.uShow.value = ease(0.45, 1, raw) * (1 - ease(LAP1 - 1, LAP1 + 3, clock));
            S.pathMat.uniforms.uHead.value = gone / (Sky.SYNODIC / DAY);

            S.renderer.setViewport(0, 0, vw, vh); S.renderer.setScissorTest(false);
            S.renderer.clear(); mu.uDim.value = 1;
            S.renderer.render(S.scene, S.cam);

            // the small view: the same Moon from the Earth's side, wobble and changing size included
            var peek = ease(0.35, 0.9, raw);
            eyeRing.style.opacity = peek.toFixed(3);
            if (peek > 0.01) {
                S.eye.position.copy(moonAt).normalize().multiplyScalar(moonAt.length() - 13.2 * f.sky.moon.dist / 384400);
                S.eye.up.copy(north); S.eye.lookAt(moonAt); S.eye.updateMatrixWorld();
                S.renderer.setViewport(ring.x, ring.y, ring.s, ring.s); S.renderer.setScissor(ring.x, ring.y, ring.s, ring.s); S.renderer.setScissorTest(true);
                S.renderer.clearDepth(); mu.uDim.value = peek;
                S.renderer.render(S.scene, S.eye);
            }

            words(f.sky, home, past && home < 0.5, raw);
        });

        function homeAz() { return Math.atan2(-place0().z, place0().x) / RAD; }
        var p0 = null, p0t = 0;
        function place0() { if (!p0 || p0t !== t0 + gap) { p0 = place(Sky.frame(t0, AZ)); p0t = t0 + gap; } return p0; }
        // the Earth really turns once per second here; slowed to two turns so it can be watched
        function turned(ms, gone) { var a = Sky.at(t0), b = Sky.at(ms); return a.gmst + wrap180(b.sun.lon - a.sun.lon) + 720 * gone / (Sky.SYNODIC / DAY); }

        function words(sky, home, future, raw) {
            var m = sky.moon, name = Sky.phaseName(m.elong, future ? 11 : 0); // at a day per second, let the named phases linger
            when.textContent = future ? day(sky.ms) : 'Right now, ' + day(Date.now(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
            if (name !== shown) { // old name lifts out, new one rises in
                var old = phase.lastElementChild, s = document.createElement('span');
                s.textContent = name;
                if (old && shown) { old.className = 'out'; setTimeout(function () { old.remove(); }, 700); s.className = 'in'; } else if (old) old.remove();
                phase.appendChild(s); shown = name;
            }
            dataLine.textContent = (m.lit * 100).toFixed(future ? 0 : 1) + '% lit   ' + Math.round(m.dist).toLocaleString('en') + ' km away';
            note.textContent = future && raw > 0.5 ? 'One second is one day. Distance shortened, Earth\'s spin slowed.' : clock >= END ? 'Live. Next full moon ' + day(Sky.next(t0, 180), { day: 'numeric', month: 'long' }) + '.' : '';
            note.classList.toggle('on', !!note.textContent);
            bar.style.transform = 'scaleX(' + clamp(days(clock - LAP0) / (Sky.SYNODIC / DAY), 0, 1).toFixed(4) + ')';
            bar.style.opacity = future ? 1 : 0;
            root.classList.toggle('is-live', clock >= END && !calm);

            var show = S.pathMat.uniforms.uShow.value;
            labels.forEach(function (l) {
                v.copy(l.at()).multiplyScalar(tall ? 1.18 : 1.14).project(S.cam);
                l.el.style.transform = 'translate(' + clamp((v.x + 1) / 2 * vw, 44, vw - 44).toFixed(1) + 'px,' + ((1 - v.y) / 2 * vh).toFixed(1) + 'px) translate(-50%,-50%)';
                var close = Math.abs(sky.ms - l.ms) / DAY;
                l.el.style.opacity = (show * (future ? mix(1, 0.42, clamp(close / 2.5, 0, 1)) : 0.42)).toFixed(3);
            });
        }
    }

    function finish() {
        if (!run || run.done) return;
        var r = run;
        r.done = true;
        cancelAnimationFrame(r.raf);
        document.removeEventListener('keydown', r.keys, true);
        if (r.resize) window.removeEventListener('resize', r.resize);
        document.documentElement.classList.remove('lunar-lock');
        r.root.classList.remove('on');
        setTimeout(function () { if (r.scene) r.scene.dispose(); r.root.remove(); }, 800);
        var stage = document.getElementById('earth-container');
        if (window.earth3D && stage) { var b = stage.getBoundingClientRect(); window.earth3D.paused = b.bottom < 0 || b.top > window.innerHeight; }
        run = null;
    }

    window.runLunar = function () {
        if (run || document.documentElement.classList.contains('doom-lock') || typeof THREE === 'undefined') return false;
        if (window.terminal) window.terminal.hideTerminal();
        start();
        return true;
    };
    // what the terminal prints while the view opens
    window.runLunar.tonight = function () {
        var now = Date.now(), m = Sky.at(now).moon, o = { day: 'numeric', month: 'long' };
        return '<span class="avin-terminal-info">' + Sky.phaseName(m.elong) + ', ' + (m.lit * 100).toFixed(1) + '% lit, ' + Math.round(m.dist).toLocaleString('en') + ' km away.</span><br>' +
            '<span class="t-dim">Next new moon ' + day(Sky.next(now, 0), o) + ', next full moon ' + day(Sky.next(now, 180), o) + '.</span>';
    };
})();
