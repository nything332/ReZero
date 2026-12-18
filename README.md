# Re:ZERO — Return by Death ⚔️

**Fan-jeu d'action 3D jouable dans le navigateur**, inspiré de *Re:Zero kara Hajimeru Isekai Seikatsu*.
Tout est généré procéduralement : modèles, terrain, animations, ciel, sons et musique — aucun asset externe.

## 🎮 Jouer

```bash
npm install
npm run dev
```

Puis ouvre `http://localhost:5173` (le serveur lie aussi `0.0.0.0` pour être accessible en réseau).

```bash
npm run build   # build de production dans dist/
npm run preview # sert le build de production
node test/smoke.mjs # test de fumée headless du cœur du jeu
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

- **Joueur** : Natsuki Subaru modélisé en procédural (cheveux piquants, tracksuit vert à bandes, épée), animation procédurale complète (marche, course, combo, roulade, chute).
- **Ennemis mabeasts** : limaces acides, lapins aux yeux rouges (sauts avec squash & stretch), **Lapin Géant** (boss : écrasement avec onde de choc + invocations).
- **Vagues infinies** avec boss toutes les 4 vagues, soins entre les vagues, compteur de kills et de morts.
- **Return by Death** : à chaque mort, écran des yeux violets de Satella, retour au point de départ de la vague — mais tu te souviens de tout.
- **Monde** : terrain sculpté avec lac, sentier de terre, herbe instanciée au vent (22 000 brins), arbres, rochers, fleurs, lucioles, et la **Baleine Blanche** qui vole dans le ciel.
- **Graphismes** : éclairage heure dorée + ombres PCF, ciel procédural (gradient, soleil, nuages fbm), eau avec réflexion spéculaire, bloom HDR, vignette + grain + grade couleur, MSAA 4×.
- **Audio** : 100 % procédural WebAudio (vent, pad musical en boucle, mélodie aléatoire, effets de combat).

## 🧪 Architecture

```
index.html      # page + overlays (titre, HUD, mort, pause)
style.css       # interface
src/
  main.js       # boucle, états, entrées, vagues, caméra
  scene.js      # rendu, lumières, ciel, post-traitement
  world.js      # terrain, eau, herbe, arbres, baleine…
  player.js     # modèle + contrôleur Subaru
  enemies.js    # modèles + IA mabeasts + boss
  fx.js         # particules, arcs d'épée, secousses, dégâts flottants
  audio.js      # synthèse audio WebAudio
  ui.js         # HUD
  utils.js      # bruit procédural, terrain, maths
test/smoke.mjs  # simulation headless sans WebGL
```

---
*Fan-jeu non officiel. Re:Zero appartient à ses auteurs respectifs (Tappei Nagatsuki / Kadokawa).*
