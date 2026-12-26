// Words, wrapped lines and written-out addresses, from pieces of text as a PDF gives them
const T = require('../assets/web/js/pdftext.js');
let fails = 0, n = 0;
function eq(a, b, msg) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('  ✗ ' + msg + '\n      got  ' + JSON.stringify(a) + '\n      want ' + JSON.stringify(b)); } }
const url = s => { const a = T.address(s); return a && a.url; };
eq(url('https://youtu.be/abc_D-1?t=4.'), 'https://youtu.be/abc_D-1?t=4', 'full stop after an address');
eq(url('(www.knit.com/help)'), 'https://www.knit.com/help', 'brackets around it');
eq(url('https://en.wikipedia.org/wiki/Knit_(craft)'), 'https://en.wikipedia.org/wiki/Knit_(craft)', 'brackets inside it');
eq(url('youtu.be/xYz'), 'https://youtu.be/xYz', 'no www');
eq(url('ravelry.com,'), 'https://ravelry.com', 'bare name');
eq(url('me@knit.co.uk.'), 'mailto:me@knit.co.uk', 'mail');
eq(url('Video:https://vimeo.com/12'), 'https://vimeo.com/12', 'stuck to the word before it');
['k2tog.Then', 'sl.st/k1', 'approx.10', 'row.No', 'and/or', 'M1L/M1R', '3.5mm', 'www.', 'https://', 'st.in', 'k2,p2.k2'].forEach(s => eq(url(s), null, 'not an address: ' + s));
// pieces: each letter 5 wide on a 600 x 800 page
const it = (s, x, y) => ({ s, x, y, w: s.length * 5, h: 10, angle: 0, font: 'x' });
let w = T.words([it('Work the rib', 50, 100), it('bing', 110, 100), it('now', 135, 100), it('far', 400, 100)], 600, 800);
eq(w.map(x => x.s), ['Work', 'the', 'ribbing', 'now', 'far'], 'halves of a word are joined');
eq(w.map(x => x.line), [0, 0, 0, 0, 1], 'a wide gap is another column');
const para = [it('Knit every stitch in the round until the piece is long and', 50, 100), it('then bind off loosely.', 50, 114), it('Row 1: knit.', 50, 128)];
w = T.words(para, 600, 800); eq(T.text(w, 0, w.length - 1), 'Knit every stitch in the round until the piece is long and then bind off loosely.\nRow 1: knit.', 'wrapped lines run on, rows do not');
w = T.words([it('see https://www.youtube.com/watch?v=', 50, 100), it('dQw4w9WgXcQ for help', 50, 114)], 600, 800); eq(T.written(w).map(l => l.url), ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'], 'address over two lines');
w = T.words([it('see https://youtu.be/abc', 50, 100), it('k2, p2 to the end', 50, 114)], 600, 800); eq(T.written(w).map(l => l.url), ['https://youtu.be/abc'], 'the next line is not part of the address');
w = T.words([it('see https://youtu.be/abc.', 50, 100), it('Row 2/3 is next', 50, 114)], 600, 800); eq(T.written(w).map(l => l.url), ['https://youtu.be/abc'], 'nor after a full stop');
console.log(`pdftext: ${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
