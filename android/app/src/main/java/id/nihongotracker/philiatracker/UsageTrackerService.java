package id.nihongotracker.philiatracker;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class UsageTrackerService extends Service {

    private static final long POLL_MS = 30_000L;
    private static final long FLUSH_MS = 5 * 60_000L;
    private static final long MIN_SESSION_MS = 60_000L;

    private static final Map<String, String[]> APP_MAP = new HashMap<>();
    static {
        APP_MAP.put("com.ichi2.anki", new String[]{"AnkiDroid", "study"});
        APP_MAP.put("com.google.android.youtube", new String[]{"YouTube (HP)", "video"});
        APP_MAP.put("com.netflix.mediaclient", new String[]{"Netflix (HP)", "video"});
        APP_MAP.put("com.crunchyroll.crunchyroid", new String[]{"Crunchyroll (HP)", "anime"});
        APP_MAP.put("com.bilibili.app.in", new String[]{"Bilibili (HP)", "anime"});
        APP_MAP.put("tv.danmaku.bili", new String[]{"Bilibili (HP)", "anime"});
        APP_MAP.put("eu.kanade.tachiyomi", new String[]{"Tachiyomi/Mihon (HP)", "manga"});
        APP_MAP.put("app.mihon", new String[]{"Mihon (HP)", "manga"});
        APP_MAP.put("org.tachiyomi", new String[]{"Tachiyomi (HP)", "manga"});
        APP_MAP.put("com.flyersoft.moonreader", new String[]{"Moon+ Reader (HP)", "light_novel"});
        APP_MAP.put("com.readera", new String[]{"ReadEra (HP)", "light_novel"});
        APP_MAP.put("org.videolan.vlc", new String[]{"VLC (HP)", "anime"});
        APP_MAP.put("com.mxtech.videoplayer.ad", new String[]{"MX Player (HP)", "anime"});
        APP_MAP.put("com.spotify.music", new String[]{"Spotify (HP)", "audio"});
        APP_MAP.put("com.audible.application", new String[]{"Audible (HP)", "audio"});
    }

    private Handler handler;
    private Runnable poller;
    private Runnable flusher;
    private String currentPackage = null;
    private long currentStart = 0L;
    private long lastFlush = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        startForeground(4211, buildNotification());
        handler = new Handler(Looper.getMainLooper());

        poller = new Runnable() {
            @Override
            public void run() {
                pollOnce();
                handler.postDelayed(this, POLL_MS);
            }
        };
        flusher = new Runnable() {
            @Override
            public void run() {
                flushQueue();
                handler.postDelayed(this, FLUSH_MS);
            }
        };
        handler.post(poller);
        handler.post(flusher);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        closeCurrentSession();
        if (handler != null) {
            handler.removeCallbacksAndMessages(null);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    "philia_tracker",
                    "Philia Tracker",
                    NotificationManager.IMPORTANCE_MIN
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Notification.Builder builder = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new Notification.Builder(this, "philia_tracker")
                : new Notification.Builder(this);
        return builder
                .setContentTitle("Philia Tracker aktif")
                .setContentText("Mencatat sesi aplikasi immersion di HP")
                .setSmallIcon(android.R.drawable.ic_menu_recent_history)
                .setOngoing(true)
                .build();
    }

    private String detectForegroundPackage() {
        UsageStatsManager manager =
                (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        if (manager == null) return null;
        long now = System.currentTimeMillis();
        UsageEvents events = manager.queryEvents(now - 60_000L, now);
        UsageEvents.Event event = new UsageEvents.Event();
        String last = null;
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            if (event.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND
                    || event.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) {
                last = event.getPackageName();
            }
        }
        return last;
    }

    private void pollOnce() {
        String pkg = detectForegroundPackage();
        if (pkg == null) return;
        if (pkg.equals(currentPackage)) return;

        closeCurrentSession();
        if (APP_MAP.containsKey(pkg)) {
            currentPackage = pkg;
            currentStart = System.currentTimeMillis();
        } else {
            currentPackage = null;
            currentStart = 0L;
        }
    }

    private void closeCurrentSession() {
        if (currentPackage == null || currentStart == 0L) return;
        long elapsed = System.currentTimeMillis() - currentStart;
        String pkg = currentPackage;
        currentPackage = null;
        currentStart = 0L;
        if (elapsed < MIN_SESSION_MS) return;
        String[] meta = APP_MAP.get(pkg);
        if (meta == null) return;
        int minutes = Math.max(1, Math.round(elapsed / 60_000f));
        enqueue(meta[0], meta[1], minutes);
    }

    private synchronized void enqueue(String title, String category, int minutes) {
        SharedPreferences prefs = getSharedPreferences(UsageTrackerPlugin.PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray queue = new JSONArray(prefs.getString("queue", "[]"));
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("category", category);
            item.put("minutes", minutes);
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            item.put("date", fmt.format(new Date()));
            queue.put(item);
            prefs.edit().putString("queue", queue.toString()).apply();
        } catch (Exception ignored) {
        }
        if (System.currentTimeMillis() - lastFlush > FLUSH_MS) {
            flushQueue();
        }
    }

    private synchronized void flushQueue() {
        SharedPreferences prefs = getSharedPreferences(UsageTrackerPlugin.PREFS, Context.MODE_PRIVATE);
        String token = prefs.getString("token", "");
        String baseUrl = prefs.getString("supabaseUrl", "");
        String anonKey = prefs.getString("anonKey", "");
        String userId = prefs.getString("userId", "");
        if (token.isEmpty() || baseUrl.isEmpty() || userId.isEmpty()) return;

        String queueRaw = prefs.getString("queue", "[]");
        JSONArray queue;
        try {
            queue = new JSONArray(queueRaw);
        } catch (Exception e) {
            return;
        }
        if (queue.length() == 0) return;

        JSONArray rows = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            try {
                JSONObject item = queue.getJSONObject(i);
                JSONObject row = new JSONObject();
                row.put("user_id", userId);
                row.put("title", item.getString("title"));
                row.put("category", item.getString("category"));
                row.put("duration_minutes", item.getInt("minutes"));
                row.put("cards_mined", 0);
                row.put("notes", "Auto-track HP");
                row.put("logged_date", item.getString("date"));
                rows.put(row);
            } catch (Exception ignored) {
            }
        }
        if (rows.length() == 0) {
            prefs.edit().putString("queue", "[]").apply();
            return;
        }

        HttpURLConnection connection = null;
        try {
            URL url = new URL(baseUrl + "/rest/v1/immersion_logs");
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("apikey", anonKey);
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Prefer", "return=minimal");
            connection.setDoOutput(true);
            OutputStream out = connection.getOutputStream();
            out.write(rows.toString().getBytes("UTF-8"));
            out.close();
            int code = connection.getResponseCode();
            if (code >= 200 && code < 300) {
                prefs.edit().putString("queue", "[]").apply();
                lastFlush = System.currentTimeMillis();
            }
        } catch (Exception ignored) {
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
