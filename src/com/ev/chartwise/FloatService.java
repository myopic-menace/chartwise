package com.ev.chartwise;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

/** The floating row counter: a small bubble drawn over other apps while Chartwise is in the background.
 *  It only shows numbers the page gives it and passes taps on − and + back to the page. */
public class FloatService extends Service {
    static volatile FloatService instance;
    private WindowManager wm;
    private View bubble;
    private TextView big, title, sub;
    private WindowManager.LayoutParams lp;
    private boolean shown;

    static void start(Context c) {
        try { c.startService(new Intent(c, FloatService.class)); } catch (Exception e) { App.logError(c, "float start: " + e); }
    }

    static void stop(Context c) {
        try { c.stopService(new Intent(c, FloatService.class)); } catch (Exception ignored) { }
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        // a foreground service keeps the app alive behind the bubble; if the phone refuses, the bubble still works for a while
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("float", "Floating counter", NotificationManager.IMPORTANCE_LOW));
            PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            Notification n = new Notification.Builder(this, "float")
                    .setSmallIcon(R.drawable.ic_mono)
                    .setContentTitle("Floating counter is on")
                    .setContentText("Your row counter follows you into other apps.")
                    .setContentIntent(open).setOngoing(true).build();
            if (Build.VERSION.SDK_INT >= 34) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(7, n);
        } catch (Throwable e) {
            App.logError(this, "float foreground: " + e);
        }
    }

    @Override public int onStartCommand(Intent i, int flags, int id) { return START_NOT_STICKY; }

    @Override
    public void onDestroy() {
        hide();
        instance = null;
        super.onDestroy();
    }

    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

    private TextView round(String text, int fill, int ink) {
        TextView t = new TextView(this);
        t.setText(text); t.setTextColor(ink); t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24); t.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable(); g.setShape(GradientDrawable.OVAL); g.setColor(fill);
        t.setBackground(g);
        t.setLayoutParams(new LinearLayout.LayoutParams(dp(50), dp(50)));
        return t;
    }

    private void build() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(8), dp(8), dp(8), dp(8));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF2101829); bg.setCornerRadius(dp(34)); bg.setStroke(dp(1), 0x44FFFFFF);
        row.setBackground(bg);

        TextView minus = round("−", 0x22FFFFFF, 0xFFF2EADF);
        TextView plus = round("+", 0xFFEDB57E, 0xFF23170C);
        plus.setTypeface(Typeface.DEFAULT_BOLD);

        LinearLayout mid = new LinearLayout(this);
        mid.setOrientation(LinearLayout.VERTICAL);
        mid.setGravity(Gravity.CENTER);
        mid.setPadding(dp(12), 0, dp(12), 0);
        mid.setMinimumWidth(dp(96));
        title = new TextView(this); title.setTextColor(0xFFA9C3D6); title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12); title.setMaxLines(1); title.setEllipsize(TextUtils.TruncateAt.END); title.setGravity(Gravity.CENTER); title.setMaxWidth(dp(150));
        big = new TextView(this); big.setTextColor(0xFFF2EADF); big.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28); big.setTypeface(Typeface.SERIF); big.setGravity(Gravity.CENTER); big.setIncludeFontPadding(false);
        sub = new TextView(this); sub.setTextColor(0xCCF2EADF); sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11); sub.setMaxLines(1); sub.setEllipsize(TextUtils.TruncateAt.END); sub.setGravity(Gravity.CENTER); sub.setMaxWidth(dp(150));
        mid.addView(title); mid.addView(big); mid.addView(sub);

        TextView close = new TextView(this);
        close.setText("×"); close.setTextColor(0x99F2EADF); close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20); close.setGravity(Gravity.CENTER);
        close.setLayoutParams(new LinearLayout.LayoutParams(dp(30), dp(50)));

        row.addView(minus); row.addView(mid); row.addView(plus); row.addView(close);

        minus.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { key(v, "down"); } });
        plus.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { key(v, "up"); } });
        close.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { hide(); } });

        // the middle is the handle: drag it to move the bubble, tap it to come back to Chartwise
        final int slop = ViewConfiguration.get(this).getScaledTouchSlop();
        mid.setOnTouchListener(new View.OnTouchListener() {
            float downX, downY; int startX, startY; boolean moved;
            @Override public boolean onTouch(View v, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = e.getRawX(); downY = e.getRawY(); startX = lp.x; startY = lp.y; moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = e.getRawX() - downX, dy = e.getRawY() - downY;
                        if (!moved && Math.hypot(dx, dy) < slop) return true;
                        moved = true;
                        lp.x = startX + Math.round(dx); lp.y = Math.max(0, startY + Math.round(dy));
                        try { wm.updateViewLayout(bubble, lp); } catch (Exception ignored) { }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (moved) prefs().edit().putInt("x", lp.x).putInt("y", lp.y).apply();
                        else openApp();
                        return true;
                }
                return false;
            }
        });

        bubble = row;
        lp = new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = prefs().getInt("x", dp(24)); lp.y = prefs().getInt("y", dp(220));
    }

    private SharedPreferences prefs() { return getSharedPreferences("float", MODE_PRIVATE); }

    private void openApp() {
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            startActivity(i);
        } catch (Exception e) { App.logError(this, "float open: " + e); }
    }

    private void key(View v, String k) {
        v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
        MainActivity a = MainActivity.current;
        if (a == null) { openApp(); return; }
        a.floatKey(k);
    }

    /** show the bubble with what the page says is being counted (called when Chartwise leaves the screen) */
    void show(JSONObject info) {
        if (!Settings.canDrawOverlays(this)) return;
        try {
            if (bubble == null) build();
            update(info);
            if (!shown) { wm.addView(bubble, lp); shown = true; }
        } catch (Throwable e) { App.logError(this, "float show: " + e); }
    }

    void update(JSONObject info) {
        if (bubble == null || info == null) return;
        title.setText(info.optString("title", "Chartwise"));
        big.setText(info.optString("big", "–"));
        sub.setText(info.optString("sub", ""));
    }

    void hide() {
        if (!shown) return;
        shown = false;
        try { wm.removeView(bubble); } catch (Exception ignored) { }
    }
}
