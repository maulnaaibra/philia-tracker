package id.nihongotracker.philiatracker;

import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Process;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "UsageTracker")
public class UsageTrackerPlugin extends Plugin {

    static final String PREFS = "philia_usage_tracker";

    public static boolean hasUsageAccess(Context context) {
        AppOpsManager appOps =
                (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;
        int mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.getPackageName()
        );
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    @PluginMethod
    public void hasUsageAccess(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasUsageAccess(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openUsageSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak bisa membuka pengaturan akses penggunaan");
        }
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        if (!hasUsageAccess(getContext())) {
            call.reject("Izin akses penggunaan belum diberikan");
            return;
        }
        String token = call.getString("token", "");
        String url = call.getString("supabaseUrl", "");
        String anonKey = call.getString("anonKey", "");
        String userId = call.getString("userId", "");
        if (token.isEmpty() || url.isEmpty() || userId.isEmpty()) {
            call.reject("Data sesi belum lengkap, coba login ulang");
            return;
        }

        SharedPreferences prefs =
                getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
                .putString("token", token)
                .putString("supabaseUrl", url)
                .putString("anonKey", anonKey)
                .putString("userId", userId)
                .putBoolean("enabled", true)
                .apply();

        Intent intent = new Intent(getContext(), UsageTrackerService.class);
        getContext().startForegroundService(intent);
        call.resolve();
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        SharedPreferences prefs =
                getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean("enabled", false).apply();
        getContext().stopService(new Intent(getContext(), UsageTrackerService.class));
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        SharedPreferences prefs =
                getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSObject ret = new JSObject();
        ret.put("granted", hasUsageAccess(getContext()));
        ret.put("enabled", prefs.getBoolean("enabled", false));
        call.resolve(ret);
    }
}
