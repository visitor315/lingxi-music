package com.lingxi.music;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * 小芸音乐 weapi 加密通道。
 *
 * 只做一件事：把业务参数按小芸音乐网页端的 weapi 方案加密后 POST 过去，并带上登录 Cookie。
 * 所有写操作（建歌单、改歌单、加/删曲、收藏、评论、点赞、改资料）都走这里，
 * 读操作仍然沿用 MainActivity 原有的匿名 GET 通道，互不影响。
 */
final class NeteaseWebApi {

    private static final String MODULUS =
        "00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7";
    private static final String NONCE = "0CoJUm6Qyw8W8jud";
    private static final String PUBKEY = "010001";
    private static final String IV = "0102030405060708";
    private static final String KEY_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private static final String UA =
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

    private NeteaseWebApi() {}

    private static String aesEncrypt(String text, String key) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
        cipher.init(Cipher.ENCRYPT_MODE,
            new SecretKeySpec(key.getBytes("UTF-8"), "AES"),
            new IvParameterSpec(IV.getBytes("UTF-8")));
        byte[] out = cipher.doFinal(text.getBytes("UTF-8"));
        return android.util.Base64.encodeToString(out, android.util.Base64.NO_WRAP);
    }

    private static String rsaEncrypt(String text) {
        BigInteger modulus = new BigInteger(MODULUS, 16);
        BigInteger exponent = new BigInteger(PUBKEY, 16);
        BigInteger message = new BigInteger(1, text.getBytes());
        String result = message.modPow(exponent, modulus).toString(16);
        StringBuilder sb = new StringBuilder(result);
        while (sb.length() < 256) sb.insert(0, '0');
        return sb.toString();
    }

    private static String randomKey() {
        SecureRandom random = new SecureRandom();
        StringBuilder sb = new StringBuilder(16);
        for (int i = 0; i < 16; i++) {
            sb.append(KEY_CHARS.charAt(random.nextInt(KEY_CHARS.length())));
        }
        return sb.toString();
    }

    private static String buildBody(String json) throws Exception {
        String secretKey = randomKey();
        String params = aesEncrypt(aesEncrypt(json, NONCE), secretKey);
        String encSecKey = rsaEncrypt(new StringBuilder(secretKey).reverse().toString());
        return "params=" + URLEncoder.encode(params, "UTF-8")
            + "&encSecKey=" + URLEncoder.encode(encSecKey, "UTF-8");
    }

    /**
     * 把业务 JSON 补齐 csrf_token，写接口普遍要求它与 __csrf Cookie 一致。
     */
    private static String prepareJson(String data, String cookie) {
        String json = (data == null || data.trim().isEmpty()) ? "{}" : data.trim();
        String csrf = extractCookieValue(cookie, "__csrf");
        if (!csrf.isEmpty() && json.indexOf("csrf_token") < 0 && json.startsWith("{")) {
            String inner = json.substring(1).trim();
            if (inner.startsWith("}")) {
                json = "{\"csrf_token\":\"" + csrf + "\"}";
            } else {
                json = "{\"csrf_token\":\"" + csrf + "\"," + inner;
            }
        }
        return json;
    }

    /**
     * @param path    以 / 开头的 weapi 子路径，例如 /playlist/create
     * @param data    JSON 字符串（已含 csrf_token 时不会覆盖）
     * @param cookie  登录 Cookie 快照
     */
    static String request(String path, String data, String cookie, int timeoutMs) throws Exception {
        String json = prepareJson(data, cookie);
        String body = buildBody(json);
        String target = "https://music.163.com/weapi" + (path.startsWith("/") ? path : "/" + path);

        HttpURLConnection conn = (HttpURLConnection) new URL(target).openConnection();
        int t = timeoutMs > 0 ? timeoutMs : 12000;
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(t);
        conn.setReadTimeout(t + 3000);
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Referer", "https://music.163.com/");
        conn.setRequestProperty("Origin", "https://music.163.com");
        if (cookie != null && !cookie.isEmpty()) {
            conn.setRequestProperty("Cookie", cookie);
        }

        OutputStream os = conn.getOutputStream();
        os.write(body.getBytes("UTF-8"));
        os.flush();
        os.close();

        return readResponse(conn);
    }

    /**
     * 头像上传。小芸音乐现在不是一步直传，而是三步：
     * 1. weapi /nos/token/alloc 申请对象存储位置，拿到 objectKey / token / docId
     * 2. 把图片二进制 POST 到 nosup 对象存储，带上 x-nos-token
     * 3. weapi /user/avatar/upload/v1 用 docId 把它绑定成账号头像
     *
     * @param cookie 登录 Cookie 快照
     * @param image  图片二进制（前端已压缩为 jpeg/png）
     */
    static String uploadAvatar(String cookie, byte[] image, String mime, int timeoutMs) throws Exception {
        if (image == null || image.length == 0) throw new Exception("empty_image");
        String safeMime = (mime == null || mime.isEmpty()) ? "image/jpeg" : mime;
        String ext = safeMime.indexOf("png") >= 0 ? "png" : "jpg";

        /* 第一步：申请 NOS 上传凭证 */
        String allocJson = "{"
            + "\"bucket\":\"yyimgs\","
            + "\"ext\":\"" + ext + "\","
            + "\"filename\":\"avatar." + ext + "\","
            + "\"local\":false,"
            + "\"nos_product\":0,"
            + "\"return_body\":\"{\\\"code\\\":200,\\\"size\\\":\\\"$(ObjectSize)\\\"}\","
            + "\"type\":\"other\""
            + "}";
        String allocRaw = request("/nos/token/alloc", allocJson, cookie, timeoutMs);
        org.json.JSONObject alloc = new org.json.JSONObject(allocRaw);
        int allocCode = alloc.optInt("code", -1);
        if (allocCode != 200) {
            throw new Exception(allocRaw != null && allocRaw.contains("message")
                ? allocRaw : ("alloc_code_" + allocCode));
        }
        org.json.JSONObject result = alloc.optJSONObject("result");
        if (result == null) throw new Exception("alloc_no_result");
        String objectKey = result.optString("objectKey", "");
        String token = result.optString("token", "");
        String docId = result.optString("docId", "");
        if (objectKey.isEmpty() || token.isEmpty() || docId.isEmpty()) throw new Exception("alloc_incomplete");

        /* 第二步：图片直传对象存储 */
        String nosUrl = "https://nosup-hz1.127.net/yyimgs/" + objectKey
            + "?offset=0&complete=true&version=1.0";
        HttpURLConnection nos = (HttpURLConnection) new URL(nosUrl).openConnection();
        int t = timeoutMs > 0 ? timeoutMs : 30000;
        nos.setRequestMethod("POST");
        nos.setDoOutput(true);
        nos.setConnectTimeout(t);
        nos.setReadTimeout(t + 5000);
        nos.setFixedLengthStreamingMode(image.length);
        nos.setRequestProperty("Content-Type", safeMime);
        nos.setRequestProperty("x-nos-token", token);
        OutputStream nosOut = nos.getOutputStream();
        nosOut.write(image);
        nosOut.flush();
        nosOut.close();
        int nosCode = nos.getResponseCode();
        InputStream nosIn = (nosCode >= 200 && nosCode < 400) ? nos.getInputStream() : nos.getErrorStream();
        StringBuilder nosSb = new StringBuilder();
        if (nosIn != null) {
            BufferedReader nosReader = new BufferedReader(new InputStreamReader(nosIn, "UTF-8"));
            String line;
            while ((line = nosReader.readLine()) != null) nosSb.append(line);
            nosReader.close();
        }
        nos.disconnect();
        if (nosCode < 200 || nosCode >= 400) throw new Exception("nos_http_" + nosCode);

        /* 第三步：绑定为账号头像 */
        String v1Raw = request("/user/avatar/upload/v1", "{\"imgid\":" + org.json.JSONObject.quote(docId) + "}",
            cookie, timeoutMs);

        /* 把三步信息合成一个统一信封，前端只需要读 code / data.url */
        org.json.JSONObject v1 = new org.json.JSONObject(v1Raw);
        org.json.JSONObject out = new org.json.JSONObject();
        out.put("code", v1.optInt("code", 200));
        if (v1.has("message")) out.put("message", v1.opt("message"));
        org.json.JSONObject data = new org.json.JSONObject();
        String urlPre = result.optString("urlPre", "");
        data.put("imgId", docId);
        data.put("url_pre", urlPre.isEmpty() ? ("https://p1.music.126.net/" + objectKey) : urlPre);
        org.json.JSONObject v1Data = v1.optJSONObject("data");
        if (v1Data != null) {
            String avatarUrl = v1Data.optString("avatarUrl", v1Data.optString("url", ""));
            if (!avatarUrl.isEmpty()) data.put("url", avatarUrl);
            java.util.Iterator<String> keys = v1Data.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                if (!data.has(k)) data.put(k, v1Data.opt(k));
            }
        }
        if (!data.has("url")) {
            String direct = v1.optString("avatarUrl", "");
            if (!direct.isEmpty()) data.put("url", direct);
        }
        out.put("data", data);
        return out.toString();
    }

    private static String readResponse(HttpURLConnection conn) throws Exception {
        int code = conn.getResponseCode();
        InputStream in = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (in != null) {
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, "UTF-8"));
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);
            reader.close();
        }
        conn.disconnect();
        return sb.toString();
    }

    static String extractCookieValue(String cookie, String key) {
        if (cookie == null || cookie.isEmpty()) return "";
        String[] parts = cookie.split(";");
        for (int i = 0; i < parts.length; i++) {
            String item = parts[i].trim();
            int eq = item.indexOf('=');
            if (eq > 0 && item.substring(0, eq).trim().equals(key)) {
                return item.substring(eq + 1).trim();
            }
        }
        return "";
    }
}
