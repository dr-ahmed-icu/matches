package com.drahmed.matches;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;

/**
 * The bridge the page talks to when it runs inside the app.
 *
 * Two things the web view cannot do on its own:
 *  - fire a notification while the app is closed, so "ذكّرني" is an AlarmManager alarm
 *    that survives the app being swiped away (it is re-armed every time the app opens,
 *    which also covers a phone restart);
 *  - open the broadcaster's own app, falling back to its official page in the browser.
 */
public class ReminderBridge {

    private static final int NOTIFICATION_PERMISSION = 11;

    private final Activity activity;
    private final Context ctx;

    ReminderBridge(Activity activity) {
        this.activity = activity;
        this.ctx = activity.getApplicationContext();
    }

    @JavascriptInterface
    public boolean available() {
        return true;
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            activity.runOnUiThread(() -> {
                try {
                    activity.requestPermissions(
                            new String[]{"android.permission.POST_NOTIFICATIONS"},
                            NOTIFICATION_PERMISSION);
                } catch (Exception ignored) {
                }
            });
        }
    }

    @JavascriptInterface
    public void schedule(String id, String title, String body, long triggerAtMillis) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null || id == null || id.isEmpty()) return;
        PendingIntent pi = pending(id, title, body);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            else am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
        } catch (SecurityException e) {
            am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
        }
    }

    @JavascriptInterface
    public void cancel(String id) {
        if (id == null || id.isEmpty()) return;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(id, null, null);
        am.cancel(pi);
        pi.cancel();
    }

    /** صفحة البث بتاعة الناقل، ملء الشاشة جوّه التطبيق، من غير متصفح خارجي. */
    @JavascriptInterface
    public void openStream(String url) {
        if (url == null || url.isEmpty()) return;
        activity.runOnUiThread(() -> {
            try {
                Intent i = new Intent(activity, StreamActivity.class);
                i.putExtra("url", url);
                activity.startActivity(i);
            } catch (Exception e) {
                openUrl(url, "");
            }
        });
    }

    @JavascriptInterface
    public void openUrl(String url, String pkg) {
        activity.runOnUiThread(() -> {
            try {
                if (pkg != null && !pkg.isEmpty()) {
                    Intent launch = activity.getPackageManager().getLaunchIntentForPackage(pkg);
                    if (launch != null) {
                        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.startActivity(launch);
                        return;
                    }
                }
            } catch (Exception ignored) {
            }
            try {
                Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(web);
            } catch (Exception ignored) {
            }
        });
    }

    private PendingIntent pending(String id, String title, String body) {
        Intent i = new Intent(ctx, ReminderReceiver.class)
                .putExtra("id", id)
                .putExtra("title", title)
                .putExtra("body", body);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, id.hashCode(), i, flags);
    }
}
