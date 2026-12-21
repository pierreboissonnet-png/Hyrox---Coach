// Écran de séance : le serveur envoie « l'écran montre » (titre, objectifs, boutons), comme pour l'Apple Watch.
// START = bouton principal (tour, relais, fin d'atelier...) ; BAS = autres actions et « Terminer la séance ».
// Toutes les 3 s : FC + appuis envoyés, nouvel écran reçu. Les temps arrivent en secondes « depuis » (champ g),
// la montre les fait avancer elle-même entre deux réponses.
import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.Attention;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.System;
import Toybox.Timer;
import Toybox.WatchUi;

class LiveView extends WatchUi.View {
    var sid;                 // séance (null = cardio seul)
    var name;
    var view = null;         // écran reçu du serveur
    var rel = null;          // temps relatifs reçus (s) : t, seg, rel, rest
    var recvAt = 0;          // System.getTimer() à la réception
    var slot = null;         // A ou B : moi dans la séance
    var bpm = 0;
    var taps = [];           // appuis à envoyer : { a, t }
    var hr = [];             // FC à envoyer : [t, bpm]
    var enc = [];            // encouragements en attente
    var encSeen = [];        // encouragements affichés (à confirmer au serveur)
    var banner = null;       // bandeau d'encouragement affiché
    var bannerUntil = 0;
    var lastBanner = -1000000;
    var lastTap = -1000000;
    var pending = null;      // libellé du dernier appui pas encore confirmé
    var pendingK = null;
    var busy = false;
    var offline = false;
    var ticks = 0;
    var startAt = 0;
    var timer = null;
    var session = null;      // enregistrement de l'activité (Garmin Connect)
    var vibed = -1;

