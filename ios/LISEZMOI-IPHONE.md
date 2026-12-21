# Hyrox Coach sur iPhone et Apple Watch : installation

Ce que fait l'app :

- **iPhone** : l'app web (hyrox-coach-nine.vercel.app), plus quatre modules natifs.
  - Synchro automatique de l'app Santé.
  - Live Activity et Dynamic Island pendant une séance, avec un bouton pour pointer le relais.
  - Apple Intelligence : analyse de séance rédigée sur l'iPhone. Il faut un iPhone 15 Pro ou plus récent sous iOS 26. Sinon, c'est le coach habituel.
  - Lien avec la montre.
- **Apple Watch** (watchOS 10 ou plus) :
  - choisir la séance, suivre le chrono, pointer les relais ;
  - vibrations 5 s avant la fin d'un relais, au changement et à mi-relais ;
  - la FC est mesurée chaque seconde. Toutes les 3 s, la montre envoie au serveur les 3 dernières mesures.
  - Le pointeur voit la FC de chaque athlète avec sa zone. Le cardio de la séance est rempli seconde par seconde.
  - La séance est enregistrée dans Santé et Activité en **Renforcement fonctionnel**.

Une mise à jour du site sur Vercel arrive dans l'app sans la reconstruire. Seuls les changements de code natif (Swift) demandent un nouveau build.

---

## A. Côté serveur (Supabase), une seule fois

1. **SQL Editor** › New query › collez le contenu de `supabase/montre-live.sql` › **Run**.
2. **Edge Functions** › **Deploy a new function** › nom **`watch-live`**.
   - Collez `supabase/functions/watch-live/index.ts`.
   - Dans les réglages de la fonction, désactivez **Verify JWT**, comme pour `health-sync`.
   - En ligne de commande, c'est l'équivalent de `supabase functions deploy watch-live --no-verify-jwt`.

## B. Préparer le Mac (une seule fois)

1. Installez Node.js (version LTS) depuis https://nodejs.org si `node -v` ne répond pas dans le Terminal.
2. Dans le Terminal :
   ```
   git clone https://github.com/pierreboissonnet-png/Hyrox---Coach.git
   cd Hyrox---Coach
   npm install
   npm run build
   npx cap sync ios
   npx cap open ios
   ```
   Toutes ces commandes se lancent depuis le dossier `Hyrox---Coach`, pas depuis `ios/`.

   `npx cap sync ios` doit finir par « Sync finished ». `npm run build` est obligatoire avant : le sync copie le dossier `dist`.

   Xcode s'ouvre sur le projet « App ». Il télécharge Capacitor (Swift Package) au premier lancement : attendez la fin de « Resolving packages » en haut de la fenêtre avant de lancer.

   Les fois suivantes : `git pull`, `npm install`, `npm run build`, `npx cap sync ios`, puis ouvrez `ios/App/App.xcodeproj`.

   Après un sync, `git status` ne doit rien montrer dans `ios/`. Si `git pull` refuse à cause de modifications locales dans `ios/`, annulez-les avec `git checkout -- ios` puis recommencez.

## C. Cible iPhone « App »

1. Cliquez sur **App** (en haut à gauche), cible **App**, onglet **Signing & Capabilities**.
2. **Team** : votre compte développeur.
3. **Bundle Identifier** : `fr.boissonnet.hyroxcoach`. Changez-le s'il est refusé : il doit être unique.
4. Vérifiez les capacités :
   - **HealthKit** avec **Background Delivery** coché ;
   - **Background Modes** : rien à cocher pour l'iPhone. Xcode n'y propose pas « Workout processing », qui n'existe que pour la montre (étape D). La ligne est déjà dans `App/Info.plist`.

   Si HealthKit manque : **+ Capability**.

## D. Ajouter l'app Apple Watch (une seule fois)

1. **File › New › Target… › watchOS › App** › Next.
   - Product Name : **`HyroxWatch`**.
   - Choisissez **Watch App for Existing iOS App**, puis **App** comme app iOS.
   - Interface : **SwiftUI**, langage : **Swift**.
   - Décochez les tests et cliquez sur **Finish**. Si Xcode propose d'activer le schéma, répondez **Activate**.
2. Xcode crée un dossier **« HyroxWatch Watch App »** dans `ios/App/`.
   - Dans le Finder, supprimez-y `ContentView.swift` et `HyroxWatchApp.swift`.
   - Copiez-y les 3 fichiers du dossier `ios/watch/` : `HyroxWatchApp.swift`, `WatchModel.swift` et `WorkoutManager.swift`.
   - Revenez dans Xcode : les fichiers apparaissent tout seuls dans le dossier. Sinon, glissez-les dans le groupe « HyroxWatch Watch App » en cochant la cible **HyroxWatch Watch App**.
3. Cible **HyroxWatch Watch App** › **General** › **Minimum Deployments** : **watchOS 10.0**.
4. Onglet **Signing & Capabilities** :
   - même **Team** ;
   - **+ Capability › HealthKit** ;
   - **+ Capability › Background Modes**, puis cochez **Workout processing**.
