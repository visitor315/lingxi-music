package com.lingxi.music;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.text.TextPaint;
import android.graphics.RectF;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.database.Cursor;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaMetadata;
import android.media.MediaScannerConnection;
import android.media.RingtoneManager;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.Rational;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.GestureDetector;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewOutlineProvider;
import android.graphics.Outline;
import android.animation.LayoutTransition;
import android.view.Display;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    public static final String CHANNEL_ID = "lingxi_playback_channel_v2";
    public static final int NOTIFICATION_ID = 1001;

    public static final String ACTION_FAV = "com.lingxi.music.ACTION_FAV";
    public static final String ACTION_PREV = "com.lingxi.music.ACTION_PREV";
    public static final String ACTION_TOGGLE = "com.lingxi.music.ACTION_PLAY_PAUSE";
    public static final String ACTION_NEXT = "com.lingxi.music.ACTION_NEXT";
    public static final String ACTION_LYRICS = "com.lingxi.music.ACTION_LYRICS";
    public static final String ACTION_PIP = "com.lingxi.music.ACTION_PIP";

    private static final java.util.concurrent.ExecutorService HTTP_EXECUTOR = java.util.concurrent.Executors.newCachedThreadPool();

    private static MainActivity sInstance = null;
    public static MainActivity getInstance() { return sInstance; }
    public static void dispatchWebAction(final String jsCode) {
        if (sInstance != null && sInstance.webView != null) {
            sInstance.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (sInstance != null && sInstance.webView != null) {
                        try {
                            sInstance.webView.resumeTimers();
                        } catch (Exception ignored) {}
                        sInstance.webView.evaluateJavascript(jsCode, null);
                    }
                }
            });
        }
    }

    public static class KeepAliveWebView extends WebView {
        public KeepAliveWebView(Context context) {
            super(context);
        }

        @Override
        protected void onWindowVisibilityChanged(int visibility) {
            // 始终向底层 Chromium 报告 View.VISIBLE，彻底禁止 Chromium 在后台将页面休眠挂起
            super.onWindowVisibilityChanged(View.VISIBLE);
        }

        @Override
        public void dispatchWindowVisibilityChanged(int visibility) {
            super.dispatchWindowVisibilityChanged(View.VISIBLE);
        }

        @Override
        protected void onVisibilityChanged(View changedView, int visibility) {
            super.onVisibilityChanged(changedView, View.VISIBLE);
        }
    }

    private WebView webView;
    private static final int REQ_NETEASE_LOGIN = 8801;
    private static final int REQ_BACKUP_EXPORT = 8802;
    private volatile String pendingBackupJson = null;
    private volatile String cachedNeteaseCookie = "";
    private NotificationManager notificationManager;
    private Bitmap defaultCoverBitmap;

    private WindowManager windowManager;
    private static View sFloatingLyricView = null;
    private WindowManager.LayoutParams floatingParams;
    private LinearLayout floatingRootLayout;
    private LinearLayout floatingHeaderLayout;
    private LinearLayout floatingControlsLayout;
    private TextView floatingTvCurrent;
    private String lastAppliedFloatingLyricText = "";
    private long lastWebLyricPushAt = 0;
    private TextView floatingTvSub;
    private ImageView floatingIvFav;
    private ImageView floatingIvPlay;
    private ImageView floatingIvLock;
    private boolean isFloatingLocked = false;
    private long lastLyricClickTime = 0;
    private boolean isFloatingLyricsActive = false;
    private boolean isActivityForeground = false;
    private boolean isControlCardExpanded = false;
    private long lastCardToggleTime = 0;
    private String currentFloatingThemeColor = "#234BB8";
    private String currentFloatingLyricText = "灵犀音乐 - 随心听";
    private String currentFloatingSubLyricText = "";
    private boolean isFloatingCurrentFav = false;
    private boolean isFloatingCurrentPlaying = true;
    private String lastMediaTitle = "灵犀音乐";
    private String lastMediaArtist = "随心听";
    private String lastMediaCoverUrl = "";
    private boolean lastMediaIsPlaying = false;
    private boolean lastMediaIsFav = false;
    private long lastMediaPosMs = 0;
    private long lastMediaDurMs = 180000;

    public static class NativeLyricLine {
        public double time;
        public String text;
        public NativeLyricLine(double time, String text) {
            this.time = time;
            this.text = text;
        }
    }
    private final List<NativeLyricLine> nativeLyricsList = new ArrayList<>();

    private Handler floatingHandler = new Handler(Looper.getMainLooper());
    private Runnable autoCollapseRunnable = new Runnable() {
        @Override
        public void run() {
            setFloatingCardExpanded(false);
        }
    };

    private ValueCallback<Uri[]> uploadMessage;
    private boolean pendingAudioPick = false;
    private final static int FILE_CHOOSER_RESULT_CODE = 10001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        sInstance = this;
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        try {
            isFloatingLocked = getSharedPreferences("lingxi_prefs", Context.MODE_PRIVATE).getBoolean("floating_locked", false);
        } catch (Exception ignored) {}

        // 1. 设置系统状态栏与导航栏完全透明与沉浸式
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Window window = getWindow();
            window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false);
                try {
                    View decor = window.getDecorView();
                    if (decor != null) {
                        android.view.WindowInsetsController controller = decor.getWindowInsetsController();
                        if (controller != null) {
                            controller.setSystemBarsAppearance(
                                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                            );
                        }
                    }
                } catch (Exception ignored) {}
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    window.setNavigationBarContrastEnforced(false);
                    window.setStatusBarContrastEnforced(false);
                } catch (Exception ignored) {}
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
            }

            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                      | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                      | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);

            window.getDecorView().setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    int topPx = 0;
                    int bottomPx = 0;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        topPx = insets.getInsets(WindowInsets.Type.statusBars()).top;
                        bottomPx = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                    } else {
                        topPx = insets.getSystemWindowInsetTop();
                        bottomPx = insets.getSystemWindowInsetBottom();
                    }
                    if (topPx <= 0) {
                        topPx = dp2px(getStatusBarHeightDp());
                    }
                    final float density = getResources().getDisplayMetrics().density;
                    final float d = density > 0 ? density : 1.0f;
                    final int topDp = Math.round(topPx / d);
                    int bottomDp = Math.round(bottomPx / d);

                    // Filter out IME (soft keyboard) height spikes to prevent layout jumping
                    if (bottomDp > 100) {
                        bottomDp = getNavigationBarHeightDp();
                    } else if (bottomDp <= 0 && !isGestureNavigation(MainActivity.this)) {
                        bottomDp = getNavigationBarHeightDp();
                    }

                    final int finalTopDp = topDp;
                    final int finalBottomDp = bottomDp;
                    if (webView != null) {
                        webView.post(new Runnable() {
                            @Override
                            public void run() {
                                if (webView != null) {
                                    webView.evaluateJavascript(
                                        "document.documentElement.style.setProperty('--status-bar-height', '" + (finalTopDp > 0 ? finalTopDp : 38) + "px');" +
                                        "document.documentElement.style.setProperty('--nav-bar-height', '" + finalBottomDp + "px');" +
                                        "if (window.onSystemInsetsUpdated) window.onSystemInsetsUpdated(" + finalTopDp + ", " + finalBottomDp + ");",
                                        null
                                    );
                                }
                            }
                        });
                    }
                    return insets;
                }
            });
        }

        try {
            Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        } catch (Exception ignored) {}

        webView = new KeepAliveWebView(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // 核心解决切应用“抢不过人家”：严禁在离开前台时向系统弃权降级，强制让 WebView 渲染进程在后台维持与前台相同的最高优先级！
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
        webView.setBackgroundColor(Color.parseColor("#F7F7F5"));
        setContentView(webView);

        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createNotificationChannel();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                String ver = "2.1.0";
                try {
                    ver = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                } catch (Exception ignored) {}
                final int sbDp = getStatusBarHeightDp();
                final int nbDp = getNavigationBarHeightDp();
                webView.evaluateJavascript(
                    "document.documentElement.style.setProperty('--status-bar-height', '" + sbDp + "px');" +
                    "document.documentElement.style.setProperty('--nav-bar-height', '" + nbDp + "px');" +
                    "if (typeof updateDynamicAppVersion === 'function') updateDynamicAppVersion('" + ver + "');",
                    null
                );
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, WebChromeClient.FileChooserParams fileChooserParams) {
                if (uploadMessage != null) {
                    uploadMessage.onReceiveValue(null);
                }
                uploadMessage = filePathCallback;
                pendingAudioPick = false;
                Intent intent = null;
                boolean isAudioPick = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        for (String t : fileChooserParams.getAcceptTypes()) {
                            if (t != null && t.toLowerCase().contains("audio")) { isAudioPick = true; break; }
                        }
                    } catch (Exception ignored) {}
                }
                if (isAudioPick && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                    // 本地音频导入：走系统文档选择器，取可持久化授权的 content 地址，原生引擎可直接播放且重启后仍有效
                    intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("audio/*");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    pendingAudioPick = true;
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        intent = fileChooserParams.createIntent();
                    } catch (Exception ignored) {}
                }
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("audio/*");
                }
                try {
                    startActivityForResult(intent, FILE_CHOOSER_RESULT_CODE);
                } catch (ActivityNotFoundException e) {
                    uploadMessage = null;
                    return false;
                }
                return true;
            }
        });
        webView.addJavascriptInterface(new WebAppInterface(), "AndroidBridge");

        // 小芸音乐账号 Cookie 由应用级 CookieManager 统一托管，这里只开权限并预热本地缓存
        try {
            android.webkit.CookieManager.getInstance().setAcceptCookie(true);
        } catch (Exception ignored) {}
        refreshNeteaseCookieCache();

        // 系统下载监听器，支持任何 web 下载
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                downloadFile(url, filename);
            }
        });

        webView.loadUrl("file:///android_asset/index.html");

        checkNotificationPermission();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    Intent bIntent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    bIntent.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(bIntent);
                }
            } catch (Exception ignored) {}
        }

        handleIntentAction(getIntent());
    }



    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntentAction(intent);
        handleIntentNavigation(intent);
    }

    public synchronized void removeFloatingLyricViewInternal() {
        if (floatingHandler != null) {
            floatingHandler.removeCallbacks(autoCollapseRunnable);
            floatingHandler.removeCallbacks(nativeLyricTicker);
        }
        if (windowManager == null) {
            windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        }
        if (windowManager != null && sFloatingLyricView != null) {
            try {
                windowManager.removeView(sFloatingLyricView);
            } catch (Exception ignored) {}
            sFloatingLyricView = null;
        }
    }

    /* ==================== 小芸音乐账号 Cookie 托管 ==================== */

    private static boolean isNeteaseMusicHost(java.net.URL url) {
        if (url == null) return false;
        String host = url.getHost();
        if (host == null) return false;
        host = host.toLowerCase();
        return host.equals("music.163.com") || host.endsWith(".music.163.com");
    }

    /* 只在 UI 线程读写 CookieManager，网络线程一律读这个缓存快照，避免跨线程崩溃 */
    private void refreshNeteaseCookieCache() {
        String cookie = "";
        try {
            cookie = android.webkit.CookieManager.getInstance().getCookie("https://music.163.com");
        } catch (Exception ignored) {}
        cachedNeteaseCookie = cookie != null ? cookie : "";
    }

    private void startNeteaseLoginActivity() {
        try {
            Intent intent = new Intent(this, NeteaseLoginActivity.class);
            startActivityForResult(intent, REQ_NETEASE_LOGIN);
        } catch (Exception e) {
            try {
                Toast.makeText(this, "无法打开小芸音乐登录页", Toast.LENGTH_SHORT).show();
            } catch (Exception ignored) {}
        }
    }

    private void clearNeteaseCookieNow() {
        String current = cachedNeteaseCookie != null ? cachedNeteaseCookie : "";
        java.util.LinkedHashSet<String> keys = new java.util.LinkedHashSet<String>();
        keys.add("MUSIC_U");
        keys.add("__csrf");
        keys.add("MUSIC_A_T");
        keys.add("MUSIC_R_T");
        keys.add("NMTID");
        keys.add("_ntes_nuid");
        keys.add("_ntes_nnid");
        String[] parts = current.split(";");
        for (int i = 0; i < parts.length; i++) {
            String item = parts[i].trim();
            int eq = item.indexOf('=');
            if (eq > 0) keys.add(item.substring(0, eq));
        }
        try {
            android.webkit.CookieManager cm = android.webkit.CookieManager.getInstance();
            for (String key : keys) {
                try {
                    cm.setCookie("https://music.163.com", key + "=; Max-Age=0; Path=/");
                    cm.setCookie("https://music.163.com", key + "=; Max-Age=0; Path=/; Domain=.music.163.com");
                    cm.setCookie("https://music.163.com", key + "=; Max-Age=0; Path=/; Domain=music.163.com");
                } catch (Exception ignored) {}
            }
            cm.flush();
        } catch (Exception ignored) {}
        refreshNeteaseCookieCache();
    }

    @Override
    protected void onResume() {
        super.onResume();
        isActivityForeground = true;
        refreshNeteaseCookieCache();
        if (floatingHandler != null) {
            floatingHandler.removeCallbacks(updateFloatingStateRunnable);
        }
        removeFloatingLyricViewInternal();
        handleIntentNavigation(getIntent());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (pendingInstallApk != null && pendingInstallApk.exists() && getPackageManager().canRequestPackageInstalls()) {
                File toInstall = pendingInstallApk;
                pendingInstallApk = null;
                installApk(toInstall);
            }
        }
        if (webView != null) {
            webView.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) {
                        webView.evaluateJavascript("if (window.checkAppUpdateOnResume) window.checkAppUpdateOnResume();", null);
                    }
                }
            }, 800);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        isActivityForeground = false;
        updateFloatingWindowState();
        if (webView != null) {
            try { webView.resumeTimers(); } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        isActivityForeground = false;
        updateFloatingWindowState();
        if (webView != null) {
            try { webView.resumeTimers(); } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        removeFloatingLyricViewInternal();
    }

    private final Runnable updateFloatingStateRunnable = new Runnable() {
        @Override
        public void run() {
            if (isActivityForeground) {
                removeFloatingLyricViewInternal();
            } else {
                if (isFloatingLyricsActive && sFloatingLyricView == null) {
                    showDesktopWindowInternal();
                }
            }
        }
    };

    private void updateFloatingWindowState() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (floatingHandler != null) {
                    floatingHandler.removeCallbacks(updateFloatingStateRunnable);
                    if (isActivityForeground) {
                        floatingHandler.post(updateFloatingStateRunnable);
                    } else {
                        // 离开前台时延迟 350ms 挂载，彻底避开系统窗口切换动画与算力高峰
                        floatingHandler.postDelayed(updateFloatingStateRunnable, 350);
                    }
                } else {
                    updateFloatingStateRunnable.run();
                }
            }
        });
    }

    private void handleIntentNavigation(Intent intent) {
        if (intent != null && "settings".equals(intent.getStringExtra("navigate_to"))) {
            intent.removeExtra("navigate_to");
            if (webView != null) {
                webView.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        webView.evaluateJavascript("if (typeof closePlayerFull === 'function') closePlayerFull(); if (typeof switchBottomTab === 'function') switchBottomTab('settings');", null);
                    }
                }, 200);
            }
        }
    }

    private void handleIntentAction(Intent intent) {
        if (intent == null || intent.getAction() == null || webView == null) {
            return;
        }
        String action = intent.getAction();
        if (ACTION_TOGGLE.equals(action)) {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null && service.isPrepared()) {
                if (service.isNativePlaying()) {
                    service.pausePlayback();
                } else {
                    service.resumePlayback();
                }
            } else {
                webView.post(new Runnable() {
                    @Override
                    public void run() { webView.evaluateJavascript("togglePlayState()", null); }
                });
            }
        } else if (ACTION_PREV.equals(action)) {
            webView.post(new Runnable() {
                @Override
                public void run() { webView.evaluateJavascript("playPrev()", null); }
            });
        } else if (ACTION_NEXT.equals(action)) {
            webView.post(new Runnable() {
                @Override
                public void run() { webView.evaluateJavascript("playNext()", null); }
            });
        } else if (ACTION_FAV.equals(action)) {
            webView.post(new Runnable() {
                @Override
                public void run() { webView.evaluateJavascript("toggleFavCurrent()", null); }
            });
        } else if (ACTION_LYRICS.equals(action) || ACTION_PIP.equals(action)) {
            toggleDesktopLyrics();
        }
    }

    private void checkNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 101);
            }
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "灵犀音乐播放控制",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("在通知栏与锁屏显示当前播放歌曲与播控卡片");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            channel.enableVibration(false);
            if (notificationManager != null) {
                notificationManager.createNotificationChannel(channel);
            }
        }
    }

    private Bitmap getRoundedDefaultCover() {
        if (defaultCoverBitmap != null) return defaultCoverBitmap;
        try {
            int size = 256;
            Bitmap output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(output);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(Color.parseColor("#D97757"));
            RectF rect = new RectF(0, 0, size, size);
            canvas.drawRoundRect(rect, 36, 36, paint);

            paint.setColor(Color.parseColor("#161718"));
            canvas.drawCircle(size / 2f, size / 2f, size * 0.42f, paint);

            paint.setColor(Color.parseColor("#FAF9F6"));
            canvas.drawCircle(size / 2f, size / 2f, size * 0.16f, paint);

            paint.setColor(Color.parseColor("#D97757"));
            canvas.drawCircle(size / 2f, size / 2f, size * 0.05f, paint);

            defaultCoverBitmap = output;
            return output;
        } catch (Exception e) {
            return null;
        }
    }

    public void updateMediaCardFull(final String title, final String artist, final String coverUrl, final boolean isPlaying, final boolean isFav, final long positionMs, final long durationMs) {
        if (title != null) lastMediaTitle = title;
        if (artist != null) lastMediaArtist = artist;
        if (coverUrl != null) lastMediaCoverUrl = coverUrl;
        lastMediaIsPlaying = isPlaying;
        lastMediaIsFav = isFav;
        lastMediaPosMs = positionMs;
        lastMediaDurMs = durationMs;
        isFloatingCurrentFav = isFav;
        isFloatingCurrentPlaying = isPlaying;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                updateFloatingFavState();
                updateFloatingPlayState();
            }
        });

        Intent intent = new Intent(this, MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE_STATE);
        intent.putExtra("title", title);
        intent.putExtra("artist", artist);
        intent.putExtra("coverUrl", coverUrl);
        intent.putExtra("isPlaying", isPlaying);
        intent.putExtra("isFav", isFav);
        intent.putExtra("isLyricsActive", isFloatingLyricsActive);
        intent.putExtra("positionMs", positionMs);
        intent.putExtra("durationMs", durationMs);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void showPlaybackNotification(final String title, final String artist, final String coverUrl, final boolean isPlaying) {
        updateMediaCardFull(title, artist, coverUrl, isPlaying, isFloatingCurrentFav, 0, 180000);
    }

    public void downloadFile(final String urlStr, final String filename) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (urlStr.startsWith("http://") || urlStr.startsWith("https://")) {
                        DownloadManager downloadManager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                        Uri uri = Uri.parse(urlStr);
                        DownloadManager.Request request = new DownloadManager.Request(uri);
                        request.setTitle(filename);
                        request.setDescription("灵犀音乐正在下载歌曲...");
                        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                        request.setMimeType("audio/mpeg");
                        if (downloadManager != null) {
                            downloadManager.enqueue(request);
                            Toast.makeText(MainActivity.this, "已加入系统下载，保存在「下载(Download)」文件夹", Toast.LENGTH_LONG).show();
                            return;
                        }
                    }
                } catch (Exception ignored) {}
                downloadDirectStream(urlStr, filename);
            }
        });
    }

    private void downloadDirectStream(final String urlStr, final String filename) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    File targetFile = new File(dir, filename);

                    URL u = new URL(urlStr);
                    HttpURLConnection conn = (HttpURLConnection) u.openConnection();
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(15000);
                    InputStream in = conn.getInputStream();
                    FileOutputStream out = new FileOutputStream(targetFile);
                    byte[] buf = new byte[8192];
                    int len;
                    while ((len = in.read(buf)) != -1) {
                        out.write(buf, 0, len);
                    }
                    out.flush();
                    out.close();
                    in.close();

                    MediaScannerConnection.scanFile(MainActivity.this,
                            new String[]{targetFile.getAbsolutePath()},
                            new String[]{"audio/mpeg"}, null);

                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "《" + filename + "》已保存至手机「下载」目录", Toast.LENGTH_LONG).show();
                        }
                    });
                } catch (final Exception e) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "下载失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            }
        }).start();
    }

    public void setAsRingtone(final String urlStr, final String title, final String artist, final int type) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                // 1. 检查修改系统设置权限 (WRITE_SETTINGS)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    if (!Settings.System.canWrite(MainActivity.this)) {
                        Toast.makeText(MainActivity.this, "请在接下来的系统页面中开启「允许修改系统设置」权限以设置铃声", Toast.LENGTH_LONG).show();
                        try {
                            Intent intent = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS);
                            intent.setData(Uri.parse("package:" + getPackageName()));
                            startActivity(intent);
                        } catch (Exception e) {
                            try {
                                Intent intent = new Intent(Settings.ACTION_SETTINGS);
                                startActivity(intent);
                            } catch (Exception ignored) {}
                        }
                        return;
                    }
                }

                Toast.makeText(MainActivity.this, "正在准备音频并配置系统铃声...", Toast.LENGTH_SHORT).show();

                // 2. 异步下载或读取音频并写入系统 MediaStore
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        File tempFile = null;
                        try {
                            File cacheDir = getExternalCacheDir();
                            if (cacheDir == null) cacheDir = getCacheDir();
                            tempFile = new File(cacheDir, "ringtone_" + System.currentTimeMillis() + ".mp3");

                            // 读取音频流
                            if (urlStr.startsWith("http://") || urlStr.startsWith("https://")) {
                                URL u = new URL(urlStr);
                                HttpURLConnection conn = (HttpURLConnection) u.openConnection();
                                conn.setConnectTimeout(15000);
                                conn.setReadTimeout(20000);
                                conn.setInstanceFollowRedirects(true);
                                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36");
                                int responseCode = conn.getResponseCode();
                                if (responseCode >= 300 && responseCode <= 308) {
                                    String redirectUrl = conn.getHeaderField("Location");
                                    if (redirectUrl != null && !redirectUrl.isEmpty()) {
                                        conn.disconnect();
                                        u = new URL(redirectUrl);
                                        conn = (HttpURLConnection) u.openConnection();
                                        conn.setConnectTimeout(15000);
                                        conn.setReadTimeout(20000);
                                        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36");
                                    }
                                }
                                InputStream in = conn.getInputStream();
                                FileOutputStream out = new FileOutputStream(tempFile);
                                byte[] buf = new byte[8192];
                                int len;
                                while ((len = in.read(buf)) != -1) {
                                    out.write(buf, 0, len);
                                }
                                out.flush();
                                out.close();
                                in.close();
                                conn.disconnect();
                            } else if (urlStr.startsWith("content://")) {
                                InputStream in = getContentResolver().openInputStream(Uri.parse(urlStr));
                                if (in != null) {
                                    FileOutputStream out = new FileOutputStream(tempFile);
                                    byte[] buf = new byte[8192];
                                    int len;
                                    while ((len = in.read(buf)) != -1) {
                                        out.write(buf, 0, len);
                                    }
                                    out.flush();
                                    out.close();
                                    in.close();
                                }
                            } else {
                                File srcFile = new File(urlStr.replace("file://", ""));
                                if (srcFile.exists()) {
                                    FileInputStream in = new FileInputStream(srcFile);
                                    FileOutputStream out = new FileOutputStream(tempFile);
                                    byte[] buf = new byte[8192];
                                    int len;
                                    while ((len = in.read(buf)) != -1) {
                                        out.write(buf, 0, len);
                                    }
                                    out.flush();
                                    out.close();
                                    in.close();
                                }
                            }

                            if (!tempFile.exists() || tempFile.length() <= 0) {
                                throw new Exception("获取音频文件失败");
                            }

                            final String safeTitle = (title != null && !title.isEmpty()) ? title.replaceAll("[\\\\/:*?\"<>|]", "_") : "灵犀铃声";
                            final String safeArtist = (artist != null && !artist.isEmpty()) ? artist.replaceAll("[\\\\/:*?\"<>|]", "_") : "未知歌手";
                            final String displayName = safeArtist + " - " + safeTitle + ".mp3";
                            final int targetType = (type > 0) ? type : RingtoneManager.TYPE_RINGTONE;

                            ContentValues values = new ContentValues();
                            values.put(MediaStore.MediaColumns.DISPLAY_NAME, displayName);
                            values.put(MediaStore.MediaColumns.TITLE, safeTitle);
                            values.put(MediaStore.MediaColumns.MIME_TYPE, "audio/mpeg");
                            values.put(MediaStore.Audio.Media.IS_RINGTONE, (targetType == RingtoneManager.TYPE_RINGTONE));
                            values.put(MediaStore.Audio.Media.IS_NOTIFICATION, (targetType == RingtoneManager.TYPE_NOTIFICATION));
                            values.put(MediaStore.Audio.Media.IS_ALARM, (targetType == RingtoneManager.TYPE_ALARM));
                            values.put(MediaStore.Audio.Media.IS_MUSIC, false);

                            Uri ringtoneUri = null;
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_RINGTONES + "/LingXi");
                                try {
                                    getContentResolver().delete(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                                            MediaStore.MediaColumns.DISPLAY_NAME + "=?", new String[]{displayName});
                                } catch (Exception ignored) {}
                                ringtoneUri = getContentResolver().insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
                                if (ringtoneUri != null) {
                                    OutputStream os = getContentResolver().openOutputStream(ringtoneUri);
                                    FileInputStream fis = new FileInputStream(tempFile);
                                    byte[] buf = new byte[8192];
                                    int len;
                                    while ((len = fis.read(buf)) != -1) {
                                        os.write(buf, 0, len);
                                    }
                                    os.flush();
                                    os.close();
                                    fis.close();
                                }
                            } else {
                                File ringtonesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_RINGTONES);
                                if (!ringtonesDir.exists()) ringtonesDir.mkdirs();
                                File destFile = new File(ringtonesDir, displayName);
                                FileInputStream fis = new FileInputStream(tempFile);
                                FileOutputStream fos = new FileOutputStream(destFile);
                                byte[] buf = new byte[8192];
                                int len;
                                while ((len = fis.read(buf)) != -1) {
                                    fos.write(buf, 0, len);
                                }
                                fos.flush();
                                fos.close();
                                fis.close();

                                values.put(MediaStore.MediaColumns.DATA, destFile.getAbsolutePath());
                                try {
                                    getContentResolver().delete(MediaStore.Audio.Media.getContentUriForPath(destFile.getAbsolutePath()),
                                            MediaStore.MediaColumns.DATA + "=?", new String[]{destFile.getAbsolutePath()});
                                } catch (Exception ignored) {}
                                ringtoneUri = getContentResolver().insert(MediaStore.Audio.Media.getContentUriForPath(destFile.getAbsolutePath()), values);
                                if (ringtoneUri == null) {
                                    ringtoneUri = Uri.fromFile(destFile);
                                }
                            }

                            if (ringtoneUri != null) {
                                RingtoneManager.setActualDefaultRingtoneUri(MainActivity.this, targetType, ringtoneUri);
                                final String typeDesc = (targetType == RingtoneManager.TYPE_NOTIFICATION) ? "通知提示音" :
                                        ((targetType == RingtoneManager.TYPE_ALARM) ? "闹钟铃声" : "来电铃声");
                                runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        Toast.makeText(MainActivity.this, "已成功将《" + safeTitle + "》设为系统" + typeDesc, Toast.LENGTH_LONG).show();
                                    }
                                });
                            } else {
                                throw new Exception("未能写入系统铃声库");
                            }
                        } catch (final Exception e) {
                            runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    Toast.makeText(MainActivity.this, "设置系统铃声失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
                                }
                            });
                        } finally {
                            if (tempFile != null && tempFile.exists()) {
                                try { tempFile.delete(); } catch (Exception ignored) {}
                            }
                        }
                    }
                }).start();
            }
        });
    }

    private int dp2px(float dp) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, dp, getResources().getDisplayMetrics());
    }

    public int getStatusBarHeightDp() {
        int statusBarHeight = 0;
        int resId = getResources().getIdentifier("status_bar_height", "dimen", "android");
        if (resId > 0) {
            statusBarHeight = getResources().getDimensionPixelSize(resId);
        }
        if (statusBarHeight <= 0) {
            statusBarHeight = dp2px(38);
        }
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0) density = 1.0f;
        return Math.round(statusBarHeight / density);
    }

    public static boolean isGestureNavigation(Context context) {
        if (context == null) return false;
        try {
            int mode = android.provider.Settings.Secure.getInt(context.getContentResolver(), "navigation_mode", -1);
            if (mode == 2) return true;
            if (mode == 0 || mode == 1) return false;
        } catch (Exception ignored) {}

        try {
            int vivoGesture = android.provider.Settings.Secure.getInt(context.getContentResolver(), "navigation_gesture_on", -1);
            if (vivoGesture > 0) return true;
            if (vivoGesture == 0) return false;
        } catch (Exception ignored) {}

        try {
            int miuiGesture = android.provider.Settings.Global.getInt(context.getContentResolver(), "force_fsg_nav_bar", -1);
            if (miuiGesture > 0) return true;
            if (miuiGesture == 0) return false;
        } catch (Exception ignored) {}

        try {
            int hwGesture = android.provider.Settings.Global.getInt(context.getContentResolver(), "navigationbar_is_min", -1);
            if (hwGesture > 0) return true;
            if (hwGesture == 0) return false;
        } catch (Exception ignored) {}

        return false;
    }

    public int getNavigationBarHeightDp() {
        boolean gesture = isGestureNavigation(this);
        int navHeightPx = 0;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                WindowInsets insets = getWindowManager().getCurrentWindowMetrics().getWindowInsets();
                if (insets != null) {
                    navHeightPx = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                }
            } catch (Exception ignored) {}
        }

        if (navHeightPx <= 0) {
            try {
                View decorView = getWindow().getDecorView();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    WindowInsets insets = decorView.getRootWindowInsets();
                    if (insets != null) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            navHeightPx = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                        } else {
                            navHeightPx = insets.getSystemWindowInsetBottom();
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        float density = getResources().getDisplayMetrics().density;
        if (density <= 0) density = 1.0f;

        if (navHeightPx > 0) {
            return Math.round(navHeightPx / density);
        }

        // In gesture navigation mode, nav bar height is 0 (or real indicator if detected)
        if (gesture) {
            return 0;
        }

        // In traditional 3-button mode, read system dimension resource as fallback
        try {
            boolean hasNavBar = true;
            int id = getResources().getIdentifier("config_showNavigationBar", "bool", "android");
            if (id > 0) {
                hasNavBar = getResources().getBoolean(id);
            } else {
                hasNavBar = !ViewConfiguration.get(this).hasPermanentMenuKey();
            }
            if (hasNavBar) {
                int resId = getResources().getIdentifier("navigation_bar_height", "dimen", "android");
                if (resId > 0) {
                    navHeightPx = getResources().getDimensionPixelSize(resId);
                }
            }
        } catch (Exception ignored) {}

        return Math.round(navHeightPx / density);
    }

    private File pendingInstallApk = null;
    private File pendingMigrationApk = null;
    private static final int REQUEST_CODE_INSTALL_PERMISSION = 2001;

    public void startAppUpdate(final String downloadUrl) {
        if (downloadUrl == null || downloadUrl.isEmpty()) {
            notifyUpdateFailed("下载链接无效");
            return;
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                java.util.List<String> candidateUrls = new java.util.ArrayList<>();
                if (downloadUrl.contains("github.com/")) {
                    candidateUrls.add("https://ghfast.top/" + downloadUrl);
                    candidateUrls.add("https://ghproxy.net/" + downloadUrl);
                    candidateUrls.add(downloadUrl);
                } else if (downloadUrl.contains("ghfast.top/") || downloadUrl.contains("ghproxy.net/")) {
                    candidateUrls.add(downloadUrl);
                    String raw = downloadUrl.replace("https://ghfast.top/", "").replace("https://ghproxy.net/", "");
                    candidateUrls.add("https://ghfast.top/" + raw);
                    candidateUrls.add("https://ghproxy.net/" + raw);
                    candidateUrls.add(raw);
                } else {
                    candidateUrls.add(downloadUrl);
                }

                java.util.List<String> finalUrls = new java.util.ArrayList<>();
                for (String u : candidateUrls) {
                    if (!finalUrls.contains(u)) finalUrls.add(u);
                }

                File downloadDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (downloadDir == null) {
                    downloadDir = new File(getFilesDir(), "downloads");
                }
                if (!downloadDir.exists()) downloadDir.mkdirs();
                final File apkFile = new File(downloadDir, "LingXiMusic_update.apk");

                boolean downloadSuccess = false;
                String lastError = "下载超时";

                for (String candidateUrl : finalUrls) {
                    java.io.InputStream in = null;
                    java.io.FileOutputStream out = null;
                    java.net.HttpURLConnection conn = null;
                    try {
                        if (apkFile.exists()) apkFile.delete();

                        String currentUrl = candidateUrl;
                        int redirectCount = 0;
                        while (redirectCount < 6) {
                            java.net.URL url = new java.net.URL(currentUrl);
                            conn = (java.net.HttpURLConnection) url.openConnection();
                            conn.setInstanceFollowRedirects(false);
                            conn.setConnectTimeout(8000);
                            conn.setReadTimeout(15000);
                            conn.setRequestProperty("User-Agent", "LingXiMusic/" + getAppVersionNameSafe());
                            conn.connect();

                            int responseCode = conn.getResponseCode();
                            if (responseCode == java.net.HttpURLConnection.HTTP_MOVED_PERM
                                    || responseCode == java.net.HttpURLConnection.HTTP_MOVED_TEMP
                                    || responseCode == 307
                                    || responseCode == 308) {
                                String location = conn.getHeaderField("Location");
                                if (location != null && !location.isEmpty()) {
                                    currentUrl = location;
                                    redirectCount++;
                                    conn.disconnect();
                                    continue;
                                }
                            }
                            break;
                        }

                        if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 400) {
                            conn.disconnect();
                            continue;
                        }

                        int totalBytes = conn.getContentLength();
                        in = conn.getInputStream();
                        out = new java.io.FileOutputStream(apkFile);

                        byte[] buffer = new byte[8192];
                        int bytesRead;
                        long totalRead = 0;
                        long lastUpdateTime = 0;

                        while ((bytesRead = in.read(buffer)) != -1) {
                            out.write(buffer, 0, bytesRead);
                            totalRead += bytesRead;

                            long now = System.currentTimeMillis();
                            if (now - lastUpdateTime > 150 || (totalBytes > 0 && totalRead == totalBytes)) {
                                lastUpdateTime = now;
                                final int percent = totalBytes > 0 ? (int) ((totalRead * 100) / totalBytes) : -1;
                                notifyUpdateProgress(percent, totalRead, totalBytes);
                            }
                        }
                        out.flush();

                        if (apkFile.length() < 1024 * 1024) {
                            throw new Exception("安装包大小异常");
                        }

                        downloadSuccess = true;
                        break;
                    } catch (final Exception e) {
                        lastError = (e.getMessage() != null ? e.getMessage() : "网络节点连接超时");
                    } finally {
                        try { if (in != null) in.close(); } catch (Exception ignored) {}
                        try { if (out != null) out.close(); } catch (Exception ignored) {}
                        try { if (conn != null) conn.disconnect(); } catch (Exception ignored) {}
                    }
                }

                if (downloadSuccess) {
                    // 换签名预检：下载的 APK 与当前已装应用签名不一致时不再直接覆盖安装，改走备份加卸载重装的迁移流程
                    if (isApkSignatureDifferent(apkFile)) {
                        pendingMigrationApk = apkFile;
                        notifyUpdateSignatureChanged();
                    } else {
                        notifyUpdateCompleted();
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                installApk(apkFile);
                            }
                        });
                    }
                } else {
                    notifyUpdateFailed("下载安装包失败: " + lastError);
                }
            }
        }).start();
    }

    private String getAppVersionNameSafe() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "2.1.0";
        }
    }

    private void notifyUpdateProgress(final int percent, final long readBytes, final long totalBytes) {
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) {
                        webView.evaluateJavascript("if (window.onAppUpdateProgress) window.onAppUpdateProgress(" + percent + ", " + readBytes + ", " + totalBytes + ");", null);
                    }
                }
            });
        }
    }

    private void notifyUpdateCompleted() {
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) {
                        webView.evaluateJavascript("if (window.onAppUpdateCompleted) window.onAppUpdateCompleted();", null);
                    }
                }
            });
        }
    }

    private void notifyUpdateFailed(final String msg) {
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) {
                        String safeMsg = msg != null ? msg.replace("'", "\\'") : "未知错误";
                        webView.evaluateJavascript("if (window.onAppUpdateFailed) window.onAppUpdateFailed('" + safeMsg + "');", null);
                    }
                }
            });
        }
    }

    public void installApk(File apkFile) {
        if (apkFile == null || !apkFile.exists()) return;
        pendingInstallApk = apkFile;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!getPackageManager().canRequestPackageInstalls()) {
                try {
                    Intent reqIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName()));
                    startActivityForResult(reqIntent, REQUEST_CODE_INSTALL_PERMISSION);
                    return;
                } catch (Exception ignored) {}
            }
        }

        try {
            Uri apkUri = LingXiFileProvider.getUriForFile(this, apkFile);
            /* 优先走系统安装器专用 Action：ACTION_VIEW 会被第三方文件管理器（如 MT 管理器）
               抢走，它把安装包复制到自己的私有目录后再调安装器，Android 11 起安装器读不到
               那个目录，就会报 INSTALL_PARSE_FAILED_NOT_APK */
            Intent intent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            intent.setData(apkUri);
            intent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
            intent.putExtra(Intent.EXTRA_RETURN_RESULT, false);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            try {
                startActivity(intent);
            } catch (Exception noInstaller) {
                Intent fallback = new Intent(Intent.ACTION_VIEW);
                fallback.setDataAndType(apkUri, "application/vnd.android.package-archive");
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(fallback);
            }
        } catch (Exception e) {
            notifyUpdateFailed("唤起安装程序失败: " + e.getMessage());
        }
    }

    /* ================== 换签名迁移：安全证书更换时的卸载重装引导 ================== */

    private void notifyUpdateSignatureChanged() {
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) {
                        webView.evaluateJavascript("if (window.onAppUpdateSignatureChanged) window.onAppUpdateSignatureChanged();", null);
                    }
                }
            });
        }
    }

    /* 取包信息首个签名证书：优先 SigningInfo（API 28+），旧系统回退 signatures 数组 */
    private android.content.pm.Signature firstSignatureOf(PackageInfo info) {
        try {
            if (info == null) return null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
                android.content.pm.Signature[] sigs = info.signingInfo.hasMultipleSigners()
                        ? info.signingInfo.getApkContentsSigners()
                        : info.signingInfo.getSigningCertificateHistory();
                if (sigs != null && sigs.length > 0) return sigs[0];
            }
            if (info.signatures != null && info.signatures.length > 0) return info.signatures[0];
        } catch (Exception ignored) {}
        return null;
    }

    /* 本地比对下载的 APK 与当前已装应用签名是否一致；解析失败返回 false 走常规覆盖安装 */
    private boolean isApkSignatureDifferent(File apkFile) {
        try {
            if (apkFile == null || !apkFile.exists()) return false;
            PackageManager pm = getPackageManager();
            int flags = PackageManager.GET_SIGNATURES;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                flags |= PackageManager.GET_SIGNING_CERTIFICATES;
            }
            PackageInfo curInfo = pm.getPackageInfo(getPackageName(), flags);
            PackageInfo newInfo = pm.getPackageArchiveInfo(apkFile.getPath(), flags);
            android.content.pm.Signature current = firstSignatureOf(curInfo);
            android.content.pm.Signature incoming = firstSignatureOf(newInfo);
            return current != null && incoming != null && !current.equals(incoming);
        } catch (Exception e) {
            return false;
        }
    }

    /* 在公共下载目录按显示名查找文件（Android 10+ 走 MediaStore 查询，自己贡献的文件重装同包名后仍可取回） */
    private Uri findPublicDownloadsUri(String displayName) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Cursor cursor = getContentResolver().query(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        new String[]{MediaStore.MediaColumns._ID},
                        MediaStore.MediaColumns.DISPLAY_NAME + "=?",
                        new String[]{displayName}, null);
                if (cursor != null) {
                    Uri found = null;
                    if (cursor.moveToFirst()) {
                        found = android.content.ContentUris.withAppendedId(
                                MediaStore.Downloads.EXTERNAL_CONTENT_URI, cursor.getLong(0));
                    }
                    cursor.close();
                    return found;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    /* 把数据写入公共下载目录：Android 10+ 用 MediaStore 自有贡献（不需要存储权限），旧系统直接写文件 */
    private boolean writeBytesToPublicDownloads(String displayName, String mime, byte[] data) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Uri existing = findPublicDownloadsUri(displayName);
                if (existing != null) {
                    try { getContentResolver().delete(existing, null, null); } catch (Exception ignored) {}
                }
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, displayName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                java.io.OutputStream os = getContentResolver().openOutputStream(uri);
                if (os == null) return false;
                os.write(data);
                os.flush();
                os.close();
                return true;
            } else {
                File dlDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dlDir.exists()) dlDir.mkdirs();
                java.io.FileOutputStream fos = new java.io.FileOutputStream(new File(dlDir, displayName));
                fos.write(data);
                fos.flush();
                fos.close();
                return true;
            }
        } catch (Exception e) {
            android.util.Log.w("LingXiUpdate", "writeBytesToPublicDownloads failed: " + e);
            return false;
        }
    }

    /* 把已下载的更新安装包复制进公共下载目录，保证应用卸载后安装包仍然可用 */
    private boolean copyApkToPublicDownloads(File apkFile) {
        java.io.InputStream in = null;
        try {
            if (apkFile == null || !apkFile.exists()) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Uri existing = findPublicDownloadsUri("LingXiMusic_new.apk");
                if (existing != null) {
                    try { getContentResolver().delete(existing, null, null); } catch (Exception ignored) {}
                }
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, "LingXiMusic_new.apk");
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/vnd.android.package-archive");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                in = new java.io.FileInputStream(apkFile);
                java.io.OutputStream os = getContentResolver().openOutputStream(uri);
                if (os == null) return false;
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) os.write(buffer, 0, n);
                os.flush();
                os.close();
                return true;
            } else {
                File dlDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dlDir.exists()) dlDir.mkdirs();
                File target = new File(dlDir, "LingXiMusic_new.apk");
                in = new java.io.FileInputStream(apkFile);
                java.io.FileOutputStream fos = new java.io.FileOutputStream(target);
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) fos.write(buffer, 0, n);
                fos.flush();
                fos.close();
                return true;
            }
        } catch (Exception e) {
            android.util.Log.w("LingXiUpdate", "copyApkToPublicDownloads failed: " + e);
            return false;
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) {}
        }
    }

    /* 把备份写入用户通过系统文件选择器指定的位置：文件归属 DocumentsUI，卸载应用不会被系统连带清理 */
    private void writeBackupToUri(final Uri uri) {
        final String payload = pendingBackupJson;
        pendingBackupJson = null;
        if (uri == null || payload == null || payload.isEmpty()) {
            notifyBackupExportResult(false, "");
            return;
        }
        HTTP_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                String name = "";
                java.io.OutputStream os = null;
                try {
                    os = getContentResolver().openOutputStream(uri, "wt");
                    if (os != null) {
                        os.write(payload.getBytes("UTF-8"));
                        os.flush();
                        ok = true;
                    }
                } catch (Exception e) {
                    ok = false;
                } finally {
                    try { if (os != null) os.close(); } catch (Exception ignored) {}
                }
                try {
                    android.database.Cursor c = getContentResolver().query(uri, null, null, null, null);
                    if (c != null) {
                        int idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                        if (idx >= 0 && c.moveToFirst()) name = c.getString(idx);
                        c.close();
                    }
                } catch (Exception ignored) {}
                notifyBackupExportResult(ok, name);
            }
        });
    }

    private void notifyBackupExportResult(final boolean ok, final String fileName) {
        if (webView == null) return;
        final String safeName = fileName == null ? "" : fileName.replace("\\", "\\\\").replace("'", "\\'");
        webView.post(new Runnable() {
            @Override
            public void run() {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "if (window.onBackupExportResult) window.onBackupExportResult(" + (ok ? "true" : "false") + ",'" + safeName + "');",
                            null);
                }
            }
        });
    }

    /* 迁移执行：备份曲库并转存安装包到下载目录，然后唤起系统卸载确认（用户确认后旧版才被移除） */
    private void runCleanInstallMigration(final String backupJson) {
        HTTP_EXECUTOR.execute(new Runnable() {
            @Override
            public void run() {
                boolean backupOk = true;
                if (backupJson != null && !backupJson.isEmpty()) {
                    try {
                        backupOk = writeBytesToPublicDownloads("lingxi_backup.json", "application/json",
                                backupJson.getBytes("UTF-8"));
                    } catch (Exception e) {
                        backupOk = false;
                    }
                }
                final boolean apkOk = copyApkToPublicDownloads(pendingMigrationApk);
                final boolean backupFinal = backupOk;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (!backupFinal || !apkOk) {
                            notifyUpdateFailed(backupFinal ? "安装包转存下载目录失败，请检查存储空间后重试" : "曲库备份写入下载目录失败，请重试或先在设置中手动导出备份");
                            return;
                        }
                        try {
                            Intent uninstallIntent = new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + getPackageName()));
                            uninstallIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(uninstallIntent);
                        } catch (Exception e) {
                            notifyUpdateFailed("无法唤起卸载程序: " + (e.getMessage() != null ? e.getMessage() : "未知错误"));
                        }
                    }
                });
            }
        });
    }

    public void toggleDesktopLyrics() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    if (!Settings.canDrawOverlays(MainActivity.this)) {
                        try {
                            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                    Uri.parse("package:" + getPackageName()));
                            startActivity(intent);
                            Toast.makeText(MainActivity.this, "请在系统设置中允许开启「悬浮窗权限」以显示桌面歌词", Toast.LENGTH_LONG).show();
                        } catch (Exception e) {
                            Toast.makeText(MainActivity.this, "未能直接打开悬浮窗权限，请在系统应用设置中手动开启", Toast.LENGTH_LONG).show();
                        }
                        return;
                    }
                }

                if (isFloatingLyricsActive) {
                    hideDesktopLyrics();
                } else {
                    showDesktopLyrics();
                }
            }
        });
    }

    private ImageView createSvgButton(int resId, int sizeDp, View.OnClickListener listener) {
        ImageView iv = new ImageView(this);
        iv.setImageResource(resId);
        int pad = (sizeDp > 36) ? dp2px(4) : dp2px(6);
        iv.setPadding(pad, pad, pad, pad);
        int pxSize = dp2px(sizeDp);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(pxSize, pxSize);
        lp.gravity = Gravity.CENTER;
        iv.setLayoutParams(lp);
        iv.setClickable(true);
        iv.setFocusable(true);
        iv.setBackground(null); // 彻底移除系统默认的圆形选中框/水波纹
        iv.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        v.setAlpha(0.55f);
                        v.setScaleX(0.92f);
                        v.setScaleY(0.92f);
                        break;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.setAlpha(1.0f);
                        v.setScaleX(1.0f);
                        v.setScaleY(1.0f);
                        break;
                }
                return false;
            }
        });
        iv.setOnClickListener(listener);
        return iv;
    }

    private View createFlexSpacer() {
        View v = new View(this);
        v.setLayoutParams(new LinearLayout.LayoutParams(0, 1, 1.0f));
        return v;
    }

    private void updateFloatingFavState() {
        if (floatingIvFav != null) {
            floatingIvFav.setImageResource(isFloatingCurrentFav ? R.drawable.ic_floating_fav_active : R.drawable.ic_floating_fav);
        }
    }

    private void updateFloatingPlayState() {
        if (floatingIvPlay != null) {
            floatingIvPlay.setImageResource(isFloatingCurrentPlaying ? R.drawable.ic_floating_pause : R.drawable.ic_floating_play);
        }
    }

    private void updateFloatingLockState() {
        if (floatingIvLock != null) {
            floatingIvLock.setImageResource(R.drawable.ic_floating_lock);
        }
    }

    public static void setNativePlaybackState(final boolean playing) {
        if (sInstance != null) {
            sInstance.isFloatingCurrentPlaying = playing;
            sInstance.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    sInstance.updateFloatingPlayState();
                }
            });
        }
    }

    private final Runnable nativeLyricTicker = new Runnable() {
        @Override
        public void run() {
            if (sFloatingLyricView != null && isFloatingLyricsActive && !isActivityForeground) {
                updateFloatingLyricsFromNative();
                if (floatingHandler != null) {
                    floatingHandler.postDelayed(this, 250);
                }
            }
        }
    };

    private void updateFloatingLyricsFromNative() {
        MediaPlaybackService service = MediaPlaybackService.getInstance();
        if (service == null) return;

        // 前端刚推送过歌词时以网页端为准，避免两路数据源交替覆盖导致来回闪
        if (System.currentTimeMillis() - lastWebLyricPushAt < 900) return;

        boolean playing = service.isNativePlaying();
        if (isFloatingCurrentPlaying != playing) {
            isFloatingCurrentPlaying = playing;
            updateFloatingPlayState();
        }

        if (nativeLyricsList.isEmpty()) return;

        long posMs = service.getCurrentPositionMs();
        double curSec = Math.max(0, (posMs / 1000.0) - 0.35);

        int matchIdx = -1;
        for (int i = 0; i < nativeLyricsList.size(); i++) {
            if (curSec >= nativeLyricsList.get(i).time) {
                matchIdx = i;
            } else {
                break;
            }
        }

        if (matchIdx >= 0 && matchIdx < nativeLyricsList.size()) {
            String text = nativeLyricsList.get(matchIdx).text;
            if (text != null && !text.isEmpty() && !text.equals(currentFloatingLyricText)) {
                currentFloatingLyricText = text;
                if (floatingTvCurrent != null) {
                    applyFloatingLyricText(currentFloatingLyricText);
                }
            }
        }
    }

    // 桌面歌词固定字号，过长时自动断成两句，绝不缩字号、不出现省略号
    private void applyFloatingLyricText(String text) {
        if (floatingTvCurrent == null) return;
        String safe = (text == null) ? "" : text.trim();
        if (safe.equals(lastAppliedFloatingLyricText)) return;
        lastAppliedFloatingLyricText = safe;
        floatingTvCurrent.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18.5f);
        floatingTvCurrent.setText(safe);
        wrapFloatingLyricToTwoLines(safe, 0);
    }

    private void wrapFloatingLyricToTwoLines(final String text, final int attempt) {
        if (floatingTvCurrent == null || attempt > 3) return;
        int available = floatingTvCurrent.getWidth()
                - floatingTvCurrent.getPaddingLeft() - floatingTvCurrent.getPaddingRight();
        if (available <= 0) {
            floatingTvCurrent.post(new Runnable() {
                @Override
                public void run() {
                    wrapFloatingLyricToTwoLines(text, attempt + 1);
                }
            });
            return;
        }
        float density = getResources().getDisplayMetrics().scaledDensity;
        if (density <= 0f) density = 1f;
        TextPaint paint = floatingTvCurrent.getPaint();
        paint.setTextSize(18.5f * density);
        if (paint.measureText(text) <= available) return;

        int cut = findFloatingLyricBreakIndex(paint, text, available);
        if (cut <= 0 || cut >= text.length()) return;
        String first = text.substring(0, cut).trim();
        String second = text.substring(cut).trim();
        if (first.isEmpty() || second.isEmpty()) return;
        floatingTvCurrent.setText(first + "\n" + second);
    }

    private int findFloatingLyricBreakIndex(TextPaint paint, String text, int available) {
        int lo = 1;
        int hi = text.length() - 1;
        int fit = 0;
        while (lo <= hi) {
            int mid = (lo + hi) / 2;
            if (paint.measureText(text, 0, mid) <= available) {
                fit = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        if (fit <= 0) return 0;
        // 优先在断点前找标点或空格，避免把词句切得太生硬
        for (int i = fit; i > Math.max(0, fit - 12); i--) {
            char ch = text.charAt(i - 1);
            if (ch == ' ' || ch == '，' || ch == '。' || ch == '、' || ch == '；' || ch == '！' || ch == '？' || ch == ',' || ch == '.') {
                return i;
            }
        }
        return fit;
    }

    private void resetAutoCollapseTimer() {
        if (floatingHandler != null) {
            floatingHandler.removeCallbacks(autoCollapseRunnable);
            floatingHandler.postDelayed(autoCollapseRunnable, 4500);
        }
    }

    public void setDesktopThemeColor(final String themeColor) {
        if (themeColor != null && !themeColor.isEmpty()) {
            currentFloatingThemeColor = themeColor;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (floatingTvCurrent != null) {
                        try {
                            floatingTvCurrent.setTextColor(Color.parseColor(currentFloatingThemeColor));
                        } catch (Exception ignored) {}
                    }
                }
            });
        }
    }

    private void toggleFloatingCardExpanded() {
        long now = System.currentTimeMillis();
        if (now - lastCardToggleTime < 250) return;
        lastCardToggleTime = now;
        setFloatingCardExpanded(!isControlCardExpanded);
    }

    private void setFloatingCardExpanded(boolean expanded) {
        isControlCardExpanded = expanded;
        if (floatingRootLayout == null) return;

        int cardPadH = dp2px(16);
        int cardPadTop = dp2px(10);
        int cardPadBottom = dp2px(12);

        if (expanded) {
            GradientDrawable cardBg = new GradientDrawable();
            cardBg.setColor(Color.parseColor("#E6202022")); // 概念版哑光深灰半透明
            cardBg.setCornerRadius(dp2px(18));
            cardBg.setStroke(dp2px(1), Color.parseColor("#1FFFFFFF")); // 微光细描边
            floatingRootLayout.setBackground(cardBg);
            floatingRootLayout.setPadding(cardPadH, cardPadTop, cardPadH, cardPadBottom);

            if (floatingHeaderLayout != null) floatingHeaderLayout.setVisibility(View.VISIBLE);
            if (floatingControlsLayout != null) floatingControlsLayout.setVisibility(View.VISIBLE);
            resetAutoCollapseTimer();
        } else {
            if (floatingHandler != null) floatingHandler.removeCallbacks(autoCollapseRunnable);
            floatingRootLayout.setBackground(null); // 平时完全纯净无框无背景
            floatingRootLayout.setPadding(cardPadH, cardPadTop, cardPadH, cardPadBottom);

            // 关键：平时态使用 INVISIBLE 保持顶部栏占位高度，确保歌词文字垂直坐标绝对固定，点击展开时绝不向下移动！
            if (floatingHeaderLayout != null) floatingHeaderLayout.setVisibility(View.INVISIBLE);
            if (floatingControlsLayout != null) floatingControlsLayout.setVisibility(View.GONE);
        }

        if (windowManager != null && sFloatingLyricView != null && floatingParams != null) {
            try {
                windowManager.updateViewLayout(sFloatingLyricView, floatingParams);
            } catch (Exception ignored) {}
        }
    }

    public void showDesktopLyrics() {
        isFloatingLyricsActive = true;
        updateMediaCardFull(lastMediaTitle, lastMediaArtist, lastMediaCoverUrl, lastMediaIsPlaying, isFloatingCurrentFav, lastMediaPosMs, lastMediaDurMs);
        if (!isActivityForeground) {
            showDesktopWindowInternal();
        } else {
            removeFloatingLyricViewInternal();
            Toast.makeText(this, "桌面悬浮歌词已开启，返回桌面即可显示", Toast.LENGTH_SHORT).show();
        }
        if (webView != null) {
            webView.evaluateJavascript("if (window.onDesktopLyricsStateChanged) window.onDesktopLyricsStateChanged(true)", null);
        }
    }

    private void showDesktopWindowInternal() {
        if (isActivityForeground) {
            removeFloatingLyricViewInternal();
            return;
        }
        if (windowManager == null) {
            windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        }
        removeFloatingLyricViewInternal();

        floatingRootLayout = new LinearLayout(this);
        floatingRootLayout.setOrientation(LinearLayout.VERTICAL);
        floatingRootLayout.setGravity(Gravity.CENTER_HORIZONTAL);
        // 彻底移除任何可能导致左滑、右滑或下移的 LayoutTransition 动画，确保卡片直接纯粹呈现，位置完全锁死

        // 1. 顶部栏 (平时为 INVISIBLE 占位，展开时为 VISIBLE)
        floatingHeaderLayout = new LinearLayout(this);
        floatingHeaderLayout.setOrientation(LinearLayout.HORIZONTAL);
        floatingHeaderLayout.setGravity(Gravity.CENTER_VERTICAL);
        floatingHeaderLayout.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        floatingHeaderLayout.setPadding(0, 0, 0, dp2px(4));

        ImageView ivLogo = new ImageView(this);
        ivLogo.setImageResource(R.mipmap.ic_launcher);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            ivLogo.setClipToOutline(true);
            ivLogo.setOutlineProvider(new ViewOutlineProvider() {
                @Override
                public void getOutline(View view, Outline outline) {
                    outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dp2px(4));
                }
            });
        }
        int logoSize = dp2px(22);
        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(logoSize, logoSize);
        ivLogo.setLayoutParams(logoLp);
        ivLogo.setClickable(true);
        ivLogo.setFocusable(true);
        ivLogo.setBackground(null);
        ivLogo.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (event.getAction() == MotionEvent.ACTION_DOWN) {
                    v.setAlpha(0.55f);
                    v.setScaleX(0.92f);
                    v.setScaleY(0.92f);
                } else if (event.getAction() == MotionEvent.ACTION_UP || event.getAction() == MotionEvent.ACTION_CANCEL) {
                    v.setAlpha(1.0f);
                    v.setScaleX(1.0f);
                    v.setScaleY(1.0f);
                }
                return false;
            }
        });
        // 点击小猫咪图标直接返回并进入灵犀音乐应用
        ivLogo.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent appIntent = new Intent(MainActivity.this, MainActivity.class);
                appIntent.setAction(Intent.ACTION_MAIN);
                appIntent.addCategory(Intent.CATEGORY_LAUNCHER);
                appIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
                startActivity(appIntent);
                setFloatingCardExpanded(false);
            }
        });
        floatingHeaderLayout.addView(ivLogo);

        View spacer = new View(this);
        LinearLayout.LayoutParams spParams = new LinearLayout.LayoutParams(0, 1, 1f);
        floatingHeaderLayout.addView(spacer, spParams);

        ImageView ivClose = new ImageView(this);
        ivClose.setImageResource(R.drawable.ic_floating_close);
        int closeSize = dp2px(22);
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(closeSize, closeSize);
        ivClose.setLayoutParams(closeLp);
        ivClose.setPadding(dp2px(2), dp2px(2), dp2px(2), dp2px(2));
        ivClose.setBackground(null);
        ivClose.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (event.getAction() == MotionEvent.ACTION_DOWN) {
                    v.setAlpha(0.55f);
                } else if (event.getAction() == MotionEvent.ACTION_UP || event.getAction() == MotionEvent.ACTION_CANCEL) {
                    v.setAlpha(1.0f);
                }
                return false;
            }
        });
        ivClose.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                hideDesktopLyrics();
            }
        });
        floatingHeaderLayout.addView(ivClose);
        floatingRootLayout.addView(floatingHeaderLayout);

        // 2. 核心歌词区 (始终居中，单行防换行，字号放大至 18.5sp，只显示单行，杜绝第二行在白底屏幕看不清)
        LinearLayout lyricsBody = new LinearLayout(this);
        lyricsBody.setOrientation(LinearLayout.VERTICAL);
        lyricsBody.setGravity(Gravity.CENTER_HORIZONTAL);
        lyricsBody.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        lyricsBody.setPadding(dp2px(6), dp2px(4), dp2px(6), dp2px(4));

        floatingTvCurrent = new TextView(this);
        floatingTvCurrent.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18.5f); // 放大字号，清晰醒目！
        try {
            floatingTvCurrent.setTextColor(Color.parseColor(currentFloatingThemeColor));
        } catch (Exception e) {
            floatingTvCurrent.setTextColor(Color.parseColor("#234BB8"));
        }
        floatingTvCurrent.setTypeface(Typeface.DEFAULT_BOLD);
        floatingTvCurrent.setGravity(Gravity.CENTER);
        floatingTvCurrent.setSingleLine(false);
        floatingTvCurrent.setMaxLines(2);
        floatingTvCurrent.setEllipsize(null);
        // 纯净现代风，彻底移除黑色阴影
        floatingTvCurrent.setShadowLayer(0, 0, 0, 0);
        floatingTvCurrent.setText(currentFloatingLyricText);
        floatingTvCurrent.setClickable(false);
        floatingTvCurrent.setFocusable(false);
        lyricsBody.setClickable(false);
        lyricsBody.setFocusable(false);
        floatingTvCurrent.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        lyricsBody.addView(floatingTvCurrent);

        // 彻底移除 floatingTvSub 第二行，保证视觉极简纯净
        floatingRootLayout.addView(lyricsBody);

        // 3. 底部播控栏 (操作态才显示，全部使用精美 SVG 矢量图标)
        floatingControlsLayout = new LinearLayout(this);
        floatingControlsLayout.setOrientation(LinearLayout.HORIZONTAL);
        floatingControlsLayout.setGravity(Gravity.CENTER_VERTICAL);
        floatingControlsLayout.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        floatingControlsLayout.setPadding(dp2px(4), dp2px(10), dp2px(4), 0);

        floatingIvFav = createSvgButton(isFloatingCurrentFav ? R.drawable.ic_floating_fav_active : R.drawable.ic_floating_fav, 34, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dispatchWebAction("toggleSongFavFromNotification()");
                resetAutoCollapseTimer();
            }
        });

        ImageView ivPrev = createSvgButton(R.drawable.ic_floating_prev, 34, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dispatchWebAction("playPrev()");
                resetAutoCollapseTimer();
            }
        });

        floatingIvPlay = createSvgButton(isFloatingCurrentPlaying ? R.drawable.ic_floating_pause : R.drawable.ic_floating_play, 42, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null && service.isPrepared()) {
                    boolean nextPlaying = !service.isNativePlaying();
                    isFloatingCurrentPlaying = nextPlaying;
                    updateFloatingPlayState();
                    if (nextPlaying) {
                        service.resumePlayback();
                    } else {
                        service.pausePlayback();
                    }
                } else {
                    isFloatingCurrentPlaying = !isFloatingCurrentPlaying;
                    updateFloatingPlayState();
                    dispatchWebAction("togglePlayState()");
                }
                resetAutoCollapseTimer();
            }
        });

        ImageView ivNext = createSvgButton(R.drawable.ic_floating_next, 34, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dispatchWebAction("playNext()");
                resetAutoCollapseTimer();
            }
        });

        floatingIvLock = createSvgButton(R.drawable.ic_floating_lock, 34, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                isFloatingLocked = true;
                try {
                    getSharedPreferences("lingxi_prefs", Context.MODE_PRIVATE)
                            .edit().putBoolean("floating_locked", true).apply();
                } catch (Exception ignored) {}
                setFloatingCardExpanded(false);
                Toast.makeText(MainActivity.this, "已锁定歌词，双击歌词可解锁", Toast.LENGTH_SHORT).show();
            }
        });

        floatingControlsLayout.removeAllViews();
        floatingControlsLayout.addView(floatingIvFav);
        floatingControlsLayout.addView(createFlexSpacer());
        floatingControlsLayout.addView(ivPrev);
        floatingControlsLayout.addView(createFlexSpacer());
        floatingControlsLayout.addView(floatingIvPlay);
        floatingControlsLayout.addView(createFlexSpacer());
        floatingControlsLayout.addView(ivNext);
        floatingControlsLayout.addView(createFlexSpacer());
        floatingControlsLayout.addView(floatingIvLock);

        floatingRootLayout.addView(floatingControlsLayout);

        int layoutType;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            layoutType = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
        } else {
            layoutType = WindowManager.LayoutParams.TYPE_PHONE;
        }

        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        int cardWidth = Math.min(screenWidth - dp2px(36), dp2px(330));

        floatingParams = new WindowManager.LayoutParams(
                cardWidth,
                WindowManager.LayoutParams.WRAP_CONTENT,
                layoutType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
        );
        floatingParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        floatingParams.x = 0; // 屏幕正中央，严禁左右偏移
        floatingParams.y = dp2px(130);

        final int touchSlop = ViewConfiguration.get(this).getScaledTouchSlop();

        floatingRootLayout.setOnTouchListener(new View.OnTouchListener() {
            private int initialY;
            private float initialTouchY;
            private boolean isDragging = false;
            private long downTime = 0;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        initialY = floatingParams.y;
                        initialTouchY = event.getRawY();
                        isDragging = false;
                        downTime = System.currentTimeMillis();
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dy = event.getRawY() - initialTouchY;
                        if (!isDragging && Math.abs(dy) > touchSlop) {
                            isDragging = true;
                        }
                        if (isDragging) {
                            if (!isFloatingLocked) {
                                floatingParams.x = 0; // 严格禁止左右移动
                                int minY = dp2px(4);
                                DisplayMetrics dm = getResources().getDisplayMetrics();
                                int maxY = (dm != null && dm.heightPixels > 0) ? (dm.heightPixels - dp2px(120)) : dp2px(600);
                                int targetY = initialY + (int) dy;
                                floatingParams.y = Math.max(minY, Math.min(targetY, maxY));

                                if (windowManager != null && sFloatingLyricView != null) {
                                    try {
                                        windowManager.updateViewLayout(sFloatingLyricView, floatingParams);
                                    } catch (Exception ignored) {}
                                }
                            }
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        floatingParams.x = 0;
                        if (!isDragging) {
                            float totalDy = Math.abs(event.getRawY() - initialTouchY);
                            long duration = System.currentTimeMillis() - downTime;
                            if (totalDy <= touchSlop && duration < 600) {
                                long now = System.currentTimeMillis();
                                if (isFloatingLocked) {
                                    if (now - lastLyricClickTime < 380) {
                                        isFloatingLocked = false;
                                        try {
                                            getSharedPreferences("lingxi_prefs", Context.MODE_PRIVATE)
                                                    .edit().putBoolean("floating_locked", false).apply();
                                        } catch (Exception ignored) {}
                                        lastLyricClickTime = 0;
                                        Toast.makeText(MainActivity.this, "已解除锁定，可轻点展开卡片或拖动", Toast.LENGTH_SHORT).show();
                                    } else {
                                        lastLyricClickTime = now;
                                    }
                                } else {
                                    toggleFloatingCardExpanded();
                                }
                            }
                        }
                        isDragging = false;
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        floatingParams.x = 0;
                        isDragging = false;
                        return true;
                }
                return false;
            }
        });

        // 初始设为平时纯净无框态（顶部栏 INVISIBLE，底栏 GONE，文字位置完全居中固定）
        setFloatingCardExpanded(false);

        try {
            windowManager.addView(floatingRootLayout, floatingParams);
            sFloatingLyricView = floatingRootLayout;
            if (floatingHandler != null) {
                floatingHandler.removeCallbacks(nativeLyricTicker);
                floatingHandler.post(nativeLyricTicker);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public void hideDesktopLyrics() {
        removeFloatingLyricViewInternal();
        isFloatingLyricsActive = false;
        isControlCardExpanded = false;
        // 刷新通知栏图标以移除勾标 √
        updateMediaCardFull(lastMediaTitle, lastMediaArtist, lastMediaCoverUrl, lastMediaIsPlaying, isFloatingCurrentFav, lastMediaPosMs, lastMediaDurMs);
        Toast.makeText(this, "桌面悬浮歌词已关闭", Toast.LENGTH_SHORT).show();
        if (webView != null) {
            webView.evaluateJavascript("if (window.onDesktopLyricsStateChanged) window.onDesktopLyricsStateChanged(false)", null);
        }
    }

    public void updateDesktopLyric(final String current, final String next, final String themeColor, final boolean isFav, final boolean isPlaying) {
        lastWebLyricPushAt = System.currentTimeMillis();
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (current != null) currentFloatingLyricText = current;
                if (next != null) currentFloatingSubLyricText = next;
                if (themeColor != null && !themeColor.isEmpty()) currentFloatingThemeColor = themeColor;
                isFloatingCurrentFav = isFav;
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null && service.isPrepared()) {
                    isFloatingCurrentPlaying = service.isNativePlaying();
                } else {
                    isFloatingCurrentPlaying = isPlaying;
                }

                if (floatingTvCurrent != null) {
                    applyFloatingLyricText(currentFloatingLyricText);
                    try {
                        floatingTvCurrent.setTextColor(Color.parseColor(currentFloatingThemeColor));
                    } catch (Exception ignored) {}
                }
                updateFloatingFavState();
                updateFloatingPlayState();
            }
        });
    }

    public void updateDesktopLyric(final String current, final String next) {
        updateDesktopLyric(current, next, null, isFloatingCurrentFav, isFloatingCurrentPlaying);
    }

    public void scanLocalMusic() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission("android.permission.READ_MEDIA_AUDIO") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.READ_MEDIA_AUDIO"}, 102);
                return;
            }
        } else {
            if (checkSelfPermission("android.permission.READ_EXTERNAL_STORAGE") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.READ_EXTERNAL_STORAGE"}, 102);
                return;
            }
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                final JSONArray songs = new JSONArray();
                try {
                    ContentResolver cr = getContentResolver();
                    Uri uri = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
                    String[] projection = {
                            MediaStore.Audio.Media._ID,
                            MediaStore.Audio.Media.TITLE,
                            MediaStore.Audio.Media.ARTIST,
                            MediaStore.Audio.Media.ALBUM,
                            MediaStore.Audio.Media.DURATION,
                            MediaStore.Audio.Media.DATA
                    };
                    String selection = MediaStore.Audio.Media.IS_MUSIC + "!=0 AND " +
                            MediaStore.Audio.Media.DURATION + ">=15000";
                    Cursor cursor = cr.query(uri, projection, selection, null, MediaStore.Audio.Media.DEFAULT_SORT_ORDER);
                    if (cursor != null) {
                        int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                        int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                        int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                        int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                        int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                        int dataCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATA);

                        while (cursor.moveToNext()) {
                            long id = cursor.getLong(idCol);
                            String title = cursor.getString(titleCol);
                            String artist = cursor.getString(artistCol);
                            String album = cursor.getString(albumCol);
                            long durationMs = cursor.getLong(durationCol);
                            String path = cursor.getString(dataCol);

                            if (artist == null || artist.equals("<unknown>")) artist = "未知歌手";
                            if (album == null || album.equals("<unknown>")) album = "本地音乐";

                            JSONObject item = new JSONObject();
                            item.put("id", "local_" + id);
                            item.put("title", title);
                            item.put("artist", artist);
                            item.put("album", album);
                            item.put("duration", Math.max(1, (int)(durationMs / 1000)));
                            item.put("fileUrl", "file://" + path);
                            item.put("isLocal", true);
                            songs.put(item);
                        }
                        cursor.close();
                    }
                } catch (Exception e) {
                    e.printStackTrace();
                }

                final String resultJson = songs.toString();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        webView.evaluateJavascript("window.onLocalMusicScanned(" + resultJson + ")", null);
                        Toast.makeText(MainActivity.this, "已扫描到 " + songs.length() + " 首本地歌曲", Toast.LENGTH_SHORT).show();
                    }
                });
            }
        }).start();
    }

    public class WebAppInterface {
        @JavascriptInterface
        public void updateMediaCard(final String title, final String artist, final boolean isPlaying) {
            showPlaybackNotification(title, artist, null, isPlaying);
        }

        @JavascriptInterface
        public void updateMediaCardWithCover(final String title, final String artist, final String coverUrl, final boolean isPlaying) {
            showPlaybackNotification(title, artist, coverUrl, isPlaying);
        }

        @JavascriptInterface
        public void updateMediaCardFull(final String title, final String artist, final String coverUrl, final boolean isPlaying, final boolean isFav, final double currentSec, final double durationSec) {
            long posMs = (long) (currentSec * 1000);
            long durMs = (long) (durationSec * 1000);
            if (durMs <= 0) durMs = 180000;
            MainActivity.this.updateMediaCardFull(title, artist, coverUrl, isPlaying, isFav, posMs, durMs);
        }

        @JavascriptInterface
        public void downloadFile(final String url, final String filename) {
            MainActivity.this.downloadFile(url, filename);
        }

        @JavascriptInterface
        public void setAsRingtone(final String url, final String title, final String artist, final int type) {
            MainActivity.this.setAsRingtone(url, title, artist, type);
        }

        @JavascriptInterface
        public void minimizeApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    moveTaskToBack(true);
                }
            });
        }

        @JavascriptInterface
        public boolean isPipSupported() {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        }

        @JavascriptInterface
        public void enterPipMode() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        try {
                            android.app.PictureInPictureParams.Builder pipBuilder = new android.app.PictureInPictureParams.Builder();
                            pipBuilder.setAspectRatio(new Rational(16, 9));
                            enterPictureInPictureMode(pipBuilder.build());
                        } catch (Exception e) {
                            try {
                                enterPictureInPictureMode();
                            } catch (Exception ignored) {}
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void toggleDesktopLyrics() {
            MainActivity.this.toggleDesktopLyrics();
        }

        @JavascriptInterface
        public void updateDesktopLyric(final String current, final String next) {
            MainActivity.this.updateDesktopLyric(current, next);
        }

        @JavascriptInterface
        public void updateDesktopLyric(final String current, final String next, final String themeColor, final boolean isFav, final boolean isPlaying) {
            MainActivity.this.updateDesktopLyric(current, next, themeColor, isFav, isPlaying);
        }

        @JavascriptInterface
        public void updateDesktopLyricFull(final String current, final String next, final String themeColor, final boolean isFav, final boolean isPlaying) {
            MainActivity.this.updateDesktopLyric(current, next, themeColor, isFav, isPlaying);
        }

        @JavascriptInterface
        public void setNativeLyrics(final String lyricsJson) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    nativeLyricsList.clear();
                    if (lyricsJson == null || lyricsJson.isEmpty()) return;
                    try {
                        JSONArray arr = new JSONArray(lyricsJson);
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject obj = arr.getJSONObject(i);
                            double time = obj.optDouble("time", 0.0);
                            String text = obj.optString("text", "");
                            nativeLyricsList.add(new NativeLyricLine(time, text));
                        }
                    } catch (Exception e) {
                        e.printStackTrace();
                    }
                }
            });
        }

        @JavascriptInterface
        public void setDesktopThemeColor(final String themeColor) {
            MainActivity.this.setDesktopThemeColor(themeColor);
        }

        @JavascriptInterface
        public void setSystemBarsDarkBackground(final boolean darkBg) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Window window = getWindow();
                        if (window == null) return;
                        View decor = window.getDecorView();
                        if (decor == null) return;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            android.view.WindowInsetsController controller = decor.getWindowInsetsController();
                            if (controller != null) {
                                int mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                         | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                                controller.setSystemBarsAppearance(darkBg ? 0 : mask, mask);
                            }
                        }
                        int flags = decor.getSystemUiVisibility();
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            if (darkBg) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                            else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            if (darkBg) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                            else flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        }
                        decor.setSystemUiVisibility(flags);
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean keep) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Window window = getWindow();
                        if (window == null) return;
                        if (keep) {
                            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        } else {
                            window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        }
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public boolean isDesktopLyricsActive() {
            return isFloatingLyricsActive;
        }

        private String refererForHost(String urlStr) {
            try {
                String host = new java.net.URL(urlStr).getHost().toLowerCase();
                if (host.contains("qq.com") || host.contains("qqmusic")) return "https://y.qq.com/";
                if (host.contains("kugou")) return "https://www.kugou.com/";
                if (host.contains("kuwo")) return "https://www.kuwo.cn/";
            } catch (Exception ignored) {}
            return "https://music.163.com/";
        }

        private java.net.HttpURLConnection openHttpWithRedirects(String urlStr, int timeoutMs) throws Exception {
            java.net.URL url = new java.net.URL(urlStr);
            java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
            int t = timeoutMs > 0 ? timeoutMs : 6000;
            conn.setConnectTimeout(t);
            conn.setReadTimeout(t + 2000);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
            conn.setRequestProperty("Referer", refererForHost(urlStr));
            if (isNeteaseMusicHost(url) && cachedNeteaseCookie != null && cachedNeteaseCookie.length() > 0) {
                conn.setRequestProperty("Cookie", cachedNeteaseCookie);
            }
            conn.setInstanceFollowRedirects(true);

            int code = conn.getResponseCode();
            int redirects = 0;
            while ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && redirects < 5) {
                String loc = conn.getHeaderField("Location");
                if (loc == null || loc.isEmpty()) break;
                conn.disconnect();
                url = new java.net.URL(loc);
                conn = (java.net.HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(t);
                conn.setReadTimeout(t + 2000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
                conn.setRequestProperty("Referer", refererForHost(loc));
                if (isNeteaseMusicHost(url) && cachedNeteaseCookie != null && cachedNeteaseCookie.length() > 0) {
                    conn.setRequestProperty("Cookie", cachedNeteaseCookie);
                }
                code = conn.getResponseCode();
                redirects++;
            }
            return conn;
        }

        @JavascriptInterface
        public String fetchHttpSync(final String urlStr, final int timeoutMs) {
            try {
                java.net.HttpURLConnection conn = openHttpWithRedirects(urlStr, timeoutMs);
                int code = conn.getResponseCode();

                java.io.InputStream in = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
                if (in == null) return "{\"ok\":false,\"status\":" + code + ",\"error\":\"no_stream\"}";

                java.io.BufferedReader reader = new java.io.BufferedReader(new java.io.InputStreamReader(in, "UTF-8"));
                java.lang.StringBuilder sb = new java.lang.StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line).append("\n");
                }
                reader.close();
                String finalUrlStr = conn.getURL().toString();
                conn.disconnect();

                org.json.JSONObject result = new org.json.JSONObject();
                result.put("ok", code >= 200 && code < 400);
                result.put("status", code);
                result.put("data", sb.toString());
                result.put("finalUrl", finalUrlStr);
                return result.toString();
            } catch (Exception e) {
                return "{\"ok\":false,\"status\":-1,\"error\":\"" + (e.getMessage() != null ? e.getMessage().replace("\"", "'") : "network_error") + "\"}";
            }
        }

        @JavascriptInterface
        public void fetchCoverDataAsync(final String urlStr, final String callbackId) {
            HTTP_EXECUTOR.execute(new Runnable() {
                @Override
                public void run() {
                    String dataUri = "";
                    java.net.HttpURLConnection conn = null;
                    Bitmap decoded = null;
                    Bitmap scaled = null;
                    try {
                        conn = openHttpWithRedirects(urlStr, 5000);
                        int code = conn.getResponseCode();
                        if (code >= 200 && code < 400) {
                            java.io.InputStream in = conn.getInputStream();
                            if (in != null) {
                                decoded = BitmapFactory.decodeStream(in);
                                in.close();
                            }
                            if (decoded != null) {
                                scaled = Bitmap.createScaledBitmap(decoded, 32, 32, true);
                                java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                                scaled.compress(Bitmap.CompressFormat.JPEG, 82, baos);
                                String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                                dataUri = "data:image/jpeg;base64," + b64;
                            }
                        }
                    } catch (Exception ignored) {
                    } finally {
                        if (scaled != null && scaled != decoded) scaled.recycle();
                        if (decoded != null) decoded.recycle();
                        if (conn != null) conn.disconnect();
                    }
                    final String safeDataUri = dataUri;
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (webView != null) {
                                try {
                                    String escapedId = callbackId != null ? callbackId.replace("'", "\\'") : "";
                                    String js = "if (window.__onFetchCoverDataCallback) { window.__onFetchCoverDataCallback('"
                                        + escapedId + "', '" + safeDataUri + "'); }";
                                    webView.evaluateJavascript(js, null);
                                } catch (Exception ignored) {}
                            }
                        }
                    });
                }
            });
        }

        @JavascriptInterface
        public void fetchHttpAsync(final String urlStr, final int timeoutMs, final String callbackId) {
            HTTP_EXECUTOR.execute(new Runnable() {
                @Override
                public void run() {
                    final String result = fetchHttpSync(urlStr, timeoutMs);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (webView != null) {
                                try {
                                    String escapedCallbackId = callbackId != null ? callbackId.replace("'", "\\'") : "";
                                    String js = "if (window.__onFetchHttpCallback) { window.__onFetchHttpCallback('" 
                                        + escapedCallbackId + "', " + result + "); }";
                                    webView.evaluateJavascript(js, null);
                                } catch (Exception ignored) {}
                            }
                        }
                    });
                }
            });
        }

        @JavascriptInterface
        public String getNeteaseCookie() {
            return cachedNeteaseCookie != null ? cachedNeteaseCookie : "";
        }

        @JavascriptInterface
        public void openNeteaseLogin() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startNeteaseLoginActivity();
                }
            });
        }

        @JavascriptInterface
        public void clearNeteaseCookie() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    clearNeteaseCookieNow();
                }
            });
        }

        /**
         * 小芸音乐写操作通道：weapi 加密 POST + 登录 Cookie。
         * 前端拿到的是 {ok, status, data(原始响应字符串)} 信封，与 fetchHttpAsync 保持一致。
         */
        @JavascriptInterface
        public void neteaseWeapiAsync(final String path, final String dataJson, final int timeoutMs, final String callbackId) {
            HTTP_EXECUTOR.execute(new Runnable() {
                @Override
                public void run() {
                    String cookie = cachedNeteaseCookie != null ? cachedNeteaseCookie : "";
                    if (cookie.indexOf("MUSIC_U=") < 0) {
                        deliverNeteaseWeapi(callbackId, false, 401, "not_logged_in", "");
                        return;
                    }
                    try {
                        String body = NeteaseWebApi.request(path, dataJson, cookie, timeoutMs);
                        deliverNeteaseWeapi(callbackId, true, 200, "", body);
                    } catch (Exception e) {
                        deliverNeteaseWeapi(callbackId, false, -1,
                            e.getMessage() != null ? e.getMessage() : "network_error", "");
                    }
                }
            });
        }

        /**
         * 小芸音乐头像上传：multipart/form-data 送 imgFile，前端把压缩后的图片转成 base64 传进来。
         * 回调信封与 neteaseWeapiAsync 完全一致。
         */
        @JavascriptInterface
        public void neteaseAvatarUploadAsync(final String dataJson, final String imageBase64,
                                             final String mime, final int timeoutMs, final String callbackId) {
            HTTP_EXECUTOR.execute(new Runnable() {
                @Override
                public void run() {
                    String cookie = cachedNeteaseCookie != null ? cachedNeteaseCookie : "";
                    if (cookie.indexOf("MUSIC_U=") < 0) {
                        deliverNeteaseWeapi(callbackId, false, 401, "not_logged_in", "");
                        return;
                    }
                    byte[] image;
                    try {
                        image = android.util.Base64.decode(
                            imageBase64 != null ? imageBase64 : "", android.util.Base64.DEFAULT);
                    } catch (Exception e) {
                        deliverNeteaseWeapi(callbackId, false, -1, "bad_image", "");
                        return;
                    }
                    if (image == null || image.length == 0) {
                        deliverNeteaseWeapi(callbackId, false, -1, "empty_image", "");
                        return;
                    }
                    try {
                        String body = NeteaseWebApi.uploadAvatar(cookie, image, mime, timeoutMs);
                        deliverNeteaseWeapi(callbackId, true, 200, "", body);
                    } catch (Exception e) {
                        deliverNeteaseWeapi(callbackId, false, -1,
                            e.getMessage() != null ? e.getMessage() : "network_error", "");
                    }
                }
            });
        }

        private void deliverNeteaseWeapi(final String callbackId, final boolean ok,
                                         final int status, final String error, final String data) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null) return;
                    try {
                        org.json.JSONObject payload = new org.json.JSONObject();
                        payload.put("ok", ok);
                        payload.put("status", status);
                        if (error != null && !error.isEmpty()) payload.put("error", error);
                        if (data != null && !data.isEmpty()) payload.put("data", data);
                        String js = "if (window.__onNeteaseWeapiCallback) { window.__onNeteaseWeapiCallback("
                            + org.json.JSONObject.quote(callbackId != null ? callbackId : "") + ", "
                            + payload.toString() + "); }";
                        webView.evaluateJavascript(js, null);
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return "2.6.21";
            } catch (Exception e) {
                return "2.6.21";
            }
        }

        @JavascriptInterface
        public int getAppVersionCode() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) pInfo.getLongVersionCode();
                } else {
                    return pInfo.versionCode;
                }
            } catch (Exception e) {
                return 114;
            }
        }

        @JavascriptInterface
        public void startAppUpdate(String downloadUrl) {
            MainActivity.this.startAppUpdate(downloadUrl);
        }

        @JavascriptInterface
        public boolean checkInstallPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return getPackageManager().canRequestPackageInstalls();
            }
            return true;
        }

        @JavascriptInterface
        public int getStatusBarHeightDp() {
            return MainActivity.this.getStatusBarHeightDp();
        }

        @JavascriptInterface
        public int getNavigationBarHeightDp() {
            return MainActivity.this.getNavigationBarHeightDp();
        }

        @JavascriptInterface
        public void scanLocalMusic() {
            MainActivity.this.scanLocalMusic();
        }

        @JavascriptInterface
        public boolean isNativeAudioSupported() {
            return true;
        }

        @JavascriptInterface
        public void playNativeAudio(final String url, final double seekSec) {
            final long seekMs = (long) (seekSec * 1000);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.playUrl(url, seekMs);
                    } else {
                        Intent intent = new Intent(MainActivity.this, MediaPlaybackService.class);
                        intent.setAction(MediaPlaybackService.ACTION_PLAY_URL);
                        intent.putExtra("url", url);
                        intent.putExtra("seekMs", seekMs);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent);
                        } else {
                            startService(intent);
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void pauseNativeAudio() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.pausePlayback();
                    } else {
                        Intent intent = new Intent(MainActivity.this, MediaPlaybackService.class);
                        intent.setAction(MediaPlaybackService.ACTION_PAUSE);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent);
                        } else {
                            startService(intent);
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void resumeNativeAudio() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.resumePlayback();
                    } else {
                        Intent intent = new Intent(MainActivity.this, MediaPlaybackService.class);
                        intent.setAction(MediaPlaybackService.ACTION_RESUME);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent);
                        } else {
                            startService(intent);
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void seekNativeAudio(final double seekSec) {
            final long seekMs = (long) (seekSec * 1000);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.seekTo(seekMs);
                    } else {
                        Intent intent = new Intent(MainActivity.this, MediaPlaybackService.class);
                        intent.setAction(MediaPlaybackService.ACTION_SEEK);
                        intent.putExtra("seekMs", seekMs);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent);
                        } else {
                            startService(intent);
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public double getNativePosition() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.getCurrentPositionMs() / 1000.0;
            }
            return 0.0;
        }

        @JavascriptInterface
        public double getNativeDuration() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.getDurationMs() / 1000.0;
            }
            return 0.0;
        }

        @JavascriptInterface
        public boolean isNativePlaying() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.isNativePlaying();
            }
            return false;
        }

        @JavascriptInterface
        public boolean isNativePrepared() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.isPrepared();
            }
            return false;
        }

        @JavascriptInterface
        public void setNativeSleepTimer(final double minutes) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.setSleepTimer(minutes);
                    } else {
                        Intent intent = new Intent(MainActivity.this, MediaPlaybackService.class);
                        intent.setAction(MediaPlaybackService.ACTION_SLEEP_TIMER);
                        intent.putExtra("minutes", minutes);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent);
                        } else {
                            startService(intent);
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public void setAudioFocusEnabled(final boolean enabled) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.setAudioFocusEnabled(enabled);
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean isAudioFocusEnabled() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.isAudioFocusEnabled();
            }
            return true;
        }

        @JavascriptInterface
        public void setVideoAutoPauseEnabled(final boolean enabled) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MediaPlaybackService service = MediaPlaybackService.getInstance();
                    if (service != null) {
                        service.setVideoAutoPauseEnabled(enabled);
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean isVideoAutoPauseEnabled() {
            MediaPlaybackService service = MediaPlaybackService.getInstance();
            if (service != null) {
                return service.isVideoAutoPauseEnabled();
            }
            return true;
        }

        @JavascriptInterface
        public void backupLibraryToFile(final String json) {
            if (json == null || json.isEmpty()) return;
            // Android 10 及以上直接写公共目录会被分区存储拦截并静默失败，必须改走 MediaStore 下载目录
            new Thread(new Runnable() {
                @Override
                public void run() {
                    boolean ok = false;
                    try {
                        ok = writeBytesToPublicDownloads("lingxi_backup.json", "application/json",
                                json.getBytes("UTF-8"));
                    } catch (Exception e) {
                        ok = false;
                    }
                    if (!ok) {
                        // 旧系统兑底：直接写公共 Music 目录
                        try {
                            File musicDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC);
                            if (!musicDir.exists()) musicDir.mkdirs();
                            File backupFile = new File(musicDir, "lingxi_backup.json");
                            FileOutputStream fos = new FileOutputStream(backupFile);
                            fos.write(json.getBytes("UTF-8"));
                            fos.flush();
                            fos.close();
                        } catch (Exception ignored) {}
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void performCleanInstallMigration(final String backupJson) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (pendingMigrationApk == null || !pendingMigrationApk.exists()) {
                        notifyUpdateFailed("迁移安装包已失效，请重新检查更新");
                        return;
                    }
                    MainActivity.this.runCleanInstallMigration(backupJson);
                }
            });
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null || url.isEmpty()) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "未能打开浏览器，请手动访问下载地址", Toast.LENGTH_LONG).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void exportBackupWithPicker(final String json, final String suggestedName) {
            if (json == null || json.isEmpty()) {
                notifyBackupExportResult(false, "");
                return;
            }
            pendingBackupJson = json;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("application/json");
                        intent.putExtra(Intent.EXTRA_TITLE,
                                (suggestedName == null || suggestedName.isEmpty()) ? "lingxi-music-backup.json" : suggestedName);
                        startActivityForResult(intent, REQ_BACKUP_EXPORT);
                    } catch (Exception e) {
                        pendingBackupJson = null;
                        notifyBackupExportResult(false, "");
                    }
                }
            });
        }

        @JavascriptInterface
        public String restoreLibraryFromFile() {
            // 优先取公共下载目录里的迁移备份：Android 10+ 走 MediaStore 查询（重装同包名后仍能读回自己贡献的文件）
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Uri found = findPublicDownloadsUri("lingxi_backup.json");
                    if (found != null) {
                        java.io.InputStream is = getContentResolver().openInputStream(found);
                        if (is != null) {
                            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                            byte[] buffer = new byte[8192];
                            int n;
                            while ((n = is.read(buffer)) != -1) bos.write(buffer, 0, n);
                            is.close();
                            String data = new String(bos.toByteArray(), "UTF-8");
                            if (data.length() > 10) return data;
                        }
                    }
                }
            } catch (Exception ignored) {}
            try {
                File musicDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC);
                File backupFile = new File(musicDir, "lingxi_backup.json");
                if (!backupFile.exists() || backupFile.length() < 10) {
                    File dlDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File migrated = new File(dlDir, "lingxi_backup.json");
                    backupFile = (migrated.exists() && migrated.length() > 10) ? migrated : new File(dlDir, "guoguo_playlist.json");
                }
                if (backupFile.exists() && backupFile.length() > 10) {
                    FileInputStream fis = new FileInputStream(backupFile);
                    byte[] buffer = new byte[(int) backupFile.length()];
                    fis.read(buffer);
                    fis.close();
                    return new String(buffer, "UTF-8");
                }
            } catch (Exception ignored) {}
            return "";
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_NETEASE_LOGIN) {
            refreshNeteaseCookieCache();
            final boolean neteaseSuccess = resultCode == RESULT_OK
                    && cachedNeteaseCookie != null
                    && cachedNeteaseCookie.contains("MUSIC_U=");
            if (webView != null) {
                webView.post(new Runnable() {
                    @Override
                    public void run() {
                        if (webView != null) {
                            webView.evaluateJavascript(
                                "if (window.__onNeteaseLoginState) window.__onNeteaseLoginState(" + (neteaseSuccess ? "true" : "false") + ");",
                                null
                            );
                        }
                    }
                });
            }
            return;
        }
        if (requestCode == REQ_BACKUP_EXPORT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                writeBackupToUri(data.getData());
            } else {
                pendingBackupJson = null;
                notifyBackupExportResult(false, "");
            }
            return;
        }
        if (requestCode == FILE_CHOOSER_RESULT_CODE) {
            if (uploadMessage == null) return;
            final ValueCallback<Uri[]> callback = uploadMessage;
            uploadMessage = null;
            final Uri[] results;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            } else {
                Uri result = (data == null || resultCode != RESULT_OK) ? null : data.getData();
                results = result != null ? new Uri[]{result} : null;
            }
            if (pendingAudioPick && results != null && results.length > 0 && webView != null) {
                pendingAudioPick = false;
                // 固化每个选中音频的读权限，保证重启应用后仍可播放
                for (Uri uri : results) {
                    if (uri != null) {
                        try {
                            getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        } catch (Exception ignored) {}
                    }
                }
                // 先把真实 content 地址注入前端，注入完成后再把文件对象交还 WebView，保证 change 事件触发时地址已就绪
                StringBuilder js = new StringBuilder("window.__lastPickedAudioUris = [");
                for (Uri uri : results) {
                    if (uri != null) {
                        js.append("'").append(uri.toString().replace("\\", "\\\\").replace("'", "\\'")).append("',");
                    }
                }
                js.append("];");
                webView.evaluateJavascript(js.toString(), new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        callback.onReceiveValue(results);
                    }
                });
            } else {
                pendingAudioPick = false;
                callback.onReceiveValue(results);
            }
        } else if (requestCode == REQUEST_CODE_INSTALL_PERMISSION) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (getPackageManager().canRequestPackageInstalls() && pendingInstallApk != null && pendingInstallApk.exists()) {
                    installApk(pendingInstallApk);
                }
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 102 && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            scanLocalMusic();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (webView != null) {
            webView.evaluateJavascript("if (window.onPipModeChanged) window.onPipModeChanged(" + isInPictureInPictureMode + ")", null);
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (webView != null) {
                webView.evaluateJavascript("handleSystemBack()", null);
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }
}
