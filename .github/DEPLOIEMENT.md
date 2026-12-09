# Pipeline GitHub Actions — Build & Publication (Web, iOS & watchOS)

Le workflow [release.yml](workflows/release.yml) se déclenche **manuellement** depuis GitHub :
**Onglet Actions › Build & Publish (Web, iOS & watchOS) › Run workflow**.

Au lancement, vous choisissez :
- **Déployer l'application web sur Vercel** (`deploy_web`, coché par défaut) ;
- **Compiler et publier iOS + watchOS sur TestFlight** (`deploy_ios_watch`, coché par défaut) ;
- **Version marketing** (optionnel, ex. `1.1` — laisser vide pour conserver celle du projet Xcode) ;
- **Numéro de build** (optionnel — laisser vide pour utiliser `github.run_number` automatiquement).

> **Note sur les builds TestFlight déjà existants**
> Si vous avez déjà envoyé des builds manuellement depuis Xcode (par exemple builds 1 à 5 pour la version `1.0`), définissez une seule fois la variable de dépôt (**Settings › Secrets and variables › Actions › Variables**) :
> `IOS_BUILD_NUMBER_OFFSET` = `5` (ou passez à la version `1.1`).

---

## 1. Secrets GitHub pour iOS & watchOS (TestFlight)

Ajoutez ces **7 secrets** dans **GitHub › Settings › Secrets and variables › Actions › New repository secret** :

| Secret | Contenu |
|---|---|
| `APPLE_CERTIFICATE_BASE64` | Certificat **Apple Distribution** (`.p12`) encodé en base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Mot de passe choisi à l'export du `.p12` |
| `IOS_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach` en base64 |
| `WATCH_PROVISION_PROFILE_BASE64` | Profil **App Store Connect** de `fr.boissonnet.hyroxcoach.watchkitapp` en base64 |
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

---

## 2. Secrets GitHub pour l'application Web (Vercel)

Le dépôt est déjà configuré pour Vercel (`vercel.json` + URL `https://hyrox-coach-nine.vercel.app` dans `capacitor.config.json`).

Ajoutez ces **3 secrets** dans GitHub :

| Secret | Où le trouver |
|---|---|
| `VERCEL_TOKEN` | [vercel.com/account/tokens](https://vercel.com/account/tokens) › Create Token |
| `VERCEL_ORG_ID` | Dans `.vercel/project.json` (`orgId`) après `npx vercel link` en local, ou dans Vercel › Team/Account Settings |
| `VERCEL_PROJECT_ID` | Dans `.vercel/project.json` (`projectId`), ou dans Vercel › Projet › Settings › General |

> Les variables d'environnement de production (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, etc.) sont récupérées automatiquement depuis votre projet Vercel par `vercel pull`.
> Si Vercel déploie déjà automatiquement à chaque `git push`, vous pouvez simplement décocher `deploy_web` au lancement du workflow lorsque vous ne voulez publier que l'app iOS + watchOS.
