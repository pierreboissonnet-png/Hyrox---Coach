package fr.boissonnet.hyroxcoach;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** Écran demandé par Health Connect : à quoi servent les données de santé lues par l'app */
public class PrivacyActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        TextView t = new TextView(this);
        int p = (int) (20 * getResources().getDisplayMetrics().density);
        t.setPadding(p, p, p, p);
        t.setTextSize(16);
        t.setText(getString(R.string.health_privacy));
        ScrollView s = new ScrollView(this);
        s.addView(t);
        setContentView(s);
    }
}
