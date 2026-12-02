package id.nihongotracker.philiatracker;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UsageTrackerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
