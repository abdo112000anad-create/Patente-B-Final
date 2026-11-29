package it.patenteb.sideload.v29;

import okhttp3.CertificatePinner;
import java.net.URI;

/** Strict host and SPKI pin policy for the Android legal-assistant proxy. */
public final class LegalAssistantPinPolicy {
    public static final String PINNED_HOST = "patente-b-legal-assistant-proxy.abdo112000anad.workers.dev";
    static final String LE_YE1_PIN = "sha256/brzvtCELCIZUo4sD/qPX0ccRtPsd3DY6RfmxpOU9oB4=";
    static final String ISRG_ROOT_YE_PIN = "sha256/sCkq5UWXjg+7mKu9lMhhYF5bGLsy7VI/UNW3tccdR7w=";

    private LegalAssistantPinPolicy() {}

    public static boolean isAllowedHost(String host) {
        return host != null && PINNED_HOST.equalsIgnoreCase(host);
    }

    public static boolean isAllowedEndpoint(String value) {
        if (value == null || value.length() > 512) return false;
        try {
            URI uri = URI.create(value);
            return "https".equalsIgnoreCase(uri.getScheme())
                && isAllowedHost(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443)
                && "/ask".equals(uri.getRawPath())
                && uri.getRawQuery() == null && uri.getRawFragment() == null && uri.getUserInfo() == null;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    public static CertificatePinner createCertificatePinner() {
        // Pins the public CA key, not the short-lived Cloudflare edge leaf certificate.
        // The second pin is the currently served cross-signed ISRG Root YE certificate.
        return new CertificatePinner.Builder()
            .add(PINNED_HOST, LE_YE1_PIN, ISRG_ROOT_YE_PIN)
            .build();
    }
}
