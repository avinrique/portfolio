/* Where the Sun, Earth and Moon really are at a given moment.

   Pure maths, no DOM and no Three.js. Used by the hero globe, the caption
   under it and the `lunar` sequence (js/lunar.js).
   - Moon: Meeus, Astronomical Algorithms ch. 47 (largest terms)
   - Sun: Meeus ch. 25; Earth's turn: sidereal time
   - Moon's facing (libration): IAU rotation elements
   Checked against NASA JPL Horizons on nine dates in 2026-2030: directions
   agree to about 0.01 degrees, the Moon's distance to within 50 km.

   Scene axes: Earth at the origin, y = north of Earth's orbit. The Sun is held
   at azimuth `az`, so day, night and moon phase fall where they really do.
   Textures are the usual equirectangular maps with longitude 0 in the middle. */
(function (root) {
    'use strict';
    var RAD = Math.PI / 180, TAU = Math.PI * 2, DAY = 86400000;
    var SYNODIC = 29.530588853 * DAY, KM_AU = 149597870.7;
    function s(d) { return Math.sin(d * RAD); }
    function c(d) { return Math.cos(d * RAD); }
    function wrap(d) { return ((d % 360) + 360) % 360; }

    // D, M, M', F, longitude (1e-6 deg), distance (m)
    var LR = [
        [0,0,1,0,6288774,-20905355],[2,0,-1,0,1274027,-3699111],[2,0,0,0,658314,-2955968],[0,0,2,0,213618,-569925],
        [0,1,0,0,-185116,48888],[0,0,0,2,-114332,-3149],[2,0,-2,0,58793,246158],[2,-1,-1,0,57066,-152138],
        [2,0,1,0,53322,-170733],[2,-1,0,0,45758,-204586],[0,1,-1,0,-40923,-129620],[1,0,0,0,-34720,108743],
        [0,1,1,0,-30383,104755],[2,0,0,-2,15327,10321],[0,0,1,2,-12528,0],[0,0,1,-2,10980,79661],
        [4,0,-1,0,10675,-34782],[0,0,3,0,10034,-23210],[4,0,-2,0,8548,-21636],[2,1,-1,0,-7888,24208],
        [2,1,0,0,-6766,30824],[1,0,-1,0,-5163,-8379],[1,1,0,0,4987,-16675],[2,-1,1,0,4036,-12831],
        [2,0,2,0,3994,-10445],[4,0,0,0,3861,-11650],[2,0,-3,0,3665,14403],[0,1,-2,0,-2689,-7003],
        [2,0,-1,2,-2602,0],[2,-1,-2,0,2390,10056],[1,0,1,0,-2348,6322],[2,-2,0,0,2236,-9884],
        [0,1,2,0,-2120,5751],[0,2,0,0,-2069,0],[2,-2,-1,0,2048,-4950],[2,0,1,-2,-1773,4130],
        [2,0,0,2,-1595,0],[4,-1,-1,0,1215,-3958],[0,0,2,2,-1110,0],[3,0,-1,0,-892,3258],
        [2,1,1,0,-810,2616],[4,-1,-2,0,759,-1897],[0,2,-1,0,-713,-2117],[2,2,-1,0,-700,2354]
    ];
    // D, M, M', F, latitude (1e-6 deg)
    var B = [
        [0,0,0,1,5128122],[0,0,1,1,280602],[0,0,1,-1,277693],[2,0,0,-1,173237],[2,0,-1,1,55413],[2,0,-1,-1,46271],
        [2,0,0,1,32573],[0,0,2,1,17198],[2,0,1,-1,9266],[0,0,2,-1,8822],[2,-1,0,-1,8216],[2,0,-2,-1,4324],
        [2,0,1,1,4200],[2,1,0,-1,-3359],[2,-1,-1,1,2463],[2,-1,0,1,2211],[2,-1,-1,-1,2065],[0,1,-1,-1,-1870],
        [4,0,-1,-1,1828],[0,1,0,1,-1794],[0,0,0,3,-1749],[0,1,-1,1,-1565],[1,0,0,1,-1491],[0,1,1,1,-1475],
        [0,1,1,-1,-1410],[0,1,0,-1,-1344],[1,0,0,-1,-1335],[0,0,3,1,1107],[4,0,0,-1,1021],[4,0,-1,1,833]
    ];

    // geocentric positions of date; angles in degrees, distances in km
    function at(ms) {
        var dUT = ms / DAY - 10957.5, d = dUT + 69.2 / 86400, T = d / 36525; // days since J2000 (UT, then TT)
        var node = 125.04452 - 1934.136261 * T;
        var nut = -0.00478 * s(node) - 0.00037 * s(2 * (280.4665 + 36000.7698 * T));
        var eps = 23.4392911 - 0.0130042 * T + 0.00256 * c(node);

        var Ms = 357.5291092 + 35999.0502909 * T;
        var eq = (1.914602 - 0.004817 * T) * s(Ms) + (0.019993 - 0.000101 * T) * s(2 * Ms) + 0.000289 * s(3 * Ms);
        var sunLon = wrap(280.46646 + 36000.76983 * T + 0.0003032 * T * T + eq - 0.00569 + nut);
        var ecc = 0.016708634 - 0.000042037 * T;
        var sunDist = 1.000001018 * (1 - ecc * ecc) / (1 + ecc * c(Ms + eq)) * KM_AU;

        var L = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T;
        var D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T;
        var Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T;
        var F = 93.272095 + 483202.0175233 * T - 0.0036539 * T * T;
        var E = 1 - 0.002516 * T, A1 = 119.75 + 131.849 * T, A3 = 313.45 + 481266.484 * T;
        var sl = 3958 * s(A1) + 1962 * s(L - F) + 318 * s(53.09 + 479264.29 * T), sr = 0, sb = -2235 * s(L) + 382 * s(A3) + 175 * s(A1 - F) + 175 * s(A1 + F) + 127 * s(L - Mp) - 115 * s(L + Mp);
        LR.forEach(function (k) {
            var a = k[0] * D + k[1] * Ms + k[2] * Mp + k[3] * F, e = Math.pow(E, Math.abs(k[1]));
            sl += k[4] * e * s(a); sr += k[5] * e * c(a);
        });
        B.forEach(function (k) { sb += k[4] * Math.pow(E, Math.abs(k[1])) * s(k[0] * D + k[1] * Ms + k[2] * Mp + k[3] * F); });
        var moonLon = wrap(L + sl / 1e6 + nut), moonLat = sb / 1e6, moonDist = 385000.56 + sr / 1000;

        var elong = wrap(moonLon - sunLon); // 0 new, 90 first quarter, 180 full
        var psi = Math.acos(c(moonLat) * c(elong));
        var i = Math.atan2(sunDist * Math.sin(psi), moonDist - sunDist * Math.cos(psi));
        return {
            ms: ms, T: T, d: d, eps: eps,
            gmst: wrap(280.46061837 + 360.98564736629 * dUT + nut * c(eps)),
            sun: { lon: sunLon, dist: sunDist },
            moon: { lon: moonLon, lat: moonLat, dist: moonDist, elong: elong, lit: (1 + Math.cos(i)) / 2 }
        };
    }

    /* ---------- vectors [x,y,z] and quaternions [x,y,z,w] ---------- */
    function dir(lon, lat) { return [c(lat) * c(lon), s(lat), -c(lat) * s(lon)]; }
    function qx(a) { return [s(a / 2), 0, 0, c(a / 2)]; }
    function qy(a) { return [0, s(a / 2), 0, c(a / 2)]; }
    function mul(a, b) {
        return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    }
    function chain() { return Array.prototype.reduce.call(arguments, mul); }
    function turn(q, v) { var r = mul(mul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [r[0], r[1], r[2]]; }
    function toLatLon(v) { return { lat: Math.asin(Math.max(-1, Math.min(1, v[1]))) / RAD, lon: Math.atan2(-v[2], v[0]) / RAD }; }

    function moonFacing(k, spin) {
        var d = k.d, T = k.T;
        var e1 = 125.045 - 0.0529921 * d, e2 = 250.089 - 0.1059842 * d, e3 = 260.008 + 13.0120009 * d, e4 = 176.625 + 13.3407154 * d, e5 = 357.529 + 0.9856003 * d;
        var ra = 269.9949 + 0.0031 * T - 3.8787 * s(e1) - 0.1204 * s(e2) + 0.07 * s(e3) - 0.0172 * s(e4);
        var de = 66.5392 + 0.013 * T + 1.5419 * c(e1) + 0.0239 * c(e2) - 0.0278 * c(e3) + 0.0068 * c(e4);
        var W = 38.3213 + 13.17635815 * d - 1.4e-12 * d * d + 3.561 * s(e1) + 0.1208 * s(e2) - 0.0642 * s(e3) + 0.0158 * s(e4) + 0.0252 * s(e5);
        return chain(qy(spin + 1.39697 * T), qx(-23.4392911), qy(ra + 90), qx(90 - de), qy(W)); // J2000 elements, carried to today
    }

    /* Directions and orientations for a scene with the Sun at azimuth `az` degrees.
       `gmst` overrides how far the Earth has turned (time-lapse). */
    function frame(ms, az, gmst) {
        var k = at(ms), spin = (az || 0) - k.sun.lon;
        return {
            sky: k,
            sun: dir(az || 0, 0),
            moon: dir(k.moon.lon + spin, k.moon.lat),
            earthQ: chain(qy(spin), qx(-k.eps), qy(gmst == null ? k.gmst : gmst)),
            moonQ: moonFacing(k, spin)
        };
    }

    // the points on Earth that have the Sun / the Moon straight overhead
    function overhead(ms) {
        var f = frame(ms, 0), inv = [-f.earthQ[0], -f.earthQ[1], -f.earthQ[2], f.earthQ[3]];
        return { sun: toLatLon(turn(inv, f.sun)), moon: toLatLon(turn(inv, f.moon)) };
    }
    // the point on the Moon that faces the centre of the Earth
    function libration(ms) {
        var f = frame(ms, 0), q = f.moonQ;
        return toLatLon(turn([-q[0], -q[1], -q[2], q[3]], f.moon.map(function (x) { return -x; })));
    }

    // the four exact phases get half a day either side; everything between is a crescent or gibbous
    function phaseName(elong, reach) {
        var q = Math.round(elong / 90), near = Math.abs(elong - q * 90) < (reach || 6.1);
        if (near) return ['New moon', 'First quarter', 'Full moon', 'Last quarter'][q % 4];
        return ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'][Math.floor(elong / 90)];
    }
    // next time the elongation reaches `target` degrees (0 new, 180 full), to about a second
    function next(ms, target) {
        var off = function (t) { return wrap(at(t).moon.elong - target); };
        var t = ms + (360 - off(ms)) / 360 * SYNODIC;
        for (var i = 0; i < 8; i++) { var e = off(t); if (e > 180) e -= 360; t -= e / 360 * SYNODIC; }
        return t <= ms ? next(ms + DAY, target) : t;
    }

    var Sky = { at: at, frame: frame, overhead: overhead, libration: libration, phaseName: phaseName, next: next, SYNODIC: SYNODIC, dir: dir, turn: turn, toLatLon: toLatLon };
    if (typeof module !== 'undefined' && module.exports) module.exports = Sky; else root.Sky = Sky;
})(this);
