package com.geadrive.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.core.content.FileProvider;

import com.google.firebase.messaging.FirebaseMessaging;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;

/**
 * GEAdrive nativa: la app abre https://gea-drive.github.io dentro de su propia ventana (WebView),
 * sin Google Chrome. Resuelve los permisos de ubicación, micrófono y cámara, compartir,
 * y enlaza con el servicio nativo del piloto (ServicioPiloto) mediante geadrive://piloto.
 */
public class Principal extends Activity {
    private static final String HOST = "gea-drive.github.io";
    private static final int PEDIR_PERMISOS = 51, ELEGIR_ARCHIVO = 52;

    private WebView web;
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigen;
    private PermissionRequest permWeb;
    private ValueCallback<Uri[]> archivoCb;
    private Uri fotoUri;
    private String credencialPendiente;
    private boolean paginaLista = false;
    private File apkListo;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int carbon = getResources().getColor(R.color.carbon);
        getWindow().setStatusBarColor(carbon);
        getWindow().setNavigationBarColor(carbon);
        FrameLayout raiz = new FrameLayout(this);
        raiz.setBackgroundColor(carbon);
        web = new WebView(this);
        web.setBackgroundColor(carbon);
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(raiz);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " GEAdriveApp/" + getString(R.string.version_app));

        web.addJavascriptInterface(new Puente(), "GEAnativo");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                return manejar(r.getUrl());
            }
            @Override public void onPageFinished(WebView v, String url) {
                paginaLista = true;
                v.postDelayed(Principal.this::entregarCredencial, 900);
                // navigator.share no existe en WebView: lo conectamos con el menú de compartir de Android
                v.evaluateJavascript("(function(){if(window.__geaShare)return;window.__geaShare=1;"
                    + "navigator.share=function(d){try{GEAnativo.compartir((d&&d.title)||'',(d&&d.text)||'',(d&&d.url)||'')}catch(e){return Promise.reject(e)}return Promise.resolve()};"
                    + "navigator.canShare=function(){return true}})();", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origen, GeolocationPermissions.Callback cb) {
                if (tiene(Manifest.permission.ACCESS_FINE_LOCATION)) { cb.invoke(origen, true, false); return; }
                geoCb = cb; geoOrigen = origen;
                pedir(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
            }
            @Override public void onPermissionRequest(PermissionRequest req) {
                boolean audio = false;
                for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) audio = true;
                if (!audio) { req.deny(); return; }
                if (tiene(Manifest.permission.RECORD_AUDIO)) { req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); return; }
                permWeb = req;
                pedir(Manifest.permission.RECORD_AUDIO);
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (archivoCb != null) archivoCb.onReceiveValue(null);
                archivoCb = cb;
                try {
                    File dir = new File(getCacheDir(), "fotos"); dir.mkdirs();
                    File f = File.createTempFile("foto", ".jpg", dir);
                    fotoUri = FileProvider.getUriForFile(Principal.this, getPackageName() + ".fileprovider", f);
                    Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, fotoUri)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent elegir;
                    if (p.isCaptureEnabled()) elegir = cam;
                    else {
                        elegir = Intent.createChooser(p.createIntent(), "Elegir foto");
                        elegir.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[]{cam});
                    }
                    startActivityForResult(elegir, ELEGIR_ARCHIVO);
                } catch (Exception e) {
                    archivoCb = null; cb.onReceiveValue(null); return false;
                }
                return true;
            }
        });

        // avisos con la app cerrada: permiso de notificaciones (Android 13+) y llave de Firebase de este teléfono
        if (Build.VERSION.SDK_INT >= 33 && !tiene("android.permission.POST_NOTIFICATIONS")) pedir("android.permission.POST_NOTIFICATIONS");
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(t -> {
                if (t != null) getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).edit().putString("fcm", t).apply();
            });
        } catch (Exception ignored) {}
        Uri datos = getIntent() != null ? getIntent().getData() : null;
        recibirGoogle(datos);
        if (b != null) web.restoreState(b);
        else web.loadUrl(datos != null && HOST.equals(datos.getHost()) ? datos.toString() : getString(R.string.url_inicio));
    }

    private boolean manejar(Uri u) {
        String esq = u.getScheme() == null ? "" : u.getScheme();
        if (("https".equals(esq) || "http".equals(esq)) && HOST.equals(u.getHost())) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException ignored) {}
        return true;
    }

    private boolean tiene(String p) { return Build.VERSION.SDK_INT < 23 || checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private void pedir(String... ps) { if (Build.VERSION.SDK_INT >= 23) requestPermissions(ps, PEDIR_PERMISOS); }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] ps, int[] res) {
        super.onRequestPermissionsResult(codigo, ps, res);
        if (geoCb != null) { geoCb.invoke(geoOrigen, tiene(Manifest.permission.ACCESS_FINE_LOCATION) || tiene(Manifest.permission.ACCESS_COARSE_LOCATION), false); geoCb = null; }
        if (permWeb != null) {
            if (tiene(Manifest.permission.RECORD_AUDIO)) permWeb.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else permWeb.deny();
            permWeb = null;
        }
    }

    @Override
    protected void onActivityResult(int codigo, int res, Intent datos) {
        super.onActivityResult(codigo, res, datos);
        if (codigo != ELEGIR_ARCHIVO || archivoCb == null) return;
        Uri[] r = null;
        if (res == RESULT_OK) {
            if (datos != null && datos.getData() != null) r = new Uri[]{datos.getData()};
            else if (datos != null && datos.getClipData() != null) {
                int n = datos.getClipData().getItemCount(); r = new Uri[n];
                for (int i = 0; i < n; i++) r[i] = datos.getClipData().getItemAt(i).getUri();
            } else if (fotoUri != null) r = new Uri[]{fotoUri};
        }
        archivoCb.onReceiveValue(r);
        archivoCb = null;
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        Uri d = i.getData();
        if (d == null) return;
        if (recibirGoogle(d)) { if (paginaLista) entregarCredencial(); return; }
        if (HOST.equals(d.getHost())) web.loadUrl(d.toString());
    }

    /** Regreso de «Continuar con Google»: geadrive://google?credential=... */
    private boolean recibirGoogle(Uri d) {
        if (d == null) return false;
        String c = null;
        if ("https".equals(d.getScheme()) && HOST.equals(d.getHost()) && d.getPath() != null && d.getPath().startsWith("/google/volver")) {
            // regreso por enlace verificado: https://gea-drive.github.io/google/volver/#id_token=...
            String f = d.getFragment();
            if (f != null) for (String par : f.split("&")) if (par.startsWith("id_token=")) c = par.substring(9);
        } else if ("geadrive".equals(d.getScheme()) && "google".equals(d.getHost())) {
            c = d.getQueryParameter("credential");
        } else return false;
        if (c != null && c.length() > 100 && c.length() < 8000 && c.matches("[A-Za-z0-9._-]+")) credencialPendiente = c;
        return true;
    }

    private void entregarCredencial() {
        if (credencialPendiente == null) return;
        String c = credencialPendiente; credencialPendiente = null;
        web.evaluateJavascript("window.conGoogleNativo&&window.conGoogleNativo('" + c + "')", null);
    }
    @Override protected void onResume() {
        super.onResume(); web.onResume(); web.resumeTimers();
        // si el usuario acababa de permitir instalar desde GEAdrive, continuamos con la actualización
        if (apkListo != null && Build.VERSION.SDK_INT >= 26 && getPackageManager().canRequestPackageInstalls()) abrirInstalador();
    }

    private void progreso(int p) { runOnUiThread(() -> web.evaluateJavascript("window.__apkProg&&window.__apkProg(" + p + ")", null)); }

    private void abrirInstalador() {
        File f = apkListo;
        if (f == null || !f.exists()) return;
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            android.widget.Toast.makeText(this, "Permita instalar desde GEAdrive y regrese a la app.", android.widget.Toast.LENGTH_LONG).show();
            startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            return;
        }
        apkListo = null;
        Uri u = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", f);
        startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    private void descargarApk(String direccion) {
        new Thread(() -> {
            try {
                File dir = new File(getCacheDir(), "actualizar"); dir.mkdirs();
                File f = new File(dir, "gea-drive.apk");
                HttpURLConnection c = (HttpURLConnection) new URL(direccion).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
                int total = c.getContentLength(), leido = 0, ultimo = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[16384]; int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n); leido += n;
                        if (total > 0) { int p = (int) (leido * 100L / total); if (p != ultimo && p < 100) { ultimo = p; progreso(p); } }
                    }
                }
                c.disconnect();
                if (f.length() < 100000) { progreso(-1); return; }
                progreso(100);
                apkListo = f;
                runOnUiThread(this::abrirInstalador);
            } catch (Exception e) { progreso(-1); }
        }).start();
    }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { ViewGroup p = (ViewGroup) web.getParent(); if (p != null) p.removeView(web); web.destroy(); super.onDestroy(); }

    private class Puente {
        @JavascriptInterface
        public String fcmToken() { return getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).getString("fcm", ""); }
        @JavascriptInterface
        public void instalarApk(String url) {
            if (url == null || !url.startsWith("https://github.com/gea-drive/gea-drive.github.io/releases/")) return;
            descargarApk(url);
        }
        @JavascriptInterface
        public void abrirGoogle() {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + HOST + "/google/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException ignored) {}
        }
        @JavascriptInterface
        public void compartir(String titulo, String texto, String url) {
            String t = (texto == null ? "" : texto);
            if (url != null && !url.isEmpty() && !t.contains(url)) t = t.isEmpty() ? url : t + "\n" + url;
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t);
            if (titulo != null && !titulo.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, titulo);
            startActivity(Intent.createChooser(i, "Compartir").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }
}
