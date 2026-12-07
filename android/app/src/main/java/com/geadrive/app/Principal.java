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
import android.widget.ImageView;
import android.content.res.Configuration;
import android.view.Gravity;

import androidx.core.app.NotificationManagerCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.google.firebase.crashlytics.FirebaseCrashlytics;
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
public class Principal extends FragmentActivity {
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
    private View portada;
    private boolean esperandoAjustes = false;
    private Huella huella;
    private FrameLayout raiz;
    private static final int FONDO_CLARO = 0xFFFFFFFF, FONDO_OSCURO = 0xFF1B1B1B;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        try { FirebaseCrashlytics.getInstance().setCustomKey("version_app", getString(R.string.version_app)); } catch (Exception ignored) {}
        boolean osc = temaOscuro();
        int fondo = osc ? FONDO_OSCURO : FONDO_CLARO;
        // Android 15+ dibuja la app detrás de las barras del sistema: la pantalla se corre para no quedar tapada
        // por la barra de estado, la de navegación, el recorte de la cámara ni el teclado
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        aplicarBarras(osc);
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(fondo);
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, ins) -> {
            Insets m = ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(m.left, m.top, m.right, m.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        web = new WebView(this);
        web.setBackgroundColor(fondo);
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // portada nativa (ícono al centro) mientras carga la pantalla: sin destellos en blanco o negro
        FrameLayout capa = new FrameLayout(this);
        capa.setBackgroundColor(fondo);
        capa.setClickable(true);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        int lado = (int) (96 * getResources().getDisplayMetrics().density);
        capa.addView(logo, new FrameLayout.LayoutParams(lado, lado, Gravity.CENTER));
        raiz.addView(capa, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        portada = capa;
        setContentView(raiz);
        // atrás: primero regresa dentro de la app; en la primera pantalla sale (Android 16 ya no usa onBackPressed)
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (web != null && web.canGoBack()) { web.goBack(); return; }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
        raiz.postDelayed(this::quitarPortada, 6000);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " GEAdriveApp/" + getString(R.string.version_app) + (BuildConfig.PLAY ? " GEAdrivePlay" : ""));

        // huella: la respuesta (firma o motivo del error) vuelve a la pantalla como window.__huellaRes({...})
        huella = new Huella(this, r -> runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__huellaRes&&window.__huellaRes(" + r + ")", null); }));
        web.addJavascriptInterface(new Puente(), "GEAnativo");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                return manejar(r.getUrl());
            }
            @Override public void onPageFinished(WebView v, String url) {
                paginaLista = true;
                v.postDelayed(Principal.this::quitarPortada, 150);
                v.postDelayed(Principal.this::entregarCredencial, 900);
                // navigator.share no existe en WebView: lo conectamos con el menú de compartir de Android
                v.evaluateJavascript("(function(){if(window.__geaShare)return;window.__geaShare=1;"
                    + "navigator.share=function(d){try{GEAnativo.compartir((d&&d.title)||'',(d&&d.text)||'',(d&&d.url)||'')}catch(e){return Promise.reject(e)}return Promise.resolve()};"
                    + "navigator.canShare=function(){return true}})();", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origen, GeolocationPermissions.Callback cb) {
                // la ubicación solo se entrega a GEAdrive (nunca a otra página o a un recuadro de otro sitio)
                if (!esPropio(origen)) { cb.invoke(origen, false, false); return; }
                if (tiene(Manifest.permission.ACCESS_FINE_LOCATION)) { cb.invoke(origen, true, false); return; }
                geoCb = cb; geoOrigen = origen;
                pedir(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
            }
            // micrófono (llamadas por la app) y cámara (registro facial y entrar con el rostro)
            @Override public void onPermissionRequest(PermissionRequest req) {
                // cámara y micrófono: solo para GEAdrive
                if (req.getOrigin() == null || !esPropio(req.getOrigin().toString())) { req.deny(); return; }
                boolean audio = false, video = false;
                for (String r : req.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) audio = true;
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                }
                if (!audio && !video) { req.deny(); return; }
                ArrayList<String> faltan = new ArrayList<>();
                if (audio && !tiene(Manifest.permission.RECORD_AUDIO)) faltan.add(Manifest.permission.RECORD_AUDIO);
                if (video && !tiene(Manifest.permission.CAMERA)) faltan.add(Manifest.permission.CAMERA);
                if (faltan.isEmpty()) { concederWeb(req); return; }
                if (permWeb != null) permWeb.deny();
                permWeb = req;
                pedir(faltan.toArray(new String[0]));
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
        else web.loadUrl(datos != null && "https".equals(datos.getScheme()) && HOST.equals(datos.getHost()) ? datos.toString() : getString(R.string.url_inicio));
    }

    /** ¿El origen es la app web de GEAdrive (con https)? */
    private static boolean esPropio(String origen) {
        return origen != null && (origen.equals("https://" + HOST) || origen.startsWith("https://" + HOST + "/"));
    }

    private void abrirPlayStore() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException e) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (ActivityNotFoundException ignored) {}
        }
    }

    private boolean manejar(Uri u) {
        String esq = u.getScheme() == null ? "" : u.getScheme();
        if ("https".equals(esq) && HOST.equals(u.getHost())) return false;
        // nunca sin cifrar: http://gea-drive… se abre con https
        if ("http".equals(esq) && HOST.equals(u.getHost())) { web.loadUrl(u.buildUpon().scheme("https").build().toString()); return true; }
        try {
            if ("intent".equals(esq)) {
                Intent i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
                Uri d = i.getData();
                // alarma del piloto (intent://piloto…): se atiende aquí mismo, sin pasar por otras apps
                if (d != null && "geadrive".equals(d.getScheme()) && "piloto".equals(d.getHost())) { abrirPuente(d); return true; }
                // cualquier otro intent:// se abre como un enlace común (sin componente ni selector elegidos por la página)
                i.addCategory(Intent.CATEGORY_BROWSABLE); i.setComponent(null); i.setSelector(null);
                startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            }
            if ("geadrive".equals(esq) && "piloto".equals(u.getHost())) { abrirPuente(u); return true; }
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException | SecurityException | java.net.URISyntaxException ignored) {}
        return true;
    }

    /** Activa o detiene el servicio del piloto. El puente ya no se puede abrir desde otras apps ni sitios web. */
    private void abrirPuente(Uri d) {
        startActivity(new Intent(this, PuenteActivity.class).setData(d));
    }

    /** Tema guardado por la app web ("claro"/"oscuro"); si no hay, el del teléfono. */
    private boolean temaOscuro() {
        String t = getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).getString("tema", "");
        if ("oscuro".equals(t)) return true;
        if ("claro".equals(t)) return false;
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Barra de estado y de navegación del mismo color que la pantalla, con íconos legibles. */
    private void aplicarBarras(boolean osc) {
        int c = osc ? FONDO_OSCURO : FONDO_CLARO;
        // Android 5 no permite íconos oscuros en la barra de estado; Android 5-7 tampoco en la de navegación
        getWindow().setStatusBarColor(!osc && Build.VERSION.SDK_INT < 23 ? 0xFF000000 : c);
        getWindow().setNavigationBarColor(!osc && Build.VERSION.SDK_INT < 26 ? 0xFF000000 : c);
        getWindow().getDecorView().setBackgroundColor(c);
        try {
            WindowInsetsControllerCompat w = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            w.setAppearanceLightStatusBars(!osc);
            w.setAppearanceLightNavigationBars(!osc);
        } catch (Exception ignored) {}
    }

    private void quitarPortada() {
        View p = portada;
        if (p == null) return;
        portada = null;
        p.animate().alpha(0f).setDuration(220).withEndAction(() -> {
            ViewGroup g = (ViewGroup) p.getParent();
            if (g != null) g.removeView(p);
        }).start();
    }

    /** Da a la pantalla solo lo que el teléfono ya permitió (micrófono y/o cámara). */
    private void concederWeb(PermissionRequest req) {
        ArrayList<String> ok = new ArrayList<>();
        for (String r : req.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && tiene(Manifest.permission.RECORD_AUDIO)) ok.add(r);
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && tiene(Manifest.permission.CAMERA)) ok.add(r);
        }
        if (ok.isEmpty()) req.deny(); else req.grant(ok.toArray(new String[0]));
    }

    private boolean tiene(String p) { return Build.VERSION.SDK_INT < 23 || checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private void pedir(String... ps) { if (Build.VERSION.SDK_INT >= 23) requestPermissions(ps, PEDIR_PERMISOS); }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] ps, int[] res) {
        super.onRequestPermissionsResult(codigo, ps, res);
        if (geoCb != null) { geoCb.invoke(geoOrigen, tiene(Manifest.permission.ACCESS_FINE_LOCATION) || tiene(Manifest.permission.ACCESS_COARSE_LOCATION), false); geoCb = null; }
        if (permWeb != null) { concederWeb(permWeb); permWeb = null; }
        for (String p : ps) if (p.endsWith("POST_NOTIFICATIONS")) avisarEstadoAvisos();
    }

    /** Pide el permiso de notificaciones; si Android ya no muestra la pregunta, abre los ajustes de avisos de GEAdrive. */
    private void pedirAvisosNativo() {
        android.content.SharedPreferences pr = getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE);
        int veces = pr.getInt("avisos_pedidos", 0);
        if (Build.VERSION.SDK_INT >= 33 && !tiene("android.permission.POST_NOTIFICATIONS") && veces < 2) {
            pr.edit().putInt("avisos_pedidos", veces + 1).apply();
            pedir("android.permission.POST_NOTIFICATIONS");
            return;
        }
        esperandoAjustes = true;
        try {
            Intent i = Build.VERSION.SDK_INT >= 26
                ? new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())
                : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) { abrirAjustesApp(); }
    }

    /** Información de la app en Ajustes (ahí están batería, inicio automático y notificaciones). */
    private void abrirAjustesApp() {
        esperandoAjustes = true;
        try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception ignored) { esperandoAjustes = false; }
    }

    private void avisarEstadoAvisos() {
        if (web != null) web.post(() -> web.evaluateJavascript("window.__avisosNativos&&window.__avisosNativos()", null));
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
        if ("https".equals(d.getScheme()) && HOST.equals(d.getHost())) web.loadUrl(d.toString());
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
        // de regreso de los ajustes del teléfono: la pantalla de notificaciones se actualiza sola
        if (esperandoAjustes) { esperandoAjustes = false; avisarEstadoAvisos(); }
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
    @Override protected void onDestroy() { ViewGroup p = (ViewGroup) web.getParent(); if (p != null) p.removeView(web); web.destroy(); super.onDestroy(); }

    private class Puente {
        @JavascriptInterface
        public String fcmToken() { return getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).getString("fcm", ""); }
        /** La pantalla avisa su tema para pintar las barras del sistema igual. */
        @JavascriptInterface
        public void tema(String t) {
            boolean osc = "oscuro".equals(t);
            getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).edit().putString("tema", osc ? "oscuro" : "claro").apply();
            runOnUiThread(() -> { aplicarBarras(osc); web.setBackgroundColor(osc ? FONDO_OSCURO : FONDO_CLARO); if (raiz != null) raiz.setBackgroundColor(osc ? FONDO_OSCURO : FONDO_CLARO); });
        }
        /** Errores de la pantalla: quedan registrados en Firebase Crashlytics. */
        @JavascriptInterface
        public void error(String m) {
            try {
                String t = m == null ? "Error en pantalla" : m.length() > 900 ? m.substring(0, 900) : m;
                FirebaseCrashlytics.getInstance().recordException(new RuntimeException("Pantalla: " + t));
            } catch (Exception ignored) {}
        }
        @JavascriptInterface
        public void usuario(String id) {
            try { FirebaseCrashlytics.getInstance().setUserId(id == null ? "" : id); } catch (Exception ignored) {}
        }
        @JavascriptInterface
        public String version() { return getString(R.string.version_app); }
        /** Huella: {"disponible":bool,"motivo":"ok|sin_huella|sin_sensor|version|no_disponible","llave":bool} */
        @JavascriptInterface
        public String huella() { return huella.estado(); }
        @JavascriptInterface
        public void huellaActivar(String reto) { runOnUiThread(() -> huella.activar(reto)); }
        @JavascriptInterface
        public void huellaFirmar(String reto, String titulo) { runOnUiThread(() -> huella.firmar(reto, titulo)); }
        @JavascriptInterface
        public void huellaBorrar() { huella.borrar(); }
        /** Estado real de los avisos en este teléfono: permiso del sistema y llave de Firebase. */
        @JavascriptInterface
        public String avisos() {
            boolean on = NotificationManagerCompat.from(Principal.this).areNotificationsEnabled();
            boolean token = !getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).getString("fcm", "").isEmpty();
            return "{\"on\":" + on + ",\"token\":" + token + "}";
        }
        @JavascriptInterface
        public void pedirAvisos() { runOnUiThread(Principal.this::pedirAvisosNativo); }
        @JavascriptInterface
        public void ajustesApp() { runOnUiThread(Principal.this::abrirAjustesApp); }
        @JavascriptInterface
        public void instalarApk(String url) {
            // la versión de Play Store se actualiza desde la tienda
            if (BuildConfig.PLAY) { runOnUiThread(Principal.this::abrirPlayStore); return; }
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
