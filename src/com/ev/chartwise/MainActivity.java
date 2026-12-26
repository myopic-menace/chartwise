package com.ev.chartwise;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;
    static final int REQ_PICK = 11, REQ_EXPORT = 12, REQ_RESTORE = 13, REQ_NOTIFY = 14;

    private WebView web;
    private Store store;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile String token = "";
    private volatile boolean booted = false;
    private volatile boolean volumeKeys = false;
    private volatile boolean floating = false;
    static volatile MainActivity current;
    private float density = 1f;
    private int insetTop, insetBottom, insetKb;
    private final Map<Integer, Integer> requestCb = new HashMap<>();
    private String pendingExport;
    private volatile String pendingIntentResult;
    private OnBackInvokedCallback backCb;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        store = new Store(getFilesDir(), getCacheDir());
        io.execute(new Runnable() { @Override public void run() { store.cleanImports(System.currentTimeMillis()); } });
        density = getResources().getDisplayMetrics().density;

        Window w = getWindow();
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        w.setNavigationBarContrastEnforced(false);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0a1222"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSafeBrowsingEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(true);
        web.addJavascriptInterface(new Bridge(), "ChartwiseNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR)
                    App.logError(MainActivity.this, "console: " + m.message() + " @ " + m.sourceId() + ":" + m.lineNumber());
                return true;
            }
        });
        setContentView(web);
        w.setDecorFitsSystemWindows(false);
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = in.getInsets(WindowInsets.Type.ime());
                insetTop = Math.round(bars.top / density);
                insetBottom = Math.round(bars.bottom / density);
                insetKb = Math.max(0, Math.round((ime.bottom - bars.bottom) / density));
                pushInsets();
                return in;
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            backCb = new OnBackInvokedCallback() { @Override public void onBackInvoked() { handleBack(); } };
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCb);
        }

        handleIntent(getIntent());
        web.loadUrl(ORIGIN + "/app/index.html");
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() { handleBack(); }

    /** While a chart or counter screen has asked for them, the volume buttons count rows instead of changing the volume. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (volumeKeys && booted && web != null && (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0)
                web.evaluateJavascript("window.Chartwise&&Chartwise.key('" + (k == KeyEvent.KEYCODE_VOLUME_UP ? "up" : "down") + "')", null);
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    /* ---- floating counter: the bubble appears when Chartwise leaves the screen and goes away when it returns ---- */
    @Override
    protected void onStart() {
        super.onStart();
        FloatService f = FloatService.instance;
        if (f != null) f.hide();
    }

    @Override
    protected void onStop() {
        super.onStop();
        // not while a file or photo picker we opened is on top
        if (!floating || !booted || web == null || isFinishing() || !requestCb.isEmpty()) return;
        web.evaluateJavascript("(function(){try{return Chartwise.floatInfo()}catch(e){return null}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                FloatService f = FloatService.instance;
                JSONObject info = parse(v);
                if (f != null && info != null && !hasWindowFocus()) f.show(info);
            }
        });
    }

    /** a tap on the bubble's − or +: the page does the counting and answers with what to show now */
    void floatKey(String k) {
        if (web == null || !booted) return;
        web.evaluateJavascript("(function(){try{return Chartwise.floatKey('" + ("up".equals(k) ? "up" : "down") + "')}catch(e){return null}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                FloatService f = FloatService.instance;
                JSONObject info = parse(v);
                if (f != null && info != null) f.update(info);
            }
        });
    }

    /** a press in the pull-down screen is waiting: the page counts it (if it can't now, it does when it opens) */
    void pulled() {
        if (web != null && booted) web.evaluateJavascript("(function(){try{Chartwise.pulled();return Chartwise.floatInfo()}catch(e){return null}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                FloatService f = FloatService.instance;
                if (f != null) f.update(parse(v));
            }
        });
    }

    private static JSONObject parse(String v) {
        if (v == null || "null".equals(v)) return null;
        try { return new JSONObject(v); } catch (Exception e) { return null; }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // make sure the latest progress is on disk whenever the app leaves the screen
        if (booted && web != null) web.evaluateJavascript("window.App&&App.save&&App.save()", null);
    }

    private void handleBack() {
        if (!booted || web == null) { finish(); return; }
        web.evaluateJavascript("(function(){try{return Chartwise.back()}catch(e){return false}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCb != null) getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCb);
        if (current == this) current = null;
        FloatService.stop(this);
        if (web != null) { web.removeJavascriptInterface("ChartwiseNative"); web.destroy(); }
        io.shutdown();
        super.onDestroy();
    }

    private void pushInsets() {
        if (!booted || web == null) return;
        web.evaluateJavascript("window.Chartwise&&Chartwise.insets(" + insetTop + "," + insetBottom + "," + insetKb + ")", null);
    }

    /* ---------------- PDFs and pictures opened or shared from other apps ---------------- */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        if (Pull.OPEN.equals(intent.getAction())) {     // the counter in the pull-down screen was tapped
            intent.setAction(Intent.ACTION_MAIN);
            if (booted && web != null) web.evaluateJavascript("Chartwise.afterIntent({open:true})", null);
            else pendingIntentResult = "{\"open\":true}";
            return;
        }
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) uri = intent.getData();
        else if (Intent.ACTION_SEND.equals(intent.getAction())) uri = sendStream(intent);
        if (uri == null) return;
        final Uri u = uri;
        intent.setAction(Intent.ACTION_MAIN); // don't import again on recreate
        io.execute(new Runnable() {
            @Override public void run() {
                String r = stage(u).toString();
                if (booted) {
                    final String js = "Chartwise.afterIntent(" + r + ")";
                    ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
                } else pendingIntentResult = r;
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static Uri sendStream(Intent i) {
        Object o = i.getParcelableExtra(Intent.EXTRA_STREAM);
        return o instanceof Uri ? (Uri) o : null;
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) { }
        String p = uri.getLastPathSegment();
        return p == null ? "file" : p;
    }

    /** copies a picked/shared file into the import folder and returns where the page can fetch it */
    private JSONObject stage(Uri uri) {
        JSONObject o = new JSONObject();
        try {
            String name = displayName(uri), mime = getContentResolver().getType(uri);
            File f = store.newImport(Store.extFor(mime, name));
            try (InputStream in = getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(f)) {
                if (in == null) throw new IOException("the file couldn't be opened");
                Store.pipe(in, out);
            }
            o.put("ok", true);
            o.put("url", "/import/" + f.getName());
            o.put("name", name);
            o.put("mime", mime == null ? "" : mime);
        } catch (Exception e) {
            try { o.put("ok", false); o.put("error", e.getMessage() == null ? e.toString() : e.getMessage()); } catch (Exception ignored) { }
        }
        return o;
    }

    /* ---------------- activity results ---------------- */
    @Override
    public void onRequestPermissionsResult(int req, String[] names, int[] res) {
        super.onRequestPermissionsResult(req, names, res);
        Integer cb = requestCb.remove(req);
        if (cb != null) callback(cb, "{\"ok\":" + Pull.allowed(this) + "}");
    }

    @Override
    protected void onActivityResult(int req, int code, final Intent data) {
        super.onActivityResult(req, code, data);
        final Integer cb = requestCb.remove(req);
        if (cb == null) return;
        final Uri uri = data != null ? data.getData() : null;
        if (code != RESULT_OK || uri == null) { callback(cb, "{\"ok\":false,\"cancelled\":true}"); return; }
        if (req == REQ_PICK || req == REQ_RESTORE) {
            io.execute(new Runnable() { @Override public void run() { callback(cb, stage(uri).toString()); } });
        } else if (req == REQ_EXPORT) {
            final String json = pendingExport; pendingExport = null;
            io.execute(new Runnable() {
                @Override public void run() {
                    try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
                        if (os == null) throw new IOException("couldn't write there");
                        os.write((json == null ? "" : json).getBytes(StandardCharsets.UTF_8));
                        callback(cb, "{\"ok\":true}");
                    } catch (Exception e) { callback(cb, err(e)); }
                }
            });
        }
    }

    private static String err(Exception e) {
        JSONObject o = new JSONObject();
        try { o.put("ok", false); o.put("error", e.getMessage() != null ? e.getMessage() : e.toString()); } catch (Exception ignored) { }
        return o.toString();
    }

    private void callback(final int id, final String json) {
        final String js = "window.__cwCb(" + id + "," + json + ")";
        ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
    }

    /* ---------------- serving the app, chart pictures and imported files ---------------- */
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            String scheme = u.getScheme();
            if ("data".equals(scheme) || "blob".equals(scheme) || "about".equals(scheme)) return null;
            if (!"https".equals(scheme) || !HOST.equals(u.getHost())) return blocked();
            String path = u.getPath() == null ? "" : u.getPath();
            try {
                InputStream in = null;
                String file = path;
                if (path.startsWith("/app/")) { file = path.substring(5); in = asset("web/" + file); }
                else if (path.startsWith("/files/img/") && path.endsWith(".png")) {
                    File f = store.image(path.substring(11, path.length() - 4));
                    if (f != null && f.exists()) in = new BufferedInputStream(new FileInputStream(f));
                } else if (path.startsWith("/files/pdf/") && path.endsWith(".pdf")) {
                    File f = store.pdf(path.substring(11, path.length() - 4));
                    if (f != null && f.exists()) in = new BufferedInputStream(new FileInputStream(f));
                } else if (path.startsWith("/import/")) {
                    File f = store.imported(path.substring(8));
                    if (f != null) { file = f.getName(); in = new BufferedInputStream(new FileInputStream(f)); }
                }
                if (in == null) return notFound();
                String mime = mime(file);
                WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("javascript") || mime.endsWith("svg+xml") ? "utf-8" : null, in);
                Map<String, String> h = new HashMap<>();
                h.put("Access-Control-Allow-Origin", "*");
                h.put("Cache-Control", "no-cache");
                h.put("X-Content-Type-Options", "nosniff");
                r.setResponseHeaders(h);
                return r;
            } catch (IOException e) {
                return notFound();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            return !(HOST.equals(u.getHost()) && "https".equals(u.getScheme()));
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url == null || !url.startsWith(ORIGIN + "/app/")) return;
            if (token.isEmpty()) token = newToken();
            booted = true;
            view.evaluateJavascript("window.__cwBoot && window.__cwBoot('" + token + "');window.Chartwise&&Chartwise.insets(" + insetTop + "," + insetBottom + "," + insetKb + ")", null);
            web.requestApplyInsets();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            App.logError(MainActivity.this, "WebView renderer gone (crash=" + detail.didCrash() + ")");
            if (web == view) {
                ((android.view.ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                web = null;
                recreate();
            }
            return true;
        }
    }

    private InputStream asset(String p) {
        if (p.contains("..")) return null;
        try { return getAssets().open(p, android.content.res.AssetManager.ACCESS_STREAMING); } catch (IOException e) { return null; }
    }

    private static WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(404, "Not Found");
        return r;
    }

    private static WebResourceResponse blocked() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(403, "Offline");
        return r;
    }

    static String mime(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        int dot = n.lastIndexOf('.');
        String ext = dot < 0 ? "" : n.substring(dot + 1);
        switch (ext) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "txt": return "text/plain";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "gif": return "image/gif";
            case "webp": return "image/webp";
            case "bmp": return "image/bmp";
            case "heic": return "image/heic";
            case "pdf": return "application/pdf";
            default: return "application/octet-stream";
        }
    }

    private String newToken() {
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x));
        return sb.toString();
    }

    /* ---------------- JS bridge ---------------- */
    public class Bridge {
        @JavascriptInterface
        public String call(String tok, String method, String argsJson) {
            if (tok == null || token.isEmpty() || !MessageDigest.isEqual(tok.getBytes(), token.getBytes())) return null;
            try {
                return dispatch(method, new JSONObject(argsJson == null ? "{}" : argsJson));
            } catch (Exception e) {
                App.logError(MainActivity.this, "bridge " + method + ": " + e);
                return err(e);
            }
        }
    }

    private void startForResult(final Intent i, final int req, final int cb) {
        ui.post(new Runnable() {
            @Override public void run() {
                requestCb.put(req, cb);
                try { startActivityForResult(i, req); } catch (Exception e) { requestCb.remove(req); callback(cb, err(e)); }
            }
        });
    }

    private String dispatch(String method, final JSONObject a) throws Exception {
        JSONObject o = new JSONObject();
        switch (method) {
            case "getState": o.put("state", store.readState()); return o.toString();
            case "saveState": store.writeState(a.getString("state")); return "{\"ok\":true}";
            case "saveImage": store.saveImage(a.getString("id"), Base64.decode(a.getString("data"), Base64.DEFAULT)); return "{\"ok\":true}";
            case "deleteImage": o.put("ok", store.deleteImage(a.optString("id"))); return o.toString();
            case "keepPdf": store.keepPdf(a.getString("name"), a.getString("id")); return "{\"ok\":true}";
            case "deletePdf": o.put("ok", store.deletePdf(a.optString("id"))); return o.toString();
            case "pickFile": {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, a.optBoolean("images") ? new String[]{"image/*"} : a.optBoolean("pdf") ? new String[]{"application/pdf"} : new String[]{"application/pdf", "image/*"});
                startForResult(i, REQ_PICK, a.getInt("cb"));
                return "{\"pending\":true}";
            }
            case "exportBackup": {
                pendingExport = a.getString("data");
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, a.optString("name", "chartwise-backup.json"));
                startForResult(i, REQ_EXPORT, a.getInt("cb"));
                return "{\"pending\":true}";
            }
            case "importBackup": {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                startForResult(i, REQ_RESTORE, a.getInt("cb"));
                return "{\"pending\":true}";
            }
            case "keepAwake": {
                final boolean on = a.optBoolean("on");
                ui.post(new Runnable() {
                    @Override public void run() {
                        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                });
                return null;
            }
            case "volumeKeys": volumeKeys = a.optBoolean("on"); return null;
            case "pull": {
                Pull.set(this, a);
                o.put("allowed", Pull.allowed(this));
                return o.toString();
            }
            case "pullQueue": o.put("presses", Pull.queue(this)); return o.toString();
            case "pullAsk": {
                if (Pull.allowed(this)) return "{\"ok\":true}";
                if (Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED) return "{\"ok\":false}";
                final int cb = a.getInt("cb");
                ui.post(new Runnable() {
                    @Override public void run() {
                        requestCb.put(REQ_NOTIFY, cb);
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFY);
                    }
                });
                return "{\"pending\":true}";
            }
            case "pullSettings":
                ui.post(new Runnable() {
                    @Override public void run() {
                        try { startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())); } catch (Exception e) { App.logError(MainActivity.this, "notification settings: " + e); }
                    }
                });
                return null;
            case "floating": {
                if (!a.optBoolean("on")) {
                    floating = false;
                    ui.post(new Runnable() { @Override public void run() { FloatService.stop(MainActivity.this); } });
                    return "{\"ok\":true}";
                }
                if (!android.provider.Settings.canDrawOverlays(this)) {
                    floating = false;
                    if (a.optBoolean("ask")) ui.post(new Runnable() {
                        @Override public void run() {
                            try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { App.logError(MainActivity.this, "overlay settings: " + e); }
                        }
                    });
                    return "{\"ok\":false,\"needPermission\":true}";
                }
                floating = true;
                ui.post(new Runnable() { @Override public void run() { FloatService.start(MainActivity.this); } });
                return "{\"ok\":true}";
            }
            case "haptic": {
                final String kind = a.optString("kind", "tap");
                ui.post(new Runnable() {
                    @Override public void run() {
                        if (web == null) return;
                        int c;
                        switch (kind) {
                            case "success": c = HapticFeedbackConstants.CONFIRM; break;
                            case "error": c = HapticFeedbackConstants.REJECT; break;
                            case "tick": c = HapticFeedbackConstants.CLOCK_TICK; break;
                            default: c = HapticFeedbackConstants.KEYBOARD_TAP;
                        }
                        web.performHapticFeedback(c);
                    }
                });
                return null;
            }
            case "openUrl": {
                final String url = a.optString("url");
                if (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("mailto:")) ui.post(new Runnable() {
                    @Override public void run() {
                        try { startActivity(new Intent(url.startsWith("mailto:") ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, Uri.parse(url))); }
                        catch (Exception e) { android.widget.Toast.makeText(MainActivity.this, "No app on this phone can open that", android.widget.Toast.LENGTH_LONG).show(); }
                    }
                });
                return null;
            }
            case "copyText": {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("Pattern", a.getString("text")));
                return "{\"ok\":true}";
            }
            case "pendingIntent": {
                String r = pendingIntentResult; pendingIntentResult = null;
                return r;
            }
            case "diag":
                o.put("version", BuildConfig.VERSION);
                o.put("device", Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
                o.put("crash", App.readFile(new File(getFilesDir(), "crash.txt")));
                o.put("errors", App.readFile(new File(getFilesDir(), "errors.log")));
                return o.toString();
            case "clearDiag":
                new File(getFilesDir(), "crash.txt").delete();
                new File(getFilesDir(), "errors.log").delete();
                return null;
            case "logError": App.logError(this, "js: " + a.optString("msg")); return null;
            case "exit": ui.post(new Runnable() { @Override public void run() { finish(); } }); return null;
        }
        throw new IllegalArgumentException("Unknown method " + method);
    }
}
