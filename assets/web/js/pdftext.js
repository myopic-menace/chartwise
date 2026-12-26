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
        out.push({ s: it.str, x: tx[4] + x0, y: tx[5] + y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0, angle: Math.round(ang * 180 / Math.PI), eol: !!it.hasEOL, font: tc.styles && tc.styles[it.fontName] ? tc.styles[it.fontName].fontFamily : 'sans-serif' });
      });
      return out;
    });
  };
  /* ---- whole words and links, for selecting and copying ----
     PdfText.read(page) gives { words, links }, in reading order, for one page:
       words: [{ s, x0, y0, x1, y1, a, line, glue }]  a = 0, 90, 180 or -90, the way the words run; glue = no space before it
       links: [{ url or dest (a place in the same PDF), text, boxes: [[x0, y0, x1, y1]], from, to }]
     All places are fractions of the page as printed (not turned by hand), like the pen marks are. */
  var ruler = null;
  function quarter(a) { a = Math.round(a / 90) * 90; return a === -180 ? 180 : a === 270 ? -90 : a; }
  function widths(font, str) {   // how far along the piece each letter starts, 0 to 1
    var out = [0], i;
    if (!ruler && typeof document !== 'undefined') ruler = document.createElement('canvas').getContext('2d');
    if (ruler) { ruler.font = '50px ' + font; for (i = 1; i <= str.length; i++) out.push(ruler.measureText(str.slice(0, i)).width); }
    else for (i = 1; i <= str.length; i++) out.push(i);
    var all = out[str.length] || 1;
    return out.map(function (v) { return v / all; });
  }
  /* pieces of text → words. The pieces a PDF is made of can hold a whole line or half a word. */
  PdfText.words = function (items, W, H) {
    var words = [], line = -1, end = null, open = false, last = null;
    items.forEach(function (it) {
      if (!it.s.trim()) { open = false; return; }
      if (last && last.s === it.s && Math.abs(last.x - it.x) < it.h * 0.15 && Math.abs(last.y - it.y) < it.h * 0.15) return;   // bold made by printing twice
      last = it;
      var a = quarter(it.angle), side = a === 90 || a === -90;
      // along = the way the words run, base = where their feet stand, both measured in reading direction
      var len = side ? it.h : it.w, tall = side ? it.w : it.h;
      var start = a === 0 ? it.x : a === 90 ? it.y : a === 180 ? -(it.x + it.w) : -(it.y + it.h);
      var base = a === 0 ? it.y + it.h : a === 90 ? -it.x : a === 180 ? -it.y : it.x + it.w;
      var gap = end ? start - end.at : 0, same = end && end.a === a && Math.abs(base - end.base) < Math.max(tall, end.tall) * 0.45 && gap > -tall * 0.5 && gap < tall * 2.5;
      if (!same) { line++; open = false; }
      if (gap > tall * 0.17) open = false;
      var w = widths(it.font, it.s), re = /\S+/g, m;
      while ((m = re.exec(it.s))) {
        var p0 = start + len * w[m.index], p1 = start + len * w[m.index + m[0].length], up = tall * 0.86, down = tall * 0.24;
        var box = a === 0 ? [p0, base - up, p1, base + down] : a === 90 ? [-base - down, p0, -base + up, p1] : a === 180 ? [-p1, -base - down, -p0, -base + up] : [base - up, -p1, base + down, -p0];
        var prev = words[words.length - 1];
        if (open && m.index === 0 && prev) {   // the rest of a word that was begun in the piece before
          prev.s += m[0]; prev.x0 = Math.min(prev.x0, box[0] / W); prev.y0 = Math.min(prev.y0, box[1] / H); prev.x1 = Math.max(prev.x1, box[2] / W); prev.y1 = Math.max(prev.y1, box[3] / H);
        } else words.push({ s: m[0], x0: box[0] / W, y0: box[1] / H, x1: box[2] / W, y1: box[3] / H, a: a, line: line });
        open = true;
      }
      if (/\s$/.test(it.s)) open = false;
      end = { at: start + len, base: base, tall: tall, a: a };
    });
    words.forEach(function (w) { w.s = w.s.replace(/\u00ad/g, ''); });
    return words.filter(function (w) { return w.s; });
  };

  /* a line's box and the way it runs, measured in reading direction: from, to, feet, height */
  function lineOf(words, i) {
    var n = words[i].line, a = words[i].a, L = { from: Infinity, to: -Infinity, base: 0, tall: 0, first: i, last: i, a: a };
    while (L.first > 0 && words[L.first - 1].line === n) L.first--;
    while (L.last < words.length - 1 && words[L.last + 1].line === n) L.last++;
    for (var k = L.first; k <= L.last; k++) {
      var w = words[k], s = a === 0 ? w.x0 : a === 90 ? w.y0 : a === 180 ? -w.x1 : -w.y1, e = a === 0 ? w.x1 : a === 90 ? w.y1 : a === 180 ? -w.x0 : -w.y0;
      L.from = Math.min(L.from, s); L.to = Math.max(L.to, e);
      L.base = a === 0 ? w.y1 : a === 90 ? -w.x0 : a === 180 ? -w.y0 : w.x1;
      L.tall = Math.max(L.tall, a === 0 || a === 180 ? w.y1 - w.y0 : w.x1 - w.x0);
    }
    return L;
  }
  /* does the line starting at word i carry straight on from the line above it? */
  function follows(words, i) {
    if (i < 1 || words[i].line === words[i - 1].line) return false;
    var A = lineOf(words, i - 1), B = lineOf(words, i), step = B.base - A.base;
    return A.a === B.a && step > 0 && step < Math.max(A.tall, B.tall) * 1.7 && Math.abs(A.tall - B.tall) < A.tall * 0.25 && B.from < A.to && B.to > A.from;
  }
  /* how far the lines standing together with line L reach */
  function blockEdge(words, L, seen) {
    var i = L.first, to, run = [];
    if (seen[i] !== undefined) return seen[i];
    while (i > 0 && follows(words, i)) i = lineOf(words, i - 1).first;
    var N = lineOf(words, i); to = N.to; run.push(N.first);
    while (N.last + 1 < words.length && follows(words, N.last + 1)) { N = lineOf(words, N.last + 1); to = Math.max(to, N.to); run.push(N.first); }
    run.forEach(function (k) { seen[k] = to; });
    return to;
  }
  var NEWROW = /^(rows?|rnds?|rounds?|step|size|note|\(?\d+[.):]|[•●▪◦*–—-])/i;
  /* the words from..to as text to paste: lines that only wrapped run on, rows and lists keep their own lines */
  PdfText.text = function (words, from, to) {
    var out = '', blocks = {};
    for (var i = from; i <= to; i++) {
      var w = words[i], sep = '';
      if (i > from) {
        if (w.glue) sep = '';
        else if (w.line === words[i - 1].line) sep = ' ';
        else {
          sep = '\n';
          if (follows(words, i) && !NEWROW.test(w.s)) {
            // the line above ran to the edge: this word wouldn't have fitted on it
            var A = lineOf(words, i - 1), B = lineOf(words, i), edge = blockEdge(words, A, blocks);
            var own = B.a === 0 || B.a === 180 ? w.x1 - w.x0 : w.y1 - w.y0;
            if (A.to - A.from > 0.22 && A.to + own + A.tall * 0.2 > edge - 0.005) sep = ' ';
          }
        }
      }
      out += sep + w.s;
    }
    return out;
  };

  /* ---- addresses that are only written as words ---- */
  var ENDS = 'com|org|net|info|co|uk|de|fr|dk|se|nl|ca|au|nz|ie|eu|es|fi|ch|io|tv|shop|blog|studio|design', SHORT = ENDS + '|be|ly|gl|me|no|it|is|gg|page|link|site|app';
  var WEB = new RegExp('(?:https?://|www\\.)[^\\s<>"“”]+|(?:[a-z0-9-]+\\.)+(?:' + SHORT + ')/[^\\s<>"“”]+|(?:[a-z0-9-]{2,}\\.)+(?:' + ENDS + ')(?![\\w-]|\\.\\w)/?', 'i');
  var MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i;
  function trimEnd(u) {
    for (;;) {
      var c = u.charAt(u.length - 1);
      if (/[.,;:!?'’"”»*…]/.test(c) || (c === ')' && u.split('(').length < u.split(')').length) || (c === ']' && u.indexOf('[') < 0) || (c === '}' && u.indexOf('{') < 0)) u = u.slice(0, -1);
      else return u;
    }
  }
  PdfText.address = function (s) {   // the web or mail address inside a word, or null
    var m = MAIL.exec(s);
    if (m && !/^https?:|^www\./i.test(s)) return { at: m.index, shown: m[0], url: /^mailto:/i.test(m[0]) ? m[0] : 'mailto:' + m[0] };
    m = WEB.exec(s); if (!m) return null;
    if (m.index && /[\w@.-]/.test(s.charAt(m.index - 1))) return null;
    var u = trimEnd(m[0]);
    if (/^(https?:\/\/|www\.)$/i.test(u) || !/\w\.\w/.test(u)) return null;
    return { at: m.index, shown: u, url: /^https?:/i.test(u) ? u : 'https://' + u };
  };
  function boxesOf(words, from, to) {   // one box per line
    var out = [], line = null;
    for (var i = from; i <= to; i++) {
      var w = words[i], b = out[out.length - 1];
      if (line === w.line) { b[0] = Math.min(b[0], w.x0); b[1] = Math.min(b[1], w.y0); b[2] = Math.max(b[2], w.x1); b[3] = Math.max(b[3], w.y1); }
      else { out.push([w.x0, w.y0, w.x1, w.y1]); line = w.line; }
    }
    return out;
  }
  PdfText.boxes = boxesOf;
  PdfText.written = function (words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
      var a = PdfText.address(words[i].s); if (!a) continue;
      var to = i, s = words[i].s;
      // a long address may go on over the line: only when it ran to the end of its line, and what follows looks like more of it
      while (/^(https?:|www\.|[^@]*\/)/i.test(s) && a.at + a.shown.length >= s.length - (/[.?]$/.test(s) ? 1 : 0) && words[to + 1] && follows(words, to + 1)) {
        var nx = words[to + 1].s;
        if (/^https?:|^www\./i.test(nx) || !(/[\/=?&_%#]/.test(nx) || (/[-\/=?&_%.]$/.test(s) && !/[.]$/.test(s) && /^[\w-]+[.,;)]?$/.test(nx)) || (nx.length >= 8 && /\d/.test(nx) && /[a-z]/i.test(nx) && !/[,:()]/.test(nx)))) break;
        to++; words[to].glue = true; s += nx; a = PdfText.address(s);
      }
      out.push({ url: a.url, text: a.shown, boxes: boxesOf(words, i, to), from: i, to: to });
      i = to;
    }
    return out;
  };

  function inside(b, w) { var x = (w.x0 + w.x1) / 2, y = (w.y0 + w.y1) / 2; return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]; }
  PdfText.read = function (page) {
    var vp = page.getViewport({ scale: 1, rotation: page.rotate }), W = vp.width, H = vp.height;
    return Promise.all([
      PdfText.items(page, { scale: 1, rotation: page.rotate }),
      page.getAnnotations().catch(function () { return []; }),
    ]).then(function (r) {
      var words = PdfText.words(r[0], W, H), links = [];
      // letters without a meaning (some fonts carry none) can't be copied, so they count as no words at all
      var all = words.map(function (w) { return w.s; }).join(''), junk = (all.match(/[\u0000-\u001f\ue000-\uf8ff\ufffd]/g) || []).length;
      if (junk > all.length / 2) words = [];
      (r[1] || []).forEach(function (an) {
        if (an.subtype !== 'Link') return;
        var url = an.url || an.unsafeUrl || '', dest = an.dest || null;
        if (url && !/^(https?:\/\/|mailto:)/i.test(url)) { var ad = PdfText.address(url); url = ad ? ad.url : ''; }
        if (!url && !dest) return;
        var rects = [], q = an.quadPoints;
        if (q && q.length >= 8) for (var i = 0; i + 7 < q.length; i += 8) rects.push([Math.min(q[i], q[i + 2], q[i + 4], q[i + 6]), Math.min(q[i + 1], q[i + 3], q[i + 5], q[i + 7]), Math.max(q[i], q[i + 2], q[i + 4], q[i + 6]), Math.max(q[i + 1], q[i + 3], q[i + 5], q[i + 7])]);
        else rects.push(an.rect);
        var boxes = rects.map(function (t) {
          var a = vp.convertToViewportPoint(t[0], t[1]), b = vp.convertToViewportPoint(t[2], t[3]);
          return [Math.min(a[0], b[0]) / W, Math.min(a[1], b[1]) / H, Math.max(a[0], b[0]) / W, Math.max(a[1], b[1]) / H];
        }).filter(function (b) { return b[2] > b[0] && b[3] > b[1]; });
        if (!boxes.length) return;
        var L = { url: url, dest: url ? null : dest, text: '', boxes: boxes, from: -1, to: -1 };
        words.forEach(function (w, i) { if (boxes.some(function (b) { return inside(b, w); })) { if (L.from < 0) L.from = i; L.to = i; } });
        if (L.from >= 0) L.text = PdfText.text(words, L.from, L.to);
        links.push(L);
      });
      PdfText.written(words).forEach(function (w) {
        // where the page has a real link on the same words, that one knows the whole address
        if (!links.some(function (l) { return l.url && l.boxes.some(function (b) { return w.boxes.some(function (c) { return b[0] < c[2] && b[2] > c[0] && b[1] < (c[1] + c[3]) / 2 && b[3] > (c[1] + c[3]) / 2; }); }); })) links.push(w);
      });
      return { words: words, links: links };
    });
  };
  if (typeof module !== 'undefined') module.exports = PdfText;
})(typeof window !== 'undefined' ? window : this);
