package com.lingxi.music;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * 小芸音乐账号登录页。
 *
 * 采用官方网页登录通道：在独立的 WebView 中打开 music.163.com 登录页，
 * 用户可用手机号验证码或扫码完成登录，登录成功后 Cookie 落在应用级 CookieManager。
 * 本页面只负责等待 MUSIC_U 出现并把结果回传给 MainActivity，
 * 后续所有接口请求由原生 HTTP 层从 CookieManager 取 Cookie 附加。
 */
public class NeteaseLoginActivity extends Activity {

    public static final String EXTRA_COOKIE = "netease_cookie";

    private static final String LOGIN_URL = "https://music.163.com/#/login";
    private static final String COOKIE_URL = "https://music.163.com";
    private static final long POLL_INTERVAL_MS = 700L;

    private WebView webView;
    private TextView titleView;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean resultDelivered = false;

    private final Runnable cookiePollTask = new Runnable() {
        @Override
        public void run() {
            if (resultDelivered) return;
            String cookie = readCookie();
            if (cookie != null && cookie.contains("MUSIC_U=")) {
                deliverResult(cookie);
                return;
            }
            handler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            Window window = getWindow();
            window.setBackgroundDrawableResource(android.R.color.white);
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(Color.parseColor("#F7F4EE"));
            window.setNavigationBarColor(Color.parseColor("#F7F4EE"));
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            }
        } catch (Exception ignored) {}

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#FFFFFF"));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#F7F4EE"));
        int padH = dp(16);
        header.setPadding(padH, dp(12), padH, dp(12));

        TextView closeBtn = new TextView(this);
        closeBtn.setText("关闭");
        closeBtn.setTextSize(14);
        closeBtn.setTextColor(Color.parseColor("#2B2B2B"));
        closeBtn.setPadding(0, dp(6), dp(10), dp(6));
        closeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finishWithCancel();
            }
        });
        header.addView(closeBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        titleView = new TextView(this);
        titleView.setText("小芸音乐登录");
        titleView.setTextSize(15);
        titleView.setTextColor(Color.parseColor("#2B2B2B"));
        titleView.setTypeface(Typeface.DEFAULT);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        header.addView(titleView, titleParams);

        TextView placeholder = new TextView(this);
        placeholder.setText("    ");
        placeholder.setTextSize(14);
        header.addView(placeholder, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        root.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        View divider = new View(this);
        divider.setBackgroundColor(Color.parseColor("#EDE7DC"));
        root.addView(divider, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        webView = new WebView(this);
        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        root.addView(webView, webParams);

        setContentView(root);
        setupWebView();
        webView.loadUrl(LOGIN_URL);
    }

    private void setupWebView() {
        try {
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        } catch (Exception ignored) {}

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (titleView != null && view != null && view.getTitle() != null) {
                    String t = view.getTitle();
                    // 这里必须比对真实平台名：网易云登录页的 WebView 标题就是它，
                    // 改成界面别名会导致标题识别失效（别名只用于用户可见文案）。
                    if (t.length() > 0 && t.length() < 24 && !"网易云音乐".equals(t)) {
                        titleView.setText(t);
                    } else {
                        titleView.setText("小芸音乐登录");
                    }
                }
                checkCookieOnce();
            }
        });
    }

    private void checkCookieOnce() {
        if (resultDelivered) return;
        String cookie = readCookie();
        if (cookie != null && cookie.contains("MUSIC_U=")) {
            deliverResult(cookie);
        }
    }

    private String readCookie() {
        try {
            return CookieManager.getInstance().getCookie(COOKIE_URL);
        } catch (Exception e) {
            return null;
        }
    }

    private void deliverResult(String cookie) {
        if (resultDelivered) return;
        resultDelivered = true;
        handler.removeCallbacks(cookiePollTask);
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
        Intent data = new Intent();
        data.putExtra(EXTRA_COOKIE, cookie);
        setResult(RESULT_OK, data);
        finish();
    }

    private void finishWithCancel() {
        if (resultDelivered) return;
        resultDelivered = true;
        handler.removeCallbacks(cookiePollTask);
        setResult(RESULT_CANCELED);
        finish();
    }

    @Override
    protected void onResume() {
        super.onResume();
        handler.removeCallbacks(cookiePollTask);
        handler.postDelayed(cookiePollTask, POLL_INTERVAL_MS);
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(cookiePollTask);
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        finishWithCancel();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(cookiePollTask);
        try {
            if (webView != null) {
                webView.loadUrl("about:blank");
                webView.stopLoading();
                webView.setWebChromeClient(null);
                webView.setWebViewClient(null);
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (parent != null) parent.removeView(webView);
                webView.destroy();
                webView = null;
            }
        } catch (Exception ignored) {}
        super.onDestroy();
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}
