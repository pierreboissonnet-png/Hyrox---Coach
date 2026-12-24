// Bibliothèque des mouvements (version 2.2) : 3 à 4 consignes clés par exercice et une recherche de vidéo.
// Repères généraux de technique ; en cas de douleur, adapter ou demander à un coach.
export const TECH = {
  run: ['Buste droit, regard loin devant', 'Pied qui se pose sous le bassin, pas devant', 'Cadence élevée (≈ 170 à 180 pas/min), petites foulées en sortie d’atelier', 'Bras à 90°, épaules relâchées'],
  ski: ['Bras tendus en haut, poignée à hauteur du visage', 'Le mouvement part des hanches : on plie, on pousse vers le bas', 'Mains qui finissent près des cuisses, puis remontée lente', 'Respirer à chaque tirage'],
  push: ['Bras tendus ou fléchis, corps à 45°', 'Petits pas rapides, pousser avec les jambes', 'Ne jamais s’arrêter : repartir coûte cher', 'Regard vers le sol, dos plat'],
  pull: ['Se placer bas, talons ancrés', 'Tirer main sur main, corde contre le corps', 'Reculer d’un pas quand la corde s’accumule', 'Le dos reste plat, les jambes travaillent'],
  burp: ['Poitrine au sol, mains à plat', 'Remonter pieds écartés, sauter loin à deux pieds', 'Réception souple, enchaîner sans pause', 'Rythme régulier plutôt que des séries rapides'],
  row: ['Ordre : jambes, buste, bras ; retour dans l’ordre inverse', 'Talons qui poussent, dos gainé', 'Tirage sous la poitrine, coudes près du corps', 'Retour deux fois plus lent que la poussée'],
  farm: ['Charges le long du corps, épaules basses', 'Gainage fort, petits pas rapides', 'Serrer les poignées, pouces par-dessus', 'Poser les charges proprement si besoin, sans les lâcher'],
  lunges: ['Sac sur les épaules, buste droit', 'Genou arrière qui frôle le sol', 'Genou avant au-dessus de la cheville', 'Pas réguliers, respiration à chaque fente'],
  wb: ['Squat complet : hanches sous les genoux', 'La poussée vient des jambes, les bras finissent', 'Viser au-dessus de la cible, rattraper en descendant', 'Séries fixes (ex. 15) et pauses courtes prévues'],
  burpee: ['Mains au sol, poitrine qui touche', 'Remonter en ramenant les pieds sous les hanches', 'Petit saut, mains au-dessus de la tête', 'Respirer en haut, rythme constant'],
  kbswing: ['Charnière de hanche, pas un squat', 'Kettlebell qui passe entre les cuisses, avant-bras contre l’intérieur', 'Hanches qui claquent, fessiers serrés en haut', 'Bras détendus, la cloche flotte jusqu’à hauteur des épaules'],
  goblet: ['Kettlebell contre la poitrine, coudes sous la charge', 'Descendre entre les talons, buste droit', 'Genoux dans l’axe des pieds', 'Remonter en poussant le sol'],
  squat: ['Pieds largeur d’épaules, pointes légèrement ouvertes', 'Descendre hanches en arrière, dos neutre', 'Genoux dans l’axe des pieds', 'Remonter en poussant le sol, respiration bloquée pendant l’effort'],
  deadlift: ['Barre contre les tibias, dos plat', 'Pousser le sol, la barre glisse le long des jambes', 'Verrouiller hanches et genoux en même temps', 'Redescendre en contrôlant, hanches d’abord'],
  pushup: ['Corps gainé en planche', 'Coudes à 45° du corps', 'Poitrine qui frôle le sol', 'Sur les genoux si la technique se dégrade'],
  plank: ['Coudes sous les épaules', 'Bassin aligné, fessiers serrés', 'Nombril rentré, respiration calme', 'Arrêter dès que le bas du dos se creuse'],
  mountain: ['Position de pompe, épaules au-dessus des mains', 'Genoux vers la poitrine en alternance', 'Bassin stable, pas trop haut', 'Rythme régulier'],
  airsquat: ['Bras devant pour l’équilibre', 'Hanches sous les genoux', 'Talons au sol', 'Remonter complètement'],
  sbclean: ['Sac entre les pieds, dos plat', 'Charnière de hanche puis extension explosive', 'Recevoir le sac contre la poitrine en squat', 'Se relever, poser le sac au sol à chaque répétition'],
  ruck: ['Sac serré, charge haute et près du dos', 'Pas courts, buste légèrement penché', 'Boire et manger régulièrement', 'Augmenter la durée avant la charge'],
  pullup: ['Prise un peu plus large que les épaules', 'Omoplates qui descendent avant de tirer', 'Menton au-dessus de la barre', 'Descente contrôlée jusqu’aux bras tendus'],
  jumplunge: ['Fente basse, buste droit', 'Sauter et changer de jambe en l’air', 'Réception souple', 'Remplacer par des fentes marchées en cas de douleur au genou'],
  mobility: ['Chevilles, hanches, colonne, épaules', 'Mouvements lents et amples', 'Respiration profonde', 'Jamais de douleur'],
}
export const techOf = ex => TECH[ex] || null
export const videoUrl = label => 'https://www.youtube.com/results?search_query=' + encodeURIComponent((label || '') + ' technique hyrox')
