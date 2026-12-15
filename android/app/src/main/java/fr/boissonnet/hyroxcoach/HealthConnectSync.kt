// Synchronisation automatique de Health Connect vers Hyrox Coach (équivalent Android de HealthSync.swift).
// Lit Health Connect (FC, FC au repos, VFC, VO2max, poids, masse grasse, respiration, pas, énergie, sommeil,
// règles, entraînements) et l'envoie à la fonction « health-sync » du serveur, au même format que
// l'application Health Auto Export : toute la logique (nuits, séances, cardio des séances) reste côté serveur.
package fr.boissonnet.hyroxcoach

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.MenstruationFlowRecord
import androidx.health.connect.client.records.MenstruationPeriodRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RespiratoryRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.reflect.KClass

class HealthConnectSync(private val context: Context) {
    companion object {
        private const val PREFS = "hx.health"
        private val mutex = Mutex()
        /** Types lus (permissions déclarées dans AndroidManifest.xml) */
        val RECORDS: List<KClass<out Record>> = listOf(
            HeartRateRecord::class, RestingHeartRateRecord::class, HeartRateVariabilityRmssdRecord::class,
            Vo2MaxRecord::class, WeightRecord::class, BodyFatRecord::class, RespiratoryRateRecord::class,
            StepsRecord::class, ActiveCaloriesBurnedRecord::class, DistanceRecord::class,
            SleepSessionRecord::class, MenstruationFlowRecord::class, MenstruationPeriodRecord::class,
            ExerciseSessionRecord::class,
        )
        val PERMISSIONS: Set<String> = RECORDS.map { HealthPermission.getReadPermission(it) }.toSet()
    }

    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val zone: ZoneId get() = ZoneId.systemDefault()
    private val fmt = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX")
    private fun iso(t: Instant): String = t.atZone(zone).format(fmt)

    /** 3 = disponible ; 2 = Health Connect à installer ou mettre à jour ; 1 = non pris en charge */
    fun sdkStatus(): Int = HealthConnectClient.getSdkStatus(context)
    val isAvailable: Boolean get() = sdkStatus() == HealthConnectClient.SDK_AVAILABLE
    val isConfigured: Boolean get() = prefs.getString("endpoint", null) != null && prefs.getString("token", null) != null
    val lastSync: Long get() = prefs.getLong("last", 0L)
    private val client: HealthConnectClient by lazy { HealthConnectClient.getOrCreate(context) }

    fun configure(endpoint: String, token: String) { prefs.edit().putString("endpoint", endpoint).putString("token", token).apply() }

    suspend fun granted(): Set<String> = if (isAvailable) client.permissionController.getGrantedPermissions() else emptySet()

    /** Une synchro à la fois : la suivante attend la fin de celle en cours */
    suspend fun sync(): JSONObject = mutex.withLock { runSync() }

