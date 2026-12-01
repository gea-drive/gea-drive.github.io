package com.geadrive.app;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;

import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/**
 * Abre GEAdrive siempre con Google Chrome cuando está instalado.
 * Otros navegadores (Brave, Opera, etc.) bloquean las notificaciones y la ubicación de la app.
 */
public class Lanzador extends LauncherActivity {
    private static final String CHROME = "com.android.chrome";

    @Override
    protected TwaLauncher createTwaLauncher() {
        String navegador = chromeDisponible() ? CHROME : null;
        return new TwaLauncher(this, navegador, getTaskId(), new SharedPreferencesTokenStore(this));
    }

    private boolean chromeDisponible() {
        try {
            ApplicationInfo info = getPackageManager().getApplicationInfo(CHROME, 0);
            return info.enabled;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }
}
