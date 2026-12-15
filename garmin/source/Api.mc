// Appels au serveur Hyrox Coach (fonction watch-live), par l'app Garmin Connect du téléphone.
// Jeton personnel (reçu à la liaison par code) dans l'en-tête « x-sync-token », comme l'Apple Watch.
import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;

module Api {
    const URL = "https://yofvnirggmpitezdsdvk.supabase.co/functions/v1/watch-live";

    function token() {
        return Application.Storage.getValue("token");
    }

    function setToken(t) {
        if (t == null) { Application.Storage.deleteValue("token"); } else { Application.Storage.setValue("token", t); }
    }

    /** Identifiant aléatoire de la montre (pour la liaison par code) */
    function device() {
        var d = Application.Storage.getValue("device");
        if (d == null) {
            Math.srand(System.getTimer());
            var chars = "abcdefghijklmnopqrstuvwxyz0123456789";
            d = "";
            for (var i = 0; i < 24; i++) {
                var k = Math.rand() % 36;
                if (k < 0) { k = -k; }
                d += chars.substring(k, k + 1);
            }
            Application.Storage.setValue("device", d);
        }
        return d;
    }

    /** POST JSON ; cb(code, data) : code 200 = réussi, négatif = pas de liaison avec le téléphone */
    function post(body, cb) {
        var headers = { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON };
        var t = token();
        if (t != null) { headers["x-sync-token"] = t; }
        Communications.makeWebRequest(URL, body, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => headers,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, cb);
    }
}

/** Petits outils d'affichage */
module Fmt {
    /** 75 -> "1:15" ; 3725 -> "1:02:05" */
    function mmss(sec) {
        if (sec == null) { return "--"; }
        var v = sec.toNumber();
        if (v < 0) { v = 0; }
        if (v >= 3600) {
            return (v / 3600).format("%d") + ":" + (v / 60 % 60).format("%02d") + ":" + (v % 60).format("%02d");
        }
        return (v / 60).format("%d") + ":" + (v % 60).format("%02d");
    }

    /** Écart signé : "+0:05", "-0:12" */
    function signed(x) {
        if (x == null) { return ""; }
        var s = x > 0.5 ? "+" : (x < -0.5 ? "-" : "");
        return s + mmss(x < 0 ? -x : x);
    }

    /** Caractères absents des polices de la montre (flèche, signe moins) remplacés ; texte coupé à n caractères */
    function cut(s, n) {
        if (s == null) { return ""; }
        var out = "";
        var cs = s.toString().toCharArray();
        for (var i = 0; i < cs.size(); i++) {
            var c = cs[i].toNumber();
            if (c == 8594) { out += ">"; }
            else if (c == 8722 || c == 8211) { out += "-"; }
            else if (c == 8217) { out += "'"; }
            else { out += cs[i].toString(); }
        }
        if (n != null && out.length() > n) { out = out.substring(0, n); }
        return out;
    }
}