    function initialize(id, label) {
        View.initialize();
        sid = id;
        name = label;
        startAt = System.getTimer();
        Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE]);
        if (Toybox has :ActivityRecording) {
            session = ActivityRecording.createSession({ :name => "Hyrox", :sport => Activity.SPORT_TRAINING, :subSport => Activity.SUB_SPORT_CARDIO_TRAINING });
            session.start();
        }
    }

    function onShow() {
        if (timer == null) {
            timer = new Timer.Timer();
            timer.start(method(:onTick), 1000, true);
        }
        send();
    }

    // ------------------------------------------------------------ toutes les secondes
    function onTick() {
        var now = System.getTimer();
        var info = Activity.getActivityInfo();
        if (info != null && info.currentHeartRate != null && info.currentHeartRate > 0) {
            bpm = info.currentHeartRate;
            if (sid != null && hr.size() < 600) { hr.add([now, bpm]); }
        }
        ticks += 1;
        if (pending != null && now - lastTap > 15000) { pending = null; pendingK = null; }   // appui ignoré par le chrono
        if (ticks % 3 == 0) { send(); }
        relayCue();
        maybeBanner();
        WatchUi.requestUpdate();
    }

    // ------------------------------------------------------------ échange avec le serveur
    function send() {
        if (sid == null || busy) { return; }
        busy = true;
        var now = System.getTimer();
        var tp = [];
        for (var i = 0; i < taps.size(); i++) { tp.add({ "a" => taps[i]["a"], "ago" => now - taps[i]["t"] }); }
        var hh = [];
        for (var k = 0; k < hr.size(); k++) { hh.add([now - hr[k][0], hr[k][1]]); }
        var body = { "op" => "tick", "client" => "garmin", "session_id" => sid, "bpm" => bpm, "taps" => tp, "hr_ago" => hh, "enc" => true };
        if (encSeen.size() > 0) { body["enc_seen"] = encSeen; }
        sentTaps = taps.size();
        sentHr = hr.size();
        sentEnc = encSeen.size();
        Api.post(body, method(:onResp));
    }
    var sentTaps = 0;
    var sentHr = 0;
    var sentEnc = 0;

    function onResp(code, data) {
        busy = false;
        if (code != 200 || !(data instanceof Dictionary)) { offline = true; WatchUi.requestUpdate(); return; }
        offline = false;
        taps = taps.slice(sentTaps, null);
        hr = hr.slice(sentHr, null);
        encSeen = encSeen.slice(sentEnc, null);
        if (data["slot"] != null) { slot = data["slot"]; }
        var v = data["view"];
        if (v instanceof Dictionary) {
            if (pendingK == null || taps.size() == 0 && !(v["k"].equals(pendingK))) { pending = null; pendingK = null; }
            view = v;
            rel = data["g"];
            recvAt = System.getTimer();
        }
        var L = data["enc"];
        if (L != null) {
            for (var i = 0; i < L.size(); i++) {
                var known = false;
                for (var j = 0; j < enc.size(); j++) { if (enc[j]["id"] == L[i]["id"]) { known = true; } }
                for (var m = 0; m < encSeen.size(); m++) { if (encSeen[m] == L[i]["id"]) { known = true; } }
                if (!known) { enc.add(L[i]); }
            }
        }
        WatchUi.requestUpdate();
    }

    // ------------------------------------------------------------ appuis
    function tapIndex(i) {
        if (view == null) { return; }
        var B = view["btn"];
        if (B == null || i >= B.size()) { buzz(30, 300); return; }
        var b = B[i];
        taps.add({ "a" => view["k"] + "|" + b["id"], "t" => System.getTimer() });
        pending = b["label"];
        pendingK = view["k"];
        lastTap = System.getTimer();
        banner = null;
        buzz(60, 120);
        WatchUi.requestUpdate();
        send();
    }

    function finish() {
        if (timer != null) { timer.stop(); timer = null; }
        if (sid != null) { Api.post({ "op" => "end", "client" => "garmin", "session_id" => sid }, method(:onEnd)); }
        if (session != null && session.isRecording()) {
            session.stop();
            session.save();   // activité enregistrée dans Garmin Connect
            session = null;
        }
        Sensor.setEnabledSensors([]);
        var h = new HomeView();
        WatchUi.switchToView(h, new HomeDelegate(h), WatchUi.SLIDE_RIGHT);
    }
    function onEnd(code, data) {}

    // ------------------------------------------------------------ temps (secondes)
    function since() { return (System.getTimer() - recvAt) / 1000.0; }
    function segE() { return rel != null && rel["seg"] != null ? rel["seg"] + since() : null; }
    function relE() { return rel != null && rel["rel"] != null ? rel["rel"] + since() : null; }
    function totalE() {
        if (rel == null || rel["t"] == null) { return null; }
        return view != null && view["done"] == true ? rel["t"] : rel["t"] + since();
    }

    /** 5 s avant la fin du relais : une vibration par seconde, puis une longue */
    function relayCue() {
        if (view == null || view["rel"] == null) { return; }
        var T = view["rel"]["T"];
        var e = relE();
        if (T == null || e == null) { return; }
        var left = (T - e).toNumber();
        if (left <= 5 && left >= 0 && left != vibed) {
            vibed = left;
            buzz(left == 0 ? 100 : 40, left == 0 ? 600 : 120);
        }
    }

    function buzz(force, ms) {
        if (Attention has :vibrate) { Attention.vibrate([new Attention.VibeProfile(force, ms)]); }
    }

    // ------------------------------------------------------------ encouragements (seulement en course ou en pause)
    function encAllowed() {
        if (view == null || view["done"] == true || rel == null || rel["t"] == null) { return false; }
        var now = System.getTimer();
        if (now - lastTap < 10000 || pending != null) { return false; }
        var r = view["rel"];
        if (r != null) {
            if (slot != null && r["w"].equals(slot)) { return false; }
            var e = relE();
            if (r["T"] != null && e != null && r["T"] - e <= 8) { return false; }
            return true;
        }
        if (rel["rest"] != null && rel["rest"] - since() > 0) { return true; }
        var ph = view["ph"];
        return ph != null && (ph.equals("run") || ph.equals("rest"));
    }

    function maybeBanner() {
        var now = System.getTimer();
        if (banner != null && now > bannerUntil) { banner = null; }
        if (banner != null || enc.size() == 0 || now - lastBanner < 120000 || !encAllowed()) { return; }
        var first = enc[0];
        var others = enc.size() - 1;
        banner = Fmt.cut(first["name"], 12) + " : " + Fmt.cut(first["body"], 40) + (others > 0 ? " (+" + others + ")" : "");
        bannerUntil = now + 5000;
        lastBanner = now;
        for (var i = 0; i < enc.size(); i++) { encSeen.add(enc[i]["id"]); }
        enc = [];
        buzz(50, 200);
    }

    // ------------------------------------------------------------ affichage (écran 176 x 176, noir et blanc)
    function onUpdate(dc) {
        var w = dc.getWidth();
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();

        // Petit écran rond en haut à droite (Instinct) : la FC
        var sx = w - 34;
        var sy = 30;
        if (WatchUi has :getSubscreen) {
            var b = WatchUi.getSubscreen();
            if (b != null) { sx = b.x + b.width / 2; sy = b.y + b.height / 2; }
        }
        dc.drawText(sx, sy - 10, Graphics.FONT_SMALL, bpm > 0 ? bpm.toString() : "--", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(sx, sy + 12, Graphics.FONT_XTINY, "bpm", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);

        if (sid == null) { drawSolo(dc, w, h); return; }
        if (view == null) {
            dc.drawText(6, 10, Graphics.FONT_XTINY, Fmt.cut(name, 14), Graphics.TEXT_JUSTIFY_LEFT);
            dc.drawText(w / 2, h / 2, Graphics.FONT_XTINY, offline ? "Telephone ?" : "En attente\ndu chrono...", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
            return;
        }

        // Titre et ligne d'info (à gauche du petit écran)
        dc.drawText(6, 6, Graphics.FONT_XTINY, Fmt.cut(view["title"], 13), Graphics.TEXT_JUSTIFY_LEFT);
        var r = view["rel"];
        var info = "";
        if (r != null) {
            var who = slot != null && r["w"].equals(slot) ? "A toi" : (view["names"] != null && view["names"][r["w"]] != null ? view["names"][r["w"]] : r["w"]);
            info = who + (r["amt"] != null ? " " + r["amt"] : "");
        } else if (view["sub"] != null) {
            info = view["sub"];
        }
        dc.drawText(6, 26, Graphics.FONT_XTINY, Fmt.cut(info, 15), Graphics.TEXT_JUSTIFY_LEFT);

        // Grand chrono : relais en cours, sinon segment ; objectif à droite
        var e = r != null ? relE() : segE();
        var T = r != null ? r["T"] : view["segT"];
        if (rel != null && rel["rest"] != null && rel["rest"] - since() > 0) { e = rel["rest"] - since(); T = null; }
        dc.drawText(8, 56, Graphics.FONT_NUMBER_MEDIUM, Fmt.mmss(e), Graphics.TEXT_JUSTIFY_LEFT);
        if (T != null && T > 0) { dc.drawText(w - 8, 72, Graphics.FONT_XTINY, "/" + Fmt.mmss(T), Graphics.TEXT_JUSTIFY_RIGHT); }

        // Écarts en direct : Plan (temps total prévu) et Exo (segment en cours)
        var se = segE();
        var st = view["segT"];
        var exo = se != null && st != null && st > 0 ? se - st : null;
        var plan = null;
        if (view["gap"] != null) { plan = view["gap"] + (exo != null && exo > 0 ? exo : 0); }
        else if (exo != null) { plan = exo > 0 ? exo : 0; }
        var line = "";
        if (plan != null) { line = "Plan " + Fmt.signed(plan); }
        if (exo != null) { line += (line.length() > 0 ? "  " : "") + "Exo " + Fmt.signed(exo); }
        dc.drawText(w / 2, 104, Graphics.FONT_XTINY, line, Graphics.TEXT_JUSTIFY_CENTER);

        // Encouragement, sinon temps total et « ensuite »
        if (banner != null) {
            dc.drawText(w / 2, 122, Graphics.FONT_XTINY, Fmt.cut(banner, 26), Graphics.TEXT_JUSTIFY_CENTER);
        } else {
            var t = totalE();
            // Version 2 : arrivée estimée (plan total + écart en direct) à la place du temps de passage
            var bottom = (t != null ? Fmt.mmss(t) : "");
            if (view["tot"] != null && plan != null) { bottom += "  ~" + Fmt.mmss(view["tot"] + plan); }
            else if (view["pass"] != null) { bottom += " / " + Fmt.mmss(view["pass"]); }
            if (offline) { bottom = "Hors ligne - garde"; }
            dc.drawText(w / 2, 122, Graphics.FONT_XTINY, bottom, Graphics.TEXT_JUSTIFY_CENTER);
        }

        // Bouton START (bandeau blanc) : action principale, ou appui en cours d'envoi
        var B = view["btn"];
        var label = pending != null ? "> " + pending : (B != null && B.size() > 0 ? B[0]["label"] : (view["done"] == true ? "Termine" : ""));
        if (label.length() > 0) {
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_WHITE);
            dc.fillRoundedRectangle(w / 2 - 62, h - 34, 124, 22, 6);
            dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h - 23, Graphics.FONT_XTINY, Fmt.cut(label, 18), Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        }
    }

    function drawSolo(dc, w, h) {
        dc.drawText(6, 6, Graphics.FONT_XTINY, "Cardio seul", Graphics.TEXT_JUSTIFY_LEFT);
        dc.drawText(8, 56, Graphics.FONT_NUMBER_MEDIUM, Fmt.mmss((System.getTimer() - startAt) / 1000), Graphics.TEXT_JUSTIFY_LEFT);
        dc.drawText(w / 2, h - 30, Graphics.FONT_XTINY, "BAS : terminer", Graphics.TEXT_JUSTIFY_CENTER);
    }

    /** Actions du menu BAS : les autres boutons de l'écran, puis « Terminer la séance » */
    function actionMenu() {
        var m = new WatchUi.Menu2({ :title => "Actions" });
        if (view != null && view["btn"] != null) {
            var B = view["btn"];
            for (var i = 0; i < B.size(); i++) { m.addItem(new WatchUi.MenuItem(Fmt.cut(B[i]["label"], 22), i == 0 ? "START" : null, i, {})); }
        }
        m.addItem(new WatchUi.MenuItem("Terminer la seance", "enregistre l'activite", 99, {}));
        return m;
    }
}

class LiveDelegate extends WatchUi.BehaviorDelegate {
    var view;
    function initialize(v) {
        BehaviorDelegate.initialize();
        view = v;
    }
    /** START : bouton principal */
    function onSelect() {
        view.tapIndex(0);
        return true;
    }
    /** BAS : autres actions */
    function onNextPage() {
        WatchUi.pushView(view.actionMenu(), new ActionDelegate(view), WatchUi.SLIDE_UP);
        return true;
    }
    function onMenu() {
        return onNextPage();
    }
    /** RETOUR : ignoré (évite de quitter la séance par erreur ; « Terminer » est dans le menu BAS) */
    function onBack() {
        return true;
    }
}

class ActionDelegate extends WatchUi.Menu2InputDelegate {
    var view;
    function initialize(v) {
        Menu2InputDelegate.initialize();
        view = v;
    }
    function onSelect(item) {
        var id = item.getId();
        WatchUi.popView(WatchUi.SLIDE_DOWN);
        if (id == 99) { view.finish(); } else { view.tapIndex(id); }
    }
}