    private suspend fun runSync(): JSONObject {
        val endpoint = prefs.getString("endpoint", null)
        val token = prefs.getString("token", null)
        if (!isAvailable || endpoint == null || token == null) return JSONObject().put("skipped", "non configuré")
        val ok = granted()
        val now = Instant.now()
        // Première fois : 14 jours ; ensuite depuis la dernière synchro, avec 36 h de recouvrement
        // (la FC au repos, par exemple, est souvent écrite le soir mais datée du matin). Le serveur fusionne les doublons.
        val since = if (lastSync > 0) Instant.ofEpochMilli(lastSync).minus(Duration.ofHours(36)) else now.minus(Duration.ofDays(14))
        val range = TimeRangeFilter.between(since, now)
        val metrics = JSONArray()
        var points = 0
        fun has(k: KClass<out Record>) = ok.contains(HealthPermission.getReadPermission(k))
        fun metric(name: String, units: String?, data: JSONArray) {
            if (data.length() == 0) return
            val m = JSONObject().put("name", name).put("data", data)
            if (units != null) m.put("units", units)
            metrics.put(m); points += data.length()
        }
        fun pt(t: Instant, v: Double) = JSONObject().put("date", iso(t)).put("qty", v)

        if (has(HeartRateRecord::class)) {
            val a = JSONArray()
            readAll(HeartRateRecord::class, range).forEach { r -> r.samples.forEach { s -> a.put(pt(s.time, s.beatsPerMinute.toDouble())) } }
            metric("heart_rate", "count/min", a)
        }
        if (has(RestingHeartRateRecord::class)) { val a = JSONArray(); readAll(RestingHeartRateRecord::class, range).forEach { a.put(pt(it.time, it.beatsPerMinute.toDouble())) }; metric("resting_heart_rate", "count/min", a) }
        // Health Connect donne la VFC en RMSSD (Apple : SDNN) : mêmes ordres de grandeur, utile pour la tendance
        if (has(HeartRateVariabilityRmssdRecord::class)) { val a = JSONArray(); readAll(HeartRateVariabilityRmssdRecord::class, range).forEach { a.put(pt(it.time, it.heartRateVariabilityMillis)) }; metric("heart_rate_variability", "ms", a) }
        if (has(Vo2MaxRecord::class)) { val a = JSONArray(); readAll(Vo2MaxRecord::class, range).forEach { a.put(pt(it.time, it.vo2MillilitersPerMinuteKilogram)) }; metric("vo2_max", "ml/(kg*min)", a) }
        if (has(WeightRecord::class)) { val a = JSONArray(); readAll(WeightRecord::class, range).forEach { a.put(pt(it.time, it.weight.inKilograms)) }; metric("weight_body_mass", "kg", a) }
        if (has(BodyFatRecord::class)) { val a = JSONArray(); readAll(BodyFatRecord::class, range).forEach { a.put(pt(it.time, it.percentage.value)) }; metric("body_fat_percentage", "%", a) }
        if (has(RespiratoryRateRecord::class)) { val a = JSONArray(); readAll(RespiratoryRateRecord::class, range).forEach { a.put(pt(it.time, it.rate)) }; metric("respiratory_rate", "count/min", a) }

        // Totaux par jour (pas, énergie active) : un point à midi par jour
        val dayStart = since.atZone(zone).toLocalDate().atStartOfDay()
        val dayRange = TimeRangeFilter.between(dayStart, LocalDateTime.ofInstant(now, zone))
        if (has(StepsRecord::class)) {
            val a = JSONArray()
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL), dayRange, Period.ofDays(1))).forEach { g ->
                val v = g.result[StepsRecord.COUNT_TOTAL]
                if (v != null && v > 0) a.put(JSONObject().put("date", iso(g.startTime.plusHours(12).atZone(zone).toInstant())).put("qty", v.toDouble()))
            }
            metric("step_count", "count", a)
        }
        if (has(ActiveCaloriesBurnedRecord::class)) {
            val a = JSONArray()
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL), dayRange, Period.ofDays(1))).forEach { g ->
                val v = g.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
                if (v != null && v > 0) a.put(JSONObject().put("date", iso(g.startTime.plusHours(12).atZone(zone).toInstant())).put("qty", v))
            }
            metric("active_energy", "kcal", a)
        }

        // Sommeil : codes HealthKit attendus par le serveur (0 au lit, 1 endormi, 2 éveillé, 3 léger, 4 profond, 5 paradoxal)
        if (has(SleepSessionRecord::class)) {
            val a = JSONArray()
            readAll(SleepSessionRecord::class, TimeRangeFilter.between(since.minus(Duration.ofHours(12)), now)).forEach { r ->
                fun put(s: Instant, e: Instant, v: String) { if (e.isAfter(s)) a.put(JSONObject().put("startDate", iso(s)).put("endDate", iso(e)).put("value", v)) }
                put(r.startTime, r.endTime, "0")
                if (r.stages.isEmpty()) put(r.startTime, r.endTime, "1")
                r.stages.forEach { st ->
                    val v = when (st.stage) {
                        SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED -> "2"
                        SleepSessionRecord.STAGE_TYPE_LIGHT -> "3"
                        SleepSessionRecord.STAGE_TYPE_DEEP -> "4"
                        SleepSessionRecord.STAGE_TYPE_REM -> "5"
                        SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> null
                        else -> "1"
                    }
                    if (v != null) put(st.startTime, st.endTime, v)
                }
            }
            metric("sleep_analysis", null, a)
        }
        // Règles : écoulement du jour, ou chaque jour d'une période saisie
        val flow = JSONArray()
        if (has(MenstruationFlowRecord::class)) readAll(MenstruationFlowRecord::class, range).forEach { if (it.flow != MenstruationFlowRecord.FLOW_UNKNOWN) flow.put(JSONObject().put("date", iso(it.time)).put("value", it.flow.toString())) }
        if (has(MenstruationPeriodRecord::class)) readAll(MenstruationPeriodRecord::class, range).forEach { r ->
            var d = r.startTime.atZone(zone).toLocalDate(); val end = r.endTime.atZone(zone).toLocalDate()
            while (!d.isAfter(end)) { flow.put(JSONObject().put("date", iso(d.atTime(12, 0).atZone(zone).toInstant())).put("value", "2")); d = d.plusDays(1) }
        }
        metric("menstrual_flow", null, flow)

        // Entraînements (distance, énergie et FC moyenne sur la durée de la séance)
        val workouts = JSONArray()
        if (has(ExerciseSessionRecord::class)) readAll(ExerciseSessionRecord::class, range).forEach { w ->
            val o = JSONObject().put("name", activityName(w.exerciseType)).put("start", iso(w.startTime)).put("end", iso(w.endTime))
            try {
                val agg = client.aggregate(AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL, ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL, HeartRateRecord.BPM_AVG), TimeRangeFilter.between(w.startTime, w.endTime)))
                agg[DistanceRecord.DISTANCE_TOTAL]?.let { o.put("distance", JSONObject().put("qty", it.inKilometers).put("units", "km")) }
                agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { o.put("activeEnergyBurned", JSONObject().put("qty", it.inKilocalories).put("units", "kcal")) }
                agg[HeartRateRecord.BPM_AVG]?.let { o.put("avgHeartRate", JSONObject().put("qty", it.toDouble())) }
            } catch (_: Exception) { /* sans les détails : la séance est quand même envoyée */ }
            workouts.put(o)
        }

        val body = JSONObject().put("timezone", zone.id).put("source", "App Android")
            .put("data", JSONObject().put("metrics", metrics).put("workouts", workouts))
        val (code, out) = withContext(Dispatchers.IO) { post(endpoint, token, body.toString()) }
        if (code == 200) prefs.edit().putLong("last", now.toEpochMilli()).apply()
        return JSONObject().put("status", code).put("result", out).put("points", points).put("workouts", workouts.length())
    }

    /** Toutes les pages d'une lecture (Health Connect renvoie au plus 1 000 enregistrements par page) */
    private suspend fun <T : Record> readAll(type: KClass<T>, range: TimeRangeFilter): List<T> {
        val out = mutableListOf<T>()
        var page: String? = null
        do {
            val r = client.readRecords(ReadRecordsRequest(recordType = type, timeRangeFilter = range, pageSize = 1000, pageToken = page))
            out.addAll(r.records)
            page = r.pageToken
        } while (page != null)
        return out
    }

    private fun post(endpoint: String, token: String, json: String): Pair<Int, Any> {
        val c = URL(endpoint).openConnection() as HttpURLConnection
        return try {
            c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 20000; c.readTimeout = 60000
            c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("x-sync-token", token)
            c.outputStream.use { it.write(json.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val parsed: Any = try { JSONObject(text) } catch (_: Exception) { text }
            Pair(code, parsed)
        } finally { c.disconnect() }
    }

    private fun activityName(t: Int): String = when (t) {
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "Course"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING, ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "Vélo"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING, ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "Rameur"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL, ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "Natation"
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Marche"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Randonnée"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "Elliptique"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA, ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "Yoga"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING,
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "Renforcement / training"
        ExerciseSessionRecord.EXERCISE_TYPE_TENNIS, ExerciseSessionRecord.EXERCISE_TYPE_BADMINTON, ExerciseSessionRecord.EXERCISE_TYPE_SQUASH, ExerciseSessionRecord.EXERCISE_TYPE_TABLE_TENNIS -> "Raquette"
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER, ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL, ExerciseSessionRecord.EXERCISE_TYPE_HANDBALL, ExerciseSessionRecord.EXERCISE_TYPE_RUGBY, ExerciseSessionRecord.EXERCISE_TYPE_VOLLEYBALL -> "Sport collectif"
        ExerciseSessionRecord.EXERCISE_TYPE_ROCK_CLIMBING -> "Escalade"
        ExerciseSessionRecord.EXERCISE_TYPE_BOXING, ExerciseSessionRecord.EXERCISE_TYPE_MARTIAL_ARTS -> "Sport de combat"
        ExerciseSessionRecord.EXERCISE_TYPE_SKIING, ExerciseSessionRecord.EXERCISE_TYPE_SNOWBOARDING -> "Ski"
        else -> "Entraînement"
    }
}
