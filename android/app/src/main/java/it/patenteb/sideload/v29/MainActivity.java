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
        registerPlugin(FirebaseAppCheckPlugin.class);
        registerPlugin(LegalAssistantProxyPlugin.class);
        registerPlugin(RewardedAdsPlugin.class);
        registerPlugin(NativeTtsPlugin.class);
        initializeFirebaseAppCheck();
        super.onCreate(savedInstanceState);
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
    private void initializeFirebaseAppCheck() {
        try {
            FirebaseApp app = FirebaseApp.getApps(getApplicationContext()).isEmpty()
                ? FirebaseApp.initializeApp(getApplicationContext())
                : FirebaseApp.getInstance();
            if (app != null) {
                FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(
                    PlayIntegrityAppCheckProviderFactory.getInstance()
                );
            }
        } catch (RuntimeException ignored) {
            // Fail closed: the JS token call rejects if Firebase/App Check is unavailable.
        }
    }
}
