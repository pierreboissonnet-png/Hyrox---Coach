# Pipeline GitHub Actions — Build & Publication (iOS & watchOS)

Le workflow [release.yml](workflows/release.yml) se déclenche **manuellement** depuis GitHub :
**Onglet Actions › Build & Publish (iOS & watchOS) › Run workflow**.

Au lancement, deux champs optionnels sont proposés :
- **Version marketing** (ex. `1.1` — laisser vide pour conserver celle du projet Xcode) ;
- **Numéro de build** (laisser vide pour générer automatiquement un horodatage `AAAAMMJJHHMM`, toujours supérieur aux builds déjà envoyés depuis Xcode comme `202612081810`).

---

## Secrets GitHub à configurer (une seule fois)

Ajoutez ces **7 secrets** dans **GitHub › Settings › Secrets and variables › Actions › New repository secret** :

| Secret | Contenu |
|---|---|
| `APPLE_CERTIFICATE_BASE64` | Certificat **Apple Distribution** (`.p12`) encodé en base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Mot de passe choisi à l'export du `.p12` |
| `IOS_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach` en base64 |
| `WATCH_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach.watchkitapp` en base64 |
| `WIDGET_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach.widget` (widgets iPhone, Live Activity) en base64 |
| `WATCH_WIDGET_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach.watchkitapp.widget` (complications) en base64 |

Les 4 Bundle IDs doivent avoir la capacité **App Groups** avec `group.fr.boissonnet.hyroxcoach` ; régénérez les profils après l'avoir activée. Sous Windows : `[Convert]::ToBase64String([IO.File]::ReadAllBytes("chemin\fichier.mobileprovision")) | Set-Clipboard`.
| `APP_STORE_CONNECT_KEY_ID` | Key ID de la clé API App Store Connect (10 caractères) |
| `APP_STORE_CONNECT_ISSUER_ID` | Issuer ID App Store Connect (UUID) |
| `APP_STORE_CONNECT_PRIVATE_KEY` | Contenu complet du fichier `AuthKey_XXXXXXXXXX.p8` (texte brut ou base64) |

### Étape A — Exporter votre certificat `Apple Distribution` depuis le Mac (`.p12`)
1. Ouvrez **Trousseau d'accès** (*Keychain Access*) › **Session** › **Mes certificats**.
2. Repérez **`Apple Distribution: ... (ZRL39X5T3H)`** (s'il n'existe pas encore : Xcode › Settings › Accounts › Manage Certificates › `+` › **Apple Distribution**).
3. Clic droit sur le certificat › **Exporter…** › format `.p12`, nommez-le `apple_distribution.p12` et choisissez un mot de passe (`APPLE_CERTIFICATE_PASSWORD`).
4. Encodez-le en base64 dans le Terminal (copié directement dans le presse-papiers) :
   ```bash
   base64 -i apple_distribution.p12 | pbcopy
   ```
   Collez le résultat dans `APPLE_CERTIFICATE_BASE64`.

### Étape B — Créer les 2 profils de provisioning **App Store Connect**
Sur [developer.apple.com/account/resources/profiles](https://developer.apple.com/account/resources/profiles/list) :
1. **Profil iOS** : `+` › Distribution › **App Store Connect** › App ID `fr.boissonnet.hyroxcoach` › sélectionnez votre certificat **Apple Distribution** › nommez-le ex. `Hyrox Coach App Store` › **Generate** › **Download**.
2. **Profil watchOS** : `+` › Distribution › **App Store Connect** › App ID `fr.boissonnet.hyroxcoach.watchkitapp` › même certificat **Apple Distribution** › nommez-le ex. `Hyrox Watch App Store` › **Generate** › **Download**.
3. Encodez chaque fichier `.mobileprovision` pour les secrets GitHub :
   ```bash
   base64 -i ~/Downloads/Hyrox_Coach_App_Store.mobileprovision | pbcopy
   # -> coller dans IOS_PROVISION_PROFILE_BASE64

   base64 -i ~/Downloads/Hyrox_Watch_App_Store.mobileprovision | pbcopy
   # -> coller dans WATCH_PROVISION_PROFILE_BASE64
   ```

### Étape C — Créer une clé API App Store Connect (`.p8`)
1. Sur [appstoreconnect.apple.com](https://appstoreconnect.apple.com) › **Utilisateurs et accès** › **Intégrations** › **Clé API App Store Connect** (clé d'équipe).
2. Cliquez sur **`+`**, nommez-la `GitHub Actions`, rôle **Gestionnaire d'apps** (*App Manager*).
3. Copiez **Issuer ID** (`APP_STORE_CONNECT_ISSUER_ID`) et **Key ID** (`APP_STORE_CONNECT_KEY_ID`).
4. Téléchargez le fichier `.p8` (téléchargeable une seule fois) et copiez son contenu dans `APP_STORE_CONNECT_PRIVATE_KEY` :
   ```bash
   pbcopy < ~/Downloads/AuthKey_XXXXXXXXXX.p8
   ```

> **Pourquoi cette méthode ?**
> Votre projet Xcode local reste en signature **Automatique** (rien ne change sur votre Mac). Sur GitHub Actions, le script `.github/scripts/prepare-ios-signing.py` applique uniquement pendant le run votre certificat `.p12` + vos 2 profils (sans jamais générer de nouveaux certificats sur votre compte Apple) et synchronise automatiquement le même numéro de version/build entre l'iPhone et l'Apple Watch.
