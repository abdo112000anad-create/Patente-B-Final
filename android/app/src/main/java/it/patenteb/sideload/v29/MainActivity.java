package it.patenteb.sideload.v29;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RewardedAdsPlugin.class);
        registerPlugin(NativeTtsPlugin.class);
        registerPlugin(FirebaseAppCheckPlugin.class);
        registerPlugin(LegalAssistantProxyPlugin.class);
        super.onCreate(savedInstanceState);
        try {
            FirebaseApp app = FirebaseApp.getInstance();
            FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance());
        } catch (RuntimeException ignored) {
            // App Check remains fail-closed if initialization is unavailable.
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    moveTaskToBack(true);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                    "typeof window.__patenteHandleNativeBack === 'function' && window.__patenteHandleNativeBack() === true",
                    handled -> { if (!"true".equals(handled)) moveTaskToBack(true); }
                );
            }
        });
    }
}
