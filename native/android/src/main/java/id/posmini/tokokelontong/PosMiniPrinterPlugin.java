package id.posmini.tokokelontong;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.print.pdf.PrintedPdfDocument;
import android.graphics.pdf.PdfDocument;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "PosMiniPrinter", permissions = {
    @Permission(alias = "btConnect", strings = { Manifest.permission.BLUETOOTH_CONNECT }),
    @Permission(alias = "btScan", strings = { Manifest.permission.BLUETOOTH_SCAN }),
    @Permission(alias = "btLocation", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
})
public class PosMiniPrinterPlugin extends Plugin {
    private BluetoothAdapter adapter;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private BroadcastReceiver receiver;
    private JSArray discovered = new JSArray();
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    @Override
    public void load() {
        adapter = BluetoothAdapter.getDefaultAdapter();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        if (adapter == null) {
            JSObject r = new JSObject();
            r.put("available", false);
            r.put("enabled", false);
            r.put("permissions", permissionStatus());
            call.resolve(r);
            return;
        }
        if (Build.VERSION.SDK_INT >= 31 && (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            requestPermissionForAliases(new String[] { "btScan", "btConnect" }, call, "availablePermissionResult");
            return;
        }
        resolveAvailability(call);
    }

    private void resolveAvailability(PluginCall call) {
        boolean enabled;
        try {
            enabled = adapter != null && adapter.isEnabled();
        } catch (SecurityException e) {
            call.reject("Izin BLUETOOTH_CONNECT belum dapat dibaca oleh Android.");
            return;
        }
        JSObject r = new JSObject();
        r.put("available", adapter != null);
        r.put("enabled", enabled);
        r.put("permissions", permissionStatus());
        call.resolve(r);
    }

    @PermissionCallback
    private void availablePermissionResult(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            call.reject("Izin Perangkat di sekitar (BLUETOOTH_SCAN dan BLUETOOTH_CONNECT) belum diberikan.");
            return;
        }
        resolveAvailability(call);
    }

    @PluginMethod
    public void permissionStatus(PluginCall call) {
        call.resolve(permissionStatus());
    }