5. Onglet **Info**, ajoutez deux lignes (bouton +) :
   - `Privacy - Health Share Usage Description` : « Hyrox Coach lit votre fréquence cardiaque pendant la séance. »
   - `Privacy - Health Update Usage Description` : « Hyrox Coach enregistre vos séances dans Santé et Activité. »

## E. Widgets, complications et Live Activity

Rien à faire dans Xcode : le projet contient déjà les deux extensions.
- **HyroxWidgetExtension** (`fr.boissonnet.hyroxcoach.widget`, dossier `App/HyroxWidget`) : widgets « Compte à rebours » et « Séance du jour » de l'iPhone, et la Live Activity.
- **HyroxWatchWidgetExtension** (`fr.boissonnet.hyroxcoach.watchkitapp.widget`, dossier `App/HyroxWatchWidget`) : complications du cadran. Elle utilise les fichiers `HyroxWidget.swift` et `HXGlance.swift` du dossier `HyroxWidget`.

Les 4 cibles partagent l'App Group `group.fr.boissonnet.hyroxcoach`. Sur le portail Apple, il doit être coché sur les 4 Bundle IDs (voir `.github/DEPLOIEMENT.md`).
`HXGlance.swift` existe en double, dans `HyroxWidget/` et `HyroxWatch Watch App/` : gardez les deux identiques (`npm test` le vérifie).

## F. Lancer

1. En haut d'Xcode, choisissez le schéma **App** et votre iPhone, puis **▶ (Run)**.
   - La première fois, sur l'iPhone : Réglages › Général › VPN et gestion de l'appareil › faire confiance au développeur.
2. Connectez-vous. Autorisez l'accès à Santé.
   - Moi › Synchro Santé doit afficher « Active » et « Apple Watch · prête ».
3. Pour la montre : choisissez le schéma **HyroxWatch Watch App** et votre montre, puis **▶ (Run)**.
   - Vous pouvez aussi l'installer depuis l'app Watch de l'iPhone, section Disponibles.
   - Au premier lancement, la montre demande l'accès à Santé : autorisez.

### Pendant une séance

1. Le pointeur ouvre le **chrono** de la séance sur son téléphone : iPhone, Android ou navigateur. C'est lui qui fait référence.
2. Sur la montre : **Hyrox** › la séance du jour (pastille verte « Chrono ouvert »).
   - La séance démarre sur la montre, en Renforcement fonctionnel.
   - Faites glisser vers la gauche pour **Terminer**.
3. Les boutons de la montre ont le même effet que ceux du chrono : Départ, Relais → X, Sortie atelier, Terminé…
   - Le temps retenu est celui du tap sur la montre.
4. Le pointeur voit la FC et la zone de chaque athlète sous le chrono.
5. À la fin, sur la montre, **Terminer** :
   - la séance est enregistrée dans Santé et Activité ;
   - toute la FC (une mesure par seconde) part dans le cardio de la séance.
6. Sans réseau, la montre continue d'enregistrer la séance. La FC est complétée ensuite par la synchro Santé.

## G. TestFlight (pour Marine, Laurent…)

1. Sur https://appstoreconnect.apple.com : **Apps › +** › nouvelle app iOS, même Bundle ID, nom « Hyrox Coach ».
2. Dans Xcode : schéma **App**, destination **Any iOS Device (arm64)**.
   - **Product › Archive** › **Distribute App** › **App Store Connect** › Upload.
   - L'app montre et la Live Activity sont incluses automatiquement.
3. Dans App Store Connect › TestFlight : ajoutez les testeurs par e-mail.
   - Ils installent l'app TestFlight, puis Hyrox Coach.
   - L'app montre s'installe depuis l'app Watch de leur iPhone.
4. À chaque nouvelle version native : augmentez **Build** (onglet General de la cible App) avant d'archiver.

## En cas d'erreur de compilation

« Build input file cannot be found … Main.storyboard » ou « … App.entitlements » : un fichier a été envoyé sur GitHub avec une extension `.xml` en trop (cela arrive avec « Add files via upload »). Les bons noms sont `Main.storyboard`, `LaunchScreen.storyboard` et `App.entitlements`, dans `ios/App/App/`. Pour envoyer des fichiers, préférez `git add` / `git commit` / `git push`.

« Missing package product 'CapApp-SPM' » ou paquet introuvable : dans Xcode, **File › Packages › Reset Package Caches**, puis **Resolve Package Versions**.

Erreurs du type « main actor-isolated… » ou « Sendable » dans les cibles montre ou widget : il s'agit d'un réglage d'Xcode 26.
- Ouvrez la cible concernée › **Build Settings**, puis cherchez « Default Actor Isolation ».
- Choisissez **nonisolated**.
- Cherchez aussi « Swift Language Version » et choisissez **Swift 5**.

Je n'ai pas pu compiler le Swift (il faut un Mac). Copiez le message d'erreur d'Xcode, avec le fichier et la ligne, et envoyez-le-moi : je corrige.
