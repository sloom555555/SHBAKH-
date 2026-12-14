package com.shbakh.control;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.RSAPublicKeySpec;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;

public class HuaweiNativeBridge {
    private final SharedPreferences prefs;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final Object writeLock = new Object();
    private final Object authLock = new Object();

    private String sessionCookie = "";
    private final List<String> tokens = new ArrayList<>();
    private long loggedInAt = 0L;

    public HuaweiNativeBridge(Context ctx, WebView wv) {
        this.prefs = ctx.getSharedPreferences("shbakh_standalone_v5", Context.MODE_PRIVATE);
        this.webView = wv;
    }

    public void shutdown() {
        pool.shutdownNow();
    }

    @JavascriptInterface
    public String getPref(String key, String defVal) {
        return prefs.getString(key, defVal);
    }

    @JavascriptInterface
    public void setPref(String key, String val) {
        prefs.edit().putString(key, val).apply();
    }

    @JavascriptInterface
    public String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return bytesToHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public void callAsync(final String reqId, final String action, final String payloadJson) {
        pool.execute(() -> {
            JSONObject resp = new JSONObject();
            try {
                JSONObject p = (payloadJson == null || payloadJson.isEmpty()) ? new JSONObject() : new JSONObject(payloadJson);
                if ("routerGet".equals(action)) {
                    String xml = routerGet(
                        p.optString("host", "http://192.168.8.1"),
                        p.optString("username", "admin"),
                        p.optString("password", "1122334455"),
                        p.getString("endpoint"),
                        true
                    );
                    resp.put("ok", true);
                    resp.put("xml", xml);
                } else if ("routerBatchGet".equals(action)) {
                    String host = p.optString("host", "http://192.168.8.1");
                    String user = p.optString("username", "admin");
                    String pass = p.optString("password", "1122334455");
                    JSONArray eps = p.getJSONArray("endpoints");
                    JSONObject map = new JSONObject();
                    ensureLoggedIn(host, user, pass, false);
                    for (int i = 0; i < eps.length(); i++) {
                        String ep = eps.getString(i);
                        try {
                            map.put(ep, routerGet(host, user, pass, ep, true));
                        } catch (Exception ex) {
                            map.put(ep, "");
                        }
                    }
                    resp.put("ok", true);
                    resp.put("results", map);
                } else if ("routerPost".equals(action)) {
                    String xml = routerPost(
                        p.optString("host", "http://192.168.8.1"),
                        p.optString("username", "admin"),
                        p.optString("password", "1122334455"),
                        p.getString("endpoint"),
                        p.getString("xml"),
                        p.optBoolean("encrypted", false)
                    );
                    resp.put("ok", true);
                    resp.put("xml", xml);
                } else if ("testLogin".equals(action)) {
                    ensureLoggedIn(
                        p.optString("host", "http://192.168.8.1"),
                        p.optString("username", "admin"),
                        p.optString("password", "1122334455"),
                        true
                    );
                    resp.put("ok", true);
                } else if ("resolveSubnets".equals(action)) {
                    JSONArray doms = p.getJSONArray("domains");
                    Set<String> subnets = new LinkedHashSet<>();
                    for (int i = 0; i < doms.length() && subnets.size() < 24; i++) {
                        String d = doms.getString(i).trim().toLowerCase();
                        if (d.isEmpty() || d.contains("*")) continue;
                        try {
                            InetAddress[] addrs = InetAddress.getAllByName(d);
                            int addedForDom = 0;
                            for (InetAddress a : addrs) {
                                if (a instanceof Inet4Address && addedForDom < 2) {
                                    byte[] b = a.getAddress();
                                    int b0 = b[0] & 0xFF;
                                    int b1 = b[1] & 0xFF;
                                    int b2 = b[2] & 0xFF;
                                    if (b0 == 0 || b0 == 127 || b0 == 10 || (b0 == 192 && b1 == 168)) continue;
                                    if (b0 == 84 && b1 == 235 && (b2 == 6 || b2 == 57)) continue;
                                    subnets.add(b0 + "." + b1 + "." + b2 + ".0");
                                    addedForDom++;
                                }
                            }
                        } catch (Exception ignored) {}
                    }
                    JSONArray arr = new JSONArray();
                    for (String s : subnets) arr.put(s);
                    resp.put("ok", true);
                    resp.put("subnets", arr);
                } else if ("pcRequest".equals(action)) {
                    String urlStr = p.getString("url");
                    String method = p.optString("method", "GET");
                    String body = p.optString("body", "");
                    String pin = p.optString("pin", "");
                    String token = p.optString("token", "");
                    HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                    conn.setConnectTimeout(2500);
                    conn.setReadTimeout(4500);
                    conn.setRequestMethod(method);
                    if (!pin.isEmpty()) conn.setRequestProperty("x-shbakh-pin", pin);
                    if (!token.isEmpty()) conn.setRequestProperty("x-shbakh-token", token);
                    if ("POST".equalsIgnoreCase(method)) {
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(bytes);
                        }
                    }
                    int code = conn.getResponseCode();
                    String txt = readAll(code >= 400 ? conn.getErrorStream() : conn.getInputStream());
                    resp.put("ok", code >= 200 && code < 300);
                    resp.put("status", code);
                    resp.put("text", txt);
                } else {
                    resp.put("ok", false);
                    resp.put("error", "أمر غير معروف");
                }
            } catch (Exception e) {
                try {
                    resp.put("ok", false);
                    resp.put("error", e.getMessage() != null ? e.getMessage() : "فشل الاتصال بالراوتر عبر الواي فاي");
                } catch (Exception ignored) {}
            }
            final String js = "window.__onNativeReply && window.__onNativeReply("
                + JSONObject.quote(reqId) + "," + JSONObject.quote(resp.toString()) + ");";
            mainHandler.post(() -> webView.evaluateJavascript(js, null));
        });
    }

    private String cleanHost(String h) {
        String s = (h == null || h.trim().isEmpty()) ? "http://192.168.8.1" : h.trim();
        if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://" + s;
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s;
    }

    private void captureHeaders(HttpURLConnection conn) {
        Map<String, List<String>> hdrs = conn.getHeaderFields();
        if (hdrs == null) return;
        for (Map.Entry<String, List<String>> e : hdrs.entrySet()) {
            String k = e.getKey();
            if (k == null) continue;
            String lk = k.toLowerCase();
            if ("set-cookie".equals(lk)) {
                for (String c : e.getValue()) {
                    String kv = c.split(";")[0].trim();
                    if (kv.startsWith("SessionID=")) sessionCookie = kv;
                }
            } else if ("__requestverificationtokenone".equals(lk)) {
                tokens.clear();
                if (!e.getValue().isEmpty()) tokens.add(e.getValue().get(0).trim());
            } else if ("__requestverificationtokentwo".equals(lk)) {
                if (!e.getValue().isEmpty()) tokens.add(e.getValue().get(0).trim());
            } else if ("__requestverificationtoken".equals(lk) && tokens.isEmpty()) {
                for (String v : e.getValue()) {
                    for (String p : v.split("#")) {
                        if (!p.trim().isEmpty()) tokens.add(p.trim());
                    }
                }
            }
        }
    }

    private String nextToken(String baseUrl, boolean forceFresh) throws Exception {
        synchronized (authLock) {
            if (!forceFresh && !tokens.isEmpty()) {
                return tokens.remove(0);
            }
        }
        HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + "/api/webserver/SesTokInfo").openConnection();
        c.setConnectTimeout(4500);
        c.setReadTimeout(4500);
        if (!sessionCookie.isEmpty()) c.setRequestProperty("Cookie", sessionCookie);
        captureHeaders(c);
        String xml = readAll(c.getInputStream());
        String tok = getTag(xml, "TokInfo");
        String ses = getTag(xml, "SesInfo");
        if (sessionCookie.isEmpty() && !ses.isEmpty()) {
            sessionCookie = ses.contains("=") ? ses : ("SessionID=" + ses);
        }
        return tok;
    }

    private void ensureLoggedIn(String rawHost, String username, String password, boolean force) throws Exception {
        synchronized (authLock) {
            if (!force && !sessionCookie.isEmpty() && (System.currentTimeMillis() - loggedInAt) < 240000L) {
                return;
            }
            String baseUrl = cleanHost(rawHost);
            sessionCookie = "";
            tokens.clear();

            HttpURLConnection c1 = (HttpURLConnection) new URL(baseUrl + "/api/webserver/SesTokInfo").openConnection();
            c1.setConnectTimeout(5000);
            c1.setReadTimeout(5000);
            captureHeaders(c1);
            String xml1 = readAll(c1.getInputStream());
            String ses = getTag(xml1, "SesInfo");
            String tok1 = getTag(xml1, "TokInfo");
            sessionCookie = ses.contains("=") ? ses : ("SessionID=" + ses);

            byte[] rnd = new byte[32];
            new SecureRandom().nextBytes(rnd);
            String firstNonce = bytesToHex(rnd);

            String chBody = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><request><username>"
                + escapeXml(username) + "</username><firstnonce>" + firstNonce + "</firstnonce><mode>1</mode></request>";
            HttpURLConnection chConn = (HttpURLConnection) new URL(baseUrl + "/api/user/challenge_login").openConnection();
            chConn.setConnectTimeout(6000);
            chConn.setReadTimeout(6000);
            chConn.setRequestMethod("POST");
            chConn.setDoOutput(true);
            chConn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
            chConn.setRequestProperty("__RequestVerificationToken", tok1);
            chConn.setRequestProperty("Cookie", sessionCookie);
            try (OutputStream os = chConn.getOutputStream()) {
                os.write(chBody.getBytes(StandardCharsets.UTF_8));
            }
            captureHeaders(chConn);
            String chXml = readAll(chConn.getInputStream());
            String err1 = getTag(chXml, "code");
            if (!err1.isEmpty()) {
                throw new Exception("تعذر بدء المصادقة مع الراوتر (رمز " + err1 + ")");
            }

            byte[] salt = hexToBytes(getTag(chXml, "salt"));
            int iter = 1000;
            try { iter = Integer.parseInt(getTag(chXml, "iterations")); } catch (Exception ignored) {}
            String serverNonce = getTag(chXml, "servernonce");
            String authMsg = firstNonce + "," + serverNonce + "," + serverNonce;

            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iter, 256);
            byte[] saltedPwd = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();

            Mac mac1 = Mac.getInstance("HmacSHA256");
            mac1.init(new SecretKeySpec("Client Key".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] clientKey = mac1.doFinal(saltedPwd);

            byte[] storedKey = MessageDigest.getInstance("SHA-256").digest(clientKey);

            Mac mac2 = Mac.getInstance("HmacSHA256");
            mac2.init(new SecretKeySpec(authMsg.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] signature = mac2.doFinal(storedKey);

            byte[] proof = new byte[clientKey.length];
            for (int i = 0; i < clientKey.length; i++) {
                proof[i] = (byte) (clientKey[i] ^ signature[i]);
            }

            String tok2 = tokens.isEmpty() ? nextToken(baseUrl, true) : tokens.remove(0);
            String authBody = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><request><clientproof>"
                + bytesToHex(proof) + "</clientproof><finalnonce>" + serverNonce + "</finalnonce></request>";
            HttpURLConnection auConn = (HttpURLConnection) new URL(baseUrl + "/api/user/authentication_login").openConnection();
            auConn.setConnectTimeout(6000);
            auConn.setReadTimeout(6000);
            auConn.setRequestMethod("POST");
            auConn.setDoOutput(true);
            auConn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
            auConn.setRequestProperty("__RequestVerificationToken", tok2);
            auConn.setRequestProperty("Cookie", sessionCookie);
            try (OutputStream os = auConn.getOutputStream()) {
                os.write(authBody.getBytes(StandardCharsets.UTF_8));
            }
            captureHeaders(auConn);
            String auXml = readAll(auConn.getInputStream());
            String err2 = getTag(auXml, "code");
            if (!err2.isEmpty() && !"108003".equals(err2)) {
                if ("108006".equals(err2) || "108007".equals(err2)) {
                    throw new Exception("كلمة مرور الراوتر غير صحيحة، حدّثها من قسم النظام");
                }
                if ("108005".equals(err2)) {
                    throw new Exception("تم تجاوز جلسات الدخول للراوتر مؤقتاً، انتظر دقيقة");
                }
                throw new Exception("فشلت مصادقة الراوتر (رمز " + err2 + ")");
            }
            loggedInAt = System.currentTimeMillis();
        }
    }

    private String routerGet(String host, String user, String pass, String endpoint, boolean retry) throws Exception {
        String baseUrl = cleanHost(host);
        ensureLoggedIn(baseUrl, user, pass, false);
        HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + endpoint).openConnection();
        conn.setConnectTimeout(5500);
        conn.setReadTimeout(5500);
        conn.setRequestProperty("Cookie", sessionCookie);
        captureHeaders(conn);
        String text = readAll(conn.getInputStream());
        String err = getTag(text, "code");
        if (retry && ("100003".equals(err) || "125002".equals(err) || "125003".equals(err))) {
            ensureLoggedIn(baseUrl, user, pass, true);
            return routerGet(baseUrl, user, pass, endpoint, false);
        }
        loggedInAt = System.currentTimeMillis();
        return text;
    }

    private String rsaEncryptHuawei(String baseUrl, String user, String pass, String plainXml) throws Exception {
        String pubXml = routerGet(baseUrl, user, pass, "/api/webserver/publickey", true);
        String nHex = getTag(pubXml, "encpubkeyn");
        String eHex = getTag(pubXml, "encpubkeye");
        if (eHex.isEmpty()) eHex = "010001";
        RSAPublicKeySpec keySpec = new RSAPublicKeySpec(new BigInteger(1, hexToBytes(nHex)), new BigInteger(1, hexToBytes(eHex)));
        PublicKey pubKey = KeyFactory.getInstance("RSA").generatePublic(keySpec);

        String b64 = Base64.encodeToString(plainXml.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("RSA/ECB/OAEPPadding");
        OAEPParameterSpec oaepParams = new OAEPParameterSpec("SHA-1", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT);
        cipher.init(Cipher.ENCRYPT_MODE, pubKey, oaepParams);

        StringBuilder sb = new StringBuilder();
        int chunk = 214;
        for (int off = 0; off < b64.length(); off += chunk) {
            int end = Math.min(b64.length(), off + chunk);
            byte[] enc = cipher.doFinal(b64.substring(off, end).getBytes(StandardCharsets.UTF_8));
            String h = bytesToHex(enc);
            while (h.length() < nHex.length()) h = "0" + h;
            sb.append(h);
        }
        return sb.toString();
    }

    private String routerPost(String host, String user, String pass, String endpoint, String xmlBody, boolean encrypted) throws Exception {
        synchronized (writeLock) {
            String baseUrl = cleanHost(host);
            for (int attempt = 0; attempt <= 2; attempt++) {
                ensureLoggedIn(baseUrl, user, pass, false);
                String bodyToSend = encrypted ? rsaEncryptHuawei(baseUrl, user, pass, xmlBody) : xmlBody;
                String tok = nextToken(baseUrl, attempt > 0);
                HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + endpoint).openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", encrypted
                    ? "application/x-www-form-urlencoded; charset=UTF-8;enc"
                    : "application/x-www-form-urlencoded; charset=UTF-8");
                conn.setRequestProperty("__RequestVerificationToken", tok);
                conn.setRequestProperty("Cookie", sessionCookie);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bodyToSend.getBytes(StandardCharsets.UTF_8));
                }
                captureHeaders(conn);
                String resp = readAll(conn.getInputStream());
                String err = getTag(resp, "code");
                if (!err.isEmpty()) {
                    if (attempt < 2 && ("100003".equals(err) || "125002".equals(err) || "125003".equals(err))) {
                        ensureLoggedIn(baseUrl, user, pass, true);
                        continue;
                    }
                    if (attempt < 2 && "100004".equals(err)) {
                        Thread.sleep(600);
                        continue;
                    }
                    throw new Exception("رفض الراوتر تنفيذ العملية (رمز " + err + ")");
                }
                loggedInAt = System.currentTimeMillis();
                return resp;
            }
            throw new Exception("تعذر إتمام الاتصال بالراوتر");
        }
    }

    private static String readAll(InputStream is) throws Exception {
        if (is == null) return "";
        try (InputStream in = is; ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String getTag(String xml, String tag) {
        if (xml == null) return "";
        Matcher m = Pattern.compile("<" + Pattern.quote(tag) + ">([\\s\\S]*?)</" + Pattern.quote(tag) + ">", Pattern.CASE_INSENSITIVE).matcher(xml);
        return m.find() ? m.group(1).trim() : "";
    }

    private static String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b & 0xff));
        return sb.toString();
    }

    private static byte[] hexToBytes(String hex) {
        String clean = hex == null ? "" : hex.trim();
        if (clean.length() % 2 != 0) clean = "0" + clean;
        byte[] out = new byte[clean.length() / 2];
        for (int i = 0; i < clean.length(); i += 2) {
            out[i / 2] = (byte) Integer.parseInt(clean.substring(i, i + 2), 16);
        }
        return out;
    }
}

