# Re:ZERO — Return by Death ⚔️

**Fan-jeu d'action 3D jouable dans le navigateur**, inspiré de *Re:Zero kara Hajimeru Isekai Seikatsu*.
Vrais modèles 3D animés (fichiers GLB : personnages, créatures, arbres…) + terrain, ciel, sons et musique générés procéduralement.

## 📱 Jouer sur téléphone

**Option 1 — APK Android (téléchargeable)**
1. Va dans les **[Releases du dépôt](https://github.com/nything332/ReZero/releases/tag/apk-latest)**
2. Télécharge `ReZero-ReturnByDeath.apk`
3. Ouvre-le sur ton téléphone → autorise les **sources inconnues** si demandé → installe 🎮

L'APK est compilé automatiquement par GitHub Actions (workflow `Build APK Android`).

**Option 2 — PWA (sans installation)**
1. Ouvre l'URL du jeu dans Chrome (Android) ou Safari (iPhone)
2. Menu → **« Ajouter à l'écran d'accueil »** → il se lance en plein écran, icône incluse

**Commandes tactiles** : joystick virtuel à gauche (bouger, vitesse variable) · glisser à droite (regarder) · ⚔ attaquer (maintenir = enchaîner) · ↻ esquive · » sprint · II pause.
La qualité graphique est réduite automatiquement sur mobile (herbe, ombres, résolution) pour garder la fluidité.

## 🎮 Jouer (ordinateur)

```bash
npm install
npm run dev
```

Puis ouvre `http://localhost:5173` (le serveur lie aussi `0.0.0.0` pour être accessible en réseau).

```bash
npm run build   # build de production dans dist/
npm run preview # sert le build de production
node test/smoke.mjs # test de fumée headless du cœur du jeu
npx cap add android && npx cap sync android # préparer le projet Android (local)
```

## 🕹️ Contrôles

| Touche | Action |
| --- | --- |
| **ZQSD / WASD / Flèches** | Se déplacer (AZERTY : ZQSD natif) |
| **Souris (glisser)** | Orienter la caméra |
| **Molette** | Zoom |
| **Clic gauche** | Attaquer à l'épée (combo à 3 coups) |
| **Espace** | Esquive roulée (invincible) |
| **Shift** | Sprint |
| **Échap** | Pause |
| **M** | Couper / activer le son |

## ⚙️ Contenu

- **Joueur** : modèle 3D riggé animé de Subaru (tracksuit vert recoloré, épée tenue à la main droite) — idle, marche, course, coup d'épée synchronisé sur les dégâts, roulade, mort.
- **Ennemis mabeasts** : spectres flottants, renards rapides (bonds), squelettes guerriers, et le **Grand Mabeast** (boss : écrasement avec onde de choc + invocations) — tous en modèles GLB animés (apparition, attaques, dégâts, mort).
- **Vagues infinies** avec boss toutes les 4 vagues, soins entre les vagues, compteur de kills et de morts.
- **Return by Death** : à chaque mort, écran des yeux violets de Satella, retour au point de départ de la vague — mais tu te souviens de tout.
- **Monde** : terrain sculpté avec lac, sentier de terre, herbe instanciée au vent (22 000 brins), **vrais arbres/rochers/buissons/champignons en GLB** instanciés, fleurs, lucioles, et la **Baleine Blanche** qui vole dans le ciel.
- **Graphismes** : éclairage heure dorée + ombres PCF, ciel procédural (gradient, soleil, nuages fbm), eau avec réflexion spéculaire, bloom HDR, vignette + grain + grade couleur, MSAA 4×.
- **Audio** : 100 % procédural WebAudio (vent, pad musical en boucle, mélodie aléatoire, effets de combat).

## 🧪 Architecture

```
index.html      # page + overlays (titre, HUD, mort, pause)
style.css       # interface
src/
  main.js       # boucle, états, entrées, vagues, caméra, chargement des modèles
  scene.js      # rendu, lumières, ciel, post-traitement
  world.js      # terrain, eau, herbe, végétation GLB instanciée, baleine…
  assets.js     # chargement des GLB (GLTFLoader) + normalisation
  player.js     # modèle animé + contrôleur Subaru
  enemies.js    # modèles animés + IA mabeasts + boss
  fx.js         # particules, arcs d'épée, secousses, dégâts flottants
  audio.js      # synthèse audio WebAudio
  ui.js         # HUD
  utils.js      # bruit procédural, terrain, maths
public/models/  # 18 fichiers GLB (personnages, créatures, nature)
test/smoke.mjs  # simulation headless sans WebGL (charge les vrais GLB)
```

---
*Fan-jeu non officiel. Re:Zero appartient à ses auteurs respectifs (Tappei Nagatsuki / Kadokawa).*
