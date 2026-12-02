package com.geadrive.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/**
 * Servicio del piloto conectado: sigue enviando su ubicación con la pantalla apagada
 * y suena una alerta cuando llega una solicitud nueva cerca. Se detiene solo si el piloto
 * se desconecta, cierra sesión o su sesión vence.
 */
public class ServicioPiloto extends Service implements LocationListener {
    static final String PREFS = "geadrive";
    private static final String CANAL_ACTIVO = "piloto_activo";
    private static final String CANAL_SOLICITUDES = "solicitudes_v1";
    private static final int ID_FIJA = 7001;
    // las solicitudes nuevas llegan al instante por Firebase (revisarYa); esta consulta es solo de respaldo
    private static final long CADA_MS = 20000, ENVIO_UBIC_MS = 20000;

    static volatile boolean activo = false;
    private static volatile ServicioPiloto instancia;
    private HandlerThread hilo;
    private Handler h;
    private LocationManager lm;
    private PowerManager.WakeLock wl;
    private volatile Location ultima;
    private long ultimoEnvio = 0;
    private final Set<String> vistos = new HashSet<>();
    private boolean primera = true;
    private String api, token;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        activo = true;
        instancia = this;
        api = getString(R.string.url_api);
        crearCanales();
        hilo = new HandlerThread("geadrive-piloto");
        hilo.start();
        h = new Handler(hilo.getLooper());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        token = getSharedPreferences(PREFS, MODE_PRIVATE).getString("token", null);
        Notification n = new NotificationCompat.Builder(this, CANAL_ACTIVO)
            .setSmallIcon(R.drawable.ic_notificacion)
            .setContentTitle("GEAdrive · Conectado")
            .setContentText("Recibiendo solicitudes cerca de usted")
            .setOngoing(true)
            .setContentIntent(abrirApp("https://gea-drive.github.io/#/piloto"))
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID_FIJA, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(ID_FIJA, n);
        if (token == null) { stopSelf(); return START_NOT_STICKY; }
        if (wl == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "geadrive:piloto");
            wl.setReferenceCounted(false);
            wl.acquire(12 * 60 * 60 * 1000L);
        }
        if (lm == null) {
            lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            try {
                if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 10000, 15, this, hilo.getLooper());
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 15000, 25, this, hilo.getLooper());
            } catch (SecurityException e) { stopSelf(); return START_NOT_STICKY; }
        }
        h.removeCallbacksAndMessages(null);
        h.post(this::ciclo);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        activo = false;
        instancia = null;
        if (lm != null) try { lm.removeUpdates(this); } catch (Exception ignored) {}
        if (h != null) h.removeCallbacksAndMessages(null);
        if (hilo != null) hilo.quitSafely();
        if (wl != null && wl.isHeld()) wl.release();
        super.onDestroy();
    }

    // ---- ubicación ----
    @Override public void onLocationChanged(Location l) {
        Location u = ultima;
        // con poca señal llegan lecturas de antenas muy imprecisas: solo reemplazan al GPS si son razonables o si el GPS lleva 2 min sin dar lectura
        if (u == null || l.getAccuracy() <= u.getAccuracy() + 30
                || (l.getTime() - u.getTime() > 20000 && l.getAccuracy() <= 300)
                || l.getTime() - u.getTime() > 120000) ultima = l;
        if (System.currentTimeMillis() - ultimoEnvio > ENVIO_UBIC_MS) enviarUbicacion();
    }
    @Override public void onStatusChanged(String p, int s, Bundle b) {}
    @Override public void onProviderEnabled(String p) {}
    @Override public void onProviderDisabled(String p) {}

    private void enviarUbicacion() {
        Location l = ultima; if (l == null) return;
        ultimoEnvio = System.currentTimeMillis();
        try {
            JSONObject b = new JSONObject();
            b.put("lat", l.getLatitude()); b.put("lng", l.getLongitude());
            Respuesta r = pedir("POST", "/api/piloto/estado", b.toString());
            if (r.codigo == 401 || r.codigo == 403) detener();
        } catch (Exception ignored) {}
    }

    /** Aviso de Firebase de una solicitud nueva: revisa ya mismo en lugar de esperar la siguiente consulta. */
    static void revisarYa() {
        ServicioPiloto s = instancia;
        if (s == null || s.h == null) return;
        s.h.removeCallbacksAndMessages(null);
        s.h.post(s::ciclo);
    }

    // ---- solicitudes nuevas ----
    private void ciclo() {
        try {
            Respuesta r = pedir("GET", "/api/piloto/solicitudes", null);
            if (r.codigo == 401 || r.codigo == 403) { detener(); return; }
            if (r.codigo == 200) {
                JSONObject j = new JSONObject(r.cuerpo);
                if (!j.optBoolean("online", true)) { detener(); return; }
                JSONArray s = j.optJSONArray("solicitudes");
                if (s != null) for (int i = 0; i < s.length(); i++) {
                    JSONObject x = s.getJSONObject(i);
                    String id = x.optString("id");
                    if (vistos.add(id) && !primera && x.isNull("mi_oferta")) alertar(x);
                }
                primera = false;
            }
            if (System.currentTimeMillis() - ultimoEnvio > ENVIO_UBIC_MS) enviarUbicacion();
        } catch (Exception ignored) {}
        h.postDelayed(this::ciclo, CADA_MS);
    }

    private void alertar(JSONObject x) {
        try {
            String precio = "Q" + x.optInt("oferta");
            JSONObject o = x.optJSONObject("origen"), d = x.optJSONObject("destino");
            String ruta = (o != null ? o.optString("txt") : "") + " → " + (d != null ? d.optString("txt") : "");
            String dist = x.isNull("km_a_origen") ? "" : " · a " + x.optDouble("km_a_origen") + " km";
            Notification n = new NotificationCompat.Builder(this, CANAL_SOLICITUDES)
                .setSmallIcon(R.drawable.ic_notificacion)
                .setColor(0xFFD73A2E)
                .setContentTitle("Nueva solicitud · " + precio + dist)
                .setContentText(ruta)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(ruta))
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setSound(sonido())
                .setVibrate(new long[]{0, 400, 200, 400, 200, 600})
                .setAutoCancel(true)
                .setTimeoutAfter(5 * 60 * 1000L)
                .setContentIntent(abrirApp("https://gea-drive.github.io/#/piloto"))
                .build();
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(x.optString("id").hashCode(), n);
        } catch (Exception ignored) {}
    }

    // ---- utilidades ----
    private Uri sonido() { return Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.solicitud); }

    private void crearCanales() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel a = new NotificationChannel(CANAL_ACTIVO, "Piloto conectado", NotificationManager.IMPORTANCE_LOW);
        a.setDescription("Aviso fijo mientras está conectado como piloto");
        a.setShowBadge(false);
        nm.createNotificationChannel(a);
        NotificationChannel s = new NotificationChannel(CANAL_SOLICITUDES, "Solicitudes de viaje", NotificationManager.IMPORTANCE_HIGH);
        s.setDescription("Suena cuando hay una solicitud nueva cerca de usted");
        s.setSound(sonido(), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        s.enableVibration(true);
        s.setVibrationPattern(new long[]{0, 400, 200, 400, 200, 600});
        s.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(s);
    }

    private PendingIntent abrirApp(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.setClassName(this, "com.geadrive.app.Principal");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int f = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getActivity(this, 0, i, f);
    }

    private void detener() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove("token").apply();
        stopForeground(true);
        stopSelf();
    }

    private static class Respuesta { int codigo; String cuerpo; }

    private Respuesta pedir(String metodo, String ruta, String cuerpo) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(api + ruta).openConnection();
        c.setRequestMethod(metodo);
        c.setConnectTimeout(10000); c.setReadTimeout(12000);
        c.setRequestProperty("Authorization", "Bearer " + token);
        c.setRequestProperty("Origin", "https://gea-drive.github.io");
        c.setRequestProperty("X-GEA-Fondo", "1");
        if (cuerpo != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = c.getOutputStream()) { o.write(cuerpo.getBytes(StandardCharsets.UTF_8)); }
        }
        Respuesta r = new Respuesta();
        r.codigo = c.getResponseCode();
        InputStream in = r.codigo < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        if (in != null) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); in.close(); }
        r.cuerpo = bo.toString("UTF-8");
        c.disconnect();
        return r;
    }
}
