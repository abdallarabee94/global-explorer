package com.abdalla.globalexplorer;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.GZIPInputStream;
import org.json.JSONObject;

/** Fetches the file of the daily run a few times a day, also when the app is closed. Android decides the exact minute. */
public class Daily extends JobService {
    private static final String FROM = "https://abdallarabee94.github.io/global-explorer/daily/", STORE = "daily";
    private static final int ID = 4711, MAX = 40000000;
    private static final long EVERY = 6 * 3600000L;
    private static final Object ONE = new Object();
    static volatile boolean front;

    static void plan(Context c) {
        JobScheduler s = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (s == null) return;
        for (JobInfo j : s.getAllPendingJobs()) if (j.getId() == ID && j.getIntervalMillis() == EVERY) return;
        s.schedule(new JobInfo.Builder(ID, new ComponentName(c, Daily.class)).setPeriodic(EVERY).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }
    @Override public boolean onStartJob(final JobParameters p) {
        new Thread(new Runnable() { @Override public void run() {
            boolean ok = true;
            try { JSONObject n = fetch(getApplicationContext()); if (n != null && !front) tell(getApplicationContext(), n); }
            catch (Exception e) { ok = false; android.util.Log.w("GlobalExplorer", "daily", e); }
            jobFinished(p, !ok);
        } }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return true; }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    static File file(Context c, String name) { return new File(new File(c.getFilesDir(), "daily"), name); }
    static String state(Context c) {
        SharedPreferences p = prefs(c);
        try { return new JSONObject().put("checked", p.getLong("checked", 0)).put("error", p.getString("error", "")).put("tell", p.getBoolean("tell", false)).toString(); } catch (org.json.JSONException e) { return "{}"; }
    }
    /** Brings a newer file when there is one. Answers its small description, or null when nothing changed. The old file stays until the new one is whole. */
    static JSONObject fetch(Context c) throws Exception {
        synchronized (ONE) {
            try {
                byte[] info = get(FROM + "info.json?t=" + System.currentTimeMillis(), 1000000);
                JSONObject n = new JSONObject(new String(info, "UTF-8"));
                String at = n.getString("at"), had = "";
                File small = file(c, "info.json"), big = file(c, "jobs.bin");
                if (small.exists() && big.exists()) had = new JSONObject(new String(all(new FileInputStream(small), 1000000), "UTF-8")).optString("at");
                boolean fresh = !at.equals(had);
                if (fresh) {
                    byte[] b = get(FROM + "jobs.bin?v=" + java.net.URLEncoder.encode(at, "UTF-8"), MAX);
                    whole(b);
                    small.getParentFile().mkdirs();
                    write(big, b); write(small, info);
                }
                prefs(c).edit().putLong("checked", System.currentTimeMillis()).putString("error", "").apply();
                return fresh ? n : null;
            } catch (Exception e) {
                prefs(c).edit().putString("error", String.valueOf(e.getMessage())).apply();
                throw e;
            }
        }
    }
    private static void tell(Context c, JSONObject n) throws Exception {
        int k = n.isNull("fresh") ? 0 : n.optInt("fresh"), eg = n.isNull("fresh_egypt") ? 0 : n.optInt("fresh_egypt");
        if (k > 0 && prefs(c).getBoolean("tell", false)) Remind.show(c, 99998, "وظايف جديدة في مجالاتك: " + k, eg > 0 ? "منها " + eg + " متاحة من مصر. افتح التطبيق وشوفها." : "افتح التطبيق وشوفها.", "#/jobs");
    }
    private static byte[] get(String address, int max) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(address).openConnection();
        try {
            h.setConnectTimeout(20000); h.setReadTimeout(60000); h.setUseCaches(false);
            int s = h.getResponseCode();
            if (s != 200) throw new IOException("HTTP " + s);
            long n = h.getHeaderField("Content-Encoding") == null ? h.getContentLength() : -1;
            byte[] b = all(h.getInputStream(), max);
            if (n > 0 && b.length != n) throw new IOException("incomplete");
            return b;
        } finally { h.disconnect(); }
    }
    private static byte[] all(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[16384];
        try { for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > max) throw new IOException("size"); } } finally { in.close(); }
        return out.toByteArray();
    }
    /** A file cut on the way fails here, before it replaces the good one. */
    private static void whole(byte[] b) throws IOException { InputStream in = new GZIPInputStream(new java.io.ByteArrayInputStream(b)); byte[] x = new byte[16384]; long n = 0; for (int k; (k = in.read(x)) > 0; ) { n += k; if (n > 300000000L) throw new IOException("size"); } }
    private static void write(File to, byte[] b) throws IOException {
        File t = new File(to.getPath() + ".new"); OutputStream o = new FileOutputStream(t);
        try { o.write(b); } finally { o.close(); }
        if (!t.renameTo(to)) throw new IOException("write");
    }
}
