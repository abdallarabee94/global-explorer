package com.abdalla.globalexplorer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.Charset;
import java.util.Iterator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** Outgoing requests of the automatic update: public addresses only, limited size and time. */
final class Net {
    private static final Pattern CHARSET = Pattern.compile("charset=[\"']?([\\w-]+)", Pattern.CASE_INSENSITIVE);

    static JSONObject get(String address, JSONObject headers, int max) throws IOException, JSONException {
        URL u = new URL(address);
        for (int hop = 0; ; hop++) {
            check(u);
            HttpURLConnection c = (HttpURLConnection) u.openConnection();
            try {
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                for (Iterator<String> k = headers.keys(); k.hasNext(); ) { String n = k.next(); c.setRequestProperty(n, headers.getString(n)); }
                int s = c.getResponseCode();
                String to = c.getHeaderField("Location");
                if (s >= 301 && s <= 308 && s != 304 && to != null && hop < 5) { u = new URL(u, to); continue; }
                InputStream in = s >= 400 ? c.getErrorStream() : c.getInputStream();
                byte[] b = in == null ? new byte[0] : read(in, max);
                String type = c.getContentType() == null ? "" : c.getContentType();
                JSONObject o = new JSONObject().put("status", s).put("url", u.toString()).put("type", type).put("text", new String(b, charset(type, b)));
                String after = c.getHeaderField("Retry-After");
                if (after != null && after.matches("\\d{1,5}")) o.put("retryAfter", Integer.parseInt(after));
                return o;
            } finally { c.disconnect(); }
        }
    }
    /** Addresses inside a home or office network never count as a company's site. */
    private static void check(URL u) throws IOException {
        String p = u.getProtocol();
        if (!("https".equals(p) || "http".equals(p)) || !(u.getPort() == -1 || u.getPort() == 80 || u.getPort() == 443) || u.getUserInfo() != null) throw new IOException("address not allowed");
        for (InetAddress a : InetAddress.getAllByName(u.getHost())) {
            byte[] b = a.getAddress();
            if (a.isLoopbackAddress() || a.isAnyLocalAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress() || (b.length == 16 && (b[0] & 0xfe) == 0xfc) || (b.length == 4 && (b[0] & 0xff) == 100 && (b[1] & 0xc0) == 64)) throw new IOException("private address");
        }
    }
    private static byte[] read(InputStream in, int max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        try { for (int n; out.size() < max && (n = in.read(b, 0, Math.min(b.length, max - out.size()))) > 0; ) out.write(b, 0, n); } finally { in.close(); }
        return out.toByteArray();
    }
    private static Charset charset(String type, byte[] b) {
        Matcher m = CHARSET.matcher(type);
        if (!m.find()) { m = CHARSET.matcher(new String(b, 0, Math.min(b.length, 2048), Charset.forName("ISO-8859-1"))); if (!m.find()) return Charset.forName("UTF-8"); }
        try { return Charset.forName(m.group(1)); } catch (IllegalArgumentException e) { return Charset.forName("UTF-8"); }
    }
}
