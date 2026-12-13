package fr.carnetrecettes.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CarnetPlugin.class);
        // un partage n'est pris en compte qu'à la première ouverture, pas quand l'écran est recréé
        if (savedInstanceState == null) CarnetPlugin.recevoir(getIntent());
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("!!(window.carnetBack && window.carnetBack())",
                        traite -> { if (!"true".equals(traite)) moveTaskToBack(true); });
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (CarnetPlugin.recevoir(intent)) {
            getBridge().getWebView().evaluateJavascript("window.carnetShared && window.carnetShared()", null);
        }
    }
}
