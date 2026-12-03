package com.geadrive.app;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;

/**
 * Ingreso con huella: una llave que vive solo en este teléfono (Android Keystore, no se puede copiar)
 * y que solo firma después de que Android confirma la huella. GEAdrive recibe la firma, nunca la huella.
 */
final class Huella {
    interface Respuesta { void enviar(JSONObject r); }

    private static final String ALIAS = "geadrive_huella";
    private final FragmentActivity act;
    private final Respuesta resp;
    private final BiometricPrompt prompt;
    private String reto = "";
    private boolean activando = false;

    Huella(FragmentActivity a, Respuesta r) {
        act = a;
        resp = r;
        // se crea al abrir la app (Android lo exige así); cada pedido usa el mismo aviso del sistema
        prompt = new BiometricPrompt(a, ContextCompat.getMainExecutor(a), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult res) {
                try {
                    BiometricPrompt.CryptoObject co = res.getCryptoObject();
                    Signature s = co == null ? null : co.getSignature();
                    if (s == null) { fallo("error"); return; }
                    s.update(reto.getBytes(StandardCharsets.UTF_8));
                    JSONObject o = new JSONObject().put("ok", true).put("firma", b64(s.sign()));
                    if (activando) o.put("publica", b64(publica()));
                    resp.enviar(o);
                } catch (Exception e) {
                    if (activando) borrar();
                    fallo("error");
                }
            }

            @Override
            public void onAuthenticationError(int codigo, @NonNull CharSequence msg) {
                if (activando) borrar();   // si no terminó de activarse, no queda una llave a medias
                if (codigo == BiometricPrompt.ERROR_LOCKOUT || codigo == BiometricPrompt.ERROR_LOCKOUT_PERMANENT) fallo("bloqueada");
                else if (codigo == BiometricPrompt.ERROR_NO_BIOMETRICS) fallo("sin_huella");
                else if (codigo == BiometricPrompt.ERROR_NEGATIVE_BUTTON || codigo == BiometricPrompt.ERROR_USER_CANCELED || codigo == BiometricPrompt.ERROR_CANCELED) fallo("cancelado");
                else fallo("error");
            }
        });
    }

    /** ¿Se puede usar la huella en este teléfono? Android 9 o más reciente, con huella registrada. */
    String estado() {
        String motivo;
        if (Build.VERSION.SDK_INT < 28) motivo = "version";
        else {
            int r = BiometricManager.from(act).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
            if (r == BiometricManager.BIOMETRIC_SUCCESS) motivo = "ok";
            else if (r == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) motivo = "sin_huella";
            else if (r == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) motivo = "sin_sensor";
            else motivo = "no_disponible";
        }
        return "{\"disponible\":" + "ok".equals(motivo) + ",\"motivo\":\"" + motivo + "\",\"llave\":" + hayLlave() + "}";
    }

    /** Activar: crea la llave y la confirma con la huella firmando el reto del servidor. */
    void activar(String r) {
        if (Build.VERSION.SDK_INT < 28) { fallo("version"); return; }
        try {
            borrar();
            KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
            if (Build.VERSION.SDK_INT >= 30) b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            g.initialize(b.build());
            g.generateKeyPair();
        } catch (Exception e) {
            borrar();
            fallo("error");
            return;
        }
        pedir(r, true, "Activar ingreso con huella");
    }

    /** Entrar: Android pide la huella y, si es correcta, la llave firma el reto. */
    void firmar(String r, String titulo) {
        if (Build.VERSION.SDK_INT < 28) { fallo("version"); return; }
        pedir(r, false, titulo == null || titulo.isEmpty() ? "Entrar con huella" : titulo);
    }

    private void pedir(String r, boolean activar, String titulo) {
        reto = r == null ? "" : r;
        activando = activar;
        try {
            PrivateKey k = (PrivateKey) almacen().getKey(ALIAS, null);
            if (k == null) { fallo("sin_llave"); return; }
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initSign(k);
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(titulo)
                .setSubtitle("GEAdrive")
                .setNegativeButtonText("Cancelar")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setConfirmationRequired(false)
                .build();
            prompt.authenticate(info, new BiometricPrompt.CryptoObject(s));
        } catch (KeyPermanentlyInvalidatedException e) {
            // cambiaron las huellas del teléfono: por seguridad la llave deja de servir y hay que activarla de nuevo
            borrar();
            fallo("invalidada");
        } catch (Exception e) {
            if (activar) borrar();
            fallo("error");
        }
    }

    void borrar() {
        try { almacen().deleteEntry(ALIAS); } catch (Exception ignored) {}
    }

    private boolean hayLlave() {
        try { return almacen().containsAlias(ALIAS); } catch (Exception e) { return false; }
    }

    private byte[] publica() throws Exception {
        Certificate c = almacen().getCertificate(ALIAS);
        return c.getPublicKey().getEncoded();   // X.509 SubjectPublicKeyInfo (P-256)
    }

    private static KeyStore almacen() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }

    private static String b64(byte[] x) { return Base64.encodeToString(x, Base64.NO_WRAP); }

    private void fallo(String motivo) {
        try { resp.enviar(new JSONObject().put("ok", false).put("error", motivo)); } catch (Exception ignored) {}
    }
}
