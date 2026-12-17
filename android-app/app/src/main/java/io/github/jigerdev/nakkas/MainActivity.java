package io.github.jigerdev.nakkas;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import javax.net.ssl.HttpsURLConnection;

public class MainActivity extends Activity {

    static final String START_URL = "file:///android_asset/www/index.html";
    private static final String ASSET_ROOT = "file:///android_asset/www/";
    private static final String OUTPUT_DIR = "Nakkas-Outputs";
    private static final String APP_VERSION = "1.0.0";
    private static final String RELEASE_API_URL = "https://api.github.com/repos/jigerdev/nakkas-photo/releases/latest";
    private static final String ALLOWED_RELEASE_PREFIX = "https://github.com/jigerdev/nakkas-photo/releases/";
    private static final int REQ_PICK = 41;
    private static final int REQ_STORAGE = 42;
    private static final long MAX_SHARE_BYTES = 150L * 1024 * 1024;

    private WebView webView;
    private boolean pageReady;
    private ValueCallback<Uri[]> fileCallback;
    private final List<Uri> pendingShares = new ArrayList<>();
    private File lastSaved;
    private String lastSavedMime = "application/zip";
    private FileOutputStream chunkOut;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Edge-to-edge: draw behind system bars, pad content by their insets.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0D1119"));
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0D1119"));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);              // only for file:///android_asset/www/ (see shouldInterceptRequest)
        s.setAllowContentAccess(true);           // chooser/share content:// reads; page loads still locked by LockedClient
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportZoom(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false); // offline app, avoid network lookups

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new LockedClient());
        webView.setWebChromeClient(new PickerChrome());
        webView.loadUrl(START_URL);

        if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
        }
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }
        if (uris.isEmpty()) return;
        synchronized (pendingShares) {
            pendingShares.clear();
            pendingShares.addAll(uris);
        }
        if (pageReady) notifyShared();
    }

    private void notifyShared() {
        int n;
        synchronized (pendingShares) { n = pendingShares.size(); }
        if (n > 0) webView.evaluateJavascript("window.hhOnShared&&window.hhOnShared(" + n + ")", null);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        webView.evaluateJavascript("window.hhBack?window.hhBack():false", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_PICK) { super.onActivityResult(requestCode, resultCode, data); return; }
        if (fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                result = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) result[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    protected void onDestroy() {
        closeChunk();
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------------ WebView clients

    /** Only the bundled page may load; every other URL (http, content, other files) is blocked. */
    private final class LockedClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !START_URL.equals(request.getUrl().toString());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (url.startsWith(ASSET_ROOT) && !url.contains("..")) return null;
            if (url.startsWith("blob:") || url.startsWith("data:")) return null;
            return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageReady = true;
            notifyShared();
            checkForUpdatesAsync(false);
        }
    }

    private final class PickerChrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("*/*");
            pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "application/zip", "application/x-zip-compressed", "*/*"});
            pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(Intent.createChooser(pick, getString(R.string.pick_files)), REQ_PICK);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, "Dosya seçici bulunamadı", Toast.LENGTH_LONG).show();
                return false;
            }
            return true;
        }
    }

    // ------------------------------------------------------------------ JS bridge

    private final class Bridge {

        /** One-shot save: base64 payload → Downloads/Nakkas-Outputs + cache copy; optional share sheet. */
        @JavascriptInterface
        public String saveAndShareFile(String base64Data, String fileName, String mimeType, boolean openShare) {
            try {
                File tmp = tempFile();
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(Base64.decode(base64Data, Base64.DEFAULT));
                }
                return commit(tmp, fileName, mimeType, openShare);
            } catch (Exception e) {
                return error(e);
            }
        }

        /** Chunked save for large ZIPs: saveBegin → saveChunk* → saveFinish. */
        @JavascriptInterface
        public void saveBegin() {
            synchronized (MainActivity.this) {
                closeChunk();
                try {
                    chunkOut = new FileOutputStream(tempFile());
                } catch (IOException e) {
                    chunkOut = null;
                }
            }
        }

        @JavascriptInterface
        public boolean saveChunk(String base64Chunk) {
            synchronized (MainActivity.this) {
                if (chunkOut == null) return false;
                try {
                    chunkOut.write(Base64.decode(base64Chunk, Base64.DEFAULT));
                    return true;
                } catch (IOException | IllegalArgumentException e) {
                    closeChunk();
                    return false;
                }
            }
        }

        @JavascriptInterface
        public String saveFinish(String fileName, String mimeType, boolean openShare) {
            synchronized (MainActivity.this) {
                if (chunkOut == null) return error(new IOException("saveBegin çağrılmadı"));
                closeChunk();
            }
            try {
                return commit(tempFile(), fileName, mimeType, openShare);
            } catch (Exception e) {
                return error(e);
            }
        }

        @JavascriptInterface
        public boolean shareLastSaved() {
            if (lastSaved == null || !lastSaved.exists()) return false;
            runOnUiThread(() -> openShareSheet(lastSaved, lastSavedMime));
            return true;
        }

        @JavascriptInterface
        public int getPendingShareCount() {
            synchronized (pendingShares) { return pendingShares.size(); }
        }

        /** {name, mime, base64} of the i-th shared image, or {} if unreadable. */
        @JavascriptInterface
        public String readPendingShare(int index) {
            Uri uri;
            synchronized (pendingShares) {
                if (index < 0 || index >= pendingShares.size()) return "{}";
                uri = pendingShares.get(index);
            }
            try {
                ContentResolver cr = getContentResolver();
                byte[] bytes = readAll(cr.openInputStream(uri));
                JSONObject o = new JSONObject();
                o.put("name", displayName(uri, index));
                o.put("mime", cr.getType(uri) == null ? "image/*" : cr.getType(uri));
                o.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                return o.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void clearPendingShares() {
            synchronized (pendingShares) { pendingShares.clear(); }
        }

        @JavascriptInterface
        public void checkUpdatesManual() {
            checkForUpdatesAsync(true);
        }

        @JavascriptInterface
        public boolean openUpdateDownload(String url) {
            if (url == null || !url.startsWith(ALLOWED_RELEASE_PREFIX)) return false;
            runOnUiThread(() -> {
                try {
                    Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(view);
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "Tarayıcı açılamadı", Toast.LENGTH_SHORT).show();
                }
            });
            return true;
        }
    }

    private static int compareSemver(String a, String b) {
        String[] pa = a.replaceFirst("^[vV]", "").split("-")[0].split("\\.");
        String[] pb = b.replaceFirst("^[vV]", "").split("-")[0].split("\\.");
        for (int i = 0; i < 3; i++) {
            int va = 0, vb = 0;
            try { if (i < pa.length) va = Integer.parseInt(pa[i]); } catch (NumberFormatException ignored) {}
            try { if (i < pb.length) vb = Integer.parseInt(pb[i]); } catch (NumberFormatException ignored) {}
            if (va != vb) return va > vb ? 1 : -1;
        }
        return 0;
    }

    private void checkForUpdatesAsync(final boolean manual) {
        new Thread(() -> {
            HttpsURLConnection conn = null;
            try {
                conn = (HttpsURLConnection) new URL(RELEASE_API_URL).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent", "Nakkas-Android/1.0");
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    if (manual) emitUpdateJs(false, APP_VERSION, "", true);
                    return;
                }
                String body = new String(readAll(conn.getInputStream()), StandardCharsets.UTF_8);
                JSONObject rel = new JSONObject(body);
                String tag = rel.optString("tag_name", "").replaceFirst("^[vV]", "");
                if (tag.isEmpty()) return;
                boolean hasUpdate = compareSemver(tag, APP_VERSION) > 0;
                String dlUrl = rel.optString("html_url", ALLOWED_RELEASE_PREFIX + "latest");
                JSONArray assets = rel.optJSONArray("assets");
                if (assets != null) {
                    for (int i = 0; i < assets.length(); i++) {
                        JSONObject a = assets.optJSONObject(i);
                        if (a != null && a.optString("name", "").endsWith(".apk")) {
                            String candidate = a.optString("browser_download_url", "");
                            if (candidate.startsWith(ALLOWED_RELEASE_PREFIX)) {
                                dlUrl = candidate;
                                break;
                            }
                        }
                    }
                }
                if (hasUpdate || manual) {
                    emitUpdateJs(hasUpdate, tag, dlUrl, false);
                }
            } catch (Exception ignored) {
                if (manual) emitUpdateJs(false, APP_VERSION, "", true);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "nakkas-updater").start();
    }

    private void emitUpdateJs(final boolean hasUpdate, final String latest, final String url, final boolean err) {
        runOnUiThread(() -> {
            if (webView == null || !pageReady) return;
            try {
                JSONObject o = new JSONObject();
                o.put("hasUpdate", hasUpdate);
                o.put("latestVersion", latest);
                o.put("url", url);
                o.put("error", err);
                webView.evaluateJavascript("window.hhOnUpdate&&window.hhOnUpdate(" + o.toString() + ")", null);
            } catch (JSONException ignored) {}
        });
    }

    // ------------------------------------------------------------------ saving

    private File tempFile() {
        return new File(getCacheDir(), "pending-save.bin");
    }

    private void closeChunk() {
        if (chunkOut != null) {
            try { chunkOut.close(); } catch (IOException ignored) { }
            chunkOut = null;
        }
    }

    private String commit(File tmp, String fileName, String mimeType, boolean openShare) throws IOException, JSONException {
        String name = safeName(fileName);
        String mime = mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType;

        // Share-sheet copy (FileProvider: cache/shared/)
        File sharedDir = new File(getCacheDir(), "shared");
        if (!sharedDir.isDirectory() && !sharedDir.mkdirs()) throw new IOException("cache/shared oluşturulamadı");
        File shared = new File(sharedDir, name);
        try (InputStream in = new FileInputStream(tmp); OutputStream out = new FileOutputStream(shared)) {
            copy(in, out);
        }

        String savedPath = Build.VERSION.SDK_INT >= 29 ? saveToMediaStore(shared, name, mime) : saveLegacy(shared, name, mime);
        //noinspection ResultOfMethodCallIgnored
        tmp.delete();
        lastSaved = shared;
        lastSavedMime = mime;
        if (openShare) runOnUiThread(() -> openShareSheet(shared, mime));

        JSONObject o = new JSONObject();
        o.put("ok", true);
        o.put("savedPath", savedPath);
        o.put("bytes", shared.length());
        return o.toString();
    }

    private String saveToMediaStore(File src, String name, String mime) throws IOException {
        ContentResolver cr = getContentResolver();
        String rel = Environment.DIRECTORY_DOWNLOADS + "/" + OUTPUT_DIR;
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (uri == null) throw new IOException("MediaStore kaydı oluşturulamadı");
        try (InputStream in = new FileInputStream(src); OutputStream out = cr.openOutputStream(uri)) {
            if (out == null) throw new IOException("MediaStore akışı açılamadı");
            copy(in, out);
        } catch (IOException e) {
            cr.delete(uri, null, null);
            throw e;
        }
        ContentValues done = new ContentValues();
        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
        cr.update(uri, done, null, null);
        return rel + "/" + queryName(uri, name); // MediaStore may append " (1)"
    }

    @SuppressWarnings("deprecation")
    private String saveLegacy(File src, String name, String mime) throws IOException {
        File dir;
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
            dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), OUTPUT_DIR);
        } else { // permission denied: app-specific Downloads still works without it
            dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), OUTPUT_DIR);
        }
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Klasör oluşturulamadı: " + dir);
        File dest = new File(dir, name);
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name, ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; dest.exists(); i++) dest = new File(dir, stem + " (" + i + ")" + ext);
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dest)) {
            copy(in, out);
        }
        MediaScannerConnection.scanFile(this, new String[]{dest.getAbsolutePath()}, new String[]{mime}, null);
        return dest.getAbsolutePath();
    }

    private void openShareSheet(File file, String mime) {
        Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(mime);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri(file.getName(), uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(Intent.createChooser(send, getString(R.string.share_zip)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Paylaşım uygulaması bulunamadı", Toast.LENGTH_LONG).show();
        }
    }

    // ------------------------------------------------------------------ helpers

    private static String safeName(String raw) {
        String n = raw == null ? "" : raw.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        return n.isEmpty() ? "Nakkas-Paket.zip" : n;
    }

    private String displayName(Uri uri, int index) {
        String name = queryName(uri, null);
        if (name == null) {
            String last = uri.getLastPathSegment();
            name = last != null ? last : "paylasilan-" + (index + 1) + ".jpg";
        }
        return name;
    }

    private String queryName(Uri uri, String fallback) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0);
        } catch (Exception ignored) {
            // provider without DISPLAY_NAME
        }
        return fallback;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        if (in == null) throw new IOException("Akış açılamadı");
        try (InputStream src = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[64 * 1024];
            long total = 0;
            for (int r; (r = src.read(buf)) != -1; ) {
                total += r;
                if (total > MAX_SHARE_BYTES) throw new IOException("Dosya çok büyük");
                out.write(buf, 0, r);
            }
            return out.toByteArray();
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[256 * 1024];
        for (int r; (r = in.read(buf)) != -1; ) out.write(buf, 0, r);
        out.flush();
    }

    private static String error(Exception e) {
        try {
            return new JSONObject().put("ok", false).put("error", String.valueOf(e.getMessage())).toString();
        } catch (JSONException je) {
            return "{\"ok\":false}";
        }
    }
}
