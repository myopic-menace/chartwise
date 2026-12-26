package com.ev.chartwise;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;

/** The row counter in the pull-down screen: a quiet notification with − and + for the one counter picked in the app.
 *  The page owns the counts. It hands over a copy of the counter; every press is written to a queue first and shown on
 *  top of that copy, so it counts even when the app isn't running. The page then applies the queue to the real counter
 *  and says how far it got, in the same save as the counts, so no press is lost or counted twice. */
final class Pull {
    static final String UP = "com.ev.chartwise.UP", DOWN = "com.ev.chartwise.DOWN", OFF = "com.ev.chartwise.OFF", OPEN = "com.ev.chartwise.OPEN";
    static final String CHANNEL = "pull";
    static final int ID = 8;
    private static final Handler ui = new Handler(Looper.getMainLooper());
    private static Runnable again;
    private static String clipId;
    private static Bitmap clip;

    private Pull() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("pull", Context.MODE_PRIVATE); }

    private static NotificationManager nm(Context c) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (m.getNotificationChannel(CHANNEL) == null) {
            // not "low": those sit at the bottom of the pull-down screen. No sound and no buzz either way.
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Row counter", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("The row counter you're working on");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.enableLights(false);
            ch.setShowBadge(false);
            m.createNotificationChannel(ch);
        }
        return m;
    }

    static boolean allowed(Context c) {
        NotificationManager m = nm(c);
        return m.areNotificationsEnabled() && m.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /* ---- what the page tells us, and what it takes back ---- */

    /** the picked counter as the page has it (null: none, or finished) with the last press it already contains */
    static synchronized void set(Context c, JSONObject a) throws JSONException {
        long seq = a.optLong("seq");
        JSONArray left = new JSONArray(), q = queue(c);
        for (int i = 0; i < q.length(); i++) if (q.getJSONObject(i).getLong("seq") > seq) left.put(q.getJSONObject(i));
        JSONObject s = a.optJSONObject("counter");
        prefs(c).edit().putString("queue", left.toString()).putString("counter", s == null ? null : s.toString()).putBoolean("lock", a.optBoolean("lock")).commit();
        post(c);
    }

    static synchronized JSONArray queue(Context c) {
        try { return new JSONArray(prefs(c).getString("queue", "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    /* ---- presses ---- */

    /** remembers a press; false when it changes nothing (already finished, or nothing to take back) */
    static synchronized boolean press(Context c, String k) {
        try {
            JSONObject s = counter(c);
            Tally t = s == null ? null : tally(c, s);
            if (t == null || !("off".equals(k) || ("up".equals(k) ? t.inc() : t.dec()))) { post(c); return false; }
            // numbered by the clock, so numbers keep rising past any the page has seen, also after a restore
            long seq = Math.max(System.currentTimeMillis(), prefs(c).getLong("last", 0) + 1);
            JSONArray q = queue(c);
            q.put(new JSONObject().put("seq", seq).put("key", k).put("p", s.getString("p")).put("part", s.getString("part")).put("id", s.getString("id")));
            prefs(c).edit().putString("queue", q.toString()).putLong("last", seq).commit();
            post(c);
            // Android drops updates that come too fast, which would leave an old number standing: show the last one once more
            final Context app = c.getApplicationContext();
            if (again != null) ui.removeCallbacks(again);
            again = new Runnable() { @Override public void run() { post(app); } };
            ui.postDelayed(again, 600);
            return true;
        } catch (JSONException e) { App.logError(c, "pull press: " + e); return false; }
    }

    private static JSONObject counter(Context c) {
        String s = prefs(c).getString("counter", null);
        try { return s == null ? null : new JSONObject(s); } catch (JSONException e) { return null; }
    }

    private static String[] strings(JSONArray a) {
        String[] r = new String[a == null ? 0 : a.length()];
        for (int i = 0; i < r.length; i++) r[i] = a.isNull(i) ? "" : a.optString(i);
        return r;
    }

    private static int[] ints(JSONArray a) {
        int[] r = new int[a.length()];
        for (int i = 0; i < r.length; i++) r[i] = a.optInt(i);
        return r;
    }

    /** the counter with every waiting press on it; null once it was put away */
    private static Tally tally(Context c, JSONObject s) throws JSONException {
        Tally t = new Tally();
        t.rows = s.getBoolean("rows");
        t.names = strings(s.getJSONArray("names"));
        t.size = ints(s.getJSONArray("size"));
        t.done = ints(s.getJSONArray("done"));
        t.labels = strings(s.optJSONArray("labels"));
        int[] w = ints(s.getJSONArray("with"));
        t.with = new boolean[w.length];
        for (int i = 0; i < w.length; i++) t.with[i] = w[i] != 0;
        JSONArray q = queue(c);
        for (int i = 0; i < q.length(); i++) {
            JSONObject x = q.getJSONObject(i);
            if (!s.getString("id").equals(x.getString("id"))) continue;    // meant for the counter picked before this one
            String k = x.getString("key");
            if ("off".equals(k)) return null;
            if ("up".equals(k)) t.inc(); else t.dec();
        }
        return t;
    }

    /* ---- showing it ---- */

    static synchronized void post(Context c) {
        try {
            NotificationManager m = nm(c);
            JSONObject s = counter(c);
            Tally t = s == null ? null : tally(c, s);
            if (t == null || t.complete()) { m.cancel(ID); clip = null; clipId = null; return; }
            m.notify(ID, build(c, s, t));
        } catch (Throwable e) { App.logError(c, "pull: " + e); }
    }

    private static PendingIntent send(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, PullReceiver.class).setAction(action).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static Notification build(Context c, JSONObject s, Tally t) {
        String title = s.optString("title"), line = t.line(), label = t.label();
        RemoteViews small = views(c, R.layout.pull_small, title, line), big = views(c, R.layout.pull_big, title, line);
        big.setOnClickPendingIntent(R.id.away, send(c, OFF));
        big.setViewVisibility(R.id.label, label.isEmpty() ? View.GONE : View.VISIBLE);
        big.setTextViewText(R.id.label, label);
        Bitmap b = clipping(c, s.optString("clip"));
        big.setViewVisibility(R.id.clip, b == null ? View.GONE : View.VISIBLE);
        if (b != null) big.setImageViewBitmap(R.id.clip, b);
        Intent open = new Intent(c, MainActivity.class).setAction(OPEN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mono).setColor(0xFFEDB57E)
                .setContentTitle(title).setContentText(line)     // read by watches and screen readers
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(small).setCustomBigContentView(big)
                .setContentIntent(PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setDeleteIntent(send(c, OFF))
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setLocalOnly(true)
                .setVisibility(prefs(c).getBoolean("lock", false) ? Notification.VISIBILITY_PUBLIC : Notification.VISIBILITY_SECRET)
                .build();
    }

    private static RemoteViews views(Context c, int layout, String title, String line) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        v.setTextViewText(R.id.title, title);
        v.setTextViewText(R.id.line, line);
        v.setOnClickPendingIntent(R.id.plus, send(c, UP));
        v.setOnClickPendingIntent(R.id.minus, send(c, DOWN));
        return v;
    }

    /** the piece of the pattern clipped to this counter, at the size the opened notification has room for */
    private static Bitmap clipping(Context c, String id) {
        if (id.isEmpty() || !Store.ID.matcher(id).matches()) return null;
        if (id.equals(clipId)) return clip;
        clipId = id; clip = null;
        try {
            String path = new File(new File(c.getFilesDir(), "img"), id + ".png").getPath();
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(path, o);
            if (o.outWidth <= 0) return null;
            float d = c.getResources().getDisplayMetrics().density;
            int fullH = o.outHeight;      // the real decode below overwrites these
            int[] f = Tally.fit(o.outWidth, o.outHeight, Math.round(320 * d), Math.round(112 * d));
            o.inJustDecodeBounds = false;
            o.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, o.outWidth / f[0])));
            Bitmap src = BitmapFactory.decodeFile(path, o);
            if (src == null) return null;
            int used = Math.max(1, Math.min(src.getHeight(), Math.round((float) f[2] * src.getHeight() / fullH)));
            clip = draw(src, f[0], f[1], used, 8 * d);
            src.recycle();
        } catch (Throwable e) { App.logError(c, "pull clipping: " + e); }
        return clip;
    }

    private static Bitmap draw(Bitmap src, int w, int h, int used, float r) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        RectF box = new RectF(0, 0, w, h);
        cv.drawRoundRect(box, r, r, p);
        p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_ATOP));
        cv.drawBitmap(src, new Rect(0, 0, src.getWidth(), used), box, p);
        if (used < src.getHeight()) {     // there is more below: let the lower edge fade out
            p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_OUT));
            p.setShader(new LinearGradient(0, h * .78f, 0, h, 0x00000000, 0xFF000000, Shader.TileMode.CLAMP));
            cv.drawRect(0, h * .78f, w, h, p);
        }
        return b;
    }
}
