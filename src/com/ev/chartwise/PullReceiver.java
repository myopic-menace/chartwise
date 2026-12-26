package com.ev.chartwise;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Presses on the counter in the pull-down screen. Android starts the app's process for this when it isn't running.
 *  It also puts the counter back after the phone restarts or the app is updated, which both clear notifications. */
public class PullReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction(), k = Pull.UP.equals(a) ? "up" : Pull.DOWN.equals(a) ? "down" : Pull.OFF.equals(a) ? "off" : null;
        if (k == null) { Pull.post(c); return; }
        if (Pull.press(c, k) && MainActivity.current != null) MainActivity.current.pulled();
    }
}
