package com.geadrive.app;

import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler;

/**
 * Servicio que Chrome usa para delegar en la app las notificaciones y la ubicación.
 * Sin el manejador de ubicación, la app instalada no puede dar la ubicación precisa a la página.
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    @Override
    public void onCreate() {
        super.onCreate();
        registerExtraCommandHandler(new LocationDelegationExtraCommandHandler());
    }
}
