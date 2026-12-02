package com.geadrive.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Avisos de GEAdrive con la app cerrada (Firebase Cloud Messaging): llamadas, viajes, ofertas y mensajes.
 * El servidor manda solo datos y esta clase arma la notificación, con timbre de llamada cuando corresponde.
 */
public class ServicioFcm extends FirebaseMessagingService {
    static final String CANAL_AVISOS = "avisos_v1", CANAL_LLAMADAS = "llamadas_v1";

    @Override
    public void onNewToken(String token) {
        getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE).edit().putString("fcm", token).apply();
    }

    @Override
    public void onMessageReceived(RemoteMessage m) {
        Map<String, String> d = m.getData();
        if (d == null || d.isEmpty()) return;
        String tag = d.get("tag") == null ? "" : d.get("tag");
        boolean llamada = "1".equals(d.get("llamada"));
        // con el piloto conectado, su servicio revisa ya mismo y suena con su propia alarma
        if (ServicioPiloto.activo && "solicitudes".equals(tag)) { ServicioPiloto.revisarYa(); return; }
        crearCanales();

        String url = d.get("url") == null ? "/" : d.get("url");
        if (!url.startsWith("/")) url = "/";
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://gea-drive.github.io" + url));
        i.setPackage(getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int f = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent abrir = PendingIntent.getActivity(this, tag.hashCode(), i, f);

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, llamada ? CANAL_LLAMADAS : CANAL_AVISOS)
            .setSmallIcon(R.drawable.ic_notificacion)
            .setContentTitle(d.get("titulo") == null ? "GEAdrive" : d.get("titulo"))
            .setContentText(d.get("cuerpo"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(d.get("cuerpo")))
            .setAutoCancel(true)
            .setContentIntent(abrir)
            .setPriority(NotificationCompat.PRIORITY_HIGH);
        if (llamada) {
            b.setCategory(NotificationCompat.CATEGORY_CALL)
             .setFullScreenIntent(abrir, true)
             .setTimeoutAfter(45000)
             .setVibrate(new long[]{0, 900, 400, 900, 400, 900, 400, 900});
        } else {
            b.setCategory(NotificationCompat.CATEGORY_MESSAGE).setDefaults(NotificationCompat.DEFAULT_ALL);
        }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try { nm.notify(tag, 7100, b.build()); } catch (SecurityException ignored) {}
    }

    private void crearCanales() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CANAL_AVISOS) == null) {
            NotificationChannel c = new NotificationChannel(CANAL_AVISOS, "Avisos de viajes y mensajes", NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(c);
        }
        if (nm.getNotificationChannel(CANAL_LLAMADAS) == null) {
            NotificationChannel c = new NotificationChannel(CANAL_LLAMADAS, "Llamadas", NotificationManager.IMPORTANCE_HIGH);
            c.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            c.enableVibration(true);
            c.setVibrationPattern(new long[]{0, 900, 400, 900, 400, 900, 400, 900});
            nm.createNotificationChannel(c);
        }
    }
}
