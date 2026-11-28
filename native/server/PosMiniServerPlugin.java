package id.posmini.tokokelontong;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.ServerSocket;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.NetworkInterface;
import java.net.InetAddress;
import java.util.Enumeration;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * POS Mini local HTTP server foundation. API runs only on the local network.
 * This class is a development foundation, not a production-ready release.
 */
@CapacitorPlugin(name = "PosMiniServer")
public class PosMiniServerPlugin extends Plugin {
    private ServerSocket serverSocket; // optional LAN listener, enabled only by the Server button
    private Thread acceptThread;
    private volatile boolean running = false;
    private ServerSocket localServerSocket; // private loopback API for this device's own cashier
    private Thread localAcceptThread;
    private volatile boolean localRunning = false;
    private int localPort = 0;
    private final ExecutorService clients = Executors.newCachedThreadPool();
    private Db db;
    private int port = 8787;
    private final Map<String, Long> sessions = new ConcurrentHashMap<>();
    private final Map<String, Long> failedLogins = new ConcurrentHashMap<>();
    private final Map<String, Integer> loginAttempts = new ConcurrentHashMap<>();
    private final Map<String, Long> pairingCodes = new ConcurrentHashMap<>();
    private final Map<String, Socket> websocketClients = new ConcurrentHashMap<>();
    private final SecureRandom secureRandom = new SecureRandom();

    @Override public void load() { db = new Db(getContext()); }

    private Thread createAcceptThread(ServerSocket target, boolean networkListener) {
        return new Thread(() -> {
            while (networkListener ? (running && serverSocket == target) : (localRunning && localServerSocket == target)) {
                try { Socket socket = target.accept(); clients.execute(() -> handle(socket)); }
                catch (Exception e) {
                    boolean active = networkListener ? (running && serverSocket == target) : (localRunning && localServerSocket == target);
                    if (active) {
                        synchronized (PosMiniServerPlugin.this) {
                            if (networkListener && serverSocket == target) { running = false; serverSocket = null; acceptThread = null; }
                            if (!networkListener && localServerSocket == target) { localRunning = false; localServerSocket = null; localAcceptThread = null; localPort = 0; }
                        }
                        try { target.close(); } catch (Exception ignored) {}
                        notifyListeners("serverError", new JSObject().put("message", e.getMessage() == null ? "Listener Server berhenti." : e.getMessage()));
                    }
                    break;
                }
            }
        }, networkListener ? "UMKM-LAN-Server" : "UMKM-Private-Cashier-API");
    }

    @PluginMethod public synchronized void startServer(PluginCall call) {
        // LAN listener is optional and only starts after the user explicitly enables Server.
        if (running && serverSocket != null && !serverSocket.isClosed()) { JSObject r = new JSObject(); r.put("running", true); r.put("port", port); call.resolve(r); return; }
        running = false;
        int requestedPort = call.getInt("port", 8787);
        if (requestedPort < 1024 || requestedPort > 65535) { call.reject("Port Server harus antara 1024 dan 65535.", "INVALID_PORT"); return; }
        try {
            // Bind explicitly to every IPv4 interface so a phone running Server mode
            // can accept connections from other devices on the same Wi-Fi/hotspot LAN.
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            serverSocket.bind(new InetSocketAddress(InetAddress.getByName("0.0.0.0"), requestedPort), 50);
            port = serverSocket.getLocalPort();
            running = true;
            acceptThread = createAcceptThread(serverSocket, true);
            acceptThread.start();
            JSObject r = new JSObject(); r.put("running", true); r.put("port", port); call.resolve(r);
        } catch (Exception e) {
            running = false;
            try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
            serverSocket = null; acceptThread = null;
            call.reject("Gagal mengaktifkan Server jaringan: " + e.getMessage());
        }
    }

    @PluginMethod public synchronized void startLocalServer(PluginCall call) {
        // Private loopback service is only for the cashier running on this same device.
        // It binds to 127.0.0.1 and an ephemeral port, so it neither reserves 8787 nor
        // exposes the local cashier API to other phones on the Wi-Fi network.
        if (running && serverSocket != null && !serverSocket.isClosed()) { JSObject r = new JSObject(); r.put("running", true); r.put("port", port); r.put("localOnly", false); call.resolve(r); return; }
        if (localRunning && localServerSocket != null && !localServerSocket.isClosed()) {
            JSObject r = new JSObject(); r.put("running", false); r.put("localRunning", true); r.put("port", localPort); r.put("localPort", localPort); r.put("localOnly", true); call.resolve(r); return;
        }
        localRunning = false;
        try {
            localServerSocket = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
            localPort = localServerSocket.getLocalPort();
            localRunning = true;
            localAcceptThread = createAcceptThread(localServerSocket, false);
            localAcceptThread.start();
            JSObject r = new JSObject(); r.put("running", false); r.put("localRunning", true); r.put("port", localPort); r.put("localPort", localPort); r.put("localOnly", true); call.resolve(r);
        } catch (Exception e) {
            localRunning = false;
            try { if (localServerSocket != null) localServerSocket.close(); } catch (Exception ignored) {}
            localServerSocket = null; localAcceptThread = null; localPort = 0;
            call.reject("Gagal menyiapkan Kasir lokal mandiri: " + e.getMessage());
        }
    }

    @PluginMethod public void stopServer(PluginCall call) {
        running = false;
        // Stop LAN access only. The same-device Kasir remains available through loopback.
        try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
        serverSocket = null;
        acceptThread = null;
        for (Socket ws : websocketClients.values()) { try { ws.close(); } catch (Exception ignored) {} }
        websocketClients.clear();
        JSObject r = new JSObject(); r.put("running", false); r.put("port", port); r.put("localRunning", localRunning); r.put("localPort", localPort); call.resolve(r);
    }

    @PluginMethod public void resetServerData(PluginCall call) {
        try {
            running = false; localRunning = false;
            try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
            try { if (localServerSocket != null) localServerSocket.close(); } catch (Exception ignored) {}
            serverSocket = null; localServerSocket = null; localPort = 0; acceptThread = null; localAcceptThread = null;
            for (Socket ws : websocketClients.values()) { try { ws.close(); } catch (Exception ignored) {} }
            websocketClients.clear();
            sessions.clear(); failedLogins.clear(); loginAttempts.clear(); pairingCodes.clear();
            if (db != null) { db.close(); db = null; }
            getContext().deleteDatabase("umkm_server.db");
            getContext().getSharedPreferences("umkm_server_terminal", android.content.Context.MODE_PRIVATE).edit().clear().apply();
            db = new Db(getContext());
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) { call.reject("Gagal menghapus data Server perangkat: " + e.getMessage()); }
    }

    /** Generate a one-time pairing code valid for five minutes. */
    @PluginMethod public void createPairingCode(PluginCall call) {
        if (!running) { call.reject("Jalankan Server terlebih dahulu."); return; }
        byte[] random = new byte[6];
        secureRandom.nextBytes(random);
        String code = Base64.encodeToString(random, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE)
            .replace("-", "X").replace("_", "Y").toUpperCase();
        long expiresAt = System.currentTimeMillis() + 300000L;
        pairingCodes.entrySet().removeIf(entry -> entry.getValue() <= System.currentTimeMillis());
        pairingCodes.put(code, expiresAt);
        JSObject result = new JSObject();
        result.put("pairingCode", code);
        result.put("expiresAt", expiresAt);
        result.put("port", port);
        call.resolve(result);
    }


