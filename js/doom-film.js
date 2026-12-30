/* ==========================================================================
   doom-film.js: the picture half of the `destroy` easter egg.

   A small film renderer on top of Three.js r128 (WebGL2 only). Loaded on
   demand by doom.js, so it costs nothing until somebody ends the world.

   Every frame is a pure function of time: film.render(t). There is no
   simulation state, so any moment can be jumped to and inspected.

   How a frame is made:
     1. scene    satellite-textured crust (pre-fractured), molten core,
                 asteroid, debris, incandescent ejecta        -> HDR + depth
     2. volume   ray-marched fireball, ejecta curtain, fire front, dust
     3. compose  scene + volume + single-scattering atmosphere
     4. lens     bloom chain, anamorphic streak
     5. grade    exposure, ACES film curve, FXAA, grain, vignette, 2.39:1 bars

   Units: 1 = one Earth radius. The world frame is the Earth-fixed frame.
   ========================================================================== */
(function () {
    'use strict';

    var T = window.THREE;

    /* ---------- the cut sheet (seconds) ---------- */
    var IMPACT = 6.6;          // contact
    var CUT = 4.55;            // approach shot -> limb shot
    var BREAK = 5.0;           // after impact: the crust lets go
    var FLASH = 9.9;           // after impact: the core goes
    var DURATION = IMPACT + FLASH + 0.9;

    /* ---------- maths helpers ---------- */
    function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
    function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
    function mix(a, b, t) { return a + (b - a) * t; }
    // lon/lat in degrees -> unit vector, matching an equirectangular map
    function geo(lon, lat) {
        var p = (lon + 180) * Math.PI / 180, l = lat * Math.PI / 180;
        return new T.Vector3(-Math.cos(p) * Math.cos(l), Math.sin(l), Math.sin(p) * Math.cos(l));
    }
    // repeatable randomness: the film is the same every time
    function rng(seed) {
        return function () {
            seed |= 0; seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    var IMP = geo(66, 3);         // Arabian Sea, just past the terminator
    var SUN = geo(-60, 17);

    /* ---------- noise ---------- */
    function perlin(seed) {
        var r = rng(seed), p = new Uint8Array(512), i, j, t;
        for (i = 0; i < 256; i++) p[i] = i;
        for (i = 255; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = p[i]; p[i] = p[j]; p[j] = t; }
        for (i = 0; i < 256; i++) p[256 + i] = p[i];
        function f(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
        function g(h, x, y, z) {
            h &= 15;
            var u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
            return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
        }
        return function (x, y, z, per) {
            per = per || 256;
            var X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
            x -= X; y -= Y; z -= Z;
            var X1 = ((X + 1) % per + per) % per, Y1 = ((Y + 1) % per + per) % per, Z1 = ((Z + 1) % per + per) % per;
            X = (X % per + per) % per; Y = (Y % per + per) % per; Z = (Z % per + per) % per;
            var u = f(x), v = f(y), w = f(z);
            function h(a, b, c) { return p[p[p[a & 255] + (b & 255)] + (c & 255)]; }
            var a = g(h(X, Y, Z), x, y, z), b = g(h(X1, Y, Z), x - 1, y, z), c = g(h(X, Y1, Z), x, y - 1, z), d = g(h(X1, Y1, Z), x - 1, y - 1, z);
            var a1 = g(h(X, Y, Z1), x, y, z - 1), b1 = g(h(X1, Y, Z1), x - 1, y, z - 1), c1 = g(h(X, Y1, Z1), x, y - 1, z - 1), d1 = g(h(X1, Y1, Z1), x - 1, y - 1, z - 1);
            var l0 = mix(mix(a, b, u), mix(c, d, u), v), l1 = mix(mix(a1, b1, u), mix(c1, d1, u), v);
            return mix(l0, l1, w);
        };
    }

    function yieldNow() { return new Promise(function (r) { setTimeout(r, 0); }); }

    // 64^3 tileable volume. R: perlin fbm, G: billowy (inverted worley), B: finer perlin, A: ridges
    function noiseVolume() {
        var N = 64, out = new Uint16Array(N * N * N * 4), half = T.DataUtils.toHalfFloat;
        var n1 = perlin(11), n2 = perlin(47), n3 = perlin(93);
        var fr = [4, 8, 16], cells = fr.map(function (f) {
            var r = rng(f * 77), a = new Float32Array(f * f * f * 3);
            for (var i = 0; i < a.length; i++) a[i] = r();
            return a;
        });
        function worley(x, y, z, f, pts) {
            x *= f; y *= f; z *= f;
            var X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), m = 9;
            for (var k = -1; k < 2; k++) for (var j = -1; j < 2; j++) for (var i = -1; i < 2; i++) {
                var o = (((Z + k + f) % f) * f * f + ((Y + j + f) % f) * f + ((X + i + f) % f)) * 3;
                var dx = X + i + pts[o] - x, dy = Y + j + pts[o + 1] - y, dz = Z + k + pts[o + 2] - z;
                var d = dx * dx + dy * dy + dz * dz;
                if (d < m) m = d;
            }
            return 1 - Math.sqrt(m);
        }
        var z = 0;
        function slab() {
            for (var end = Math.min(N, z + 6); z < end; z++) for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
                var u = x / N, v = y / N, w = z / N, o = (z * N * N + y * N + x) * 4;
                var a = n1(u * 4, v * 4, w * 4, 4) + 0.5 * n1(u * 8, v * 8, w * 8, 8) + 0.25 * n1(u * 16, v * 16, w * 16, 16);
                var g = 0.6 * worley(u, v, w, 4, cells[0]) + 0.28 * worley(u, v, w, 8, cells[1]) + 0.12 * worley(u, v, w, 16, cells[2]);
                var b = n2(u * 8, v * 8, w * 8, 8) + 0.5 * n2(u * 16, v * 16, w * 16, 16);
                var r = 1 - Math.abs(n3(u * 4, v * 4, w * 4, 4)) * 2.2, r2 = 1 - Math.abs(n3(u * 9 + 3, v * 9, w * 9, 9)) * 2.2;
                out[o] = half(clamp(a * 0.62 + 0.5, 0, 1));
                out[o + 1] = half(clamp((g - 0.25) * 1.7, 0, 1));
                out[o + 2] = half(clamp(b * 0.68 + 0.5, 0, 1));
                out[o + 3] = half(clamp(r * 0.65 + r2 * 0.35, 0, 1));
            }
            return z < N ? yieldNow().then(slab) : null;
        }
        return Promise.resolve(slab()).then(function () {
            var t = new T.DataTexture3D(out, N, N, N);
            t.format = T.RGBAFormat; t.type = T.HalfFloatType;
            t.minFilter = t.magFilter = T.LinearFilter;
            t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
            t.needsUpdate = true;
            return t;
        });
    }

    /* ---------- geometry ---------- */

    /* The crust, already broken: a sphere cut into Voronoi plates (small near the
       impact, continental further away) with real thickness. Until the break it
       is an ordinary closed sphere. Per-plate motion lives in a data texture. */
    function buildCrust(small) {
        var RIN = 0.87, r = rng(2026), pn = perlin(5);
        var seeds = [], tries = 0, v = new T.Vector3(), i, j, k;
        while (seeds.length < (small ? 220 : 430) && tries++ < 60000) {
            v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
            var L = v.length(); if (L > 1 || L < 0.05) continue;
            v.multiplyScalar(1 / L);
            var ang = Math.acos(clamp(v.dot(IMP), -1, 1)), gap = (0.035 + 0.075 * ang) * (0.45 + 2.1 * Math.pow(r(), 3)), ok = true;
            for (i = 0; i < seeds.length; i++) if (seeds[i].distanceTo(v) < gap) { ok = false; break; }
            if (ok) seeds.push(v.clone());
        }
        var nS = seeds.length;

        // per-plate motion: rows are velocity+delay, spin axis+rate, pivot
        var pd = new Float32Array(nS * 3 * 4);
        seeds.forEach(function (s, i) {
            var a = Math.acos(clamp(s.dot(IMP), -1, 1)), near = Math.exp(-a * 1.1);
            var kick = 0.35 + 1.5 * Math.pow(r(), 2.2);
            var out = s.clone().multiplyScalar((0.11 + 0.34 * near) * kick);
            out.addScaledVector(IMP, 0.16 * near * kick - 0.05 * (1 - near)).add(new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.13));
            var ax = new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
            pd.set([out.x, out.y, out.z, a * 0.88 + r() * 0.45 - 0.45], i * 4);
            pd.set([ax.x, ax.y, ax.z, (0.06 + 0.75 * near * r() + 0.22 * r()) * (r() < 0.5 ? -1 : 1)], (nS + i) * 4);
            pd.set([s.x * 0.94, s.y * 0.94, s.z * 0.94, r()], (nS * 2 + i) * 4);
        });
        var plate = new T.DataTexture(pd, nS, 3, T.RGBAFormat, T.FloatType);
        plate.needsUpdate = true;

        var src = new T.IcosahedronGeometry(1, small ? 24 : 38).attributes.position.array, nV = src.length / 3;
        var id = new Uint16Array(nV), edge = new Float32Array(nV), warp = new Float32Array(src.length);
        for (i = 0; i < nV; i++) {
            var x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2];
            // jagged, natural borders: wobble the space the Voronoi cells live in
            var wx = x + 0.11 * pn(x * 3, y * 3, z * 3) + 0.065 * pn(x * 9 + 7, y * 9, z * 9) + 0.032 * pn(x * 21, y * 21 + 3, z * 21);
            var wy = y + 0.11 * pn(x * 3 + 31, y * 3, z * 3) + 0.065 * pn(x * 9, y * 9 + 17, z * 9) + 0.032 * pn(x * 21 + 9, y * 21, z * 21);
            var wz = z + 0.11 * pn(x * 3, y * 3 + 53, z * 3) + 0.065 * pn(x * 9, y * 9, z * 9 + 29) + 0.032 * pn(x * 21, y * 21, z * 21 + 5);
            warp[i * 3] = wx; warp[i * 3 + 1] = wy; warp[i * 3 + 2] = wz;
            var d1 = 9, d2 = 9, b = 0;
            for (j = 0; j < nS; j++) {
                var s = seeds[j], q = (wx - s.x) * (wx - s.x) + (wy - s.y) * (wy - s.y) + (wz - s.z) * (wz - s.z);
                if (q < d1) { d2 = d1; d1 = q; b = j; } else if (q < d2) d2 = q;
            }
            id[i] = b; edge[i] = Math.sqrt(d2) - Math.sqrt(d1);
        }

        var pos = [], nor = [], meta = [];
        function put(x, y, z, nx, ny, nz, c, kind, e) { pos.push(x, y, z); nor.push(nx, ny, nz); meta.push(c, kind, e); }
        function vert(i) { return { p: [src[i * 3], src[i * 3 + 1], src[i * 3 + 2]], w: [warp[i * 3], warp[i * 3 + 1], warp[i * 3 + 2]], e: edge[i], cut: false }; }
        function cross(A, B, t) {
            var p = [0, 1, 2].map(function (k) { return mix(A.p[k], B.p[k], t); }), l = Math.hypot(p[0], p[1], p[2]);
            return { p: [p[0] / l, p[1] / l, p[2] / l], w: [0, 1, 2].map(function (k) { return mix(A.w[k], B.w[k], t); }), e: 0, cut: false };
        }
        // >0 where point is closer to plate c than to plate o (linear in warped space, so cuts are exact)
        function side(P, c, o) {
            var a = seeds[c], b = seeds[o], w = P.w;
            return (w[0] - b.x) * (w[0] - b.x) + (w[1] - b.y) * (w[1] - b.y) + (w[2] - b.z) * (w[2] - b.z) -
                (w[0] - a.x) * (w[0] - a.x) - (w[1] - a.y) * (w[1] - a.y) - (w[2] - a.z) * (w[2] - a.z);
        }
        function emit(poly, c) {
            for (var i = 1; i < poly.length - 1; i++) {
                [poly[0], poly[i], poly[i + 1]].forEach(function (P) { put(P.p[0], P.p[1], P.p[2], P.p[0], P.p[1], P.p[2], c, 0, P.e); });
                [poly[0], poly[i + 1], poly[i]].forEach(function (P) { put(P.p[0] * RIN, P.p[1] * RIN, P.p[2] * RIN, -P.p[0], -P.p[1], -P.p[2], c, 2, 0); });
            }
            poly.forEach(function (P, i) {
                if (!P.cut) return;
                var Q = poly[(i + 1) % poly.length], ex = Q.p[0] - P.p[0], ey = Q.p[1] - P.p[1], ez = Q.p[2] - P.p[2];
                var nx = ey * P.p[2] - ez * P.p[1], ny = ez * P.p[0] - ex * P.p[2], nz = ex * P.p[1] - ey * P.p[0], l = Math.hypot(nx, ny, nz);
                if (l < 1e-7) return;
                nx /= l; ny /= l; nz /= l;
                for (var s = 0; s < 3; s++) {
                    var a = mix(1, RIN, s / 3), b = mix(1, RIN, (s + 1) / 3);
                    [[P, a], [P, b], [Q, a], [Q, a], [P, b], [Q, b]].forEach(function (g) { put(g[0].p[0] * g[1], g[0].p[1] * g[1], g[0].p[2] * g[1], nx, ny, nz, c, 1, 0); });
                }
            });
        }
        for (i = 0; i < nV; i += 3) {
            var tri = [vert(i), vert(i + 1), vert(i + 2)], u = [id[i]];
            if (u.indexOf(id[i + 1]) < 0) u.push(id[i + 1]);
            if (u.indexOf(id[i + 2]) < 0) u.push(id[i + 2]);
            if (u.length === 1) { emit(tri, u[0]); continue; }
            for (j = 0; j < u.length; j++) {
                var poly = tri.map(function (P) { return { p: P.p, w: P.w, e: P.e, cut: false }; });
                for (k = 0; k < u.length && poly.length; k++) {
                    if (k === j) continue;
                    var next = [];
                    for (var m = 0; m < poly.length; m++) {
                        var A = poly[m], B = poly[(m + 1) % poly.length], fa = side(A, u[j], u[k]), fb = side(B, u[j], u[k]);
                        if (fa >= 0) next.push(A);
                        if ((fa >= 0) !== (fb >= 0)) {
                            var X = cross(A, B, fa / (fa - fb));
                            X.cut = fa >= 0 ? true : A.cut;
                            next.push(X);
                        }
                    }
                    poly = next;
                }
                if (poly.length > 2) emit(poly, u[j]);
            }
        }
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3));
        g.setAttribute('aM', new T.BufferAttribute(new Float32Array(meta), 3));
        return { geometry: g, plate: plate };
    }

    // An irregular, cratered body
    function buildAsteroid() {
        var g = new T.SphereGeometry(1, 260, 170), p = g.attributes.position, n = perlin(71), r = rng(8), craters = [], i, k;
        for (i = 0; i < 70; i++) {
            var c = new T.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
            craters.push([c.x, c.y, c.z, 0.05 + 0.36 * Math.pow(r(), 3.2)]);
        }
        for (i = 0; i < p.count; i++) {
            var x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
            var h = 1 + 0.42 * n(x * 1.15 + 4, y * 1.15, z * 1.15) + 0.20 * n(x * 2.6, y * 2.6 + 9, z * 2.6) + 0.085 * n(x * 6, y * 6, z * 6 + 2) + 0.024 * n(x * 14, y * 14, z * 14) + 0.006 * n(x * 31, y * 31, z * 31);
            for (k = 0; k < craters.length; k++) {
                var q = craters[k], d = Math.acos(clamp(x * q[0] + y * q[1] + z * q[2], -1, 1)) / q[3];
                if (d < 1.7) h += q[3] * (d < 1 ? (d * d - 1) * 0.30 + 0.07 * d * d * d : 0.07 * Math.pow(1 - (d - 1) / 0.7, 2));
            }
            p.setXYZ(i, x * h * 1.16, y * h * 0.86, z * h);
        }
        g.computeVertexNormals();
        // close the longitude seam in the shading
        var N = g.attributes.normal, W = 261;
        for (i = 0; i <= 170; i++) {
            var a = i * W, b = a + 260, sx = N.getX(a) + N.getX(b), sy = N.getY(a) + N.getY(b), sz = N.getZ(a) + N.getZ(b), s = Math.hypot(sx, sy, sz) || 1;
            N.setXYZ(a, sx / s, sy / s, sz / s); N.setXYZ(b, sx / s, sy / s, sz / s);
        }
        return g;
    }

    function tangentFrame(n) {
        var u = new T.Vector3(0, 1, 0).cross(n).normalize();
        return [u, n.clone().cross(u)];
    }

    /* Launch table shared by boulders and incandescent ejecta: most leave the crater
       in a cone, the rest comes off the whole planet when the crust lets go. */
    function launches(count, seed, late, slow) {
        var r = rng(seed), A = new Float32Array(count * 4), B = new Float32Array(count * 4), f = tangentFrame(IMP), i;
        for (i = 0; i < count; i++) {
            var dir = new T.Vector3(), vel, birth, size = Math.pow(r(), 5), az = r() * Math.PI * 2;
            if (i > count * late) {
                var a = 0.03 + 0.24 * Math.sqrt(r()), el = mix(0.55, 1.35, r()), sp = (0.10 + 0.75 * Math.pow(r(), 2.4)) * slow;
                var t = f[0].clone().multiplyScalar(Math.cos(az)).addScaledVector(f[1], Math.sin(az));
                dir.copy(IMP).multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a));
                vel = dir.clone().multiplyScalar(Math.sin(el) * sp).addScaledVector(t, Math.cos(el) * sp);
                birth = 0.02 + 1.5 * Math.pow(r(), 2);
            } else {
                do { dir.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (dir.length() > 1 || dir.length() < 0.1);
                dir.normalize();
                var ang = Math.acos(clamp(dir.dot(IMP), -1, 1));
                vel = dir.clone().multiplyScalar((0.12 + 0.55 * Math.pow(r(), 2)) * (0.6 + 0.8 * Math.exp(-ang)) * slow);
                vel.add(new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.16));
                birth = BREAK + ang * 0.42 + r() * 0.9;
                dir.multiplyScalar(mix(0.8, 1, r()));
            }
            A.set([dir.x, dir.y, dir.z, birth], i * 4);
            B.set([vel.x, vel.y, vel.z, size], i * 4);
        }
        return { a: A, b: B };
    }

    function instanced(base, count, l) {
        var g = new T.InstancedBufferGeometry();
        g.index = base.index;
        Object.keys(base.attributes).forEach(function (k) { g.setAttribute(k, base.attributes[k]); });
        g.setAttribute('iA', new T.InstancedBufferAttribute(l.a, 4));
        g.setAttribute('iB', new T.InstancedBufferAttribute(l.b, 4));
        g.instanceCount = count;
        return g;
    }

    /* ---------- shaders ---------- */

    var COMMON = [
        'precision highp sampler3D;',
        'uniform sampler3D uNoise;',
        'uniform vec3 uSun, uImp;',
        'uniform float uT, uTau, uFront, uShock, uBrk, uFire, uCore;',
        'vec4 nz(vec3 p){ return texture(uNoise, p); }',
        'float sat(float x){ return clamp(x, 0., 1.); }',
        // black-body: colour by temperature, brightness by a tamed Stefan-Boltzmann curve
        'vec3 bb(float K){',
        '  K = clamp(K, 500., 12000.); float t = K / 100.;',
        '  float g = clamp(.39008 * log(t) - .63184, 0., 1.), b = t <= 19.5 ? 0. : clamp(.54321 * log(t - 10.) - 1.19625, 0., 1.);',
        '  return pow(vec3(1., g, b), vec3(2.2)) * min(1.15 * pow(K / 1800., 4.), 90.);',
        '}',
        'vec2 sph(vec3 o, vec3 d, float R){ float b = dot(o, d), c = dot(o, o) - R * R, h = b * b - c; if (h < 0.) return vec2(1e5, -1e5); h = sqrt(h); return vec2(-b - h, -b + h); }',
        // sunlight after its trip through the air, for a point on the ground
        'vec3 sunAt(float g){ return 2.5 * exp(-vec3(.050, .120, .29) / (max(g, 0.) + .085)) * smoothstep(-.05, .10, g); }',
        // how far a point is from ground zero, along the surface, with a ragged edge
        'float ragged(vec3 n, float a){ vec4 k = nz(n * 1.1 + 2.7), m = nz(n * 3.7); return a + ((k.r - .5) * .55 + (m.r - .5) * .20) * min(1., a * 1.6); }',
        'vec3 fireLight(vec3 p, vec3 n){ vec3 d = uImp * 1.10 - p; float q = dot(d, d); return bb(3300.) / 13. * uFire * max(0., dot(n, d) / sqrt(q)) / (q + .015); }',
        'vec3 coreLight(vec3 p, vec3 n){ float r = length(p); return bb(2500.) * uCore * max(0., dot(n, -p) / r * .8 + .2) / (r * r + .1); }'
    ].join('\n');

    var CRUST_VS = [
        'precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uPlate; uniform float uTau, uBrk, uShock; uniform vec3 uImp;',
        'attribute vec3 aM;',
        'varying vec3 vL, vP, vG, vM, vAx; varying float vA;',
        'vec3 rot(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }',
        'void main(){',
        '  int id = int(aM.x + .5);',
        '  vec4 m = texelFetch(uPlate, ivec2(id, 0), 0), ax = texelFetch(uPlate, ivec2(id, 1), 0), pv = texelFetch(uPlate, ivec2(id, 2), 0);',
        '  vL = position; vM = aM;',
        '  vec3 n = normalize(position); float ang = acos(clamp(dot(n, uImp), -1., 1.));',
        '  float x = max(0., uBrk - m.w), s = x * x / (x + .9);',                   // heavy things start slowly
        '  float up = smoothstep(0., .9, uTau);',
        '  float d = -.085 * up * smoothstep(.27, .02, ang) + .020 * up * exp(-pow((ang - .29) / .05, 2.));', // crater bowl and rim
        '  d += .010 * exp(-pow((ang - uShock) / .06, 2.)) * exp(-max(uTau, 0.) * .5) * step(0., uTau);',      // the ground wave
        '  vec3 p = position + n * d * smoothstep(.8, 1., length(position));',
        '  float deep = smoothstep(1., .88, length(position));',                       // walls and undersides are torn, not cut
        '  vec3 j = textureLod(uNoise, position * 1.6, 0.).rbg - .5, j2 = textureLod(uNoise, position * 5.1, 0.).bgr - .5;',
        '  p += (j * .055 + j2 * .060) * deep;',
        '  p *= 1. + .012 * smoothstep(-1.6, 0., uBrk);',                             // swelling before it goes
        '  vA = ax.w * s; vAx = ax.xyz;',
        '  p = rot(p - pv.xyz, vAx, vA) + pv.xyz + m.xyz * s;',
        '  vG = rot(normal, vAx, vA); vP = p;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);',
        '}'
    ].join('\n');

    var CRUST_FS = COMMON + '\n' + [
        'uniform sampler2D uDay, uNight, uTopo, uWater, uCloud;',
        'varying vec3 vL, vP, vG, vM, vAx; varying float vA;',
        'vec3 rot(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }',
        'float ggx(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d); }',
        'void main(){',
        '  vec3 n = normalize(vL), V = normalize(cameraPosition - vP), L = uSun, G = normalize(vG);',
        '  float R = length(vL), ang = acos(clamp(dot(n, uImp), -1., 1.));',
        // equirectangular lookup without the seam
        '  float lu = atan(n.z, -n.x) / 6.2831853, u1 = fract(lu), u2 = fract(lu + .5) - .5;',
        '  vec2 uv = vec2(fwidth(u1) <= fwidth(u2) + 1e-4 ? u1 : u2, asin(clamp(n.y, -1., 1.)) / 3.1415927 + .5);',
        '  vec3 E = normalize(cross(vec3(0., 1., 0.), n)), Nn = cross(n, E);',
        '  vec3 dayT = pow(texture2D(uDay, uv).rgb, vec3(2.2)), nightT = pow(texture2D(uNight, uv).rgb, vec3(2.2));',
        '  float water = texture2D(uWater, uv).r, e = 1.2 / 2048.;',
        '  float h0 = texture2D(uTopo, uv).r, hx = texture2D(uTopo, uv + vec2(e, 0.)).r, hy = texture2D(uTopo, uv + vec2(0., e * 2.)).r;',
        '  vec2 sh = vec2(dot(L, E), dot(L, Nn)) * .0035;',
        '  float cl = texture2D(uCloud, uv).a, cs = texture2D(uCloud, uv + sh).a;',
        '  vec3 col;',
        '  if (vM.y < .5) {',
        '    vec3 N = normalize(n - ((hx - h0) * E + (hy - h0) * Nn) * 2.4 * (1. - water));',
        '    N = rot(N, vAx, vA); vec3 Ng = rot(n, vAx, vA);',
        '    float g = dot(Ng, L), ndl = max(0., dot(N, L)), hit = step(0., uTau);',
        '    vec3 sun = sunAt(g), H = normalize(L + V);',
        // clouds ahead of the shock; vaporised behind it
        '    float alive = 1. - hit * smoothstep(-.02, .10, uShock - ragged(n, ang) * .92);',
        '    float ring = hit * exp(-pow((ragged(n, ang) - uShock) / .03, 2.)) * exp(-uTau * .9) * smoothstep(.35, .75, nz(n * 7.).g);',
        '    cl = sat(cl * alive + ring * .45); cs *= alive;',
        '    vec3 alb = pow(dayT, vec3(1.14)) * 1.20; cl = smoothstep(.03, .85, cl);',
        '    col = alb * (sun * ndl * (1. - .65 * cs) + vec3(.010, .016, .030) * smoothstep(-.2, .4, g));',
        '    float nh = max(0., dot(Ng, H)), fr = .02 + .98 * pow(1. - max(0., dot(Ng, V)), 5.);',
        '    col += water * (1. - cs) * sun * max(0., g) * ggx(nh, .20) * (.02 + fr * .30) * .8;',
        // city lights, which fail as the shock reaches them
        '    float city = max(0., dot(nightT, vec3(.4, .4, .2)) - .012);',
        '    col += vec3(1., .66, .34) * city * 3.4 * smoothstep(.05, -.12, g) * alive * (1. - cl * .8);',
        '    vec3 fl = fireLight(vP, Ng);',
        '    col += (alb * .9 + .015) * fl;',
        '    float cn = nz(n * 9.).b;',
        '    vec3 cloudC = vec3(.86) * (sun * (.25 + .75 * max(0., g + .1)) * (.82 + .3 * cn) + fl);',
        '    col = mix(col, cloudC, sat(cl * 1.08));',
        // what the fire front leaves behind
        '    if (uTau > 0.) {',
        '      vec3 q = normalize(n - uImp * dot(n, uImp) + 1e-5);',
        '      float ra = ragged(n, ang), d = uFront - ra, inside = smoothstep(-.01, .05, d);',
        '      float t1 = uTau * .006; vec4 w = nz(n * 1.3 + t1), a = nz(n * 2.6 + w.rgb * .45), b = nz(n * 7.1 + a.rgb * .40 - t1), c = nz(n * 18. + b.rgb * .30), f = nz(n * 47. + c.rgb * .25);',
        '      float vein = pow(b.a, 9.) * .9 + pow(c.a, 11.) * .8 + pow(f.a, 10.) * .45, skin = a.r * .42 + b.r * .28 + c.r * .18 + f.r * .12;',
        '      float hot = exp(-max(d, 0.) * 1.7), pit = exp(-pow(ang / .34, 2.)) * exp(-uTau * .08);',
        '      float age = sat(hot * .85 + pit * .7), molten = smoothstep(.62 - .34 * age, .74 - .22 * age, skin + (f.g - .5) * .12);',
        '      float K = mix(930., 1680., age) + 620. * molten * age + 420. * vein + 260. * (b.g - .5);',
        '      vec3 rock = mix(vec3(.016, .013, .012), vec3(.060, .047, .038), c.r * f.r * 2.2);',
        '      vec3 burnt = rock * (sun * max(0., g) * (.7 + .6 * f.b) + fl * .5 + vec3(.004)) + bb(K) * sat(molten * (.25 + .75 * age) + vein * (.35 + .65 * age));',
        '      col = mix(col, burnt, inside);',
        '      col += bb(2350.) * exp(-abs(d) * 46.) * (.15 + 1.5 * b.g * f.g) * smoothstep(0., .4, uTau);',
        // the crust fails: a few plate borders gape, most only hint, and they fork into finer fractures
        '      float open = smoothstep(0., 1.1, (uTau - 1.7) * .62 - ang * .62), gape = smoothstep(.46, .72, a.r * .6 + b.r * .4);',
        '      float wide = open * (.0012 + .0110 * gape) * (.45 + 1.1 * c.g), cool = exp(-max(0., uBrk - ang * .95 - .25) * 1.3);',
        '      float crack = smoothstep(wide, wide * .25, vM.z) * step(.0002, wide);',
        '      float fork = smoothstep(.80, .93, b.a) * smoothstep(.045, .0, vM.z) * open * .8;',
        '      col += bb(1500. + 900. * gape * cool) * max(crack * (.25 + .75 * gape), fork * .5) * cool;',
        '    }',
        
        '  } else {',
        // broken faces: cold rock at the top, glowing mantle at the bottom
        '    vec4 a = nz(vL * 2.6), b = nz(vL * 8.), c = nz(vL * 23.);',
        '    vec3 bump = vec3(b.r - .5, c.r - .5, b.b - .5) * 1.5 + vec3(c.b - .5, b.g - .5, c.g - .5) * 1.1;',
        '    vec3 fc = normalize(cross(dFdx(vP), dFdy(vP))); fc *= sign(dot(fc, V));',
        '    vec3 N = normalize(fc * .45 + G * .55 + rot(bump, vAx, vA) * .80);',
        '    float depth = (1. - R) / .13, age = max(0., uBrk);',
        '    float strata = .75 + .5 * nz(vec3(R * 5., a.r * .5, .3)).r;',
        '    float heat = depth * .95 + (a.r - .5) * 1.0 + (b.g - .5) * .6 - .10 - age * .05;',
        '    vec3 rock = mix(vec3(.010, .0085, .008), vec3(.052, .041, .034), b.r * c.r * 2.) * strata;',
        '    vec3 lit = sunAt(1.) * max(0., dot(N, L)) + coreLight(vP, N) * 2.2 + vec3(.004);',
        '    float K = mix(880., 2100., smoothstep(.25, 1.25, heat));',
        '    col = rock * lit + bb(K) * smoothstep(.45, 1.05, heat + (c.a - .5) * .7) * (.12 + 1.0 * pow(b.a, 4.));',
        '  }',
        '  gl_FragColor = vec4(max(col, 0.), 1.);',
        '}'
    ].join('\n');

    var CORE_VS = 'varying vec3 vL, vP; uniform float uCoreR; void main(){ vL = position; vP = position * uCoreR; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }';
    var CORE_FS = COMMON + '\n' + [
        'varying vec3 vL, vP; uniform float uGo;',
        'void main(){',
        '  vec3 n = normalize(vL), V = normalize(cameraPosition - vP);',
        '  vec4 w = nz(n * 1.1 + uT * .010), a = nz(n * 2.7 + w.rgb * .6 - uT * .012), b = nz(n * 7.4 + a.rgb * .55 + uT * .015), c = nz(n * 19. + b.rgb * .35), f = nz(n * 49. + c.rgb * .3);',
        '  float skin = a.r * .40 + b.r * .28 + c.r * .20 + f.r * .12, near = exp(-acos(clamp(dot(n, uImp), -1., 1.)) * .9);',
        '  float crackle = pow(b.a, 6.) * .8 + pow(c.a, 8.) * .8 + pow(f.a, 8.) * .4;',
        '  float K = mix(1250., 2250., smoothstep(.34, .72, skin)) + 650. * crackle + 450. * near + uGo * 3800.;',
        '  float rim = max(0., dot(n, V));',
        '  gl_FragColor = vec4(bb(K) * (.35 + .65 * pow(rim, .5)) * (1. + uGo * 7.), 1.);',
        '}'
    ].join('\n');

    var ROCK_VS = [
        'uniform mat4 uSpin; varying vec3 vL, vP, vN;',
        'void main(){ vL = position; vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }'
    ].join('\n');
    // The asteroid. No fire in a vacuum: hard sun, faint earthshine, then plasma once it meets air.
    var ROCK_FS = COMMON + '\n' + [
        'varying vec3 vL, vP, vN; uniform mat3 uRot; uniform vec3 uGoing; uniform float uEntry;',
        'float hgt(vec3 p){ return nz(p * .55).r * .5 + nz(p * 1.7).r * .26 + nz(p * 4.9).b * .15 + nz(p * 13.).b * .07; }',
        'void main(){',
        '  float e = .012, h = hgt(vL); vec3 gr = vec3(hgt(vL + vec3(e, 0., 0.)) - h, hgt(vL + vec3(0., e, 0.)) - h, hgt(vL + vec3(0., 0., e)) - h) / e;',
        '  float lod = 1. / (1. + 30. * length(fwidth(vL))); vec3 n0 = normalize(vN), N = normalize(n0 - uRot * gr * .62 * lod), V = normalize(cameraPosition - vP);',
        '  float nl = dot(N, uSun), nv = max(.05, dot(N, V)), l0 = max(0., nl) * smoothstep(-.12, .1, dot(n0, uSun));',
        // lunar-lambert: airless regolith has no soft falloff at the limb
        '  float dif = l0 * mix(1., 2. / (max(l0, 0.) + nv + .001) * .5, .55);',
        '  float tone = .6 + .8 * smoothstep(.3, .7, nz(vL * .8 + 3.).r), pits = mix(.45, smoothstep(.25, .55, h), lod);',
        '  vec3 alb = mix(vec3(.050, .046, .043), vec3(.155, .138, .122), pits) * tone;',
        '  float alt = length(vP) - 1.;',
        '  vec3 earth = vec3(.10, .17, .30) * max(0., dot(N, normalize(-vP))) / (dot(vP, vP) + .2);',
        '  float bh = dot(vP, uSun), umbra = bh > 0. ? 1. : smoothstep(.97, 1.05, length(vP - uSun * bh));',
        '  vec3 col = alb * (dif * 3.0 * umbra + earth * umbra + .004);',
        '  float front = sat(dot(n0, uGoing) * .8 + .35);',
        '  col += bb(1500. + 2100. * uEntry * front) * uEntry * front * (.55 + nz(vL * 1.3 + uT).g) * 1.8;',
        '  gl_FragColor = vec4(col, 1.);',
        '}'
    ].join('\n');

    var BOULDER_VS = [
        'uniform float uTau, uBrk; attribute vec4 iA, iB; varying vec3 vL, vP, vN; varying float vAge;',
        'vec3 rot(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }',
        'void main(){',
        '  float x = uTau - iA.w, id = float(gl_InstanceID); vAge = x;',
        '  vec3 h = fract(sin(vec3(id, id + 7.1, id + 3.3) * 12.9898) * 43758.5453);',
        '  float s = (.0014 + .0135 * iB.w) * step(0., x) * smoothstep(0., .12, x);',
        '  vec3 up = normalize(iA.xyz), c = iA.xyz + iB.xyz * x - up * .5 * .085 * x * x * step(iA.w, 4.);',
        '  s *= smoothstep(.93, .97, length(c) + step(4., iA.w));',
        '  vec3 k = normalize(h - .5), sc = .55 + h.yzx * .9;',
        '  vL = position * sc + h * 9.; float a = (h.x * 2. - 1.) * 2.6 * x;',
        '  vN = rot(normalize(normal / sc), k, a); vP = c + rot(position * sc * s, k, a);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);',
        '}'
    ].join('\n');
    var BOULDER_FS = COMMON + '\n' + [
        'varying vec3 vL, vP, vN; varying float vAge;',
        'void main(){',
        '  vec4 a = nz(vL * .5), b = nz(vL * 1.4);',
        '  vec3 N = normalize(vN + (vec3(b.r, b.b, a.b) - .5) * 1.3);',
        '  float shade = 1. - smoothstep(.0, .1, -dot(vP, uSun)) * smoothstep(1.02, .96, length(vP - uSun * dot(vP, uSun))) * step(uBrk, 1.5);',
        '  vec3 col = mix(vec3(.05, .042, .036), vec3(.14, .11, .09), b.r) * (sunAt(1.) * max(0., dot(N, uSun)) * shade + fireLight(vP, N) + coreLight(vP, N));',
        '  float K = 1750. * exp(-vAge * .22) + 300. + 500. * (b.a - .5);',
        '  col += bb(K) * mix(.55, smoothstep(.55, .95, a.a * .6 + b.a * .5), smoothstep(.0, 1.1, vAge)) * (.35 + .9 * b.r);',
        '  gl_FragColor = vec4(col, 1.);',
        '}'
    ].join('\n');

    /* Incandescent ejecta. Each is a sliver stretched along its own screen-space
       motion, the way a shutter would record it. */
    var SPARK_VS = [
        'uniform float uTau, uAspect, uPx; attribute vec4 iA, iB; varying float vK, vI; varying vec2 vQ;',
        'vec3 at(float x){ return iA.xyz + iB.xyz * x - normalize(iA.xyz) * .5 * .11 * x * x * step(iA.w, 4.); }',
        'void main(){',
        '  float x = uTau - iA.w; float id = float(gl_InstanceID), h = fract(sin(id * 78.233) * 43758.5453), life = 1.6 + 5.5 * h;',
        '  vec3 p1 = at(x), p0 = at(x - .045);',
        '  vec4 a = projectionMatrix * viewMatrix * vec4(p0, 1.), b = projectionMatrix * viewMatrix * vec4(p1, 1.);',
        '  vec2 sa = a.xy / a.w, sb = b.xy / b.w, d = (sb - sa) * vec2(uAspect, 1.); float l = length(d);',
        '  vec2 t = l > 1e-5 ? d / l : vec2(1., 0.), n = vec2(-t.y, t.x);',
        '  float w = max(uPx * 1.1, (.0010 + .0034 * iB.w) * 2.4 / b.w);',
        '  vec2 off = (n * position.x + t * position.y) * w; off.x /= uAspect;',
        '  vec4 c = position.y > 0. ? b : a; c.xy += off * c.w;',
        '  float on = step(0., x) * step(x, life) * step(.992, length(p1) + step(4., iA.w));',
        '  gl_Position = on > .5 ? c : vec4(2., 2., 2., 1.);',
        '  vQ = position.xy; vK = 3300. * exp(-x * (.16 + .30 * h)) + 500.;',
        '  vI = smoothstep(life, life * .5, x) * min(1., w / max(l, w) * 2.2) * (.35 + .9 * h);',
        '}'
    ].join('\n');
    var SPARK_FS = COMMON + '\n' + [
        'varying float vK, vI; varying vec2 vQ;',
        'void main(){ float f = exp(-dot(vQ, vQ) * 2.4); gl_FragColor = vec4(bb(vK) * f * vI, 1.); }'
    ].join('\n');

    var FULL_VS = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

    var RAY = [
        'uniform vec3 uCam, uFwd, uRt, uUp; uniform sampler2D tDepth; uniform vec2 uNF; varying vec2 vUv;',
        'vec3 ray(vec2 uv){ vec2 q = uv * 2. - 1.; return normalize(uFwd + uRt * q.x + uUp * q.y); }',
        'float dist(vec2 uv, vec3 rd){ float d = texture2D(tDepth, uv).r; if (d > .999999) return 1e4; float z = uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); return z / dot(rd, uFwd); }'
    ].join('\n');

    /* Everything made of gas and dust, marched front to back with small steps near
       the ground and larger ones in space. */
    var VOLUME_FS = COMMON + '\n' + RAY + '\n' + [
        'uniform float uSeed, uSteps, uDust;',
        // returns density; K = temperature. lite: coarse shape only, for shadow looks
        'float medium(vec3 p, bool lite, out float K){',
        '  float r = length(p); vec3 n = p / r; float h = r - 1., ca = dot(n, uImp), ang = acos(clamp(ca, -1., 1.)), D = 0., Q = 0.;',
        // 1. the burning front rolling over the ground
        '  if (h < .13 && h > -.03 && uBrk < 1.2) {',
        '    float d = uFront - ragged(n, ang);',
        '    if (d > -.06 && d < 1.6) {',
        '      float tall = (.010 + .085 * exp(-max(d, 0.) * 7.)) * smoothstep(0., .9, uTau); vec4 s = nz(p * 5.6 + vec3(0., 0., uTau * .035)), f = lite ? s : nz(p * 16. + s.rgb * .25 - uTau * .04);',
        '      float bil = s.g * .60 + f.g * .40, k = smoothstep(-.03, .03, d + (bil - .5) * .13) * smoothstep(tall, tall * .1, h + (.55 - bil) * tall * 1.3) * smoothstep(.34, .60, bil);',
        '      k *= exp(-max(d, 0.) * 3.2) * 46. * smoothstep(1.2, 0., uBrk);',
        '      D += k; Q += k * (600. + (1500. + 900. * f.a) * exp(-max(d, 0.) * 9.) * exp(-max(h, 0.) * 15.) * (1.35 - bil * .8) + 500. * exp(-max(d, 0.) * 3.) * s.a);',
        '    }',
        '  }',
        // 2. fireball: shocked rock vapour punching out of the atmosphere. Billows cool first; the creases stay hot
        '  float Rb = .05 + .46 * (1. - exp(-uTau * .8)) + .040 * uTau; vec3 l = p - uImp * (1. + Rb * .50); float old = smoothstep(1., 4.2, uTau);',
        // as it cools it stops being a ball: drawn out along its path and torn at the edges
        '  float up = dot(l, uImp); vec3 e0 = l - uImp * up; float m = length(e0 * (1. + .30 * old * smoothstep(.5, -.9, up / Rb)) + uImp * up * (1. - .34 * old)) / Rb;',
        '  if (m < 1.6 && h > -.03 && uTau < 9.) {',
        '    vec3 w = l * (.80 / pow(Rb, .45)) - uImp * uTau * .045; vec4 a = nz(w + 1.3); float pre = 1. - m + (a.g - .30) * 1.1;',
        '    if (pre > 0.) {',
        '      vec4 b = lite ? a : nz(w * 2.7 + a.rgb * .35 + uTau * .012), e = lite ? a : nz(w * 7.3 + b.rgb * .20 - uTau * .02);',
        '      float bil = a.g * .46 + b.g * .34 + e.g * .20, k = smoothstep(.02, .30 + .25 * old, 1. - m + (bil - .52) * (1.7 + .9 * old));',
        '      k *= smoothstep(-.03, .01, h) * mix(1., smoothstep(.10, .70, m + (a.r - .5) * .6), smoothstep(1., 4., uTau));',
        '      k *= 30. * exp(-uTau * .40) / (Rb + .14); float crease = pow(sat(1.50 - bil * 1.35), 2.3);',
        '      D += k; Q += k * (480. + 7000. * exp(-uTau * 1.9) + (2900. * exp(-uTau * .27)) * crease * sat(1.45 - m * .85));',
        '    }',
        '  }',
        // 3. ejecta curtain: a cone of pulverised crust, torn into rays that arc outward
        '  float foot = .09 + .20 * (1. - exp(-uTau * .5)), top = 1.35 * (1. - exp(-uTau * .30)), gd = ang * (1. + h * .55);',
        '  if (h > -.01 && h < top * 1.2 && ang < 1.7 && uTau < 11.) {',
        '    vec3 q = normalize(n - uImp * ca + 1e-5); vec4 s = nz(q * 1.7 + uImp * h * .16); float line = foot + h * (.50 + (s.r - .5) * .60) + h * h * .16, th = .016 + h * .15, x = (gd - line) / th;',
        '    if (abs(x) < 2.6) {',
        '      vec4 f = nz(q * 4.7 + uImp * (h * .35 - uTau * .03) + s.rgb * .2), g = lite ? f : nz(p * 7. - uImp * uTau * .08 + f.rgb * .3);',
        '      float ray_ = smoothstep(.36, .74, s.g * .45 + f.g * .55), face = abs(dot(q, normalize(uCam - uImp * dot(uCam, uImp)))), k = exp(-x * x) * (1. - .97 * smoothstep(.35, .92, face)) * mix(.03, 1.6, ray_) * smoothstep(.22, .70, g.g * .6 + f.r * .4 + .06);',
        '      float reach = top * (.35 + 1.0 * f.r); k *= smoothstep(reach, reach * .25, h) * 17. * exp(-uTau * .24);',
        '      D += k; Q += k * (520. + 1900. * exp(-h * 4.2) * exp(-uTau * .20) * (.55 + g.a * .6) + 1500. * exp(-uTau * 1.1));',
        '    }',
        '  }',
        // 4. after the break: a dirty, glowing cloud between the pieces, thickest on the impact side
        '  if (uDust > 0. && r > .35) {',
        '    float Rd = 1.0 + (.10 + .34 * sat(ca * .6 + .5)) * uBrk; vec4 a = nz(p * .62 / (1. + uBrk * .08) + 5.);',
        '    float env = smoothstep(Rd * 1.18, Rd * .50, r + (a.r - .5) * .7);',
        '    if (env > .01) {',
        '      vec4 b = lite ? a : nz(p * 2.1 + a.rgb * .45 - n * uBrk * .05), e = lite ? a : nz(p * 6.3 + b.rgb * .30 - n * uBrk * .10);',
        '      float bil = a.g * .42 + b.g * .34 + e.g * .24, k = smoothstep(.42, .80, bil + .10 * smoothstep(1.3, .7, r)) * env * 2.9 * uDust;',
        '      D += k; Q += k * (380. + 1500. * exp(-max(0., r - .87) * 3.4) * (.35 + b.a * .75) * exp(-uBrk * .05));',
        '    }',
        '  }',
        '  K = D > 0. ? Q / D : 0.; return D;',
        '}',
        'float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }',
        'void main(){',
        '  vec3 rd = ray(vUv); float far = dist(vUv, rd); vec3 acc = vec3(0.); float Tr = 1.;',
        '  vec2 s = sph(uCam, rd, 2.05 + .55 * max(0., uBrk));',
        '  if (uTau > 0. && s.y > 0. && s.x < s.y) {',
        '    float t = max(s.x, 0.), end = min(s.y, far), j = hash(gl_FragCoord.xy + uSeed * 5.588);',
        '    bool first = true;',
        '    for (int i = 0; i < 110; i++) {',
        '      if (float(i) > uSteps || t > end || Tr < .02) break;',
        '      vec3 p = uCam + rd * t; float h = length(p) - 1.;',
        '      float ds = clamp(abs(h) * .20 + .008, .009, mix(.060, .085, uDust)) * (100. / uSteps);',
        '      if (h > 1.25 + .5 * max(0., uBrk)) ds = max(ds, .14);',
        '      ds *= .78 + .44 * fract(j + float(i) * .618);',
        '      if (first) { t += ds * j; p = uCam + rd * t; first = false; }',
        '      ds = min(ds, end - t + .002);',
        '      float K, D = medium(p, false, K);',
        '      if (D > .01) {',
        // two short looks towards the sun for self-shadowing, plus the planet itself in the way
        '        float Kx, sd = uDust > .5 ? D * .06 : medium(p + uSun * .055, true, Kx) * .09, cd = uDust > 0. ? 0. : medium(p - normalize(p - uImp) * .05, true, Kx) * .05;',
        '        float b = dot(p, uSun), away = length(p - uSun * b), planet = b > 0. ? 1. : smoothstep(.985, 1.03, away);',
        '        planet = mix(planet, 1., .6 * sat(uBrk * .5));',
        '        vec3 fd = uImp * 1.08 - p; float q2 = dot(fd, fd), rr = dot(p, p);',
        '        vec3 li = sunAt(1.) * planet * (.85 * exp(-sd * 1.6) + .15 * exp(-sd * .4)) * mix(.23, .13, uDust) + bb(2700.) / 6. * uFire * .20 / (q2 + .05) * exp(-cd * .8) + bb(2050.) * uCore * .30 / (rr * rr + .05) + vec3(.002, .0025, .004);',
        '        vec3 dust = mix(vec3(.165, .142, .118), vec3(.37, .325, .275), nz(p * 3.).r);',
        '        vec3 src = dust * li + bb(K) * .46 * smoothstep(860., 1320., K);',
        '        float a = 1. - exp(-D * ds); acc += Tr * src * a; Tr *= 1. - a;',
        '      }',
        '      t += ds;',
        '    }',
        '  }',
        '  gl_FragColor = vec4(acc, Tr);',
        '}'
    ].join('\n');

    // scene + volume + air + stars
    var COMPOSE_FS = COMMON + '\n' + RAY + '\n' + [
        'uniform vec3 uRock, uAway; uniform float uEntry; uniform sampler2D tScene, tVol; uniform float uAir; uniform vec2 uVx;',
        'float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }',
        'vec3 stars(vec3 d){',
        '  vec3 c = vec3(0.);',
        '  for (int i = 0; i < 2; i++) { float s = i == 0 ? 150. : 290.; vec3 p = d * s, id = floor(p); float r = h31(id);',
        '    if (r > .985) { vec3 o = vec3(h31(id + 3.1), h31(id + 7.7), h31(id + 1.9)) * .6 + .2; float m = length(fract(p) - o), b = pow(h31(id + 11.), 5.); c += mix(vec3(1., .82, .62), vec3(.72, .83, 1.), h31(id + 5.)) * smoothstep(.22, 0., m) * (.05 + .8 * b); } }',
        '  float band = exp(-pow(dot(d, normalize(vec3(.35, .82, -.42))) * 3.2, 2.)); vec4 n = nz(d * .8), m = nz(d * 2.4);',
        '  return c * .55 + vec3(.55, .60, .75) * band * pow(n.r * .6 + m.r * .4, 3.) * .035;',
        '}',
        // single scattering, scale heights exaggerated about 5x so the air reads at this distance
        'void main(){',
        '  vec3 rd = ray(vUv); float far = dist(vUv, rd); vec3 col = texture2D(tScene, vUv).rgb;',
        '  if (far > 1e3) col += stars(rd);',
        '  vec4 v = texture2D(tVol, vUv) * .36; v += (texture2D(tVol, vUv + vec2(uVx.x, 0.)) + texture2D(tVol, vUv - vec2(uVx.x, 0.)) + texture2D(tVol, vUv + vec2(0., uVx.y)) + texture2D(tVol, vUv - vec2(0., uVx.y))) * .16;',
        '  const float RA = 1.048, HR = .0074, HM = .0030; vec3 bR = vec3(5.0, 12.2, 30.) , bM = vec3(2.6);',
        '  vec2 s = sph(uCam, rd, RA); float a = max(s.x, 0.), b = min(s.y, far); vec3 L = vec3(0.), od = vec3(0.);',
        '  if (b > a) {',
        '    float ds = (b - a) / 14., mu = dot(rd, uSun), pr = .0597 * (1. + mu * mu), g = .76, pm = .1194 * (1. - g * g) * (1. + mu * mu) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5));',
        '    for (int i = 0; i < 14; i++) {',
        '      vec3 p = uCam + rd * (a + (float(i) + .5) * ds); float r = length(p), h = r - 1.; vec3 n = p / r; float m = dot(n, uSun);',
        '      float keep = 1.; if (uTau > 0.) { float an = acos(clamp(dot(n, uImp), -1., 1.)); keep = mix(1., .03, smoothstep(-.10, .22, uFront - an)); }',
        '      float dR = exp(-max(h, 0.) / HR) * keep * uAir, dM = exp(-max(h, 0.) / HM) * keep * uAir;',
        '      vec3 d = (bR * dR + bM * 1.1 * dM) * ds; od += d * .5;',
        '      float am = 1. / (max(m, 0.) + .066), hz = -sqrt(max(0., 1. - 1. / (r * r))), sh = smoothstep(hz - .03, hz + .16, m);',
        '      vec3 tl = exp(-(bR * HR * exp(-max(h, 0.) / HR) + bM * HM * exp(-max(h, 0.) / HM)) * am) * sh;',
        '      vec3 fd = uImp * 1.05 - p; float q = dot(fd, fd);',
        '      vec3 fire = bb(2900.) / 9. * uFire * .020 / (q + .03) * (dR + dM) * ds * 34.;',
        '      L += exp(-od) * ((bR * dR * pr + bM * dM * pm) * ds * tl * 11. + fire); od += d * .5;',
        '    }',
        '  }',
        '  col = col * exp(-od) + L;',
        // the bow shock: a tight white-hot sheath and a wake, brighter as the air thickens
        '  if (uEntry > .001) {',
        '    float tc = max(0., dot(uRock - uCam, rd)); vec3 q = uCam + rd * tc - uRock; float al = clamp(dot(q, uAway), 0., .60 * uEntry), w = length(q - uAway * al), r0 = .050 * (1. - .55 * al / .6);',
        '    float n = nz(vec3(q * 7. - uAway * uT * 2.5)).g, core_ = exp(-pow(w / r0, 2.) * 1.5) * exp(-al * 7.), halo = exp(-w * 17.) * exp(-al * 4.);',
        '    if (tc < far + .08) col += (bb(3600.) * core_ * .16 * (.5 + n) + bb(2500.) * halo * .11 * (.6 + .8 * n)) * uEntry * uEntry;',
        '  }',
        '  gl_FragColor = vec4(col * v.a + v.rgb, 1.);',
        '}'
    ].join('\n');

    var DOWN_FS = [
        'uniform sampler2D tA; uniform vec2 uTx; uniform float uFirst; varying vec2 vUv;',
        'vec3 s(vec2 o){ vec3 c = min(texture2D(tA, vUv + o * uTx).rgb, vec3(60.)); return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .06) : c; }',
        'void main(){ gl_FragColor = vec4(s(vec2(0.)) * .25 + (s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.))) * .125 + (s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., -2.)) + s(vec2(0., 2.))) * .0625, 1.); }'
    ].join('\n');
    var UP_FS = [
        'uniform sampler2D tA, tB; uniform vec2 uTx; varying vec2 vUv; uniform float uMix;',
        'vec3 s(vec2 o){ return texture2D(tB, vUv + o * uTx).rgb; }',
        'void main(){ vec3 b = s(vec2(0.)) * .25 + (s(vec2(-1., 0.)) + s(vec2(1., 0.)) + s(vec2(0., -1.)) + s(vec2(0., 1.))) * .125 + (s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.))) * .0625;',
        '  gl_FragColor = vec4(mix(texture2D(tA, vUv).rgb, b, uMix), 1.); }'
    ].join('\n');
    var STREAK_FS = [
        'uniform sampler2D tA; uniform float uStep, uCut; varying vec2 vUv;',
        'void main(){ vec3 c = vec3(0.); float w = 0.; for (int i = -9; i <= 9; i++) { float f = float(i), k = exp(-f * f * .035); c += max(texture2D(tA, vUv + vec2(f * uStep, 0.)).rgb - uCut, 0.) * k; w += k; } gl_FragColor = vec4(c / w, 1.); }'
    ].join('\n');

    var SHAFT_FS = [
        'uniform sampler2D tA; uniform vec2 uC; varying vec2 vUv;',
        'float r(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }',
        'void main(){ vec2 d = (uC - vUv) * .82 / 44., u = vUv + d * r(gl_FragCoord.xy); vec3 c = vec3(0.); float w = 1.; for (int i = 0; i < 44; i++) { vec3 k = min(texture2D(tA, u).rgb, vec3(8.)); float y = max(k.r, max(k.g, k.b)); c += k * (max(0., y - 1.2) / (y + .01)) * w; w *= .956; u += d; } gl_FragColor = vec4(c / 44., 1.); }'
    ].join('\n');

    var GRADE_FS = [
        'uniform sampler2D tHdr, tBloom, tStreak, tShaft; uniform float uShaft, uExp, uWave, uAspect, uFlash, uFade, uWhite; uniform vec2 uHit; varying vec2 vUv;',
        // ACES (Stephen Hill fit): highlights desaturate and roll off like film
        'vec3 aces(vec3 c){',
        '  c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c;',
        '  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);',
        '  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);',
        '}',
        'void main(){',
        '  vec2 uv = vUv, d = (uv - uHit) * vec2(uAspect, 1.); float l = length(d);',
        // the pressure wave bends light slightly on its way past the lens
        '  if (uWave > 0.) uv -= d / max(l, .001) * .016 * exp(-pow((l - uWave) / .045, 2.)) * exp(-uWave * 2.2) / vec2(uAspect, 1.);',
        '  vec2 c = uv - .5; float ca = .0011 + .006 * uFlash; vec2 o = c * dot(c, c) * ca * 6.;',
        '  vec3 h = vec3(texture2D(tHdr, uv + o).r, texture2D(tHdr, uv).g, texture2D(tHdr, uv - o).b);',
        '  vec3 b = texture2D(tBloom, uv).rgb, s = texture2D(tStreak, uv).rgb;',
        '  h = mix(h, b, .115) + s * vec3(.55, .72, 1.) * .10 + texture2D(tShaft, uv).rgb * vec3(1., .86, .72) * uShaft;',
        '  h += vec3(1., .93, .84) * uFlash * (1.2 * exp(-l * 2.6) + uWhite) * 9.;',
        '  h *= uExp * (1. - .42 * pow(length(c * vec2(1., .82)) * 1.32, 2.6));',
        '  vec3 g = aces(h * 1.55);',
        '  g = pow(g, vec3(1. / 2.2)); float y = dot(g, vec3(.3, .59, .11));',
        '  g += (vec3(-.006, .002, .012) * (1. - y) + vec3(.010, .002, -.010) * y);',   // cool shadows, warm highlights
        '  gl_FragColor = vec4(clamp(g, 0., 1.) * uFade, y);',
        '}'
    ].join('\n');

    var OUT_FS = [
        'uniform sampler2D tA; uniform vec2 uTx; uniform float uSeed, uBars; varying vec2 vUv;',
        'float r(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031 + uSeed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
        'void main(){',
        '  vec3 m = texture2D(tA, vUv).rgb, w = vec3(.299, .587, .114);',
        '  float a = dot(texture2D(tA, vUv + vec2(-1., -1.) * uTx).rgb, w), b = dot(texture2D(tA, vUv + vec2(1., -1.) * uTx).rgb, w), c = dot(texture2D(tA, vUv + vec2(-1., 1.) * uTx).rgb, w), d = dot(texture2D(tA, vUv + uTx).rgb, w), l = dot(m, w);',
        '  float lo = min(l, min(min(a, b), min(c, d))), hi = max(l, max(max(a, b), max(c, d)));',
        '  vec2 e = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float k = max((a + b + c + d) * .03125, .0078);',
        '  e = clamp(e / (min(abs(e.x), abs(e.y)) + k), -8., 8.) * uTx;',
        '  vec3 A = .5 * (texture2D(tA, vUv - e * .1667).rgb + texture2D(tA, vUv + e * .1667).rgb), B = A * .5 + .25 * (texture2D(tA, vUv - e * .5).rgb + texture2D(tA, vUv + e * .5).rgb);',
        '  float bl = dot(B, w); vec3 col = (bl < lo || bl > hi) ? A : B;',
        '  float g = r(gl_FragCoord.xy) + r(gl_FragCoord.xy + 17.) - 1.; col += g * .030 * (1. - .55 * dot(col, w));',
        '  col *= step(uBars, vUv.y) * step(uBars, 1. - vUv.y);',
        '  gl_FragColor = vec4(col, 1.);',
        '}'
    ].join('\n');

    // stand-in cloud cover, used when the satellite one cannot be fetched
    var CLOUD_FS = [
        'precision highp sampler3D; uniform sampler3D uNoise; varying vec2 vUv;',
        'void main(){ float lo = vUv.x * 6.2831853, la = (vUv.y - .5) * 3.1415927; vec3 d = vec3(-cos(lo) * cos(la), sin(la), sin(lo) * cos(la));',
        '  vec4 w = texture(uNoise, d * .7), a = texture(uNoise, d * vec3(1.1, 1.9, 1.1) + w.rgb * .55), b = texture(uNoise, d * 3.4 + a.rgb * .4), c = texture(uNoise, d * 9. + b.rgb * .25);',
        '  float band = .10 * cos(la * 6.) + .05 * cos(la * 2.); float f = a.r * .5 + b.r * .3 + c.g * .2 + band; gl_FragColor = vec4(vec3(1.), smoothstep(.50, .80, f) * (.65 + .35 * c.r)); }'
    ].join('\n');

    /* ---------- imagery ---------- */

    // NASA Blue Marble / Black Marble / topography, served from the CDN the site already uses
    var IMG = 'https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/';
    function solid(r, g, b, a) { var t = new T.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, T.RGBAFormat); t.needsUpdate = true; return t; }
    function image(url, aniso) {
        return new Promise(function (done) {
            var l = new T.TextureLoader(); l.setCrossOrigin('anonymous');
            l.load(url, function (t) {
                t.wrapS = T.RepeatWrapping; t.anisotropy = aniso; t.minFilter = T.LinearMipmapLinearFilter;
                done(t);
            }, undefined, function () { done(null); });
        });
    }

    /* ---------- the film ---------- */

    function create(canvas, opt) {
        opt = opt || {};
        var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
        if (!renderer.capabilities.isWebGL2 || !renderer.extensions.get('EXT_color_buffer_float')) { renderer.dispose(); return Promise.reject(new Error('needs WebGL2 with float targets')); }
        renderer.autoClear = false;
        renderer.setPixelRatio(1);
        var progress = opt.onProgress || function () {}, steps = 0, total = 8;
        function step(x) { progress(++steps / total); return x; }
        var aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), small = !!opt.small;
        // never hold the show up for a slow connection
        function within(ms, p, fallback) { return Promise.race([p, new Promise(function (r) { setTimeout(r, ms, fallback); })]); }

        var pics = [
            within(9000, image(IMG + 'img/earth-blue-marble.jpg', aniso), null).then(step),
            within(9000, image(IMG + 'img/earth-night.jpg', aniso), null).then(step),
            within(9000, image(IMG + 'img/earth-topology.png', 4), null).then(step),
            within(9000, image(IMG + 'img/earth-water.png', 4), null).then(step),
            (small ? Promise.resolve(null) : within(9000, image(IMG + 'clouds/clouds.png', aniso), null)).then(step)
        ];
        return Promise.all([noiseVolume().then(step), Promise.all(pics)]).then(function (r) {
            if (opt.cancelled && opt.cancelled()) { renderer.dispose(); return null; }
            if (!r[1][0]) { renderer.dispose(); throw new Error('no imagery'); }
            return yieldNow().then(function () { var crust = buildCrust(small); step(); return yieldNow().then(function () { var f = assemble(renderer, r[0], r[1], crust, small); step(); return f; }); });
        });
    }

    function assemble(renderer, noise, pics, crust, small) {
        var trash = [noise, crust.plate, crust.geometry].concat(pics.filter(Boolean));
        function keep(x) { trash.push(x); return x; }

        var AWAY0 = new T.Vector3();
        var U = { // shared by reference between all materials
            uNoise: { value: noise }, uSun: { value: SUN }, uImp: { value: IMP }, uT: { value: 0 }, uTau: { value: -9 }, uFront: { value: 0 }, uShock: { value: 0 },
            uBrk: { value: -9 }, uFire: { value: 0 }, uCore: { value: 0 }, uCam: { value: new T.Vector3() }, uFwd: { value: new T.Vector3() }, uRt: { value: new T.Vector3() }, uUp: { value: new T.Vector3() },
            uEntry: { value: 0 }, uRock: { value: new T.Vector3() }, uAway: { value: AWAY0 }, uNF: { value: new T.Vector2(0.02, 60) }, uSeed: { value: 0 }, uAspect: { value: 1 }, uPx: { value: 0.001 }
        };
        function mat(vs, fs, extra, o) {
            var u = {}; Object.keys(U).forEach(function (k) { u[k] = U[k]; }); Object.keys(extra || {}).forEach(function (k) { u[k] = { value: extra[k] }; });
            return keep(new T.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: u }, o || {})));
        }
        var flat = { depthTest: false, depthWrite: false };
        var tri = keep(new T.BufferGeometry());
        tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        var quad = new T.Mesh(tri), quadScene = new T.Scene(), quadCam = new T.Camera();
        quad.frustumCulled = false; quadScene.add(quad);
        function pass(m, target) { quad.material = m; renderer.setRenderTarget(target || null); renderer.render(quadScene, quadCam); }

        var clouds = pics[4];
        if (!clouds) {
            var crt = keep(new T.WebGLRenderTarget(2048, 1024, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.RepeatWrapping, depthBuffer: false }));
            pass(mat(FULL_VS, CLOUD_FS, {}, flat), crt);
            clouds = crt.texture;
        }

        var scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.02, 60);
        function add(geo, material) { var m = new T.Mesh(geo, material); m.frustumCulled = false; scene.add(m); return m; }

        var ball = keep(new T.SphereGeometry(1, 192, 128)), bm = new Float32Array(ball.attributes.position.count * 3);
        for (var q = 2; q < bm.length; q += 3) bm[q] = 1;
        ball.setAttribute('aM', new T.BufferAttribute(bm, 3));
        var shell = add(crust.geometry, mat(CRUST_VS, CRUST_FS, { uPlate: crust.plate, uDay: pics[0], uNight: pics[1] || keep(solid(0, 0, 0, 255)), uTopo: pics[2] || keep(solid(0, 0, 0, 255)), uWater: pics[3] || keep(solid(0, 0, 0, 255)), uCloud: clouds }));
        var intact = add(ball, shell.material);
        var core = add(keep(new T.SphereGeometry(1, 96, 64)), mat(CORE_VS, CORE_FS, { uCoreR: 0.868, uGo: 0 }));
        var rock = add(keep(buildAsteroid()), mat(ROCK_VS, ROCK_FS, { uRot: new T.Matrix3(), uGoing: new T.Vector3() }));

        var bg = keep(new T.IcosahedronGeometry(1, 2)), bn = perlin(19), bp = bg.attributes.position, i;
        for (i = 0; i < bp.count; i++) {
            var x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), h = 1 + 0.55 * bn(x * 1.4, y * 1.4, z * 1.4) + 0.25 * bn(x * 3.7, y * 3.7 + 4, z * 3.7);
            bp.setXYZ(i, x * h, y * h, z * h);
        }
        bg.computeVertexNormals();
        var nB = small ? 900 : 4200, nS = small ? 5000 : 20000;
        var boulders = add(keep(instanced(bg, nB, launches(nB, 31, 0.62, 0.8))), mat(BOULDER_VS, BOULDER_FS));
        var qg = keep(new T.PlaneGeometry(2, 2));
        var sparks = add(keep(instanced(qg, nS, launches(nS, 64, 0.40, 1))), mat(SPARK_VS, SPARK_FS, {}, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
        sparks.renderOrder = 5;

        var mVol = mat(FULL_VS, VOLUME_FS, { tDepth: null, uSteps: small ? 56 : 100, uDust: 0 }, flat);
        var mCompose = mat(FULL_VS, COMPOSE_FS, { tDepth: null, tScene: null, tVol: null, uAir: 1, uVx: new T.Vector2() }, flat);
        var mDown = mat(FULL_VS, DOWN_FS, { tA: null, uTx: new T.Vector2(), uFirst: 0 }, flat);
        var mUp = mat(FULL_VS, UP_FS, { tA: null, tB: null, uTx: new T.Vector2(), uMix: 0.6 }, flat);
        var mStreak = mat(FULL_VS, STREAK_FS, { tA: null, uStep: 0, uCut: 0 }, flat);
        var mShaft = mat(FULL_VS, SHAFT_FS, { tA: null, uC: new T.Vector2() }, flat);
        var mGrade = mat(FULL_VS, GRADE_FS, { tHdr: null, tBloom: null, tStreak: null, tShaft: null, uShaft: 0, uExp: 1, uWave: 0, uFlash: 0, uWhite: 0, uFade: 1, uHit: new T.Vector2(0.5, 0.5) }, flat);
        var mOut = mat(FULL_VS, OUT_FS, { tA: null, uTx: new T.Vector2(), uBars: 0 }, flat);

        /* render targets */
        var rt = [], R = {}, W = 0, H = 0, view = { w: 1, h: 1 }, scale = 1;
        function target(w, h, o) {
            var t = new T.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), Object.assign({ type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false }, o || {}));
            t.texture.generateMipmaps = false; rt.push(t); return t;
        }
        function layout() {
            rt.forEach(function (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }); rt = [];
            W = Math.max(320, Math.round(view.w * scale)); H = Math.max(180, Math.round(view.h * scale));
            renderer.setSize(W, H, false);
            R.scene = target(W, H, { depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.LinearFilter });
            R.scene.depthTexture = new T.DepthTexture(W, H, T.UnsignedIntType);
            var vs = Math.min(0.46, 380 / H); R.vol = target(W * vs, H * vs); mCompose.uniforms.uVx.value.set(0.8 / R.vol.width, 0.8 / R.vol.height); R.hdr = target(W, H);
            R.down = []; R.up = [];
            for (var i = 0, w = W / 2, h = H / 2; i < 7 && h > 4; i++, w /= 2, h /= 2) { R.down.push(target(w, h)); R.up.push(target(w, h)); }
            R.s1 = target(W / 4, H / 8); R.s2 = target(W / 4, H / 8);
            R.shaft = target(W / 4, H / 4);
            R.ldr = target(W, H, { type: T.UnsignedByteType });
            U.uAspect.value = W / H; U.uPx.value = 1 / H;
            cam.aspect = W / H;
        }
        function size(w, h, s) { view.w = w; view.h = h; scale = s; layout(); }

        /* ---------- direction ---------- */

        var ground = IMP.clone().multiplyScalar(0.985);
        function camA(t) { return geo(27 + t * 0.55, 13 - t * 0.12).multiplyScalar(3.75 - t * 0.03); }
        // the asteroid's straight line in: it slips past camera A at about 1.5 s
        var pass0 = camA(1.5), SPEED = 0.0;
        (function () {
            var fwd = ground.clone().sub(pass0).normalize(), side = fwd.clone().cross(new T.Vector3(0, 1, 0)).normalize(), up = side.clone().cross(fwd);
            pass0.addScaledVector(side, -0.150).addScaledVector(up, 0.030);
            SPEED = pass0.distanceTo(ground) / (IMPACT - 1.5);
        })();
        var AWAY = pass0.clone().sub(ground).normalize(); AWAY0.copy(AWAY);
        var SPINAX = new T.Vector3(0.35, 0.8, 0.3).normalize(), rockR = 0.056;
        function rockAt(t) { return ground.clone().addScaledVector(AWAY, SPEED * (IMPACT - t)); }

        // handheld: a few slow sines, never white noise
        function sway(t, k) { return Math.sin(t * 1.7 + k) * 0.5 + Math.sin(t * 2.9 + k * 2.3) * 0.3 + Math.sin(t * 7.1 + k * 4.1) * 0.2; }

        function direct(t) {
            var tau = t - IMPACT, pos, look, fov;
            if (t < CUT) {
                pos = camA(t);
                look = new T.Vector3().lerpVectors(geo(60, -4).multiplyScalar(0.62), geo(64, 4).multiplyScalar(0.8), smooth(0, CUT, t));
                fov = mix(31, 27, smooth(0, CUT, t));
            } else {
                // low over the terminator, ground zero in profile; then a slow retreat
                var back = smooth(0.4, 8.5, tau);
                pos = geo(mix(4, -14, back), mix(15, 24, back)).multiplyScalar(mix(2.55, 5.9, back) - 0.02 * (t - CUT));
                look = IMP.clone().multiplyScalar(mix(0.98, 0.0, smooth(1.2, 7.5, tau))).add(new T.Vector3(0, mix(0.06, 0, back), 0));
                fov = mix(29, 33, back);
            }
            // narrow screens: widen the lens, and lean the framing towards the incoming rock
            var a = W / H;
            if (t >= CUT && a < 1.6) look.addScaledVector(AWAY, 0.42 * (1 - smooth(0.4, 1.4, a)) * (1 - 0.5 * smooth(1.2, 6, tau)));
            var hit = tau > 0 ? Math.exp(-tau * 0.9) : 0, late = tau > BREAK ? Math.exp(-(tau - BREAK) * 0.8) : 0;
            var amp = 0.0016 + 0.016 * hit * smooth(0.0, 0.10, tau) + 0.007 * late, sp = 1 + 2.4 * hit + late;
            var d = look.clone().sub(pos), L = d.length();
            look.add(new T.Vector3(sway(t * sp, 1), sway(t * sp, 5), sway(t * sp, 9)).multiplyScalar(amp * L));
            cam.position.copy(pos);
            cam.up.set(0, 1, 0).applyAxisAngle(d.normalize(), (t < CUT ? -0.10 : 0.09) + sway(t * sp, 13) * amp * 0.8);
            cam.lookAt(look);
            cam.fov = a >= 1.6 ? fov : 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.pow(1.6 / a, 0.86)) * 180 / Math.PI;
            cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        }

        var tmp = new T.Vector3(), tmp2 = new T.Vector3();
        function toScreen(p) { tmp.copy(p).project(cam); return { x: tmp.x * 0.5 + 0.5, y: 0.5 - tmp.y * 0.5, front: tmp.z < 1 }; }

        function render(t) {
            var tau = t - IMPACT, brk = tau - BREAK, go = smooth(FLASH - 1.3, FLASH, tau);
            U.uT.value = t; U.uTau.value = tau; U.uBrk.value = brk;
            U.uFront.value = tau > 0 ? 0.10 + 3.35 * (1 - Math.exp(-tau * 0.215)) * smooth(-0.2, 0.9, tau) : 0;
            U.uShock.value = tau > 0 ? 0.10 + 1.02 * Math.pow(tau, 0.8) : 0;
            U.uFire.value = tau > 0 ? 5.5 * Math.exp(-tau * 2.4) + 1.15 * Math.exp(-tau * 0.42) : 0;
            U.uCore.value = brk > 0 ? 0.95 * smooth(-0.3, 1.2, brk) + go * 5 : 0;
            U.uSeed.value = (t * 7.13) % 1;
            direct(t);

            U.uRock.value.copy(rockAt(Math.min(t, IMPACT)));
            U.uEntry.value = tau < 0 ? smooth(-0.95, -0.05, tau) : Math.exp(-tau * 14);
            rock.visible = tau < 0.03;
            if (rock.visible) {
                rock.position.copy(rockAt(t)); rock.scale.setScalar(rockR);
                rock.quaternion.setFromAxisAngle(SPINAX, 0.9 + t * 0.42); rock.updateMatrixWorld();
                rock.material.uniforms.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(rock.quaternion));
                rock.material.uniforms.uGoing.value.copy(AWAY).multiplyScalar(-1);
            }
            shell.visible = tau > 1.6; intact.visible = !shell.visible;
            boulders.visible = sparks.visible = tau > 0;
            core.visible = brk > -0.2;
            core.material.uniforms.uCoreR.value = 0.868 * (1 - 0.55 * Math.pow(go, 2.2)) + 0.004 * Math.sin(t * 9) * go;
            core.material.uniforms.uGo.value = go;

            renderer.setRenderTarget(R.scene); renderer.setClearColor(0, 1); renderer.clear(true, true, false);
            renderer.render(scene, cam);

            var tan = Math.tan(cam.fov * Math.PI / 360), e = cam.matrixWorld.elements;
            U.uCam.value.copy(cam.position);
            U.uRt.value.set(e[0], e[1], e[2]).multiplyScalar(tan * cam.aspect);
            U.uUp.value.set(e[4], e[5], e[6]).multiplyScalar(tan);
            U.uFwd.value.set(-e[8], -e[9], -e[10]);

            mVol.uniforms.tDepth.value = mCompose.uniforms.tDepth.value = R.scene.depthTexture;
            mVol.uniforms.uDust.value = smooth(-0.2, 1.8, brk);
            mVol.uniforms.uSteps.value = small ? 50 : mix(96, 64, smooth(0, 1, brk));
            pass(mVol, R.vol);
            mCompose.uniforms.tScene.value = R.scene.texture; mCompose.uniforms.tVol.value = R.vol.texture;
            mCompose.uniforms.uAir.value = 1 - smooth(0, 1.2, brk);
            pass(mCompose, R.hdr);

            // bloom: progressive blur, no threshold, energy preserving
            var src = R.hdr, n = R.down.length, i;
            for (i = 0; i < n; i++) {
                mDown.uniforms.tA.value = src.texture; mDown.uniforms.uTx.value.set(1 / src.width, 1 / src.height); mDown.uniforms.uFirst.value = i ? 0 : 1;
                pass(mDown, R.down[i]); src = R.down[i];
            }
            var up = R.down[n - 1];
            for (i = n - 2; i >= 0; i--) {
                mUp.uniforms.tA.value = R.down[i].texture; mUp.uniforms.tB.value = up.texture; mUp.uniforms.uTx.value.set(1 / up.width, 1 / up.height);
                pass(mUp, R.up[i]); up = R.up[i];
            }
            mStreak.uniforms.tA.value = R.down[1].texture; mStreak.uniforms.uStep.value = 0.006; mStreak.uniforms.uCut.value = 3.2; pass(mStreak, R.s1);
            mStreak.uniforms.tA.value = R.s1.texture; mStreak.uniforms.uStep.value = 0.021; mStreak.uniforms.uCut.value = 0; pass(mStreak, R.s2);

            // light shafts: from ground zero first, from the planet's heart at the end
            var heart = smooth(-0.5, 0.8, brk), from = toScreen(tmp2.copy(IMP).multiplyScalar(1.05 * (1 - heart)));
            mShaft.uniforms.tA.value = R.down[1].texture; mShaft.uniforms.uC.value.set(from.x, 1 - from.y); pass(mShaft, R.shaft);

            // exposure: the lens is blinded, stops down, then opens up again
            var g = mGrade.uniforms, hit = toScreen(IMP);
            g.tHdr.value = R.hdr.texture; g.tBloom.value = up.texture; g.tStreak.value = R.s2.texture;
            g.uExp.value = tau < 0 ? 1.0 : mix(mix(1.5, 0.52, smooth(0, 0.35, tau)), 0.92, smooth(0.8, 4.5, tau));
            g.uFlash.value = (tau > 0 ? Math.exp(-tau * 7) * 0.9 : 0) + (tau > FLASH - 0.06 ? smooth(FLASH - 0.06, FLASH + 0.08, tau) * 3 : 0);
            g.uWhite.value = tau > FLASH - 0.1 ? 1 : (tau > 0 ? 0.8 * Math.exp(-tau * 16) : 0);
            g.tShaft.value = R.shaft.texture;
            g.uShaft.value = tau < 0 ? 0 : 0.55 * Math.exp(-tau * 1.1) + 0.85 * smooth(-0.2, 1.6, brk) + 0.9 * go;
            g.uWave.value = tau > 0.05 && tau < 2.4 ? 0.42 * (tau - 0.05) + 0.02 : 0;
            g.uHit.value.set(hit.x, 1 - hit.y);
            g.uFade.value = smooth(0, 0.9, t);
            pass(mGrade, R.ldr);
            mOut.uniforms.tA.value = R.ldr.texture; mOut.uniforms.uTx.value.set(1 / W, 1 / H);
            mOut.uniforms.uBars.value = Math.max(0, 0.5 - (W / H) / 2.39 / 2) * (W / H > 1.2 ? 1 : 0) * smooth(0, 0.8, t);
            pass(mOut, null);
        }

        // compile every shader before the first frame, so nothing stutters mid-shot
        size(640, 360, 0.5); render(IMPACT + BREAK + 1); render(1);

        return {
            IMPACT: IMPACT, BREAK: BREAK, FLASH: FLASH, DURATION: DURATION, CUT: CUT,
            size: size, render: render,
            // milliseconds for one of the heaviest frames at the current size
            cost: function () {
                var gl = renderer.getContext(), px = new Uint8Array(4), at = IMPACT + BREAK - 0.9;
                function sync() { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
                render(at); sync();
                var t0 = performance.now(); render(at + 0.01); render(at + 0.02); sync();
                return (performance.now() - t0) / 2;
            },
            scale: function () { return scale; },
            // where the asteroid is on screen, and how far out
            track: function (t) { var p = rockAt(t), s = toScreen(p); s.range = Math.max(0, p.distanceTo(ground)); s.size = rockR * 1.25 / (p.distanceTo(cam.position) * Math.tan(cam.fov * Math.PI / 360)) / 2; s.behind = p.clone().sub(cam.position).dot(U.uFwd.value) < 0.05; return s; },
            dispose: function () {
                rt.forEach(function (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); });
                trash.forEach(function (x) { if (x && x.dispose) x.dispose(); });
                renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss();
            }
        };
    }

    window.DoomFilm = { create: create, IMPACT: IMPACT, DURATION: DURATION };
})();
