const fs = require('fs');
const path = require('path');

const targetPath = path.resolve(__dirname, '..', '..', 'AURA-Mobile', 'android', 'app', 'src', 'main', 'java', 'com', 'aura', 'app', 'AuraBackendPlugin.java');

let code = fs.readFileSync(targetPath, 'utf8');

if (!code.includes('import android.net.Uri;')) {
  code = code.replace(
    'import android.os.Build;',
    'import android.os.Build;\nimport android.net.Uri;'
  );
}

if (!code.includes('openExternalUrl')) {
  const method = `
    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("URL must be provided");
            return;
        }
        try {
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(browserIntent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to open URL in browser: " + e.getMessage());
        }
    }
`;
  code = code.replace('public void getBackendInfo(PluginCall call) {', method + '\n    @PluginMethod\n    public void getBackendInfo(PluginCall call) {');
  fs.writeFileSync(targetPath, code, 'utf8');
  console.log('✓ Added openExternalUrl to AuraBackendPlugin.java');
} else {
  console.log('✓ openExternalUrl already present in AuraBackendPlugin.java');
}
