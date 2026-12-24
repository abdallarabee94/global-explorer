package com.abdalla.globalexplorer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;

/** Shows the web app from the files inside the APK. The page gets no address outside this host. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 7;
    private WebView web;
    private volatile boolean working;
    private ValueCallback<Uri[]> picking;
    private final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(4);

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#edf2fc"));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
        s.setUserAgentString(s.getUserAgentString() + " GlobalExplorer/1.7");
        web.addJavascriptInterface(new Bridge(), "GEAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                return HOST.equals(u.getHost()) ? asset(u.getPath()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost())) return false;
                String k = u.getScheme();
                if ("https".equals(k) || "http".equals(k) || "geo".equals(k) || "mailto".equals(k) || "tel".equals(k)) open(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, PICK); return true; } catch (ActivityNotFoundException e) { picking = null; return false; }
            }
        });
        try { Daily.plan(getApplicationContext()); } catch (RuntimeException e) { android.util.Log.e("GlobalExplorer", "plan", e); }
        if (saved != null) web.restoreState(saved); else web.loadUrl("https://" + HOST + "/index.html" + page(getIntent()));
    }
    /** The screen a notification asks for. Only the app's own short addresses are accepted. */
    private static String page(Intent i) { String g = i == null ? null : i.getStringExtra("go"); return g != null && g.matches("#/[a-z-]{1,30}") ? g : ""; }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); String g = page(i); if (!g.isEmpty()) web.evaluateJavascript("location.hash='" + g + "'", null); }

    private WebResourceResponse asset(String path) {
        String p = path == null || path.equals("/") ? "index.html" : path.substring(1);
        try {
            if (p.contains("..")) throw new java.io.FileNotFoundException(p);
            // the daily jobs come from the last download, and from the APK until there is one
            File day = p.equals("daily/info.json") || p.equals("daily/jobs.bin") ? Daily.file(this, p.substring(6)) : null;
            InputStream in = day != null && day.exists() && Daily.file(this, "info.json").exists() ? new java.io.FileInputStream(day) : getAssets().open("web/" + p);
            return new WebResourceResponse(mime(p), mime(p).startsWith("text") || p.endsWith("json") ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), in);
        } catch (java.io.IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
    private static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1);
        switch (e) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": case "webmanifest": return "application/json";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            default: return "application/octet-stream";
        }
    }
    private void open(Intent i) { try { startActivity(i); } catch (ActivityNotFoundException e) { android.widget.Toast.makeText(this, "لا يوجد تطبيق يفتح الرابط", android.widget.Toast.LENGTH_SHORT).show(); } }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK || picking == null) { super.onActivityResult(code, result, data); return; }
        picking.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[] { data.getData() } : null);
        picking = null;
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onPause() { super.onPause(); Daily.front = false; if (!working) web.onPause(); }
    @Override protected void onResume() { super.onResume(); Daily.front = true; web.onResume(); }
    @Override protected void onDestroy() { pool.shutdownNow(); web.destroy(); super.onDestroy(); }

    private class Bridge {
        /** When the daily file was last looked for, and what went wrong if anything did. */
        @JavascriptInterface public String dailyState() { return Daily.state(getApplicationContext()); }
        /** Looks for a newer daily file now; the page hears back through window.__geDaily(). */
        @JavascriptInterface public void dailyNow() {
            pool.execute(new Runnable() { @Override public void run() {
                try { Daily.fetch(getApplicationContext()); } catch (Exception e) { android.util.Log.w("GlobalExplorer", "daily", e); }
                runOnUiThread(new Runnable() { @Override public void run() { web.evaluateJavascript("window.__geDaily&&window.__geDaily()", null); } });
            } });
        }
        /** Whether new jobs found with the app closed give a notification. */
        @JavascriptInterface public void dailyTell(boolean on) { Daily.prefs(getApplicationContext()).edit().putBoolean("tell", on).apply(); }
        /** Reminders for interviews and follow-ups. They work with the app closed. */
        @JavascriptInterface public void reminders(String json) { try { Remind.replace(getApplicationContext(), json); } catch (Exception e) { android.util.Log.e("GlobalExplorer", "reminders", e); } }
        @JavascriptInterface public void tell(String title, String body) { try { Remind.show(getApplicationContext(), 99999, title, body, "#/alerts"); } catch (Exception e) { android.util.Log.e("GlobalExplorer", "notify", e); } }
        /** Android 13 and later ask the person before an app may notify. */
        @JavascriptInterface public void askNotify() { if (Build.VERSION.SDK_INT >= 33) runOnUiThread(new Runnable() { @Override public void run() { if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 9); } }); }
        /** Saves a file the person exported into Downloads. */
        @JavascriptInterface public boolean saveFile(String name, String mime, String base64) {
            try {
                byte[] b = Base64.decode(base64, Base64.DEFAULT);
                String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
                OutputStream out;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put("_display_name", safe);
                    v.put("mime_type", mime.split(";")[0]);
                    v.put("relative_path", "Download/GlobalExplorer");
                    Uri u = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                    if (u == null) return false;
                    out = getContentResolver().openOutputStream(u);
                } else {
                    out = new FileOutputStream(new File(getExternalFilesDir(null), safe));
                }
                if (out == null) return false;
                try { out.write(b); } finally { out.close(); }
                return true;
            } catch (Exception e) { android.util.Log.e("GlobalExplorer", "save", e); return false; }
        }
        @JavascriptInterface public void shareText(final String text) {
            runOnUiThread(new Runnable() { @Override public void run() { open(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)); } });
        }
        /** Reads one public web address for the automatic update. The answer goes back to the page as window.__geHttp(id, answer). */
        @JavascriptInterface public void http(final int id, final String url, final String headers, final int max) {
            pool.execute(new Runnable() { @Override public void run() {
                String out;
                try { out = Net.get(url, new org.json.JSONObject(headers), max).toString(); }
                catch (Exception e) { try { out = new org.json.JSONObject().put("error", String.valueOf(e.getMessage())).toString(); } catch (org.json.JSONException x) { out = "{\"error\":\"\"}"; } }
                final String js = "window.__geHttp&&window.__geHttp(" + id + "," + out.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
                runOnUiThread(new Runnable() { @Override public void run() { web.evaluateJavascript(js, null); } });
            } });
        }
        /** Keeps the screen on while the update runs, because Android stops apps that are not in front. */
        @JavascriptInterface public void keepOn(final boolean on) {
            runOnUiThread(new Runnable() { @Override public void run() { working = on; if (on) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } });
        }
        /** Opens Android's print window, where "Save as PDF" is one of the printers. */
        @JavascriptInterface public void print(final String title, final boolean wide) {
            runOnUiThread(new Runnable() { @Override public void run() {
                android.print.PrintManager m = (android.print.PrintManager) getSystemService(PRINT_SERVICE);
                if (m != null) m.print(title, web.createPrintDocumentAdapter(title), new android.print.PrintAttributes.Builder().setMediaSize(wide ? android.print.PrintAttributes.MediaSize.ISO_A4.asLandscape() : android.print.PrintAttributes.MediaSize.ISO_A4).build());
            } });
        }
        @JavascriptInterface public void copyText(final String text) {
            runOnUiThread(new Runnable() { @Override public void run() {
                android.content.ClipboardManager c = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (c != null) c.setPrimaryClip(android.content.ClipData.newPlainText("Global Explorer", text));
            } });
        }
        @JavascriptInterface public void setBars(final boolean dark) {
            runOnUiThread(new Runnable() { @Override public void run() {
                int c = Color.parseColor(dark ? "#0e1529" : "#edf2fc");
                getWindow().setStatusBarColor(c); getWindow().setNavigationBarColor(c); web.setBackgroundColor(c);
                int f = 0; if (!dark) { f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; if (Build.VERSION.SDK_INT >= 26) f |= 0x10; }
                getWindow().getDecorView().setSystemUiVisibility(f);
            } });
        }
    }
}
