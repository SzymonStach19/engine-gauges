'use strict';
// The Store icon (140 x 140): a sport dial on a dark rounded tile, the scale in the M colours, the needle near the red.
// node tools/make_icon.js apps/szs_engine/icon.png
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const Module = require('module'), real = Module._resolveFilename;
Module._resolveFilename = function (req, parent) {
    if (/^\.\/kit\//.test(req)) return real.call(this, path.join(R, 'kit', 'runtime', req.slice(6)), parent);
    return real.apply(this, arguments);
};
const { Canvas } = require(path.join(R, 'kit', 'runtime', 'canvas'));
const P = require(path.join(R, 'apps', 'szs_engine', 'pages'));
const cv = new Canvas(140, 140), cx = 70, cy = 74, r = 50;
// a dark rounded tile with a soft lift at the top
cv.roundRect(4, 4, 132, 132, 30, '#0d0d0f');
cv.card(4, 4, 132, 132, 30, ['#202024', '#0b0b0d']);
// the scale: one smooth ring in the M colours, the track after the needle, a red rim over the hot end
const A0 = -135, A1 = 135, AN = 62;
cv.arc(cx, cy, r - 11, r, A0, A1, '#2a2a2e', { round: true });
cv.arc(cx, cy, r - 11, r, A0, AN, '#81c4ff', { round: true, ramp: ['#81c4ff', '#3f7fc8', '#2c5fa8', '#b03a5a', '#e7222e'], rampFrom: A0, rampTo: A1 });
cv.arc(cx, cy, r + 4, r + 7, 85, A1, '#e7222e', { round: true });
// ticks inside the ring
for (let d = A0; d <= A1 + 0.1; d += 27) { const t = d * Math.PI / 180; cv.line(cx + Math.sin(t) * (r - 18), cy - Math.cos(t) * (r - 18), cx + Math.sin(t) * (r - 23), cy - Math.cos(t) * (r - 23), 2, '#6a6a70'); }
// the needle: white, a red tip, the hub
const a = AN * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
cv.line(cx - s * 8, cy + c * 8, cx + s * (r - 6), cy - c * (r - 6), 5, '#ffffff');
cv.line(cx + s * (r - 20), cy - c * (r - 20), cx + s * (r - 6), cy - c * (r - 6), 5, '#e7222e');
cv.circle(cx, cy, 9, '#f2f2f2');
cv.circle(cx, cy, 4, '#0d0d0f');
fs.writeFileSync(process.argv[2], cv.png());
