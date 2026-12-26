/* Words on a pattern page, with where they stand. One place for reading text out of a PDF: the symbol key reader uses it,
   and anything else that needs the words (selecting, copying, links) should too. */
(function (root) {
  'use strict';
  var PdfText = root.PdfText = {};
  /* page: a pdf.js page. Gives [{s, x, y, w, h, eol}] in viewport units, y = top of the letters.
     opts = { scale, rotation } like page.getViewport. Pages without a text layer (scans, outlined text) give []. */
  PdfText.items = function (page, opts) {
    var vp = page.getViewport({ scale: (opts && opts.scale) || 1, rotation: opts && opts.rotation !== undefined ? opts.rotation : page.rotate });
    return page.getTextContent().then(function (tc) {
      var out = [], a = vp.transform;
      (tc.items || []).forEach(function (it) {
        if (typeof it.str !== 'string' || !it.str) return;
        var m = it.transform, k = vp.scale;
        // text matrix × viewport matrix: e,f is the start of the baseline on screen
        var tx = [a[0] * m[0] + a[2] * m[1], a[1] * m[0] + a[3] * m[1], a[0] * m[2] + a[2] * m[3], a[1] * m[2] + a[3] * m[3], a[0] * m[4] + a[2] * m[5] + a[4], a[1] * m[4] + a[3] * m[5] + a[5]];
        var h = Math.hypot(tx[2], tx[3]) || it.height * k, w = it.width * k, ang = Math.atan2(tx[1], tx[0]);
        // the box of the word, also when the page is turned a quarter
        var c = Math.cos(ang), s = Math.sin(ang), xs = [0, w * c, h * s, w * c + h * s], ys = [0, w * s, -h * c, w * s - h * c];
        var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
        out.push({ s: it.str, x: tx[4] + x0, y: tx[5] + y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0, angle: Math.round(ang * 180 / Math.PI), eol: !!it.hasEOL });
      });
      return out;
    });
  };
})(this);
