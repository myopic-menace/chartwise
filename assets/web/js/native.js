/* Bridge to the Android shell. In a desktop browser (preview/tests) it falls back to localStorage and file inputs. */
(function (root) {
  'use strict';
  var token = null, cbs = {}, nextCb = 1, mem = {};
  var has = typeof root.ChartwiseNative !== 'undefined';
  root.__cwBoot = function (t) { token = t; var f = N.onBoot; N.onBoot = null; if (f) f(); };
  root.__cwCb = function (id, res) { var f = cbs[id]; delete cbs[id]; if (f) f(res); };

  function call(method, args) {
    if (!has) return null;
    var r = root.ChartwiseNative.call(token, method, JSON.stringify(args || {}));
    if (r === null || r === undefined || r === '') return null;
    try { return JSON.parse(r); } catch (e) { return null; }
  }
  function later(method, args) {
    return new Promise(function (resolve) {
      var id = nextCb++; cbs[id] = resolve;
      args = Object.assign({ cb: id }, args || {});
      var r = call(method, args);
      if (r && !r.pending) { delete cbs[id]; resolve(r); }
    });
  }
  function pickBrowser(accept) {
    return new Promise(function (resolve) {
      var inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept;
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return resolve({ ok: false, cancelled: true });
        resolve({ ok: true, url: URL.createObjectURL(f), name: f.name, mime: f.type });
      };
      inp.click();
    });
  }

  var N = {
    native: has,
    ready: function () { return !has || !!token; },
    loadState: function () {
      if (has) { var r = call('getState'); return r && r.state ? r.state : null; }
      try { return localStorage.getItem('cw.state'); } catch (e) { return null; }
    },
    saveState: function (json) {
      if (has) return call('saveState', { state: json });
      try { localStorage.setItem('cw.state', json); } catch (e) { }
    },
    /* chart images live as files next to the data; returns the URL to show them */
    saveImage: function (id, dataUrl) {
      if (has) { call('saveImage', { id: id, data: dataUrl.split(',')[1] }); return N.imageUrl(id); }
      mem[id] = dataUrl; try { localStorage.setItem('cw.img.' + id, dataUrl); } catch (e) { }
      return dataUrl;
    },
    imageUrl: function (id) {
      if (has) return '/files/img/' + id + '.png';
      if (mem[id]) return mem[id];
      try { return localStorage.getItem('cw.img.' + id) || ''; } catch (e) { return ''; }
    },
    deleteImage: function (id) { if (has) call('deleteImage', { id: id }); else { delete mem[id]; try { localStorage.removeItem('cw.img.' + id); } catch (e) { } } },
    /* PDF or image of a pattern; resolves {ok, url, name, mime} */
    pickPattern: function () { return has ? later('pickFile', {}) : pickBrowser('application/pdf,image/*'); },
    pickPdf: function () { return has ? later('pickFile', { pdf: true }) : pickBrowser('application/pdf'); },
    /* keep a picked/imported PDF with the project; file = {url, name} from a pick. Returns true when stored. */
    keepPdf: function (file, id) {
      if (has) { var r = call('keepPdf', { name: String(file.url).split('/').pop(), id: id }); return !!(r && r.ok); }
      mem['pdf:' + id] = file.url; return true;   // preview: for this session only
    },
    pdfUrl: function (id) { return has ? '/files/pdf/' + id + '.pdf' : (mem['pdf:' + id] || ''); },
    deletePdf: function (id) { if (has) call('deletePdf', { id: id }); else delete mem['pdf:' + id]; },
    pickImage: function () { return has ? later('pickFile', { images: true }) : pickBrowser('image/*'); },
    exportBackup: function (json, name) {
      if (has) return later('exportBackup', { data: json, name: name });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; a.click();
      return Promise.resolve({ ok: true });
    },
    importBackup: function () {
      if (has) return later('importBackup', {}).then(function (r) {
        if (!r || !r.ok) return r;
        return fetch(r.url).then(function (x) { return x.text(); }).then(function (t) { return { ok: true, data: t }; });
      });
      return pickBrowser('application/json,.json').then(function (r) {
        if (!r.ok) return r;
        return fetch(r.url).then(function (x) { return x.text(); }).then(function (t) { return { ok: true, data: t }; });
      });
    },
    keepAwake: function (on) { call('keepAwake', { on: !!on }); },
    /* volume up/down count rows while a chart or counter is open (the shell swallows the keys only when on) */
    /* the floating counter bubble; returns {ok} or {needPermission:true} */
    floating: function (on, ask) { return call('floating', { on: !!on, ask: !!ask }) || { ok: true }; },
    /* the counter in the pull-down screen: what to show, the presses waiting to be counted, and the permission for it */
    pull: function (o) { return call('pull', o) || {}; },
    pullQueue: function () { var r = call('pullQueue'); return (r && r.presses) || []; },
    pullAsk: function () { return has ? later('pullAsk') : Promise.resolve({ ok: true }); },
    pullSettings: function () { call('pullSettings'); },
    volumeKeys: function (on) { call('volumeKeys', { on: !!on }); },
    haptic: function (kind) { if (N.hapticsOn) call('haptic', { kind: kind || 'tap' }); },
    hapticsOn: true,
    openUrl: function (url) { if (has) call('openUrl', { url: url }); else window.open(url, '_blank'); },
    /* put words on the phone's clipboard; resolves true when they are there */
    copyText: function (text) {
      if (has) { var r = call('copyText', { text: text }); return Promise.resolve(!!(r && r.ok)); }
      return navigator.clipboard ? navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; }) : Promise.resolve(false);
    },
    pendingIntent: function () { return call('pendingIntent'); },
    diag: function () { return call('diag') || { version: 'preview', device: navigator.userAgent }; },
    clearDiag: function () { call('clearDiag'); },
    logError: function (msg) { if (!has) console.warn('[chartwise] ' + msg); call('logError', { msg: String(msg).slice(0, 2000) }); },
    exit: function () { call('exit'); },
  };
  root.Native = N;
  root.addEventListener('error', function (e) { N.logError((e.message || 'error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || '')); });
  root.addEventListener('unhandledrejection', function (e) { N.logError('promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)); });
})(this);
