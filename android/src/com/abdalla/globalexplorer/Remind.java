package com.abdalla.globalexplorer;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Dates the person set for an application: kept on the device, shown on time, and set again after a restart. */
public class Remind extends BroadcastReceiver {
    private static final String STORE = "reminders", CHANNEL = "dates", ACTION = "com.abdalla.globalexplorer.REMIND";
    private static final int IMMUTABLE = Build.VERSION.SDK_INT >= 23 ? 1 << 26 : 0;

    @Override public void onReceive(Context c, Intent i) {
        try {
            if (ACTION.equals(i.getAction())) show(c, i.getIntExtra("id", 0), i.getStringExtra("title"), i.getStringExtra("body"), "#/alerts");
            else schedule(c, prefs(c).getString("list", "[]"));
        } catch (Exception e) { android.util.Log.e("GlobalExplorer", "remind", e); }
    }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }

    /** Replaces every reminder with the given list: [{id, at, title, body}]. */
    static synchronized void replace(Context c, String json) throws Exception {
        JSONArray old = new JSONArray(prefs(c).getString("list", "[]"));
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int k = 0; k < old.length(); k++) m.cancel(pending(c, old.getJSONObject(k)));
        new JSONArray(json);
        prefs(c).edit().putString("list", json).apply();
        schedule(c, json);
    }
    private static void schedule(Context c, String json) throws Exception {
        JSONArray a = new JSONArray(json);
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int k = 0; k < a.length() && k < 200; k++) {
            JSONObject o = a.getJSONObject(k);
            long at = o.getLong("at");
            if (at <= System.currentTimeMillis()) continue;
            if (Build.VERSION.SDK_INT >= 23) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c, o)); else m.set(AlarmManager.RTC_WAKEUP, at, pending(c, o));
        }
    }
    private static PendingIntent pending(Context c, JSONObject o) throws Exception {
        Intent i = new Intent(c, Remind.class).setAction(ACTION).putExtra("id", o.getInt("id")).putExtra("title", o.getString("title")).putExtra("body", o.getString("body"));
        return PendingIntent.getBroadcast(c, o.getInt("id"), i, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
    }
    static void show(Context c, int id, String title, String body, String go) throws Exception {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) {   // this class is compiled against an older Android, so channels are reached by name
            Class<?> ch = Class.forName("android.app.NotificationChannel");
            Object x = ch.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, c.getString(R.string.dates), 3);
            NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(m, x);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
        }
        Intent open = new Intent(c, MainActivity.class).putExtra("go", go).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        b.setSmallIcon(R.mipmap.icon).setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 100000 + id, open, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE));
        m.notify(id, b.build());
    }
}
