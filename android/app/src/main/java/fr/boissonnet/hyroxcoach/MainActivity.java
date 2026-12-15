package fr.boissonnet.hyroxcoach;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Modules natifs de l'app : synchro Health Connect (même interface que la synchro Santé de l'iPhone)
        registerPlugin(HealthSyncPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
