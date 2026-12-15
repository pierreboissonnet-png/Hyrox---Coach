// App Hyrox pour Garmin (Instinct 2) : liaison au compte par code, liste des séances du jour,
// écran de séance (pointage au bouton START, cardio en direct, écarts Plan / Exo, encouragements).
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Timer;
import Toybox.WatchUi;

class HyroxApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() {
        if (Api.token() == null) {
            var p = new PairView();
            return [p, new PairDelegate(p)];
        }
        var h = new HomeView();
        return [h, new HomeDelegate(h)];
    }
}

// ---------------------------------------------------------------- Liaison au compte (code à 6 chiffres)
class PairView extends WatchUi.View {
    var pairCode = null;
    var msg = "Connexion...";
    var timer = null;

    function initialize() {
        View.initialize();
    }

    function onShow() {
        timer = new Timer.Timer();
        timer.start(method(:poll), 5000, true);
        poll();
    }

    function onHide() {
        if (timer != null) { timer.stop(); timer = null; }
    }

    function poll() {
        Api.post({ "op" => "garmin-pair", "device" => Api.device() }, method(:onResp));
    }

    function onResp(code, data) {
        if (code == 200 && data instanceof Dictionary) {
            if (data["token"] != null) {
                Api.setToken(data["token"]);
                if (timer != null) { timer.stop(); timer = null; }
                var h = new HomeView();
                WatchUi.switchToView(h, new HomeDelegate(h), WatchUi.SLIDE_LEFT);
                return;
            }
            if (data["code"] != null) { pairCode = data["code"].toString(); msg = null; }
        } else {
            msg = code < 0 ? "Telephone ?" : "Erreur " + code;
        }
        WatchUi.requestUpdate();
    }

    function onUpdate(dc) {
        var w = dc.getWidth();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        dc.drawText(6, 8, Graphics.FONT_XTINY, "Hyrox", Graphics.TEXT_JUSTIFY_LEFT);
        dc.drawText(w / 2, 62, Graphics.FONT_XTINY, "Code a saisir :", Graphics.TEXT_JUSTIFY_CENTER);
        if (pairCode != null && pairCode.length() == 6) {
            dc.drawText(w / 2, 80, Graphics.FONT_MEDIUM, pairCode.substring(0, 3) + " " + pairCode.substring(3, 6), Graphics.TEXT_JUSTIFY_CENTER);
        }
        dc.drawText(w / 2, 118, Graphics.FONT_XTINY, msg != null ? msg : "Hyrox Coach > Reglages", Graphics.TEXT_JUSTIFY_CENTER);
        dc.drawText(w / 2, 136, Graphics.FONT_XTINY, "> Montre Garmin", Graphics.TEXT_JUSTIFY_CENTER);
    }
}

class PairDelegate extends WatchUi.BehaviorDelegate {
    var view;
    function initialize(v) {
        BehaviorDelegate.initialize();
        view = v;
    }
    function onSelect() {
        view.poll();
        return true;
    }
}

// ---------------------------------------------------------------- Liste des séances du jour
class HomeView extends WatchUi.View {
    var msg = "Seances...";

    function initialize() {
        View.initialize();
    }

    function onShow() {
        load();
    }

    function load() {
        msg = "Seances...";
        WatchUi.requestUpdate();
        Api.post({ "op" => "sessions", "client" => "garmin" }, method(:onResp));
    }

    function onResp(code, data) {
        if (code == 401) {
            Api.setToken(null);
            var p = new PairView();
            WatchUi.switchToView(p, new PairDelegate(p), WatchUi.SLIDE_IMMEDIATE);
            return;
        }
        if (code != 200 || !(data instanceof Dictionary)) {
            msg = (code < 0 ? "Telephone ?" : "Erreur " + code) + "\nSTART : reessayer";
            if (data instanceof Dictionary && data["error"] != null) { msg = Fmt.cut(data["error"], 40) + "\nSTART : reessayer"; }
            WatchUi.requestUpdate();
            return;
        }
        var menu = new WatchUi.Menu2({ :title => "Hyrox" });
        var list = data["sessions"];
        if (list != null) {
            for (var i = 0; i < list.size(); i++) {
                var s = list[i];
                var sub = s["live"] == true ? "Chrono ouvert" : (s["started"] == true ? "En cours" : "A venir");
                menu.addItem(new WatchUi.MenuItem(Fmt.cut(s["name"], 24), sub, s["id"], {}));
            }
        }
        menu.addItem(new WatchUi.MenuItem("Cardio seul", null, "_solo", {}));
        menu.addItem(new WatchUi.MenuItem("Actualiser", null, "_reload", {}));
        WatchUi.switchToView(menu, new SessionMenuDelegate(), WatchUi.SLIDE_IMMEDIATE);
    }

    function onUpdate(dc) {
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2, Graphics.FONT_XTINY, msg, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
}

class HomeDelegate extends WatchUi.BehaviorDelegate {
    var view;
    function initialize(v) {
        BehaviorDelegate.initialize();
        view = v;
    }
    function onSelect() {
        view.load();
        return true;
    }
}

class SessionMenuDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }
    function onSelect(item) {
        var id = item.getId();
        if (id.equals("_reload")) {
            var h = new HomeView();
            WatchUi.switchToView(h, new HomeDelegate(h), WatchUi.SLIDE_IMMEDIATE);
            return;
        }
        var lv = new LiveView(id.equals("_solo") ? null : id, item.getLabel());
        WatchUi.switchToView(lv, new LiveDelegate(lv), WatchUi.SLIDE_LEFT);
    }
}
