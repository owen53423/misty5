package io.github.owen53423.misty5;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Misty 5 as an app: one full-screen window that plays the game from the website,
 * so every update to the website shows up in the app right away.
 * Links to other websites open in the phone's browser.
 */
public class MainActivity extends Activity {
    private WebView web;
    private String home;   // the game page, like https://owen53423.github.io/misty5/play/
    private String site;   // pages under this address stay inside the app

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        home = getString(R.string.game_url);
        site = home.endsWith("play/") ? home.substring(0, home.length() - 5) : home;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0A1A3F);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // saves, settings and the leaderboard key
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        // lets the game know it's running in the app (hides the fullscreen button and so on)
        s.setUserAgentString(s.getUserAgentString() + " Misty5App/1");

        web.addJavascriptInterface(new Bridge(), "MistyApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return openOutside(req.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i("Misty5", m.message());
                return true;
            }
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(home);
        hideBars();
    }

    // true = handled here (opened in the browser), false = load it in the app
    private boolean openOutside(Uri uri) {
        String url = uri.toString();
        if (url.startsWith(site)) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception e) {
            // no app can open it
        }
        return true;
    }

    // first start with no internet: a simple page with a TRY AGAIN button
    private void showOffline() {
        String html = "<!DOCTYPE html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head>"
            + "<body style=\"margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;"
            + "background:#0a1a3f;color:#fff;font-family:sans-serif;text-align:center\">"
            + "<h1 style=\"font-size:40px;margin:0 0 10px;letter-spacing:2px\">MISTY 5</h1>"
            + "<p style=\"opacity:.85;margin:0 24px 24px;font-size:18px\">Can't reach the mountain. Check your internet.</p>"
            + "<button onclick=\"location.href='" + home + "'\" style=\"font-size:22px;padding:14px 34px;border:0;border-radius:14px;"
            + "background:#ffd23f;color:#0b1530;font-weight:bold\">TRY AGAIN</button></body></html>";
        web.loadDataWithBaseURL(home, html, "text/html", "utf-8", null);
    }

    private void hideBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    // back button: the game pauses or closes a screen first; otherwise leave the app
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){try{return window.mistyBack?!!window.mistyBack():false}catch(e){return false}})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String handled) {
                    if ("true".equals(handled)) return;
                    if (web.canGoBack()) web.goBack();
                    else finish();
                }
            });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        hideBars();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // what the game can ask the app to do
    private class Bridge {
        @JavascriptInterface
        public void share(String text) {
            if (text == null || text.isEmpty()) return;
            final String t = text.length() > 1000 ? text.substring(0, 1000) : text;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_TEXT, t);
                    try {
                        startActivity(Intent.createChooser(send, "Share Misty 5"));
                    } catch (Exception e) {
                        // nothing to share with
                    }
                }
            });
        }

        @JavascriptInterface
        public int version() {
            return 1;
        }
    }
}
