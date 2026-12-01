package com.geadrive.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/**
 * Puente entre la app web y el servicio nativo.
 * La web abre geadrive://piloto?accion=encender&token=... cuando el piloto se conecta,
 * y geadrive://piloto?accion=apagar cuando se desconecta. Esta pantalla es invisible:
 * pide los permisos que falten, arranca o detiene el servicio y se cierra.
 */
public class PuenteActivity extends Activity {
    private static final int PERMISOS = 41;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Uri u = getIntent() != null ? getIntent().getData() : null;
        String accion = u != null ? u.getQueryParameter("accion") : null;
        if ("apagar".equals(accion)) {
            stopService(new Intent(this, ServicioPiloto.class));
            finish();
            return;
        }
        String token = u != null ? u.getQueryParameter("token") : null;
        if (!"encender".equals(accion) || token == null || token.length() < 30 || token.length() > 200) { finish(); return; }
        SharedPreferences p = getSharedPreferences(ServicioPiloto.PREFS, MODE_PRIVATE);
        p.edit().putString("token", token).apply();

        java.util.ArrayList<String> faltan = new java.util.ArrayList<>();
        // Android 12+: la ubicación precisa solo se puede pedir junto con la aproximada
        if (checkSelfPermissionCompat(Manifest.permission.ACCESS_FINE_LOCATION)) { faltan.add(Manifest.permission.ACCESS_FINE_LOCATION); faltan.add(Manifest.permission.ACCESS_COARSE_LOCATION); }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermissionCompat("android.permission.POST_NOTIFICATIONS")) faltan.add("android.permission.POST_NOTIFICATIONS");
        if (faltan.isEmpty() || Build.VERSION.SDK_INT < 23) { arrancar(); return; }
        requestPermissions(faltan.toArray(new String[0]), PERMISOS);
    }

    private boolean checkSelfPermissionCompat(String perm) {
        return Build.VERSION.SDK_INT >= 23 && checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] permisos, int[] res) {
        super.onRequestPermissionsResult(codigo, permisos, res);
        if (checkSelfPermissionCompat(Manifest.permission.ACCESS_FINE_LOCATION)) {
            Toast.makeText(this, "Sin permiso de ubicación no podemos mantenerlo conectado con la pantalla apagada.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        arrancar();
    }

    private void arrancar() {
        Intent s = new Intent(this, ServicioPiloto.class);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(s); else startService(s);
        Toast.makeText(this, "GEAdrive le avisará con sonido aunque la pantalla esté apagada.", Toast.LENGTH_LONG).show();
        finish();
    }
}