    @PluginMethod
    public void diagnostics(PluginCall call) {
        JSObject r = permissionStatus();
        r.put("sdkInt", Build.VERSION.SDK_INT);
        r.put("packageName", getContext().getPackageName());
        r.put("manifestScan", isPermissionInManifest(Manifest.permission.BLUETOOTH_SCAN));
        r.put("manifestConnect", isPermissionInManifest(Manifest.permission.BLUETOOTH_CONNECT));
        r.put("manifestLocation", isPermissionInManifest(Manifest.permission.ACCESS_FINE_LOCATION));
        r.put("runtimeScan", hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN));
        r.put("runtimeConnect", hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT));
        r.put("runtimeLocation", hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION));
        call.resolve(r);
    }

    private boolean hasAndroidPermission(String permission) {
        if (Build.VERSION.SDK_INT < 23) return true;
        return getContext().checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isPermissionInManifest(String permission) {
        try {
            PackageInfo info;
            if (Build.VERSION.SDK_INT >= 33) {
                info = getContext().getPackageManager().getPackageInfo(
                    getContext().getPackageName(), PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS));
            } else {
                info = getContext().getPackageManager().getPackageInfo(
                    getContext().getPackageName(), PackageManager.GET_PERMISSIONS);
            }
            if (info.requestedPermissions == null) return false;
            for (String requested : info.requestedPermissions) {
                if (permission.equals(requested)) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    private JSObject permissionStatus() {
        JSObject p = new JSObject();
        p.put("scan", Build.VERSION.SDK_INT < 31 || hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN));
        p.put("connect", Build.VERSION.SDK_INT < 31 || hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT));
        p.put("location", Build.VERSION.SDK_INT >= 31 || Build.VERSION.SDK_INT < 23 || hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION));
        p.put("sdkInt", Build.VERSION.SDK_INT);
        p.put("manifestScan", isPermissionInManifest(Manifest.permission.BLUETOOTH_SCAN));
        p.put("manifestConnect", isPermissionInManifest(Manifest.permission.BLUETOOTH_CONNECT));
        return p;
    }

    @PluginMethod
    public void pairedDevices(PluginCall call) {
        if (!ensureConnectPermission(call, "pairedPermissionResult")) return;
        readPairedDevices(call);
    }

    @PermissionCallback
    private void pairedPermissionResult(PluginCall call) {
        if (!connectGranted()) {
            call.reject("Izin BLUETOOTH_CONNECT belum diberikan.");
            return;
        }
        readPairedDevices(call);
    }

    private void readPairedDevices(PluginCall call) {
        try {
            JSArray a = new JSArray();
            Set<BluetoothDevice> ds = adapter.getBondedDevices();
            for (BluetoothDevice d : ds) {
                JSObject x = new JSObject();
                x.put("name", safeName(d));
                x.put("address", d.getAddress());
                x.put("bonded", true);
                a.put(x);
            }
            JSObject r = new JSObject();
            r.put("devices", a);
            r.put("permissions", permissionStatus());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Tidak dapat membaca perangkat Bluetooth: " + e.getMessage());
        }
    }

    @PluginMethod
    public void scan(PluginCall call) {
        if (adapter == null) {
            call.reject("Perangkat tidak memiliki Bluetooth");
            return;
        }
        if (!ensureScanPermissions(call)) return;
        startScan(call);
    }

    private boolean ensureScanPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            if (!hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT)) {
                requestPermissionForAliases(new String[] { "btScan", "btConnect" }, call, "scanPermissionResult");
                return false;
            }
        } else if (Build.VERSION.SDK_INT >= 23 && !hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION)) {
            requestPermissionForAlias("btLocation", call, "scanPermissionResult");
            return false;
        }
        return true;
    }

    @PermissionCallback
    private void scanPermissionResult(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT >= 31
                ? hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN) && hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT)
                : Build.VERSION.SDK_INT < 23 || hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION);
        if (!granted) {
            call.reject("Izin pencarian Bluetooth belum diberikan. Pastikan izin Perangkat di sekitar diizinkan.");
            return;
        }
        // Lanjutkan permintaan scan yang sama setelah Android mengembalikan hasil izin.
        startScan(call);
    }

    private void startScan(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= 31 && (!hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT))) {
                call.reject("Izin BLUETOOTH_SCAN dan BLUETOOTH_CONNECT belum tersedia.");
                return;
            }
            if (Build.VERSION.SDK_INT < 31 && Build.VERSION.SDK_INT >= 23 && !hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION)) {
                call.reject("Izin lokasi diperlukan Android untuk pemindaian Bluetooth pada versi ini.");
                return;
            }
            if (!adapter.isEnabled()) {
                call.reject("Bluetooth HP belum aktif. Aktifkan Bluetooth lalu coba lagi.");
                return;
            }
            if (adapter.isDiscovering()) adapter.cancelDiscovery();
            discovered = new JSArray();
            if (receiver != null) {
                try { getContext().unregisterReceiver(receiver); } catch (Exception ignored) {}
            }
            receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context c, Intent i) {
                    if (BluetoothDevice.ACTION_FOUND.equals(i.getAction())) {
                        BluetoothDevice d;
                        if (Build.VERSION.SDK_INT >= 33) {
                            d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class);
                        } else {
                            d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        }
                        if (d != null) {
                            try {
                                JSObject x = new JSObject();
                                x.put("name", safeName(d));
                                x.put("address", d.getAddress());
                                x.put("bonded", d.getBondState() == BluetoothDevice.BOND_BONDED);
                                discovered.put(x);
                                notifyListeners("deviceFound", x);
                            } catch (Exception ignored) {}
                        }
                    } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(i.getAction())) {
                        notifyListeners("scanFinished", new JSObject());
                    }
                }
            };
            IntentFilter f = new IntentFilter();
            f.addAction(BluetoothDevice.ACTION_FOUND);
            f.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
            if (Build.VERSION.SDK_INT >= 33) {
                getContext().registerReceiver(receiver, f, Context.RECEIVER_NOT_EXPORTED);
            } else {
                getContext().registerReceiver(receiver, f);
            }
            boolean started = adapter.startDiscovery();
            if (!started) {
                call.reject("Pemindaian Bluetooth tidak dapat dimulai.");
                return;
            }
            JSObject r = new JSObject();
            r.put("started", true);
            r.put("permissions", permissionStatus());
            call.resolve(r);
        } catch (SecurityException e) {
            call.reject("Android menolak akses Bluetooth. Periksa izin BLUETOOTH_SCAN dan BLUETOOTH_CONNECT: " + e.getMessage());
        } catch (Exception e) {
            call.reject("Gagal mencari printer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pair(PluginCall call) {
        if (!ensureConnectPermission(call, "pairPermissionResult")) return;
        pairDevice(call);
    }

    @PermissionCallback
    private void pairPermissionResult(PluginCall call) {
        if (!connectGranted()) {
            call.reject("Izin BLUETOOTH_CONNECT belum diberikan.");
            return;
        }
        pairDevice(call);
    }

    private void pairDevice(PluginCall call) {
        String address = call.getString("address");
        if (address == null) {
            call.reject("Alamat printer kosong");
            return;
        }
        try {
            BluetoothDevice d = adapter.getRemoteDevice(address);
            boolean ok = d.createBond();
            JSObject r = new JSObject();
            r.put("started", ok);
            r.put("bondState", d.getBondState());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Pairing gagal: " + e.getMessage());
        }
    }


    // Native WebView -> Bitmap -> ESC/POS. Keeps the original HTML/CSS layout,
    // without PDF page sizing or device-density-dependent printing.
    @PluginMethod
    public void printHtmlNative(PluginCall call) {
        if (!ensureNativeHtmlPrintPermissions(call)) return;
        startNativeHtmlPrint(call);
    }

    private boolean ensureNativeHtmlPrintPermissions(PluginCall call) {
        if (adapter == null) { call.reject("Bluetooth tidak tersedia."); return false; }
        if (Build.VERSION.SDK_INT >= 31 &&
            (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) ||
             !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            requestPermissionForAliases(new String[] { "btScan", "btConnect" }, call, "nativeHtmlPrintPermissionResult");
            return false;
        }
        return true;
    }

    @PermissionCallback
    private void nativeHtmlPrintPermissionResult(PluginCall call) {
        if (!connectGranted() ||
            (Build.VERSION.SDK_INT >= 31 && !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            call.reject("Izin Bluetooth belum diberikan."); return;
        }
        startNativeHtmlPrint(call);
    }

    private void startNativeHtmlPrint(PluginCall call) {
        final String address = call.getString("address");
        final String html = call.getString("html");
        final String paper = call.getString("paper", "58mm");
        if (address == null || address.trim().isEmpty() || html == null || html.trim().isEmpty()) {
            call.reject("Alamat printer atau HTML struk kosong."); return;
        }
        // Render pada lebar tetap berdasarkan dot printer, bukan DPI layar Android.
        final int dots = "80mm".equals(paper) ? 576 : 384;
        final int cssPageWidth = "80mm".equals(paper) ? 302 : 219;
        final float renderScale = dots / (float) cssPageWidth;
        final android.app.Activity activity = getActivity();
        if (activity == null) { call.reject("Aktivitas Android tidak tersedia."); return; }

        activity.runOnUiThread(() -> {
            final int viewWidthPx = dots;
            final android.view.ViewGroup decor = (android.view.ViewGroup) activity.getWindow().getDecorView();
            final android.widget.FrameLayout host = new android.widget.FrameLayout(activity);
            host.setAlpha(0f); host.setClickable(false); host.setFocusable(false);
            decor.addView(host, new android.view.ViewGroup.LayoutParams(viewWidthPx, 400));

            final WebView web = new WebView(activity);
            web.setBackgroundColor(Color.WHITE);
            web.setLayerType(android.view.View.LAYER_TYPE_SOFTWARE, null);
            web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
            web.getSettings().setJavaScriptEnabled(true);
            web.getSettings().setDefaultTextEncodingName("UTF-8");
            web.getSettings().setUseWideViewPort(true);
            web.getSettings().setLoadWithOverviewMode(false);
            web.getSettings().setSupportZoom(false);
            host.addView(web, new android.widget.FrameLayout.LayoutParams(viewWidthPx, 400));

            final java.util.concurrent.atomic.AtomicBoolean completed = new java.util.concurrent.atomic.AtomicBoolean(false);
            final Runnable cleanup = () -> {
                try { host.removeView(web); } catch (Exception ignored) {}
                try { decor.removeView(host); } catch (Exception ignored) {}
                try { web.destroy(); } catch (Exception ignored) {}
            };

            web.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView view, String url) {
                    if (!completed.compareAndSet(false, true)) return;
                    view.evaluateJavascript(
                        "(function(){return Math.max(document.documentElement.scrollHeight||0,document.body?document.body.scrollHeight:0,document.documentElement.offsetHeight||0,document.body?document.body.offsetHeight:0);})()",
                        value -> {
                            try {
                                String clean = value == null ? "" : value.replace("\"", "").trim();
                                int cssHeight = Math.max(120, Math.min(12000, (int)Math.ceil(Double.parseDouble(clean))));
                                final int viewHeightPx = Math.max(1, (int)Math.ceil(cssHeight * renderScale));
                                host.getLayoutParams().height = viewHeightPx;
                                web.getLayoutParams().height = viewHeightPx;
                                host.requestLayout(); web.requestLayout();
                                view.postDelayed(() -> {
                                    Bitmap output = null;
                                    try {
                                        view.measure(
                                            android.view.View.MeasureSpec.makeMeasureSpec(viewWidthPx, android.view.View.MeasureSpec.EXACTLY),
                                            android.view.View.MeasureSpec.makeMeasureSpec(viewHeightPx, android.view.View.MeasureSpec.EXACTLY));
                                        view.layout(0, 0, viewWidthPx, viewHeightPx); view.invalidate();
                                        output = Bitmap.createBitmap(viewWidthPx, viewHeightPx, Bitmap.Config.ARGB_8888);
                                        Canvas canvas = new Canvas(output); canvas.drawColor(Color.WHITE); view.draw(canvas);
                                        int darkPixels = 0, step = Math.max(1, Math.min(dots, viewHeightPx) / 120);
                                        for (int y=0; y<viewHeightPx; y+=step) for (int x=0; x<dots; x+=step) {
                                            int px=output.getPixel(x,y);
                                            int gray=(Color.red(px)*299+Color.green(px)*587+Color.blue(px)*114)/1000;
                                            if(gray<190) darkPixels++;
                                        }
                                        if(darkPixels<8) throw new Exception("Isi struk kosong. Cetak dibatalkan.");
                                        cleanup.run(); sendNativeBitmapToPrinter(call,address,output,dots); output=null;
                                    } catch(Exception e) {
                                        cleanup.run(); call.reject("Gagal merender struk native: "+e.getMessage());
                                    } finally { if(output!=null&&!output.isRecycled())output.recycle(); }
                                },500);
                            } catch(Exception e) { cleanup.run(); call.reject("Gagal membaca tinggi struk: "+e.getMessage()); }
                        });
                }
                @Override public void onReceivedError(WebView view, android.webkit.WebResourceRequest request,
                                                       android.webkit.WebResourceError error) {
                    if(request.isForMainFrame()&&completed.compareAndSet(false,true)){
                        cleanup.run(); call.reject("Gagal memuat HTML struk: "+error.getDescription());
                    }
                }
            });
            String css="<meta name='viewport' content='width="+cssPageWidth+", initial-scale=1, maximum-scale=1, user-scalable=no'>"+
                "<style>html,body{margin:0!important;max-width:100%!important;box-sizing:border-box!important;background:#fff!important;color:#111!important}"+
                "p{margin:3px 0!important}.line{margin:4px 0!important}.dash{margin:6px 0!important}"+
                "*{box-sizing:border-box!important;print-color-adjust:exact!important;-webkit-print-color-adjust:exact!important}</style>";
            String normalized=html.replace("\u00A0"," ").replace("\u202F"," ").replace("\u2007"," ")
                .replace("&nbsp;"," ").replace("&#160;"," ").replace("&#xA0;"," ").replace("&#xa0;"," ");
            String prepared=normalized.replaceFirst("(?i)<head[^>]*>","$0"+css);
            web.loadDataWithBaseURL("https://posmini.local/",prepared,"text/html","UTF-8",null);
        });
    }

    private void sendNativeBitmapToPrinter(PluginCall call, String address, Bitmap bitmap, int widthDots) {
        io.execute(() -> {
            BluetoothSocket socket=null;
            try {
                byte[] raster=bitmapToEscPosRaster(bitmap,widthDots);
                BluetoothDevice device=adapter.getRemoteDevice(address);
                socket=device.createRfcommSocketToServiceRecord(SPP);
                if(adapter.isDiscovering())adapter.cancelDiscovery();
                socket.connect();
                OutputStream out=socket.getOutputStream();
                out.write(new byte[]{0x1B,0x40}); out.write(raster);
                out.write(new byte[]{0x0A,0x0A,0x0A,0x1D,0x56,0x00}); out.flush(); out.close(); socket.close(); socket=null;
                JSObject result=new JSObject(); result.put("printed",true);
                result.put("method","native-webview-bitmap-escpos"); result.put("widthDots",widthDots);
                result.put("heightPixels",bitmap.getHeight());
                // Informasi perangkat terdeteksi otomatis untuk diagnosis, bukan faktor skala cetak.
                android.util.DisplayMetrics dm = getContext().getResources().getDisplayMetrics();
                int smallestWidthDp = getContext().getResources().getConfiguration().smallestScreenWidthDp;
                result.put("screenDensityDpi", dm.densityDpi);
                result.put("calibrationDpi", 203);
                result.put("deviceClass", smallestWidthDp >= 600 ? "tablet" : "phone");
                call.resolve(result);
            } catch(Exception e) {
                try{if(socket!=null)socket.close();}catch(Exception ignored){}
                call.reject("Cetak bitmap native Bluetooth gagal: "+e.getMessage());
            } finally { if(!bitmap.isRecycled())bitmap.recycle(); }
        });
    }

    @PluginMethod
    public void printHtmlPdf(PluginCall call) {
        if (!ensureHtmlPrintPermissions(call)) return;
        final String address = call.getString("address");
        final String html = call.getString("html");
        final String paper = call.getString("paper", "58mm");
        final boolean barcodeLabels = call.getBoolean("barcodeLabels", false);
        if (address == null || address.trim().isEmpty() || html == null || html.trim().isEmpty()) {
            call.reject("Alamat printer atau HTML struk kosong.");
            return;
        }
        final int dots = "80mm".equals(paper) ? 576 : 384;
        new Handler(Looper.getMainLooper()).post(() -> renderHtmlToPdfAndPrint(call, address, html, paper, dots, barcodeLabels));
    }

    private boolean ensureHtmlPrintPermissions(PluginCall call) {
        if (adapter == null) {
            call.reject("Bluetooth tidak tersedia.");
            return false;
        }
        if (Build.VERSION.SDK_INT >= 31 &&
            (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) ||
             !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            requestPermissionForAliases(new String[] { "btScan", "btConnect" }, call, "htmlPrintPermissionResult");
            return false;
        }
        return true;
    }

    @PermissionCallback
    private void htmlPrintPermissionResult(PluginCall call) {
        if (!connectGranted() ||
            (Build.VERSION.SDK_INT >= 31 && !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            call.reject("Izin Bluetooth belum diberikan.");
            return;
        }
        String address = call.getString("address");
        String html = call.getString("html");
        String paper = call.getString("paper", "58mm");
        boolean barcodeLabels = call.getBoolean("barcodeLabels", false);
        if (address == null || html == null) {
            call.reject("Data struk tidak lengkap.");
            return;
        }
        new Handler(Looper.getMainLooper()).post(() ->
            renderHtmlToPdfAndPrint(call, address, html, paper, "80mm".equals(paper) ? 576 : 384, barcodeLabels));
    }

    private void renderHtmlToPdfAndPrint(PluginCall call, String address, String html, String paper, int widthDots, boolean barcodeLabels) {
        // Render inside an attached, transparent/off-screen WebView. Drawing a detached WebView
        // immediately from onPageFinished can produce an all-white bitmap on some Android devices.
        final android.app.Activity activity = getActivity();
        if (activity == null) {
            call.reject("Tidak dapat membuka mesin render struk Android.");
            return;
        }
        activity.runOnUiThread(() -> {
            final android.view.ViewGroup decor = (android.view.ViewGroup) activity.getWindow().getDecorView();
            final android.widget.FrameLayout host = new android.widget.FrameLayout(activity);
            host.setAlpha(0f);
            host.setClickable(false);
            host.setFocusable(false);
            android.view.ViewGroup.LayoutParams hostParams =
                new android.view.ViewGroup.LayoutParams(widthDots, 200);
            decor.addView(host, hostParams);

            final WebView web = new WebView(activity);
            web.setBackgroundColor(Color.WHITE);
            web.setLayerType(android.view.View.LAYER_TYPE_SOFTWARE, null);
            web.getSettings().setJavaScriptEnabled(true);
            web.getSettings().setDefaultTextEncodingName("UTF-8");
            web.getSettings().setUseWideViewPort(true);
            web.getSettings().setLoadWithOverviewMode(false);
            // Normalize WebView CSS pixels across phones/tablets.
            // The receipt bitmap has a fixed physical width in printer dots, so one CSS px
            // must map to one output pixel regardless of Android display density.
            final float displayDensity = activity.getResources().getDisplayMetrics().density;
            final int normalizedInitialScale = Math.max(25, Math.min(400, Math.round(100f / displayDensity)));
            web.setInitialScale(normalizedInitialScale);
            host.addView(web, new android.widget.FrameLayout.LayoutParams(widthDots, 200));

            final java.util.concurrent.atomic.AtomicBoolean finished = new java.util.concurrent.atomic.AtomicBoolean(false);
            Runnable cleanup = () -> {
                try { host.removeView(web); } catch (Exception ignored) {}
                try { decor.removeView(host); } catch (Exception ignored) {}
                try { web.destroy(); } catch (Exception ignored) {}
            };

            web.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    if (!finished.compareAndSet(false, true)) return;
                    // Ask the DOM for the complete document height. getContentHeight() can report
                    // only the initial viewport on some WebView versions, clipping the receipt.
                    view.evaluateJavascript(
                        "(function(){return Math.max(document.documentElement.scrollHeight||0,document.body?document.body.scrollHeight:0,document.documentElement.offsetHeight||0,document.body?document.body.offsetHeight:0);})()",
                        value -> {
                            try {
                                int cssHeight = 0;
                                if (value != null) {
                                    String clean = value.replace("\"", "").trim();
                                    cssHeight = (int) Math.ceil(Double.parseDouble(clean));
                                }
                                if (cssHeight < 180) cssHeight = Math.max(180, view.getContentHeight());
                                // With normalizedInitialScale, effective CSS-to-bitmap scale is 1:1.
                                // Do not multiply by device density: that made tablet receipts larger.
                                final int heightPx = Math.min(16000, Math.max(320, cssHeight));
                                host.getLayoutParams().height = heightPx;
                                web.getLayoutParams().height = heightPx;
                                host.requestLayout();
                                view.requestLayout();
                                view.postDelayed(() -> {
                                    try {
                                        view.measure(
                                            android.view.View.MeasureSpec.makeMeasureSpec(widthDots, android.view.View.MeasureSpec.EXACTLY),
                                            android.view.View.MeasureSpec.makeMeasureSpec(heightPx, android.view.View.MeasureSpec.EXACTLY));
                                        view.layout(0, 0, widthDots, heightPx);
                                        view.invalidate();
                                        Bitmap bitmap = Bitmap.createBitmap(widthDots, heightPx, Bitmap.Config.ARGB_8888);
                                        Canvas canvas = new Canvas(bitmap);
                                        canvas.drawColor(Color.WHITE);
                                        view.draw(canvas);

                                        int darkPixels = 0;
                                        int sampleStep = Math.max(1, Math.min(widthDots, heightPx) / 160);
                                        for (int y = 0; y < heightPx; y += sampleStep) {
                                            for (int x = 0; x < widthDots; x += sampleStep) {
                                                int pixel = bitmap.getPixel(x, y);
                                                int gray = (Color.red(pixel) * 299 + Color.green(pixel) * 587 + Color.blue(pixel) * 114) / 1000;
                                                if (gray < 190) darkPixels++;
                                            }
                                        }
                                        if (darkPixels < 8) {
                                            bitmap.recycle();
                                            cleanup.run();
                                            call.reject("Pratinjau struk kosong. Cetak dibatalkan agar kertas tidak terbuang.");
                                            return;
                                        }
                                        cleanup.run();
                                        savePdfAndPrintBitmap(call, address, paper, bitmap, widthDots, barcodeLabels);
                                    } catch (Exception e) {
                                        cleanup.run();
                                        call.reject("Gagal merender seluruh isi struk: " + e.getMessage());
                                    }
                                }, 500);
                            } catch (Exception e) {
                                cleanup.run();
                                call.reject("Gagal membaca tinggi halaman struk: " + e.getMessage());
                            }
                        });
                }

                @Override
                public void onReceivedError(WebView view, android.webkit.WebResourceRequest request,
                                            android.webkit.WebResourceError error) {
                    if (request.isForMainFrame()) {
                        cleanup.run();
                        call.reject("Gagal memuat tampilan struk: " + error.getDescription());
                    }
                }
            });

            String css = "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
                "<style>html,body{margin:0!important;padding:0!important;width:100%!important;max-width:100%!important;" +
                "min-height:1px!important;box-sizing:border-box!important;background:#fff!important;color:#111!important}" +
                "body{overflow-wrap:normal!important;word-break:normal!important;visibility:visible!important;opacity:1!important;font-size:9px!important;line-height:1.12!important}p{margin:3px 0!important}.line{margin:4px 0!important}.dash{margin:6px 0!important}" +
                "*{box-sizing:border-box!important;print-color-adjust:exact!important;-webkit-print-color-adjust:exact!important}</style>";
            String normalizedHtml = html
                .replace("\\u00A0", " ")
                .replace("\\u202F", " ")
                .replace("\\u2007", " ")
                .replace("&nbsp;", " ")
                .replace("&#160;", " ")
                .replace("&#xA0;", " ")
                .replace("&#xa0;", " ");
            String prepared = normalizedHtml.replaceFirst("(?i)<head[^>]*>", "$0" + css);
            web.loadDataWithBaseURL("https://posmini.local/", prepared, "text/html", "UTF-8", null);
        });
    }

    private void savePdfAndPrintBitmap(PluginCall call, String address, String paper, Bitmap bitmap, int widthDots, boolean barcodeLabels) {
        io.execute(() -> {
            try {
                // PDF page follows the paper size selected in Pengaturan Struk.
                // 1 point = 1/72 inch. 58 mm ~= 164 pt; 80 mm ~= 227 pt.
                final int widthPoints = "80mm".equals(paper) ? 227 : 164;
                final int heightPoints = Math.max(120,
                    Math.round(bitmap.getHeight() * (widthPoints / (float) widthDots)));
                PdfDocument pdf = new PdfDocument();
                PdfDocument.Page page = pdf.startPage(
                    new PdfDocument.PageInfo.Builder(widthPoints, heightPoints, 1).create());
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
                page.getCanvas().drawBitmap(bitmap, null,
                    new android.graphics.Rect(0, 0, widthPoints, heightPoints), paint);
                pdf.finishPage(page);

                File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
                if (base == null) base = getContext().getFilesDir();
                File folder = new File(base, barcodeLabels ? "UMKM POS/Barcode" : "UMKM POS/Struk");
                if (!folder.exists() && !folder.mkdirs()) throw new Exception("Folder PDF tidak dapat dibuat.");
                String fileName = (barcodeLabels ? "Barcode_" : "Struk_") + new java.text.SimpleDateFormat("yyyyMMdd_HHmmss", java.util.Locale.US).format(new java.util.Date()) + ".pdf";
                File pdfFile = new File(folder, fileName);
                try (FileOutputStream fos = new FileOutputStream(pdfFile)) { pdf.writeTo(fos); }
                pdf.close();

                // Printer thermal tidak memahami file PDF mentah. Render the exact thermal PDF
                // page back to a 1-bit-friendly bitmap, then transmit that page as ESC/POS raster.
                Bitmap printBitmap = null;
                android.os.ParcelFileDescriptor pfd = null;
                android.graphics.pdf.PdfRenderer renderer = null;
                try {
                    pfd = android.os.ParcelFileDescriptor.open(pdfFile, android.os.ParcelFileDescriptor.MODE_READ_ONLY);
                    renderer = new android.graphics.pdf.PdfRenderer(pfd);
                    if (renderer.getPageCount() != 1) throw new Exception("PDF struk harus terdiri dari satu halaman.");
                    android.graphics.pdf.PdfRenderer.Page pdfPage = renderer.openPage(0);
                    int renderHeight = Math.max(1, Math.round(pdfPage.getHeight() * (widthDots / (float) pdfPage.getWidth())));
                    printBitmap = Bitmap.createBitmap(widthDots, renderHeight, Bitmap.Config.ARGB_8888);
                    printBitmap.eraseColor(Color.WHITE);
                    pdfPage.render(printBitmap, null, null, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_PRINT);
                    pdfPage.close();
                } finally {
                    if (renderer != null) renderer.close();
                    if (pfd != null) pfd.close();
                }

                byte[] raster = bitmapToEscPosRaster(printBitmap, widthDots);
                BluetoothSocket socket = null;
                try {
                    BluetoothDevice device = adapter.getRemoteDevice(address);
                    socket = device.createRfcommSocketToServiceRecord(SPP);
                    if (adapter.isDiscovering()) adapter.cancelDiscovery();
                    socket.connect();
                    OutputStream out = socket.getOutputStream();
                    out.write(new byte[] { 0x1B, 0x40 });
                    if (barcodeLabels) {
                        // Thermal printer buffers are small. Send raster in paced chunks so
                        // long multi-label jobs are not silently truncated after the first labels.
                        final int chunkSize = 2048;
                        for (int offset = 0; offset < raster.length; offset += chunkSize) {
                            int count = Math.min(chunkSize, raster.length - offset);
                            out.write(raster, offset, count);
                            out.flush();
                            if (offset + count < raster.length) Thread.sleep(18);
                        }
                    } else {
                        out.write(raster);
                    }
                    out.write(new byte[] { 0x0A, 0x0A, 0x0A, 0x1D, 0x56, 0x00 });
                    out.flush();
                    out.close();
                    socket.close();
                    JSObject result = new JSObject();
                    result.put("printed", true);
                    result.put("pdfSaved", true);
                    result.put("pdfPath", pdfFile.getAbsolutePath());
                    result.put("fileName", fileName);
                    result.put("paper", paper);
                    result.put("widthPoints", widthPoints);
                    call.resolve(result);
                } catch (Exception e) {
                    try { if (socket != null) socket.close(); } catch (Exception ignored) {}
                    throw e;
                } finally {
                    if (printBitmap != null && !printBitmap.isRecycled()) printBitmap.recycle();
                    if (!bitmap.isRecycled()) bitmap.recycle();
                }
            } catch (Exception e) {
                try { if (!bitmap.isRecycled()) bitmap.recycle(); } catch (Exception ignored) {}
                call.reject("PDF thermal dibuat atau cetak Bluetooth gagal: " + e.getMessage());
            }
        });
    }

    private byte[] bitmapToEscPosRaster(Bitmap source, int targetWidth) throws Exception {
        Bitmap bitmap = source;
        if (source.getWidth() != targetWidth) {
            bitmap = Bitmap.createScaledBitmap(source, targetWidth,
                Math.max(1, Math.round(source.getHeight() * targetWidth / (float) source.getWidth())), true);
        }
        int width = bitmap.getWidth();
        int height = bitmap.getHeight();
        int bytesPerRow = (width + 7) / 8;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (int y = 0; y < height; y += 256) {
            int bandHeight = Math.min(256, height - y);
            int xL = bytesPerRow & 0xFF;
            int xH = (bytesPerRow >> 8) & 0xFF;
            int yL = bandHeight & 0xFF;
            int yH = (bandHeight >> 8) & 0xFF;
            out.write(new byte[] { 0x1D, 0x76, 0x30, 0x00, (byte)xL, (byte)xH, (byte)yL, (byte)yH });
            for (int row = 0; row < bandHeight; row++) {
                for (int bx = 0; bx < bytesPerRow; bx++) {
                    int value = 0;
                    for (int bit = 0; bit < 8; bit++) {
                        int x = bx * 8 + bit;
                        if (x < width) {
                            int pixel = bitmap.getPixel(x, y + row);
                            int gray = (Color.red(pixel) * 299 + Color.green(pixel) * 587 + Color.blue(pixel) * 114) / 1000;
                            if (gray < 180) value |= (0x80 >> bit);
                        }
                    }
                    out.write(value);
                }
            }
        }
        if (bitmap != source) bitmap.recycle();
        return out.toByteArray();
    }

    @PluginMethod
    public void printRaw(PluginCall call) {
        if (!ensurePrintPermissions(call)) return;
        print(call);
    }

    @PermissionCallback
    private void printPermissionResult(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            call.reject("Izin BLUETOOTH_SCAN dan BLUETOOTH_CONNECT belum diberikan.");
            return;
        }
        print(call);
    }

    private boolean ensurePrintPermissions(PluginCall call) {
        if (adapter == null) {
            call.reject("Bluetooth tidak tersedia");
            return false;
        }
        if (Build.VERSION.SDK_INT >= 31 && (!hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT) || !hasAndroidPermission(Manifest.permission.BLUETOOTH_SCAN))) {
            requestPermissionForAliases(new String[] { "btScan", "btConnect" }, call, "printPermissionResult");
            return false;
        }
        return true;
    }

    private void print(PluginCall call) {
        String address = call.getString("address");
        String data = call.getString("base64");
        if (address == null || data == null) {
            call.reject("Alamat printer atau data cetak kosong");
            return;
        }
        io.execute(() -> {
            BluetoothSocket socket = null;
            try {
                BluetoothDevice d = adapter.getRemoteDevice(address);
                socket = d.createRfcommSocketToServiceRecord(SPP);
                if (adapter.isDiscovering()) adapter.cancelDiscovery();
                socket.connect();
                OutputStream out = socket.getOutputStream();
                out.write(Base64.decode(data, Base64.DEFAULT));
                out.flush();
                out.close();
                socket.close();
                JSObject r = new JSObject();
                r.put("printed", true);
                call.resolve(r);
            } catch (Exception e) {
                try { if (socket != null) socket.close(); } catch (Exception ignored) {}
                call.reject("Gagal mencetak melalui Bluetooth SPP: " + e.getMessage());
            }
        });
    }

    private boolean ensureConnectPermission(PluginCall call, String callback) {
        if (adapter == null) {
            call.reject("Bluetooth tidak tersedia");
            return false;
        }
        if (Build.VERSION.SDK_INT >= 31 && !hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT)) {
            requestPermissionForAlias("btConnect", call, callback);
            return false;
        }
        return true;
    }

    private boolean connectGranted() {
        return Build.VERSION.SDK_INT < 31 || hasAndroidPermission(Manifest.permission.BLUETOOTH_CONNECT);
    }

    private String safeName(BluetoothDevice d) {
        try {
            String name = d.getName();
            return name == null ? "Printer Bluetooth" : name;
        } catch (SecurityException e) {
            return "Printer Bluetooth";
        }
    }
}
