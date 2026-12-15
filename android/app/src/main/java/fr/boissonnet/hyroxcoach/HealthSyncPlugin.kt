// Pont entre l'app web (JavaScript) et Health Connect, même interface que le module iPhone :
// window.Capacitor.Plugins.HealthSync.status / configure / requestAuthorization / syncNow / openSettings
package fr.boissonnet.hyroxcoach

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import java.time.Instant

@CapacitorPlugin(name = "HealthSync")
class HealthSyncPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val hc by lazy { HealthConnectSync(context) }

    @PluginMethod
    fun status(call: PluginCall) {
        val st = hc.sdkStatus()
        val r = JSObject()
        r.put("available", st == HealthConnectClient.SDK_AVAILABLE)
        r.put("needsInstall", st == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
        r.put("configured", hc.isConfigured)
        r.put("platform", "android")
        if (hc.lastSync > 0) r.put("lastSync", Instant.ofEpochMilli(hc.lastSync).toString())
        if (st != HealthConnectClient.SDK_AVAILABLE) { call.resolve(r); return }
        scope.launch {
            try { val g = hc.granted(); r.put("granted", g.size); r.put("total", HealthConnectSync.PERMISSIONS.size) } catch (_: Exception) {}
            call.resolve(r)
        }
    }

    /** endpoint = URL de la fonction health-sync ; token = jeton personnel (créé par l'app web) */
    @PluginMethod
    fun configure(call: PluginCall) {
        val endpoint = call.getString("endpoint"); val token = call.getString("token")
        if (endpoint == null || token == null) { call.reject("endpoint et token requis"); return }
        hc.configure(endpoint, token)
        call.resolve(JSObject().put("configured", true))
    }

    /** Fenêtre d'autorisation de Health Connect (ou installation de Health Connect si absent) */
    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        if (!hc.isAvailable) { openStore(); call.reject("Installez ou mettez à jour Health Connect, puis réessayez"); return }
        val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, HealthConnectSync.PERMISSIONS)
        startActivityForResult(call, intent, "permissionsResult")
    }

    @ActivityCallback
    private fun permissionsResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        scope.launch {
            try { val g = hc.granted(); call.resolve(JSObject().put("ok", g.isNotEmpty()).put("granted", g.size).put("total", HealthConnectSync.PERMISSIONS.size)) }
            catch (e: Exception) { call.reject("Autorisation Health Connect impossible : " + e.message) }
        }
    }

    @PluginMethod
    fun syncNow(call: PluginCall) {
        scope.launch {
            try { call.resolve(JSObject.fromJSONObject(hc.sync())) }
            catch (e: TimeoutCancellationException) { call.reject("Synchro trop longue (plus de 3 min) : réessayez, la suite partira à la prochaine synchro") }
            catch (e: Exception) { call.reject("Synchro Health Connect impossible : " + (e.message ?: e.javaClass.simpleName)) }
        }
    }

    /** Réglages de Health Connect (choisir ce que l'app peut lire) */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        try {
            if (hc.isAvailable) activity.startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
            else openStore()
            call.resolve()
        } catch (e: Exception) { call.reject(e.message) }
    }

    private fun openStore() {
        val pkg = "com.google.android.apps.healthdata"
        try { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg&url=healthconnect%3A%2F%2Fonboarding")).setPackage("com.android.vending")) }
        catch (_: Exception) { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg"))) }
    }
}
