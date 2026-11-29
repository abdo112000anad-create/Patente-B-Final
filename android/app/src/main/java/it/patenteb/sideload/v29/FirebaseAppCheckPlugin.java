package it.patenteb.sideload.v29;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.AppCheckToken;
import com.google.firebase.appcheck.FirebaseAppCheck;

/** Minimal on-demand bridge for Firebase App Check tokens; never falls back to debug tokens. */
@CapacitorPlugin(name = "FirebaseAppCheck")
public class FirebaseAppCheckPlugin extends Plugin {
    @PluginMethod
    public void getToken(PluginCall call) {
        final FirebaseAppCheck appCheck;
        try {
            appCheck = FirebaseAppCheck.getInstance(FirebaseApp.getInstance());
        } catch (RuntimeException error) {
            call.reject("app-check-unavailable");
            return;
        }
        appCheck.getAppCheckToken(false).addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                call.reject("app-check-token-failed");
                return;
            }
            AppCheckToken token = task.getResult();
            String value = token.getToken();
            if (value == null || value.trim().isEmpty()) {
                call.reject("app-check-token-empty");
                return;
            }
            com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();
            result.put("token", value);
            result.put("expireTimeMillis", token.getExpireTimeMillis());
            call.resolve(result);
        });
    }
}