    /** Native HTTP client untuk Kasir: tidak bergantung pada fetch WebView (CORS/CSP/PNA/mixed content). */
    @PluginMethod public void httpRequest(PluginCall call) {
        final String url = call.getString("url", "");
        final String method = call.getString("method", "GET").toUpperCase(java.util.Locale.ROOT);
        final String body = call.getString("body", null);
        final int timeoutMs = call.getInt("timeoutMs", 8000);
        final JSObject headers = call.getObject("headers", new JSObject());
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            call.reject("URL tidak valid", "INVALID_URL"); return;
        }
        clients.execute(() -> {
            java.net.HttpURLConnection c = null;
            try {
                c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setConnectTimeout(timeoutMs); c.setReadTimeout(timeoutMs);
                c.setRequestMethod(method); c.setUseCaches(false);
                java.util.Iterator<String> keys = headers.keys();
                while (keys.hasNext()) { String k = keys.next(); c.setRequestProperty(k, headers.optString(k, "")); }
                if (body != null && !"GET".equals(method)) {
                    c.setDoOutput(true);
                    byte[] data = body.getBytes(StandardCharsets.UTF_8);
                    c.setRequestProperty("Content-Length", String.valueOf(data.length));
                    try (java.io.OutputStream os = c.getOutputStream()) { os.write(data); }
                }
                int status = c.getResponseCode();
                InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
                String text = "";
                if (is != null) {
                    ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] buf = new byte[4096]; int n;
                    while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                    text = bo.toString("UTF-8");
                }
                JSObject r = new JSObject(); r.put("status", status); r.put("body", text);
                call.resolve(r);
            } catch (java.net.SocketTimeoutException e) {
                call.reject("Waktu tunggu habis: " + e.getMessage(), "TIMEOUT");
            } catch (java.net.ConnectException e) {
                call.reject("Koneksi ditolak/tidak dapat dijangkau: " + e.getMessage(), "CONNECT_FAILED");
            } catch (java.net.UnknownHostException e) {
                call.reject("Alamat tidak dikenali: " + e.getMessage(), "UNKNOWN_HOST");
            } catch (Exception e) {
                call.reject("Kesalahan jaringan: " + e.getClass().getSimpleName() + ": " + e.getMessage(), "NETWORK_ERROR");
            } finally { if (c != null) c.disconnect(); }
        });
    }

    @PluginMethod public void exitApp(PluginCall call) {
        running = false; localRunning = false;
        try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
        try { if (localServerSocket != null) localServerSocket.close(); } catch (Exception ignored) {}
        serverSocket = null; localServerSocket = null; localPort = 0;
        call.resolve();
        android.app.Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> activity.finishAffinity());
        }
    }

    @PluginMethod public void status(PluginCall call) {
        JSObject r = new JSObject(); r.put("running", running); r.put("port", port); r.put("localRunning", localRunning); r.put("localPort", localPort); r.put("androidSdk", Build.VERSION.SDK_INT);
        java.util.List<String> addresses = localIpv4Addresses();
        r.put("ipAddress", addresses.isEmpty() ? "" : addresses.get(0));
        r.put("ipAddresses", new JSONArray(addresses));
        r.put("bindAddress", running ? "0.0.0.0" : "127.0.0.1");
        call.resolve(r);
    }

    /** Stable, private logical terminal for cashier sales made directly on the Server device. */
    @PluginMethod public void getServerTerminalCredentials(PluginCall call) {
        try {
            android.content.SharedPreferences prefs = getContext().getSharedPreferences("umkm_server_terminal", android.content.Context.MODE_PRIVATE);
            String deviceId = prefs.getString("device_id", null);
            String token = prefs.getString("device_token", null);
            if (deviceId == null || token == null) {
                byte[] tokenBytes = new byte[32];
                secureRandom.nextBytes(tokenBytes);
                token = Base64.encodeToString(tokenBytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
                deviceId = "SERVER-LOCAL-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase(java.util.Locale.ROOT);
                prefs.edit().putString("device_id", deviceId).putString("device_token", token).apply();
            }
            android.content.ContentValues values = new android.content.ContentValues();
            values.put("device_id", deviceId);
            values.put("device_name", "__POSMINI_SERVER_LOCAL_TERMINAL__");
            values.put("token_hash", sha256(token));
            values.put("active", 1);
            values.put("last_seen", System.currentTimeMillis());
            db.getWritableDatabase().insertWithOnConflict("devices", null, values, SQLiteDatabase.CONFLICT_REPLACE);
            JSObject result = new JSObject();
            result.put("deviceId", deviceId);
            result.put("deviceToken", token);
            result.put("port", localRunning ? localPort : port);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Gagal menyiapkan terminal Kasir lokal Server: " + e.getMessage());
        }
    }

    /** Wi-Fi/hotspot IPv4 first; Android cellular (rmnet/ccmni) and VPN interfaces are not
     * useful as a LAN address for another phone or laptop on the same Wi-Fi network. */
    private java.util.List<String> localIpv4Addresses() {
        java.util.Map<Integer, java.util.List<String>> ranked = new java.util.TreeMap<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface network = interfaces.nextElement();
                if (!network.isUp() || network.isLoopback()) continue;
                String name = String.valueOf(network.getName()).toLowerCase(java.util.Locale.ROOT);
                if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("pdp") ||
                    name.startsWith("tun") || name.startsWith("tap") || name.startsWith("dummy") || name.equals("lo")) continue;
                int priority;
                if (name.startsWith("wlan") || name.startsWith("swlan") || name.startsWith("wifi") ||
                    name.startsWith("ap") || name.contains("softap") || name.startsWith("wfx")) priority = 0;
                else if (name.startsWith("eth") || name.startsWith("usb")) priority = 1;
                else priority = 5;
                Enumeration<InetAddress> addresses = network.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress address = addresses.nextElement();
                    if (address.isLoopbackAddress() || address.isLinkLocalAddress() || !(address instanceof java.net.Inet4Address)) continue;
                    ranked.computeIfAbsent(priority, k -> new java.util.ArrayList<>()).add(address.getHostAddress());
                }
            }
        } catch (Exception ignored) {}
        java.util.LinkedHashSet<String> unique = new java.util.LinkedHashSet<>();
        for (java.util.List<String> group : ranked.values()) for (String ip : group) unique.add(ip);
        return new java.util.ArrayList<>(unique);
    }

    private String localIpv4() {
        java.util.List<String> addresses = localIpv4Addresses();
        return addresses.isEmpty() ? "" : addresses.get(0);
    }

    /** Replace employee credentials from the Server app's employee master.
     * PIN hash is retained for compatibility; the agreed local cashier login verifies pin_plain.
     */
    @PluginMethod public void setMasterData(PluginCall call) {
        JSObject input = call.getObject("data", new JSObject());
        JSONArray stockDeltas = call.getArray("stockDeltas");
        if (stockDeltas == null) stockDeltas = new JSONArray();
        SQLiteDatabase w = db.getWritableDatabase();
        try {
            JSONObject data = new JSONObject(input.toString());
            java.util.Set<String> existingServerProductIds = new java.util.HashSet<>();
            w.beginTransaction();
            try {
                // Read and merge the latest inventory inside the same write transaction so a
                // concurrent checkout cannot be overwritten by a stale master-data publication.
                String oldText = null;
                try (Cursor c = w.rawQuery("SELECT payload FROM master_data WHERE id=1", null)) {
                    if (c.moveToFirst()) oldText = c.getString(0);
                }
                if (oldText != null) {
                    JSONArray oldProducts = new JSONObject(oldText).optJSONArray("products");
                    JSONArray newProducts = data.optJSONArray("products");
                    if (oldProducts != null && newProducts != null) {
                        Map<String, JSONObject> oldById = new java.util.HashMap<>();
                        for (int i=0; i<oldProducts.length(); i++) {
                            JSONObject product = oldProducts.getJSONObject(i);
                            String productId = product.optString("id", "");
                            oldById.put(productId, product);
                            existingServerProductIds.add(productId);
                        }
                        for (int i=0; i<newProducts.length(); i++) {
                            JSONObject product = newProducts.getJSONObject(i);
                            JSONObject previous = oldById.get(product.optString("id", ""));
                            if (previous != null) {
                                if (previous.opt("stock") != null) product.put("stock", previous.optDouble("stock", 0));
                                if (previous.optJSONArray("locations") != null) product.put("locations", previous.optJSONArray("locations"));
                            }
                        }
                    }
                }

                JSONArray products = data.optJSONArray("products");
                for (int i=0; i<stockDeltas.length(); i++) {
                    JSONObject delta = stockDeltas.getJSONObject(i);
                    String opId = delta.optString("opId", "");
                    if (opId.isEmpty()) continue;
                    try (Cursor applied = w.query("stock_ops", new String[]{"op_id"}, "op_id=?", new String[]{opId}, null, null, null)) {
                        if (applied.moveToFirst()) continue;
                    }
                    String productId = delta.optString("productId", "");
                    String rackId = delta.optString("rackId", "");
                    double amount = delta.optDouble("delta", 0);
                    JSONObject product = null;
                    if (products != null) for (int j=0; j<products.length(); j++) {
                        JSONObject candidate = products.getJSONObject(j);
                        if (productId.equals(candidate.optString("id", ""))) { product = candidate; break; }
                    }
                    if (product == null) throw new IllegalStateException("Produk untuk mutasi stok tidak ditemukan: " + productId);

                    // Existing products start from the latest Server stock, then receive a delta.
                    // New products already carry their current stock in the incoming master snapshot.
                    if (existingServerProductIds.contains(productId)) {
                        JSONArray locations = product.optJSONArray("locations");
                        if (locations == null) locations = new JSONArray();
                        JSONObject location = null;
                        for (int j=0; j<locations.length(); j++) {
                            JSONObject candidate = locations.getJSONObject(j);
                            if (rackId.equals(candidate.optString("rackId", ""))) { location = candidate; break; }
                        }
                        if (location == null) { location = new JSONObject().put("rackId", rackId).put("qty", 0); locations.put(location); }
                        double next = location.optDouble("qty", 0) + amount;
                        if (next < -0.000001) throw new IllegalStateException("Stok Server tidak mencukupi untuk mutasi " + product.optString("name", productId));
                        location.put("qty", Math.max(0, next));
                        double totalStock = 0;
                        for (int j=0; j<locations.length(); j++) totalStock += locations.getJSONObject(j).optDouble("qty", 0);
                        product.put("locations", locations).put("stock", totalStock);
                    }
                    android.content.ContentValues op = new android.content.ContentValues();
                    op.put("op_id", opId); op.put("product_id", productId); op.put("rack_id", rackId);
                    op.put("delta", amount); op.put("created_at", System.currentTimeMillis());
                    w.insertWithOnConflict("stock_ops", null, op, SQLiteDatabase.CONFLICT_IGNORE);
                }
                w.execSQL("INSERT OR REPLACE INTO master_data(id,payload,updated_at) VALUES(1,?,?)",
                    new Object[]{data.toString(), System.currentTimeMillis()});
                w.setTransactionSuccessful();
            } finally { w.endTransaction(); }
            broadcastEvent(new JSONObject().put("type", "master_data_updated").put("updatedAt", System.currentTimeMillis()));
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) { call.reject("Gagal menyimpan master data Server: " + e.getMessage()); }
    }

    /** Local-only operational snapshot for the Server UI after app restart. */
    /** Server-side emergency release for a cashier device that was lost or force-stopped. */
    @PluginMethod public void forceUnlockCashier(PluginCall call) {
        String nik=call.getString("nik", "").trim();
        if(nik.isEmpty()){ call.reject("NIK wajib diisi."); return; }
        SQLiteDatabase w=db.getWritableDatabase(); JSONObject releasedShift=null; w.beginTransaction();
        try {
            try(Cursor c=w.query("cashier_shifts",new String[]{"payload"},"nik=? AND status='open'",new String[]{nik},null,null,null)) {
                if(c.moveToFirst()) { releasedShift=new JSONObject(c.getString(0)); }
            }
            w.delete("cashier_sessions","nik=?",new String[]{nik});
            if(releasedShift!=null) {
                releasedShift.put("closed",true); releasedShift.put("forceReleased",true);
                releasedShift.put("closeDate",new java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).format(new java.util.Date()));
                releasedShift.put("note","Sesi dilepaskan Admin melalui Server. Setoran perlu direkonsiliasi.");
                android.content.ContentValues cv=new android.content.ContentValues(); cv.put("status","released"); cv.put("closed_payload",releasedShift.toString());
                w.update("cashier_shifts",cv,"nik=? AND status='open'",new String[]{nik});
            }
            w.setTransactionSuccessful();
        } catch(Exception e){ call.reject("Gagal melepaskan kunci NIK: "+e.getMessage()); return; }
        finally { w.endTransaction(); }
        if (releasedShift != null) {
            try {
                // JSONObject.put() declares JSONException on Android. Keep the
                // notification construction inside this checked-exception guard.
                JSONObject event = new JSONObject();
                event.put("type", "shift_released");
                event.put("shift", releasedShift);
                broadcastEvent(event);

                JSObject listenerPayload = new JSObject();
                listenerPayload.put("shift", releasedShift.toString());
                listenerPayload.put("status", "released");
                notifyListeners("serverShiftChanged", listenerPayload);
            } catch (Exception e) {
                // The database lock has already been released. A notification
                // failure must not make the caller believe the unlock failed.
                android.util.Log.w("PosMiniServer", "Gagal mengirim notifikasi pelepasan sesi", e);
            }
        }
        call.resolve(new JSObject().put("ok",true).put("nik",nik).put("released",true));
    }

    @PluginMethod public void getServerSnapshot(PluginCall call) {
        try {
            SQLiteDatabase r = db.getReadableDatabase();
            JSONObject master = new JSONObject(); long masterUpdatedAt = 0;
            try (Cursor c = r.rawQuery("SELECT payload,updated_at FROM master_data WHERE id=1", null)) {
                if (c.moveToFirst()) { master = new JSONObject(c.getString(0)); masterUpdatedAt = c.getLong(1); }
            }
            JSONArray sales = new JSONArray();
            JSONArray transactions = new JSONArray();
            try (Cursor c = r.query("transactions", new String[]{"client_id","cashier_nik","device_id","created_at","payload"}, null, null, null, null, "_id DESC")) {
                while (c.moveToNext()) {
                    try {
                        JSONObject payload = new JSONObject(c.getString(4)); sales.put(payload);
                        transactions.put(new JSONObject().put("clientId", c.getString(0)).put("cashierNik", c.getString(1))
                            .put("deviceId", c.getString(2)).put("createdAt", c.getString(3)).put("payload", payload));
                    } catch (Exception ignored) {}
                }
            }
            JSONArray shifts = new JSONArray(); JSONArray storedShifts = new JSONArray();
            try (Cursor c = r.query("cashier_shifts", new String[]{"shift_id","nik","device_id","opened_at","status","payload","closed_payload"}, null, null, null, null, "opened_at DESC")) {
                while (c.moveToNext()) {
                    JSONObject opened; try { opened = new JSONObject(c.getString(5)); } catch (Exception ignored) { opened = new JSONObject(); }
                    JSONObject closed = null; if (c.getString(6) != null) { try { closed = new JSONObject(c.getString(6)); } catch (Exception ignored) {} }
                    JSONObject row = new JSONObject().put("opened", opened).put("status", c.getString(4));
                    if (closed != null) row.put("closed", closed);
                    shifts.put(row);
                    JSONObject record = new JSONObject().put("shiftId", c.getString(0)).put("nik", c.getString(1))
                        .put("deviceId", c.getString(2)).put("openedAt", c.getLong(3)).put("status", c.getString(4)).put("opened", opened);
                    if (closed != null) record.put("closed", closed);
                    storedShifts.put(record);
                }
            }
            JSONArray stockOps = new JSONArray();
            try (Cursor c = r.query("stock_ops", new String[]{"op_id","product_id","rack_id","delta","created_at"}, null, null, null, null, "created_at ASC")) {
                while (c.moveToNext()) stockOps.put(new JSONObject().put("opId", c.getString(0)).put("productId", c.getString(1))
                    .put("rackId", c.getString(2)).put("delta", c.getDouble(3)).put("createdAt", c.getLong(4)));
            }
            JSONArray activeLocks = new JSONArray();
            try (Cursor c = r.rawQuery(
                "SELECT s.nik,s.device_id,s.created_at,e.name FROM cashier_sessions s LEFT JOIN employees e ON e.nik=s.nik ORDER BY s.created_at DESC", null)) {
                while (c.moveToNext()) activeLocks.put(new JSONObject().put("nik", c.getString(0)).put("deviceId", c.getString(1))
                    .put("createdAt", c.getLong(2)).put("name", c.isNull(3) ? "Kasir" : c.getString(3)));
            }
            JSONObject serverData = new JSONObject().put("storeId", storeId()).put("masterData", master).put("masterUpdatedAt", masterUpdatedAt)
                .put("transactions", transactions).put("stockOps", stockOps).put("shifts", storedShifts);
            JSObject out = new JSObject(); out.put("masterData", master); out.put("sales", sales); out.put("shifts", shifts);
            out.put("activeLocks", activeLocks); out.put("serverData", serverData);
            call.resolve(out);
        } catch (Exception e) { call.reject("Gagal membaca data lengkap Server: " + e.getMessage()); }
    }

    @PluginMethod public void restoreServerBackupSnapshot(PluginCall call) {
        String raw = call.getString("snapshotJson", "");
        if (raw.isEmpty()) { call.reject("Data backup Server kosong."); return; }
        try {
            JSONObject snapshot = new JSONObject(raw);
            JSONObject master = snapshot.optJSONObject("masterData");
            if (master == null) throw new IllegalArgumentException("Master data Server tidak valid.");
            JSONArray transactions = snapshot.optJSONArray("transactions"); if (transactions == null) transactions = new JSONArray();
            JSONArray stockOps = snapshot.optJSONArray("stockOps"); if (stockOps == null) stockOps = new JSONArray();
            JSONArray shifts = snapshot.optJSONArray("shifts"); if (shifts == null) shifts = new JSONArray();
            if (transactions.length() > 1000000 || stockOps.length() > 2000000 || shifts.length() > 100000)
                throw new IllegalArgumentException("Jumlah data Server pada backup melebihi batas.");
            SQLiteDatabase w = db.getWritableDatabase(); w.beginTransaction();
            try {
                w.delete("transactions", null, null); w.delete("stock_ops", null, null); w.delete("cashier_shifts", null, null);
                w.delete("cashier_sessions", null, null); w.delete("devices", null, null); w.delete("employees", null, null);
                w.delete("master_data", null, null);
                android.content.ContentValues masterValues = new android.content.ContentValues();
                masterValues.put("id", 1); masterValues.put("payload", master.toString());
                masterValues.put("updated_at", snapshot.optLong("masterUpdatedAt", System.currentTimeMillis()));
                w.insertOrThrow("master_data", null, masterValues);
                for (int i=0; i<transactions.length(); i++) {
                    JSONObject row=transactions.getJSONObject(i), payload=row.optJSONObject("payload");
                    if(payload==null) throw new IllegalArgumentException("Payload transaksi Server tidak valid.");
                    String clientId=row.optString("clientId", payload.optString("clientTransactionId", payload.optString("id", "")));
                    if(clientId.isEmpty()) throw new IllegalArgumentException("ID transaksi Server tidak tersedia.");
                    android.content.ContentValues cv=new android.content.ContentValues(); cv.put("client_id",clientId);
                    cv.put("cashier_nik",row.optString("cashierNik",payload.optString("nik","")));
                    cv.put("device_id",row.optString("deviceId","")); cv.put("created_at",row.optString("createdAt",payload.optString("createdAt","")));
                    cv.put("payload",payload.toString()); w.insertOrThrow("transactions",null,cv);
                }
                for (int i=0; i<stockOps.length(); i++) {
                    JSONObject row=stockOps.getJSONObject(i); String opId=row.optString("opId","");
                    if(opId.isEmpty()) throw new IllegalArgumentException("ID operasi stok Server tidak tersedia.");
                    android.content.ContentValues cv=new android.content.ContentValues(); cv.put("op_id",opId); cv.put("product_id",row.optString("productId",""));
                    cv.put("rack_id",row.optString("rackId","")); cv.put("delta",row.optDouble("delta",0)); cv.put("created_at",row.optLong("createdAt",0));
                    w.insertOrThrow("stock_ops",null,cv);
                }
                for (int i=0; i<shifts.length(); i++) {
                    JSONObject row=shifts.getJSONObject(i), opened=row.optJSONObject("opened"); if(opened==null) opened=new JSONObject();
                    String shiftId=row.optString("shiftId",opened.optString("id","")); if(shiftId.isEmpty()) throw new IllegalArgumentException("ID shift Server tidak tersedia.");
                    android.content.ContentValues cv=new android.content.ContentValues(); cv.put("shift_id",shiftId);
                    cv.put("nik",row.optString("nik",opened.optString("nik",""))); cv.put("device_id",row.optString("deviceId",opened.optString("deviceId","")));
                    cv.put("opened_at",row.optLong("openedAt",0)); cv.put("status",row.optString("status",row.optJSONObject("closed")!=null?"closed":"open"));
                    cv.put("payload",opened.toString()); JSONObject closed=row.optJSONObject("closed"); if(closed!=null)cv.put("closed_payload",closed.toString());
                    w.insertOrThrow("cashier_shifts",null,cv);
                }
                w.setTransactionSuccessful();
            } finally { w.endTransaction(); }
            String restoredStoreId=snapshot.optString("storeId", "");
            if(!restoredStoreId.isEmpty()) getContext().getSharedPreferences("umkm_server",android.content.Context.MODE_PRIVATE).edit().putString("store_id",restoredStoreId).apply();
            getContext().getSharedPreferences("umkm_server_terminal",android.content.Context.MODE_PRIVATE).edit().clear().apply();
            sessions.clear(); failedLogins.clear(); loginAttempts.clear(); pairingCodes.clear();
            call.resolve(new JSObject().put("ok",true).put("storeId",restoredStoreId).put("transactions",transactions.length()).put("stockOps",stockOps.length()).put("shifts",shifts.length()));
        } catch (Exception e) { call.reject("Gagal memulihkan data Server dari backup: " + e.getMessage()); }
    }

    @PluginMethod public void setEmployees(PluginCall call) {
        JSONArray employees = call.getArray("employees");
        if (employees == null) { call.reject("Data karyawan tidak tersedia."); return; }
        SQLiteDatabase w = db.getWritableDatabase();
        w.beginTransaction();
        try {
            // Preserve rate limits for unchanged credentials. Clear a user's temporary
            // lockout only when that user's authoritative credential record changes.
            java.util.Map<String, String> previous = new java.util.HashMap<>();
            try (Cursor c = w.query("employees", new String[]{"nik", "name", "pin_plain", "active"}, null, null, null, null, null)) {
                while (c.moveToNext()) previous.put(c.getString(0), c.getString(1).length() + ":" + c.getString(1) + ":" + c.getString(2).length() + ":" + c.getString(2) + ":" + c.getInt(3));
            }
            java.util.Set<String> nextNiks = new java.util.HashSet<>();
            java.util.Set<String> changedNiks = new java.util.HashSet<>();
            w.delete("employees", null, null);
            for (int i=0; i<employees.length(); i++) {
                JSONObject e = employees.getJSONObject(i);
                String nik = e.optString("nik", "").trim();
                String pin = e.optString("pin", "");
                if (nik.isEmpty() || pin.isEmpty()) continue;
                String name = e.optString("name", nik);
                int active = e.optBoolean("active", true) ? 1 : 0;
                nextNiks.add(nik);
                String fingerprint = name.length() + ":" + name + ":" + pin.length() + ":" + pin + ":" + active;
                if (!fingerprint.equals(previous.get(nik))) changedNiks.add(nik);
                byte[] salt = new byte[16]; new SecureRandom().nextBytes(salt);
                byte[] hash = hashPin(pin, salt);
                android.content.ContentValues cv = new android.content.ContentValues();
                cv.put("nik", nik); cv.put("name", name);
                cv.put("salt", Base64.encodeToString(salt, Base64.NO_WRAP));
                cv.put("pin_hash", Base64.encodeToString(hash, Base64.NO_WRAP));
                cv.put("pin_plain", pin); // PIN kasir disimpan lokal pada Server sesuai keputusan pemilik aplikasi.
                cv.put("active", active);
                w.insertWithOnConflict("employees", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            }
            for (String oldNik : previous.keySet()) if (!nextNiks.contains(oldNik)) changedNiks.add(oldNik);
            w.setTransactionSuccessful();
            for (String changedNik : changedNiks) { failedLogins.remove(changedNik); loginAttempts.remove(changedNik); }
            call.resolve(new JSObject().put("ok", true).put("count", nextNiks.size()));
        } catch (Exception ex) { call.reject("Gagal memperbarui akun karyawan: " + ex.getMessage()); }
        finally { w.endTransaction(); }
    }

    private byte[] hashPin(String pin, byte[] salt) throws Exception {
        // PBKDF2-HMAC-SHA256 is implemented with the Android API-1 HmacSHA256
        // primitive. SecretKeyFactory's PBKDF2WithHmacSHA256 is only available
        // from API 26 on some Android providers, while this app supports API 24+.
        return Pbkdf2Sha256.derive(pin.toCharArray(), salt, 120000, 256);
    }

    private void handle(Socket socket) {
        try {
            final Socket s = socket;
            s.setSoTimeout(8000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int state=0, b;
            while ((b=in.read())!=-1) { head.write(b); state = (state==0&&b==13)?1:(state==1&&b==10)?2:(state==2&&b==13)?3:(state==3&&b==10)?4:0; if(state==4)break; if(head.size()>16384) throw new Exception("Header terlalu besar"); }
            String header = head.toString("UTF-8");
            String[] lines = header.split("\r\n"); if(lines.length==0)return;
            String[] first=lines[0].split(" "); if(first.length<2)return;
            String method=first[0], path=first[1]; int length=0;
            String authorization="", deviceToken="", websocketKey="";
            boolean websocketUpgrade=false;
            for(String line:lines) {
                String lower=line.toLowerCase(java.util.Locale.ROOT);
                if(lower.startsWith("content-length:")) length=Integer.parseInt(line.substring(15).trim());
                else if(lower.startsWith("authorization:")) authorization=line.substring(14).trim();
                else if(lower.startsWith("x-device-token:")) deviceToken=line.substring(15).trim();
                else if(lower.startsWith("upgrade:") && lower.contains("websocket")) websocketUpgrade=true;
                else if(lower.startsWith("sec-websocket-key:")) websocketKey=line.substring(18).trim();
            }
            if (websocketUpgrade && "/ws".equals(path.split("\\?")[0])) {
                String query = path.contains("?") ? path.substring(path.indexOf('?') + 1) : "";
                for (String part : query.split("&")) if (part.startsWith("token=")) deviceToken = java.net.URLDecoder.decode(part.substring(6), "UTF-8");
                if (websocketKey.isEmpty() || !isPairedDevice(deviceToken)) { s.close(); return; }
                String accept = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest((websocketKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
                BufferedOutputStream wsOut = new BufferedOutputStream(s.getOutputStream());
                wsOut.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                wsOut.flush(); websocketClients.put(deviceToken, s); return;
            }
            if(length<0||length>2_000_000) throw new Exception("Payload tidak valid");
            byte[] body=new byte[length]; int off=0; while(off<length){int n=in.read(body,off,length-off);if(n<0)break;off+=n;}
            JSONObject request = length == 0 ? new JSONObject() : new JSONObject(new String(body,StandardCharsets.UTF_8));
            JSONObject response;
            int status=200;
            if("OPTIONS".equals(method)) { response=new JSONObject().put("ok",true); status=204; }
            else if("GET".equals(method)&&"/api/v1/health".equals(path)) response=new JSONObject().put("ok",true).put("service","UMKM POS Server").put("androidSdk",Build.VERSION.SDK_INT).put("storeId",storeId()).put("port",port).put("bindAddress",running?"0.0.0.0":"127.0.0.1").put("ipAddress",localIpv4()).put("ipAddresses",new JSONArray(localIpv4Addresses()));
            else if("GET".equals(method)&&"/api/v1/devices".equals(path)) {
                response=isServerTerminalDeviceToken(deviceToken) ? listDevices() : new JSONObject().put("ok",false).put("httpStatus",401).put("error","Akses daftar perangkat hanya tersedia dari Server.");
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else if("POST".equals(method)&&"/api/v1/devices/rename".equals(path)) {
                response=renamePairedDevice(request,deviceToken); if(!response.optBoolean("ok")) status=response.optInt("httpStatus",400);
            }
            else if("POST".equals(method)&&"/api/v1/devices/remove".equals(path)) {
                response=removePairedDevice(request,deviceToken); if(!response.optBoolean("ok")) status=response.optInt("httpStatus",400);
            }
            else if("POST".equals(method)&&"/api/v1/devices/heartbeat".equals(path)) response=heartbeat(deviceToken);
            else if("GET".equals(method)&&"/api/v1/master-data".equals(path)) response=getMasterData(deviceToken);
            else if("GET".equals(method)&&"/api/v1/stock".equals(path)) response=getStockSnapshot(deviceToken);
            else if("GET".equals(method)&&"/api/v1/employees".equals(path)) response=listEmployees(deviceToken);
            else if("POST".equals(method)&&"/api/v1/pair/claim".equals(path)) {
                response=claimPairing(request);
                if(!response.optBoolean("ok")) status=403;
            }
            else if("POST".equals(method)&&"/api/v1/auth/login".equals(path)) {
                response=login(request, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else if("POST".equals(method)&&"/api/v1/auth/logout".equals(path)) {
                response=logout(authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else if("POST".equals(method)&&"/api/v1/shifts/status".equals(path)) {
                response=shiftStatus(request, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",400);
            }
            else if("POST".equals(method)&&"/api/v1/shifts/open".equals(path)) {
                response=openShift(request, authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else if("POST".equals(method)&&"/api/v1/shifts/close".equals(path)) {
                response=closeShift(request, authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else if("POST".equals(method)&&"/api/v1/transactions/checkout".equals(path)) {
                response=checkoutTransaction(request, authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",400);
            }
            else if("POST".equals(method)&&"/api/v1/production/commit".equals(path)) {
                response=commitProductionTransaction(request, authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",400);
            }
            else if("POST".equals(method)&&"/api/v1/sync/transactions".equals(path)) {
                response=sync(request, authorization, deviceToken);
                if(!response.optBoolean("ok")) status=response.optInt("httpStatus",401);
            }
            else { status=404; response=new JSONObject().put("ok",false).put("error","Endpoint tidak ditemukan"); }
            byte[] bytes=response.toString().getBytes(StandardCharsets.UTF_8);
            BufferedOutputStream out=new BufferedOutputStream(s.getOutputStream());
            String reason=status==200?"OK":status==204?"No Content":status==401?"Unauthorized":status==404?"Not Found":"Error";
            // Capacitor WebView may call a local-network HTTP server from a secure app origin.
            // Allow CORS preflight, including Chromium's Private Network Access preflight.
            String corsHeaders = "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: Content-Type, Authorization, X-Device-Token\r\n"
                + "Access-Control-Allow-Private-Network: true\r\n"
                + "Access-Control-Max-Age: 600\r\n"
                + "Vary: Origin, Access-Control-Request-Method, Access-Control-Request-Headers\r\n";
            out.write(("HTTP/1.1 "+status+" "+reason+"\r\nContent-Type: application/json; charset=utf-8\r\n"+corsHeaders+"Connection: close\r\nContent-Length: "+(status==204?0:bytes.length)+"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            if(status!=204) out.write(bytes); out.flush(); s.close();
        } catch (Exception e) {
            try {
                byte[] eb = new JSONObject().put("ok", false).put("error", "SERVER_ERROR").put("message", String.valueOf(e.getMessage())).toString().getBytes(StandardCharsets.UTF_8);
                java.io.OutputStream o = socket.getOutputStream();
                o.write(("HTTP/1.1 400 Bad Request\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\nContent-Length: " + eb.length + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                o.write(eb); o.flush();
            } catch (Exception ignored) { }
        }
    }

    private JSONObject claimPairing(JSONObject req) throws Exception {
        String code = req.optString("pairingCode", "").trim().toUpperCase();
        Long expiry = pairingCodes.remove(code);
        if (expiry == null) {
            return new JSONObject().put("ok", false).put("error", "PAIRING_CODE_INVALID").put("message", "Kode pairing salah atau sudah dipakai");
        }
        if (expiry < System.currentTimeMillis()) {
            return new JSONObject().put("ok", false).put("error", "PAIRING_CODE_EXPIRED").put("message", "Kode pairing sudah kedaluwarsa");
        }
        byte[] tokenBytes = new byte[32];
        secureRandom.nextBytes(tokenBytes);
        String token = Base64.encodeToString(tokenBytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String deviceId = UUID.randomUUID().toString();
        android.content.ContentValues values = new android.content.ContentValues();
        values.put("device_id", deviceId);
        values.put("device_name", req.optString("deviceName", "UMKM POS Kasir"));
        values.put("token_hash", sha256(token));
        values.put("active", 1);
        values.put("last_seen", System.currentTimeMillis());
        db.getWritableDatabase().insertWithOnConflict("devices", null, values, SQLiteDatabase.CONFLICT_REPLACE);
        return new JSONObject().put("ok", true).put("paired", true).put("storeId", storeId()).put("deviceId", deviceId).put("deviceToken", token);
    }


    /** Store ID unik, dibuat sekali oleh Server dan disimpan permanen. */
    private synchronized String storeId() {
        android.content.SharedPreferences sp = getContext().getSharedPreferences("umkm_server", android.content.Context.MODE_PRIVATE);
        String id = sp.getString("store_id", null);
        if (id == null) { id = "STORE-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase(); sp.edit().putString("store_id", id).apply(); }
        return id;
    }

    private String sha256(String input) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(digest, Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private boolean isServerTerminalDeviceToken(String token) {
        if (token == null || token.isEmpty()) return false;
        try (Cursor c = db.getReadableDatabase().query("devices", new String[]{"device_id"},
                "token_hash=? AND active=1", new String[]{sha256(token)}, null, null, null)) {
            return c.moveToFirst() && c.getString(0) != null && c.getString(0).startsWith("SERVER-LOCAL-");
        } catch (Exception e) { return false; }
    }

    private JSONObject renamePairedDevice(JSONObject req, String token) throws Exception {
        if (!isServerTerminalDeviceToken(token)) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Akses pengelolaan perangkat hanya tersedia dari Server.");
        String deviceId=req.optString("deviceId","").trim(), name=req.optString("deviceName","").trim();
        if(deviceId.isEmpty() || name.isEmpty() || name.length()>40 || deviceId.startsWith("SERVER-LOCAL-"))
            return new JSONObject().put("ok",false).put("httpStatus",400).put("error","ID dan nama perangkat wajib diisi (maksimal 40 karakter).");
        android.content.ContentValues cv=new android.content.ContentValues(); cv.put("device_name",name);
        int changed=db.getWritableDatabase().update("devices",cv,"device_id=? AND active=1",new String[]{deviceId});
        if(changed!=1) return new JSONObject().put("ok",false).put("httpStatus",404).put("error","Perangkat aktif tidak ditemukan.");
        JSONObject event=new JSONObject().put("type","device_renamed").put("deviceId",deviceId).put("deviceName",name); broadcastEvent(event);
        return new JSONObject().put("ok",true).put("deviceId",deviceId).put("deviceName",name);
    }

    private JSONObject removePairedDevice(JSONObject req, String token) throws Exception {
        if (!isServerTerminalDeviceToken(token)) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Akses pengelolaan perangkat hanya tersedia dari Server.");
        String deviceId=req.optString("deviceId","").trim();
        if(deviceId.isEmpty() || deviceId.startsWith("SERVER-LOCAL-")) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","Perangkat yang dipilih tidak dapat dihapus.");
        SQLiteDatabase w=db.getWritableDatabase(); w.beginTransaction();
        try {
            try(Cursor active=w.query("cashier_shifts",new String[]{"shift_id"},"device_id=? AND status='open'",new String[]{deviceId},null,null,null)) {
                if(active.moveToFirst()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Perangkat masih memiliki shift aktif. Tutup shift terlebih dahulu sebelum menghapus perangkat.");
            }
            android.content.ContentValues cv=new android.content.ContentValues(); cv.put("active",0);
            int changed=w.update("devices",cv,"device_id=? AND active=1",new String[]{deviceId});
            if(changed!=1) return new JSONObject().put("ok",false).put("httpStatus",404).put("error","Perangkat aktif tidak ditemukan.");
            // Revoke any orphaned login token after confirming that no active shift remains.
            w.delete("cashier_sessions","device_id=?",new String[]{deviceId});
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        broadcastEvent(new JSONObject().put("type","device_removed").put("deviceId",deviceId));
        return new JSONObject().put("ok",true).put("deviceId",deviceId).put("removed",true);
    }

    private JSONObject listDevices() throws Exception {
        JSONArray rows = new JSONArray();
        try (Cursor c = db.getReadableDatabase().query("devices", new String[]{"device_id","device_name","active","last_seen"}, "active=1", null, null, null, "device_name COLLATE NOCASE ASC")) {
            while (c.moveToNext()) {
                String id = c.getString(0), name = c.getString(1);
                if (id != null && id.startsWith("SERVER-LOCAL-")) continue;
                long seen = c.isNull(3) ? 0L : c.getLong(3);
                boolean online = seen > 0 && System.currentTimeMillis() - seen <= 45000L;
                rows.put(new JSONObject().put("deviceId", id).put("deviceName", name)
                    .put("active", c.getInt(2) == 1).put("online", online).put("lastSeen", seen));
            }
        }
        return new JSONObject().put("ok", true).put("devices", rows);
    }

    private JSONObject heartbeat(String token) throws Exception {
        if (!isPairedDevice(token)) return new JSONObject().put("ok", false).put("httpStatus", 403).put("error", "Perangkat tidak terdaftar");
        return new JSONObject().put("ok", true).put("serverTime", System.currentTimeMillis());
    }

    private JSONObject getMasterData(String token) throws Exception {
        if (!isPairedDevice(token)) return new JSONObject().put("ok", false).put("httpStatus", 403).put("error", "Perangkat tidak terdaftar");
        try (Cursor c = db.getReadableDatabase().rawQuery("SELECT payload,updated_at FROM master_data WHERE id=1", null)) {
            if (!c.moveToFirst()) return new JSONObject().put("ok", true).put("data", new JSONObject()).put("updatedAt", 0);
            return new JSONObject().put("ok", true).put("data", new JSONObject(c.getString(0))).put("updatedAt", c.getLong(1));
        }
    }

    private JSONObject getStockSnapshot(String token) throws Exception {
        if(!isPairedDevice(token)) return new JSONObject().put("ok",false).put("httpStatus",403).put("error","Perangkat tidak terdaftar");
        JSONArray rows = new JSONArray();
        try(Cursor c=db.getReadableDatabase().rawQuery("SELECT payload FROM master_data WHERE id=1",null)) {
            if(c.moveToFirst()) {
                JSONArray products=new JSONObject(c.getString(0)).optJSONArray("products");
                if(products!=null) for(int i=0;i<products.length();i++) {
                    JSONObject p=products.getJSONObject(i); rows.put(new JSONObject().put("id",p.optString("id","")).put("stock",p.optDouble("stock",0)).put("locations",p.optJSONArray("locations")==null?new JSONArray():p.optJSONArray("locations")));
                }
            }
        }
        return new JSONObject().put("ok",true).put("products",rows).put("updatedAt",System.currentTimeMillis());
    }

    private JSONObject listEmployees(String token) throws Exception {
        if (!isPairedDevice(token)) return new JSONObject().put("ok", false).put("httpStatus", 403).put("error", "Perangkat tidak terdaftar");
        JSONArray rows = new JSONArray();
        try (Cursor c = db.getReadableDatabase().query("employees", new String[]{"nik","name","active"}, null, null, null, null, "name COLLATE NOCASE ASC")) {
            while (c.moveToNext()) rows.put(new JSONObject().put("nik", c.getString(0)).put("name", c.getString(1)).put("active", c.getInt(2) == 1));
        }
        return new JSONObject().put("ok", true).put("employees", rows);
    }

    private void broadcastEvent(JSONObject event) {
        byte[] payload = event.toString().getBytes(StandardCharsets.UTF_8);
        ByteArrayOutputStream frame = new ByteArrayOutputStream();
        frame.write(0x81);
        if (payload.length < 126) frame.write(payload.length);
        else if (payload.length <= 65535) { frame.write(126); frame.write((payload.length >> 8) & 255); frame.write(payload.length & 255); }
        else { return; }
        frame.write(payload, 0, payload.length);
        byte[] bytes = frame.toByteArray();
        for (Map.Entry<String, Socket> entry : websocketClients.entrySet()) {
            try { synchronized (entry.getValue()) { entry.getValue().getOutputStream().write(bytes); entry.getValue().getOutputStream().flush(); } }
            catch (Exception e) { websocketClients.remove(entry.getKey()); try { entry.getValue().close(); } catch (Exception ignored) {} }
        }
    }

    private boolean isPairedDevice(String token) {
        if (token == null || token.isEmpty()) return false;
        try (Cursor c = db.getReadableDatabase().query("devices", new String[]{"device_id"},
            "token_hash=? AND active=1", new String[]{sha256(token)}, null, null, null)) {
            if (!c.moveToFirst()) return false;
            android.content.ContentValues touch = new android.content.ContentValues();
            touch.put("last_seen", System.currentTimeMillis());
            db.getWritableDatabase().update("devices", touch, "device_id=?", new String[]{c.getString(0)});
            return true;
        } catch (Exception e) { return false; }
    }

    private JSONObject login(JSONObject req, String deviceToken) throws Exception {
        String deviceId = pairedDeviceId(deviceToken);
        if (deviceId == null) return new JSONObject().put("ok", false).put("httpStatus", 403)
            .put("error", "Perangkat Kasir belum dipasangkan dengan Server");
        String nik=req.optString("nik","").trim(), pin=req.optString("pin","");
        if(nik.isEmpty() || pin.isEmpty()) return new JSONObject().put("ok",false).put("error","NIK dan PIN wajib diisi");
        long now=System.currentTimeMillis();
        Long blockedUntil=failedLogins.get(nik);
        if(blockedUntil!=null && blockedUntil>now) return new JSONObject().put("ok",false).put("error","Terlalu banyak percobaan. Coba beberapa saat lagi.");
        SQLiteDatabase w=db.getWritableDatabase();
        String employeeName = null, token = null;
        w.beginTransaction();
        try {
            // BEGIN EXCLUSIVE serializes competing logins from different Kasir devices.
            try (Cursor c=w.query("employees",new String[]{"name","pin_plain","active"},"nik=?",new String[]{nik},null,null,null)) {
                if(!c.moveToFirst() || c.getInt(2)!=1 || !pin.equals(c.getString(1))) {
                    recordFailedLogin(nik, now);
                    return new JSONObject().put("ok", false).put("error", "NIK atau PIN tidak valid");
                }
                employeeName = c.getString(0);
            }
            try (Cursor active=w.query("cashier_sessions",new String[]{"device_id","expires_at"},"nik=?",new String[]{nik},null,null,null)) {
                if(active.moveToFirst()) {
                    long expires = active.isNull(1) ? Long.MAX_VALUE : active.getLong(1);
                    if(expires > now && !deviceId.equals(active.getString(0))) {
                        return new JSONObject().put("ok",false).put("httpStatus",409)
                            .put("error","NIK ini sedang digunakan pada perangkat Kasir lain. Logout dari perangkat tersebut terlebih dahulu.");
                    }
                }
            }
            byte[] tokenBytes=new byte[32]; new SecureRandom().nextBytes(tokenBytes);
            token=Base64.encodeToString(tokenBytes,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
            android.content.ContentValues cv=new android.content.ContentValues();
            cv.put("nik",nik); cv.put("device_id",deviceId); cv.put("session_token_hash",sha256(token));
            cv.put("created_at",now); cv.put("expires_at",Long.MAX_VALUE);
            w.insertWithOnConflict("cashier_sessions",null,cv,SQLiteDatabase.CONFLICT_REPLACE);
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        failedLogins.remove(nik); loginAttempts.remove(nik);
        sessions.put(token, Long.MAX_VALUE);
        return new JSONObject().put("ok",true).put("sessionToken",token).put("expiresAt",Long.MAX_VALUE)
            .put("employee",new JSONObject().put("nik",nik).put("name",employeeName).put("role","cashier"));
    }

    private String authorizedNik(String authorization, String deviceToken) throws Exception {
        if(authorization==null || !authorization.startsWith("Bearer ")) return null;
        String deviceId=pairedDeviceId(deviceToken); if(deviceId==null) return null;
        String token=authorization.substring(7).trim(); long now=System.currentTimeMillis();
        try(Cursor c=db.getReadableDatabase().query("cashier_sessions",new String[]{"nik","expires_at"},
                "device_id=? AND session_token_hash=?",new String[]{deviceId,sha256(token)},null,null,null)) {
            if(!c.moveToFirst()) return null;
            long exp=c.isNull(1)?0:c.getLong(1);
            if(exp<=now) { db.getWritableDatabase().delete("cashier_sessions","device_id=? AND session_token_hash=?",new String[]{deviceId,sha256(token)}); return null; }
            return c.getString(0);
        }
    }

    private JSONObject logout(String authorization, String deviceToken) throws Exception {
        String deviceId=pairedDeviceId(deviceToken);
        if(deviceId==null || deviceId.startsWith("SERVER-LOCAL-"))
            return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Token perangkat Kasir tidak valid.");
        SQLiteDatabase w=db.getWritableDatabase(); w.beginTransaction();
        try {
            try(Cursor active=w.query("cashier_shifts",new String[]{"shift_id"},"device_id=? AND status='open'",new String[]{deviceId},null,null,null)) {
                if(active.moveToFirst()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Tutup shift Kasir terlebih dahulu sebelum logout.");
            }
            w.delete("cashier_sessions","device_id=?",new String[]{deviceId});
            android.content.ContentValues deviceValues=new android.content.ContentValues();
            deviceValues.put("active",0); deviceValues.put("last_seen",System.currentTimeMillis());
            int changed=w.update("devices",deviceValues,"device_id=? AND active=1",new String[]{deviceId});
            if(changed!=1) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Perangkat Kasir sudah tidak terdaftar.");
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        if(authorization!=null && authorization.startsWith("Bearer ")) sessions.remove(authorization.substring(7).trim());
        Socket socket=websocketClients.remove(deviceToken); if(socket!=null){try{socket.close();}catch(Exception ignored){}}
        broadcastEvent(new JSONObject().put("type","device_removed").put("deviceId",deviceId).put("reason","cashier_logout"));
        return new JSONObject().put("ok",true).put("deviceId",deviceId).put("paired",false);
    }

    private JSONObject openShift(JSONObject req, String authorization, String deviceToken) throws Exception {
        String nik=authorizedNik(authorization,deviceToken), deviceId=pairedDeviceId(deviceToken);
        if(nik==null || deviceId==null) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Sesi Kasir tidak valid");
        JSONObject payload=req.optJSONObject("shift"); if(payload==null) payload=req;
        payload.remove("serverSessionToken");
        payload.put("deviceId", deviceId);
        String shiftId=payload.optString("id","");
        if(shiftId.isEmpty() || !nik.equals(payload.optString("nik",""))) return new JSONObject().put("ok",false).put("error","Data shift tidak valid");
        SQLiteDatabase w=db.getWritableDatabase(); w.beginTransaction();
        try {
            String currentNik=authorizedNik(authorization,deviceToken);
            if(currentNik==null || !currentNik.equals(nik)) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Sesi Kasir tidak valid");
            try(Cursor current=w.query("cashier_shifts",new String[]{"shift_id","payload"},"nik=? AND device_id=? AND status='open'",new String[]{nik,deviceId},null,null,null)) {
                if(current.moveToFirst() && !shiftId.equals(current.getString(0))) {
                    JSONObject existingShift=new JSONObject(current.getString(1));
                    return new JSONObject().put("ok",true).put("resumed",true).put("shift",existingShift).put("shiftId",current.getString(0));
                }
            }
            try(Cursor prior=w.query("cashier_shifts",new String[]{"status"},"shift_id=? AND nik=? AND device_id=?",new String[]{shiftId,nik,deviceId},null,null,null)) {
                if(prior.moveToFirst() && !"open".equals(prior.getString(0)))
                    return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Shift ini sudah ditutup. Silakan buat shift baru setelah login.");
            }
            android.content.ContentValues cv=new android.content.ContentValues(); cv.put("shift_id",shiftId); cv.put("nik",nik); cv.put("device_id",deviceId);
            cv.put("opened_at",System.currentTimeMillis()); cv.put("status","open"); cv.put("payload",payload.toString());
            w.insertWithOnConflict("cashier_shifts",null,cv,SQLiteDatabase.CONFLICT_REPLACE);
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        JSONObject event = new JSONObject().put("type","shift_opened").put("shift",payload);
        broadcastEvent(event); notifyListeners("serverShiftChanged", new JSObject().put("shift",payload.toString()).put("status","open"));
        return new JSONObject().put("ok",true).put("shiftId",shiftId);
    }

    private JSONObject closeShift(JSONObject req, String authorization, String deviceToken) throws Exception {
        JSONObject payload=req.optJSONObject("shift"); if(payload==null) payload=req;
        payload.remove("serverSessionToken");
        String shiftId=payload.optString("id",""); String requestedNik=payload.optString("nik","");
        String deviceId=pairedDeviceId(deviceToken);
        if(deviceId==null || shiftId.isEmpty() || requestedNik.isEmpty()) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Identitas perangkat atau shift tidak valid");
        payload.put("deviceId", deviceId);
        String nik=authorizedNik(authorization,deviceToken);
        if(nik==null) {
            // Idempotent replay: close may have committed on Server while its HTTP response was lost.
            try(Cursor prior=db.getReadableDatabase().query("cashier_shifts",new String[]{"status","closed_payload"},"shift_id=? AND nik=? AND device_id=?",new String[]{shiftId,requestedNik,deviceId},null,null,null)) {
                if(prior.moveToFirst() && ("closed".equals(prior.getString(0)) || "released".equals(prior.getString(0))))
                    return new JSONObject().put("ok",true).put("duplicate",true).put("shiftId",shiftId).put("lockReleased",true);
            }
            return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Sesi Kasir tidak valid");
        }
        if(!nik.equals(requestedNik)) return new JSONObject().put("ok",false).put("error","NIK tutup shift tidak sesuai sesi");
        String token=authorization.substring(7).trim();
        SQLiteDatabase w=db.getWritableDatabase(); w.beginTransaction();
        try {
            android.content.ContentValues cv=new android.content.ContentValues(); cv.put("status","closed"); cv.put("closed_payload",payload.toString());
            int changed=w.update("cashier_shifts",cv,"shift_id=? AND nik=? AND device_id=? AND status='open'",new String[]{shiftId,nik,deviceId});
            if(changed==0) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Shift Server tidak ditemukan atau sudah ditutup");
            int released=w.delete("cashier_sessions","nik=? AND device_id=? AND session_token_hash=?",new String[]{nik,deviceId,sha256(token)});
            if(released!=1) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Token sesi berubah. Shift belum dapat ditutup.");
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        sessions.remove(token);
        JSONObject event = new JSONObject().put("type","shift_closed").put("shift",payload);
        broadcastEvent(event); notifyListeners("serverShiftChanged", new JSObject().put("shift",payload.toString()).put("status","closed"));
        return new JSONObject().put("ok",true).put("shiftId",shiftId).put("lockReleased",true);
    }

    private JSONObject shiftStatus(JSONObject req, String deviceToken) throws Exception {
        String deviceId=pairedDeviceId(deviceToken);
        if(deviceId==null) return new JSONObject().put("ok",false).put("httpStatus",403).put("error","Perangkat tidak terdaftar");
        String shiftId=req.optString("shiftId", "").trim(), nik=req.optString("nik", "").trim();
        if(shiftId.isEmpty() || nik.isEmpty()) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","ID shift dan NIK wajib diisi");
        try(Cursor c=db.getReadableDatabase().query("cashier_shifts",new String[]{"status","payload","closed_payload"},"shift_id=? AND nik=? AND device_id=?",new String[]{shiftId,nik,deviceId},null,null,null)) {
            if(!c.moveToFirst()) return new JSONObject().put("ok",true).put("found",false).put("status","missing").put("shiftId",shiftId).put("nik",nik);
            String status=c.getString(0), raw=("open".equals(status)?c.getString(1):c.getString(2));
            JSONObject payload=raw==null?new JSONObject():new JSONObject(raw);
            return new JSONObject().put("ok",true).put("found",true).put("status",status).put("shift",payload).put("shiftId",shiftId).put("nik",nik);
        }
    }

    private JSONObject checkoutTransaction(JSONObject req, String authorization, String deviceToken) throws Exception {
        String nik=authorizedNik(authorization,deviceToken), deviceId=pairedDeviceId(deviceToken);
        if(nik==null || deviceId==null) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Sesi Kasir tidak valid atau telah berakhir");
        JSONObject sale=req.optJSONObject("sale"); if(sale==null) sale=req;
        String clientId=sale.optString("clientTransactionId",sale.optString("id",""));
        if(clientId.isEmpty() || !nik.equals(sale.optString("nik",""))) return new JSONObject().put("ok",false).put("error","Identitas transaksi tidak valid");
        JSONArray items=sale.optJSONArray("items"); if(items==null || items.length()==0) return new JSONObject().put("ok",false).put("error","Item transaksi kosong");
        SQLiteDatabase w=db.getWritableDatabase(); JSONObject committedSale=null, master=null; JSONArray changes=new JSONArray(); boolean duplicate=false;
        // SQLiteDatabase.beginTransaction() serializes writers on this database. The unique client_id
        // plus this transaction makes both inventory decrement and idempotency check atomic.
        w.beginTransaction();
        try {
            // Check idempotency before requiring an open shift: a retry after a lost HTTP response
            // must return the already-committed sale even if the cashier has since closed the shift.
            try(Cursor existing=w.query("transactions",new String[]{"payload","cashier_nik","device_id"},"client_id=?",new String[]{clientId},null,null,null)) {
                if(existing.moveToFirst()) {
                    committedSale=new JSONObject(existing.getString(0));
                    if(!nik.equals(existing.getString(1)) || !deviceId.equals(existing.getString(2))
                        || !sale.optString("sessionId","").equals(committedSale.optString("sessionId",""))
                        || !sale.optString("id","").equals(committedSale.optString("id",""))
                        || Math.abs(sale.optDouble("total",0)-committedSale.optDouble("total",0))>0.0001
                        || !items.toString().equals(committedSale.optJSONArray("items")==null?"":committedSale.optJSONArray("items").toString())
                        || !jsonArrayText(sale.optJSONArray("stockDeductions")).equals(jsonArrayText(committedSale.optJSONArray("stockDeductions"))))
                        return new JSONObject().put("ok",false).put("httpStatus",409).put("error","ID transaksi sudah digunakan dengan isi transaksi yang berbeda");
                    changes=committedSale.optJSONArray("_serverStockChanges"); if(changes==null)changes=new JSONArray(); duplicate=true;
                }
            }
            if(!duplicate) {
                try(Cursor activeShift=w.query("cashier_shifts",new String[]{"shift_id"},"shift_id=? AND nik=? AND device_id=? AND status='open'",new String[]{sale.optString("sessionId",""),nik,deviceId},null,null,null)) {
                    if(!activeShift.moveToFirst()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Shift Kasir tidak aktif di Server. Tutup dan buka kembali shift.");
                }
                String masterText=null;
                try(Cursor m=w.rawQuery("SELECT payload FROM master_data WHERE id=1",null)){if(m.moveToFirst())masterText=m.getString(0);}
                if(masterText==null) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Master produk Server belum tersedia");
                master=new JSONObject(masterText); JSONArray products=master.optJSONArray("products"); if(products==null)products=new JSONArray();
                for(int i=0;i<items.length();i++) {
                    JSONObject item=items.getJSONObject(i); double qty=item.optDouble("qty",0); if(qty<=0) return new JSONObject().put("ok",false).put("error","Jumlah produk tidak valid");
                    boolean isReturn=item.optBoolean("isReturn",false); String productId=isReturn?item.optString("idProduct",""):item.optString("id","");
                    JSONObject product=findProduct(products,productId); if(product==null) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Produk tidak ditemukan di Server: "+item.optString("name",productId));
                    JSONArray locations=product.optJSONArray("locations"); if(locations==null)locations=new JSONArray();
                    if(isReturn) {
                        if(locations.length()==0) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Lokasi stok retur tidak ditemukan untuk "+product.optString("name",productId));
                        JSONObject loc=locations.getJSONObject(0); double before=loc.optDouble("qty",0); loc.put("qty",before+qty);
                        changes.put(new JSONObject().put("productId",productId).put("productName",product.optString("name","")).put("rackId",loc.optString("rackId","")).put("in",qty).put("out",0));
                    } else {
                        double remaining=qty;
                        for(int j=0;j<locations.length() && remaining>0.000001;j++) {
                            JSONObject loc=locations.getJSONObject(j); double before=loc.optDouble("qty",0); if(before<=0)continue;
                            double take=Math.min(before,remaining); loc.put("qty",before-take); remaining-=take;
                            changes.put(new JSONObject().put("productId",productId).put("productName",product.optString("name","")).put("rackId",loc.optString("rackId","")).put("in",0).put("out",take));
                        }
                        if(remaining>0.000001) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Stok Server tidak cukup untuk "+product.optString("name",item.optString("name",productId))).put("available",qty-remaining).put("requested",qty);
                    }
                    double totalStock=0; for(int j=0;j<locations.length();j++) totalStock+=locations.getJSONObject(j).optDouble("qty",0); product.put("stock",totalStock); product.put("locations",locations);
                }
                JSONArray deductions=sale.optJSONArray("stockDeductions");
                if(deductions!=null) {
                    java.util.LinkedHashMap<String,Double> aggregate=new java.util.LinkedHashMap<>();
                    for(int i=0;i<deductions.length();i++) {
                        JSONObject entry=deductions.getJSONObject(i); String productId=entry.optString("productId",""); double qty=entry.optDouble("qty",0);
                        if(productId.isEmpty() || !Double.isFinite(qty) || qty<=0) return new JSONObject().put("ok",false).put("error","Kebutuhan stok add-on tidak valid");
                        aggregate.put(productId,aggregate.getOrDefault(productId,0d)+qty);
                    }
                    for(java.util.Map.Entry<String,Double> entry:aggregate.entrySet()) {
                        String productId=entry.getKey(); double qty=entry.getValue(); JSONObject product=findProduct(products,productId);
                        if(product==null) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Bahan add-on tidak ditemukan di Server: "+productId);
                        JSONArray locations=product.optJSONArray("locations"); if(locations==null)locations=new JSONArray(); double remaining=qty;
                        for(int j=0;j<locations.length() && remaining>0.000001;j++) {
                            JSONObject loc=locations.getJSONObject(j); double before=loc.optDouble("qty",0); if(before<=0)continue;
                            double take=Math.min(before,remaining); loc.put("qty",before-take); remaining-=take;
                            changes.put(new JSONObject().put("productId",productId).put("productName",product.optString("name","")).put("rackId",loc.optString("rackId","")).put("in",0).put("out",take));
                        }
                        if(remaining>0.000001) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Stok add-on Server tidak cukup untuk "+product.optString("name",productId)).put("available",qty-remaining).put("requested",qty);
                        double totalStock=0; for(int j=0;j<locations.length();j++)totalStock+=locations.getJSONObject(j).optDouble("qty",0);
                        product.put("stock",totalStock); product.put("locations",locations);
                    }
                }
                master.put("products",products);
                sale.put("_serverStockChanges",changes);
                committedSale=sale;
                // Commit inventory snapshot and sale record in the same SQLite transaction.
                w.execSQL("INSERT OR REPLACE INTO master_data(id,payload,updated_at) VALUES(1,?,?)",new Object[]{master.toString(),System.currentTimeMillis()});
                android.content.ContentValues cv=new android.content.ContentValues(); cv.put("client_id",clientId); cv.put("cashier_nik",nik); cv.put("device_id",deviceId); cv.put("created_at",sale.optString("createdAt","")); cv.put("payload",sale.toString());
                long row=w.insertWithOnConflict("transactions",null,cv,SQLiteDatabase.CONFLICT_ABORT);
            }
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        if(!duplicate) {
            JSONObject event=new JSONObject().put("type","transaction_committed").put("clientTransactionId",clientId).put("stockChanges",changes).put("updatedAt",System.currentTimeMillis());
            broadcastEvent(event);
            JSObject local=new JSObject(); local.put("sale",committedSale.toString()); local.put("products",master.optJSONArray("products").toString()); local.put("stockChanges",changes.toString());
            notifyListeners("serverTransactionCommitted",local);
        }
        return new JSONObject().put("ok",true).put("status","accepted").put("duplicate",duplicate).put("sale",committedSale)
            .put("products",master==null?getCurrentProducts():master.optJSONArray("products")).put("stockChanges",changes);
    }


    /**
     * Commits Auto Production against the authoritative Android Server master data.
     * Recipe requirements are recalculated on the Server, then inventory and production
     * ledger are written in one SQLite transaction. Retries are idempotent by batchId.
     */
    private JSONObject commitProductionTransaction(JSONObject request, String authorization, String deviceToken) throws Exception {
        boolean serverTerminal = isServerTerminalDeviceToken(deviceToken);
        String nik = serverTerminal ? "Owner" : authorizedNik(authorization, deviceToken);
        String deviceId = serverTerminal ? "SERVER" : pairedDeviceId(deviceToken);
        if (nik == null || deviceId == null) return new JSONObject().put("ok",false).put("httpStatus",401).put("error","Sesi Kasir atau terminal Server tidak valid");
        JSONObject production = request.optJSONObject("production");
        if (production == null) production = request;
        String batchId = production.optString("id", production.optString("batchId", "")).trim();
        JSONArray lines = production.optJSONArray("lines"); if (lines == null) lines = new JSONArray();
        JSONArray deductionsInput = production.optJSONArray("stockDeductions"); if (deductionsInput == null) deductionsInput = new JSONArray();
        JSONArray runsInput = production.optJSONArray("runs"); if (runsInput == null) runsInput = new JSONArray();
        if (batchId.isEmpty() || lines.length() == 0 || runsInput.length() == 0) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","Data Auto Produksi tidak lengkap");
        if (!serverTerminal) {
            String shiftId = production.optString("sessionId", "");
            if (shiftId.isEmpty()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Shift Kasir aktif diperlukan untuk Auto Produksi");
            try (Cursor shift = db.getReadableDatabase().query("cashier_shifts",new String[]{"shift_id"},"shift_id=? AND nik=? AND device_id=? AND status='open'",new String[]{shiftId,nik,deviceId},null,null,null)) {
                if (!shift.moveToFirst()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Shift Kasir tidak aktif di Server");
            }
        }
        SQLiteDatabase w = db.getWritableDatabase();
        JSONObject master = null; JSONArray products = null, recipes = null, productionRuns = null, mutations = null;
        JSONArray stockChanges = new JSONArray(), committedRuns = new JSONArray();
        w.beginTransaction();
        try {
            String masterText = null;
            try (Cursor cursor = w.rawQuery("SELECT payload FROM master_data WHERE id=1", null)) { if (cursor.moveToFirst()) masterText = cursor.getString(0); }
            if (masterText == null) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Master data Server belum tersedia");
            master = new JSONObject(masterText);
            products = master.optJSONArray("products"); recipes = master.optJSONArray("recipes");
            if (products == null || recipes == null) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Master produk dan resep Server belum tersedia");
            productionRuns = master.optJSONArray("productionRuns"); if (productionRuns == null) productionRuns = new JSONArray();
            mutations = master.optJSONArray("mutations"); if (mutations == null) mutations = new JSONArray();
            for (int i=0;i<productionRuns.length();i++) {
                JSONObject existing=productionRuns.optJSONObject(i);
                if (existing!=null && (batchId.equals(existing.optString("batchId","")) || batchId.equals(existing.optString("id","")))) {
                    w.setTransactionSuccessful();
                    return new JSONObject().put("ok",true).put("duplicate",true).put("batchId",batchId).put("products",products).put("productionRuns",productionRuns).put("productionRunsAdded",new JSONArray()).put("mutations",mutations);
                }
            }
            java.util.LinkedHashMap<String,Double> requested = new java.util.LinkedHashMap<>();
            java.util.LinkedHashMap<String,Double> expectedDeductions = new java.util.LinkedHashMap<>();
            java.util.LinkedHashMap<String,Double> expectedUnitCosts = new java.util.LinkedHashMap<>();
            for (int i=0;i<lines.length();i++) {
                JSONObject line=lines.optJSONObject(i); if(line==null) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","Baris produksi tidak valid");
                String productId=line.optString("productId",""); double qty=line.optDouble("qty",0);
                JSONObject output=findProduct(products,productId), recipe=findRecipe(recipes,productId);
                if(output==null || !"finished".equals(output.optString("itemType","finished")) || recipe==null || !(qty>0) || !Double.isFinite(qty))
                    return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Produk jadi atau resep tidak valid: "+(output==null?productId:output.optString("name",productId)));
                requested.put(productId,requested.getOrDefault(productId,0d)+qty);
                double yield=recipe.optDouble("yieldQty",0); if(!(yield>0)) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Hasil resep tidak valid untuk "+output.optString("name",productId));
                double ratio=qty/yield;
                JSONArray components=recipe.optJSONArray("components"); if(components==null || components.length()==0) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Resep kosong untuk "+output.optString("name",productId));
                double batchCost=0;
                for(int j=0;j<components.length();j++) {
                    JSONObject component=components.optJSONObject(j); if(component==null) continue;
                    String componentId=component.optString("productId",""); double baseComponentQty=component.optDouble("qty",0),componentQty=baseComponentQty*ratio;
                    JSONObject ingredient=findProduct(products,componentId);
                    String componentType=ingredient==null?"":ingredient.optString("itemType","finished");
                    if(ingredient==null || !(baseComponentQty>0) || !Double.isFinite(componentQty) || componentQty<=0 || !("raw".equals(componentType)||"semi".equals(componentType)||"cost".equals(componentType))) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Komponen resep tidak valid: "+componentId);
                    boolean tracked=ingredient.optBoolean("stockTracked",true) && !"cost".equals(componentType);
                    if(tracked) expectedDeductions.put(componentId,expectedDeductions.getOrDefault(componentId,0d)+componentQty);
                    batchCost += baseComponentQty * serverItemUnitCost(componentId, products, recipes, new java.util.HashSet<String>());
                }
                expectedUnitCosts.put(productId,batchCost/yield);
            }
            java.util.LinkedHashMap<String,Double> supplied = new java.util.LinkedHashMap<>();
            for(int i=0;i<deductionsInput.length();i++) {
                JSONObject row=deductionsInput.optJSONObject(i); if(row==null) continue;
                String id=row.optString("productId",""); double qty=row.optDouble("qty",0);
                if(id.isEmpty() || !(qty>0) || !Double.isFinite(qty)) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","Kebutuhan stok produksi tidak valid");
                supplied.put(id,supplied.getOrDefault(id,0d)+qty);
            }
            if(expectedDeductions.size()!=supplied.size()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Perhitungan kebutuhan bahan berbeda dari resep Server. Muat ulang data dan coba lagi.");
            for(java.util.Map.Entry<String,Double> entry:expectedDeductions.entrySet()) if(Math.abs(entry.getValue()-supplied.getOrDefault(entry.getKey(),0d))>0.00001) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Kebutuhan "+entry.getKey()+" tidak sesuai dengan resep Server.");
            java.util.LinkedHashMap<String,Double> runTotals = new java.util.LinkedHashMap<>();
            for(int i=0;i<runsInput.length();i++) {
                JSONObject run=runsInput.optJSONObject(i); if(run==null) return new JSONObject().put("ok",false).put("httpStatus",400).put("error","Baris bukti produksi tidak valid");
                String id=run.optString("productId",""); double qty=run.optDouble("qty",0);
                if(!requested.containsKey(id) || !(qty>0) || !Double.isFinite(qty)) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Rincian bukti produksi tidak cocok dengan produk");
                runTotals.put(id,runTotals.getOrDefault(id,0d)+qty);
            }
            for(java.util.Map.Entry<String,Double> entry:requested.entrySet()) if(Math.abs(entry.getValue()-runTotals.getOrDefault(entry.getKey(),0d))>0.00001) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Jumlah pada bukti produksi tidak sesuai");
            // Validate every ingredient before mutating any stock.
            for(java.util.Map.Entry<String,Double> entry:expectedDeductions.entrySet()) {
                JSONObject ingredient=findProduct(products,entry.getKey()); JSONArray locations=ingredient.optJSONArray("locations"); double available=0;
                if(locations!=null) for(int j=0;j<locations.length();j++) available+=Math.max(0,locations.optJSONObject(j)==null?0:locations.optJSONObject(j).optDouble("qty",0));
                if(available+0.000001<entry.getValue()) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Stok "+ingredient.optString("name",entry.getKey())+" tidak cukup. Tersedia "+available+", dibutuhkan "+entry.getValue()+".").put("available",available).put("requested",entry.getValue());
            }
            String refDate=production.optString("date",new java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).format(new java.util.Date()));
            String operator=production.optString("operator",nik); long now=System.currentTimeMillis();
            // Apply recipe-based stock deductions.
            for(java.util.Map.Entry<String,Double> entry:expectedDeductions.entrySet()) {
                JSONObject ingredient=findProduct(products,entry.getKey()); JSONArray locations=ingredient.optJSONArray("locations"); if(locations==null)locations=new JSONArray(); double remaining=entry.getValue();
                for(int j=0;j<locations.length() && remaining>0.000001;j++) {
                    JSONObject loc=locations.optJSONObject(j); if(loc==null)continue; double before=Math.max(0,loc.optDouble("qty",0)); if(before<=0)continue;
                    double take=Math.min(before,remaining); loc.put("qty",before-take); remaining-=take;
                    JSONObject change=new JSONObject().put("productId",entry.getKey()).put("productName",ingredient.optString("name","")).put("rackId",loc.optString("rackId","")).put("in",0).put("out",take).put("date",refDate).put("ref",batchId).put("type","Pemakaian Auto Produksi").put("note","Auto Produksi · "+operator);
                    stockChanges.put(change); mutations.put(new JSONObject().put("date",new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm",new java.util.Locale("id","ID")).format(new java.util.Date())).put("ref",batchId).put("type","Pemakaian Auto Produksi").put("productName",ingredient.optString("name","")).put("rackId",loc.optString("rackId","")).put("in",0).put("out",take).put("note","Auto Produksi · "+operator));
                }
                double total=0;for(int j=0;j<locations.length();j++)total+=locations.optJSONObject(j)==null?0:locations.optJSONObject(j).optDouble("qty",0);ingredient.put("locations",locations).put("stock",total);
            }
            JSONArray racks=master.optJSONArray("racks"); String defaultRack="GUD-UMKM";
            if(racks!=null && racks.length()>0){JSONObject selected=null;for(int i=0;i<racks.length();i++){JSONObject r=racks.optJSONObject(i);if(r!=null && "Gudang".equalsIgnoreCase(r.optString("type",""))){selected=r;break;}if(selected==null)selected=r;}if(selected!=null)defaultRack=selected.optString("id",defaultRack);}
            for(int i=0;i<runsInput.length();i++) {
                JSONObject input=runsInput.getJSONObject(i); String productId=input.optString("productId",""); JSONObject product=findProduct(products,productId); JSONArray locations=product.optJSONArray("locations");if(locations==null)locations=new JSONArray();
                JSONObject target=null;for(int j=0;j<locations.length();j++){JSONObject loc=locations.optJSONObject(j);if(loc!=null && defaultRack.equals(loc.optString("rackId",""))){target=loc;break;}}
                if(target==null){target=new JSONObject().put("rackId",defaultRack).put("qty",0);locations.put(target);}double qty=input.optDouble("qty",0);target.put("qty",target.optDouble("qty",0)+qty);
                double total=0;for(int j=0;j<locations.length();j++)total+=locations.optJSONObject(j)==null?0:locations.optJSONObject(j).optDouble("qty",0);product.put("locations",locations).put("stock",total);
                if(input.has("unitCost")){product.put("cost",input.optDouble("unitCost",product.optDouble("cost",0))).put("hpp",input.optDouble("unitCost",product.optDouble("cost",0)));}
                double expectedUnitCost=expectedUnitCosts.getOrDefault(productId,0d);
                if(Math.abs(input.optDouble("unitCost",0)-expectedUnitCost)>0.01 || Math.abs(input.optDouble("totalCost",0)-(expectedUnitCost*qty))>0.02) return new JSONObject().put("ok",false).put("httpStatus",409).put("error","Perhitungan HPP "+product.optString("name",productId)+" berbeda dari resep Server.");
                product.put("cost",expectedUnitCost).put("hpp",expectedUnitCost);
                JSONObject recipe=findRecipe(recipes,productId);double yield=recipe.optDouble("yieldQty",1),ratio=qty/yield;JSONArray directComponents=recipe.optJSONArray("components"),consumed=new JSONArray();
                if(directComponents!=null)for(int j=0;j<directComponents.length();j++){JSONObject component=directComponents.optJSONObject(j);if(component==null)continue;String componentId=component.optString("productId","");JSONObject used=findProduct(products,componentId);double usedQty=component.optDouble("qty",0)*ratio;double usedCost=serverItemUnitCost(componentId,products,recipes,new java.util.HashSet<String>());String category=serverCostCategory(used,component.optString("costCategory",""));consumed.put(new JSONObject().put("productId",componentId).put("name",used.optString("name",componentId)).put("category",category).put("qty",usedQty).put("unit",used.optString("unit","unit")).put("cost",usedCost).put("value",usedCost*usedQty).put("stockTracked",used.optBoolean("stockTracked",true)&&!"cost".equals(used.optString("itemType",""))));}
                java.util.LinkedHashMap<String,Double> costBreakdown=new java.util.LinkedHashMap<>();serverFlattenHpp(productId,qty,products,recipes,new java.util.HashSet<String>(),"",costBreakdown);
                JSONObject breakdown=new JSONObject();for(java.util.Map.Entry<String,Double> entry:costBreakdown.entrySet())breakdown.put(entry.getKey(),entry.getValue());
                JSONObject committed=new JSONObject(input.toString()).put("consumed",consumed).put("costBreakdown",breakdown).put("unitCost",expectedUnitCost).put("totalCost",expectedUnitCost*qty).put("batchId",batchId).put("operator",operator).put("date",refDate);committedRuns.put(committed);
                JSONObject change=new JSONObject().put("productId",productId).put("productName",product.optString("name","")).put("rackId",defaultRack).put("in",qty).put("out",0).put("date",refDate).put("ref",batchId).put("type","Hasil Auto Produksi").put("note","Auto Produksi · "+operator);stockChanges.put(change);
                mutations.put(new JSONObject().put("date",new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm",new java.util.Locale("id","ID")).format(new java.util.Date())).put("ref",batchId).put("type","Hasil Auto Produksi").put("productName",product.optString("name","")).put("rackId",defaultRack).put("in",qty).put("out",0).put("note","Auto Produksi · "+operator));
            }
            JSONArray updatedRuns=new JSONArray();
            for(int i=0;i<committedRuns.length();i++) updatedRuns.put(committedRuns.getJSONObject(i));
            for(int i=0;i<productionRuns.length();i++) updatedRuns.put(productionRuns.getJSONObject(i));
            productionRuns=updatedRuns;
            master.put("products",products).put("productionRuns",productionRuns).put("mutations",mutations);
            w.execSQL("INSERT OR REPLACE INTO master_data(id,payload,updated_at) VALUES(1,?,?)",new Object[]{master.toString(),now});
            w.setTransactionSuccessful();
        } finally { w.endTransaction(); }
        JSONObject event=new JSONObject().put("type","production_committed").put("batchId",batchId).put("stockChanges",stockChanges).put("updatedAt",System.currentTimeMillis());broadcastEvent(event);
        JSObject local=new JSObject();local.put("batchId",batchId);local.put("products",products.toString());local.put("productionRuns",productionRuns.toString());local.put("productionRunsAdded",committedRuns.toString());local.put("mutations",mutations.toString());local.put("stockChanges",stockChanges.toString());notifyListeners("serverProductionCommitted",local);
        return new JSONObject().put("ok",true).put("duplicate",false).put("batchId",batchId).put("products",products).put("productionRuns",productionRuns).put("productionRunsAdded",committedRuns).put("mutations",mutations).put("stockChanges",stockChanges);
    }

    private String serverCostCategory(JSONObject item, String override) {
        if(override!=null && !override.trim().isEmpty())return override;
        if(item==null || "cost".equals(item.optString("itemType","")))return "Biaya Lainnya";
        String category=item.optString("category","Bahan Baku").trim();
        if("Topping".equalsIgnoreCase(category) || "Topping / Isian".equalsIgnoreCase(category) || "Isian".equalsIgnoreCase(category))return "Topping / Isian";
        if("Kemasan".equalsIgnoreCase(category))return "Kemasan";
        if("Operasional".equalsIgnoreCase(category))return "Operasional";
        if("Biaya Lainnya".equalsIgnoreCase(category))return "Biaya Lainnya";
        return "Bahan Baku";
    }

    private void serverFlattenHpp(String productId, double quantity, JSONArray products, JSONArray recipes, java.util.Set<String> stack, String categoryOverride, java.util.Map<String,Double> totals) throws Exception {
        JSONObject item=findProduct(products,productId);if(item==null)throw new Exception("Item HPP tidak ditemukan: "+productId);
        JSONObject recipe=findRecipe(recipes,productId);
        if(recipe!=null && recipe.optDouble("yieldQty",0)>0){
            if(stack.contains(productId))throw new Exception("Siklus resep terdeteksi pada "+item.optString("name",productId));
            java.util.Set<String> next=new java.util.HashSet<>(stack);next.add(productId);
            double ratio=quantity/recipe.optDouble("yieldQty",1);JSONArray components=recipe.optJSONArray("components");
            if(components!=null)for(int i=0;i<components.length();i++){JSONObject component=components.optJSONObject(i);if(component==null)continue;serverFlattenHpp(component.optString("productId",""),component.optDouble("qty",0)*ratio,products,recipes,next,component.optString("costCategory",""),totals);}
            return;
        }
        String category=serverCostCategory(item,categoryOverride);double amount=quantity*serverItemUnitCost(productId,products,recipes,new java.util.HashSet<String>());totals.put(category,totals.getOrDefault(category,0d)+amount);
    }

    private double serverItemUnitCost(String productId, JSONArray products, JSONArray recipes, java.util.Set<String> stack) throws Exception {
        JSONObject item=findProduct(products,productId);if(item==null)throw new Exception("Item HPP tidak ditemukan: "+productId);
        JSONObject recipe=findRecipe(recipes,productId);if(recipe==null || !(recipe.optDouble("yieldQty",0)>0))return item.optDouble("cost",0);
        if(stack.contains(productId))throw new Exception("Siklus resep terdeteksi pada "+item.optString("name",productId));
        java.util.Set<String> next=new java.util.HashSet<>(stack);next.add(productId);
        JSONArray components=recipe.optJSONArray("components");if(components==null)return item.optDouble("cost",0);
        double total=0;for(int i=0;i<components.length();i++){JSONObject component=components.optJSONObject(i);if(component==null)continue;total+=component.optDouble("qty",0)*serverItemUnitCost(component.optString("productId",""),products,recipes,next);}
        return total/recipe.optDouble("yieldQty",1);
    }

    private JSONObject findRecipe(JSONArray recipes, String productId) throws Exception {
        if(recipes==null)return null;for(int i=0;i<recipes.length();i++){JSONObject recipe=recipes.optJSONObject(i);if(recipe!=null && productId.equals(recipe.optString("productId","")))return recipe;}return null;
    }

    private String jsonArrayText(JSONArray array) { return array == null ? "[]" : array.toString(); }

    private JSONObject findProduct(JSONArray products, String id) throws Exception {
        for(int i=0;i<products.length();i++){JSONObject p=products.getJSONObject(i);if(id.equals(p.optString("id","")))return p;} return null;
    }

    private JSONArray getCurrentProducts() throws Exception {
        try(Cursor c=db.getReadableDatabase().rawQuery("SELECT payload FROM master_data WHERE id=1",null)) {
            if(c.moveToFirst()) return new JSONObject(c.getString(0)).optJSONArray("products");
        } return new JSONArray();
    }

    private String pairedDeviceId(String token) {
        if(token==null || token.isEmpty()) return null;
        try(Cursor c=db.getReadableDatabase().query("devices",new String[]{"device_id"},"token_hash=? AND active=1",
            new String[]{sha256(token)},null,null,null)){
            return c.moveToFirst()?c.getString(0):null;
        } catch(Exception e){ return null; }
    }

    private void recordFailedLogin(String nik, long now) {
        String key=nik==null?"":nik;
        int attempts=loginAttempts.containsKey(key)?loginAttempts.get(key)+1:1;
        loginAttempts.put(key,attempts);
        if(attempts>=5){ failedLogins.put(key,now+30_000L); loginAttempts.remove(key); }
    }

    private JSONObject sync(JSONObject req, String authorization, String deviceToken) throws Exception {
        // Compatibility endpoint now routes each transaction through the same atomic stock processor.
        JSONArray input=req.optJSONArray("transactions"), accepted=new JSONArray();
        if(input==null)return new JSONObject().put("ok",false).put("error","Daftar transaksi tidak valid");
        for(int i=0;i<input.length();i++) {
            JSONObject result=checkoutTransaction(new JSONObject().put("sale",input.getJSONObject(i)),authorization,deviceToken);
            if(!result.optBoolean("ok")) return result;
            accepted.put(new JSONObject().put("clientTransactionId",input.getJSONObject(i).optString("clientTransactionId",input.getJSONObject(i).optString("id",""))).put("status","synced").put("duplicate",result.optBoolean("duplicate")));
        }
        return new JSONObject().put("ok",true).put("accepted",accepted);
    }

    private static class Db extends SQLiteOpenHelper {
        Db(android.content.Context c){super(c,"umkm_server.db",null,10);}
        @Override public void onCreate(SQLiteDatabase d){
            d.execSQL("CREATE TABLE employees(nik TEXT PRIMARY KEY,name TEXT,salt TEXT,pin_hash TEXT,active INTEGER,pin_plain TEXT)");
            d.execSQL("CREATE TABLE transactions(_id INTEGER PRIMARY KEY AUTOINCREMENT,client_id TEXT UNIQUE,cashier_nik TEXT,device_id TEXT,created_at TEXT,payload TEXT)");
            d.execSQL("CREATE TABLE devices(device_id TEXT PRIMARY KEY,device_name TEXT,token_hash TEXT,active INTEGER,last_seen INTEGER)");
            d.execSQL("CREATE TABLE master_data(id INTEGER PRIMARY KEY,payload TEXT,updated_at INTEGER)");
            d.execSQL("CREATE TABLE stock_ops(op_id TEXT PRIMARY KEY,product_id TEXT,rack_id TEXT,delta REAL,created_at INTEGER)");
            d.execSQL("CREATE TABLE cashier_sessions(nik TEXT PRIMARY KEY,device_id TEXT,session_token_hash TEXT,created_at INTEGER,expires_at INTEGER)");
            d.execSQL("CREATE TABLE cashier_shifts(shift_id TEXT PRIMARY KEY,nik TEXT,device_id TEXT,opened_at INTEGER,status TEXT,payload TEXT,closed_payload TEXT)");
        }
        @Override public void onUpgrade(SQLiteDatabase d,int oldV,int newV){
            if(oldV < 2) d.execSQL("CREATE TABLE IF NOT EXISTS devices(device_id TEXT PRIMARY KEY,device_name TEXT,token_hash TEXT,active INTEGER,last_seen INTEGER)");
            if(oldV < 3) { try { d.execSQL("ALTER TABLE devices ADD COLUMN last_seen INTEGER"); } catch(Exception ignored) {} }
            if(oldV < 4) d.execSQL("CREATE TABLE IF NOT EXISTS master_data(id INTEGER PRIMARY KEY,payload TEXT,updated_at INTEGER)");
            if(oldV < 5) { try { d.execSQL("ALTER TABLE employees ADD COLUMN pin_plain TEXT"); } catch(Exception ignored) {} }
            if(oldV < 6) d.execSQL("CREATE TABLE IF NOT EXISTS cashier_sessions(nik TEXT PRIMARY KEY,device_id TEXT,session_token_hash TEXT,created_at INTEGER)");
            if(oldV < 7) { try { d.execSQL("ALTER TABLE cashier_sessions ADD COLUMN expires_at INTEGER"); } catch(Exception ignored) {} d.execSQL("UPDATE cashier_sessions SET expires_at=9223372036854775807 WHERE expires_at IS NULL"); }
            if(oldV < 8) d.execSQL("CREATE TABLE IF NOT EXISTS cashier_shifts(shift_id TEXT PRIMARY KEY,nik TEXT,device_id TEXT,opened_at INTEGER,status TEXT,payload TEXT,closed_payload TEXT)");
            if(oldV < 9) { try { d.execSQL("ALTER TABLE transactions ADD COLUMN device_id TEXT"); } catch(Exception ignored) {} }
            if(oldV < 10) d.execSQL("CREATE TABLE IF NOT EXISTS stock_ops(op_id TEXT PRIMARY KEY,product_id TEXT,rack_id TEXT,delta REAL,created_at INTEGER)");
        }
    }
}
