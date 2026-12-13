// Libellés des règles du monde, partagés par l'écran de salon et la page d'administration.
import rolesCfg from '../core/config/roles.json';
export const RULE_LABELS: Record<string, string> = {
  maxPlayers: 'Joueurs maximum', botTarget: 'Taille de partie visée avec les bots', fillBots: 'Compléter avec des bots (0/1)', wolfRatio: 'Ratio de loups par joueur',
  zonesPerPlayer: 'Zones par joueur', density: 'Densité des liaisons entre zones', maxNeighbors: 'Voisins maximum par zone',
  oreCuivre: 'Cuivre (multiplicateur)', oreFer: 'Fer (multiplicateur)', oreDiamant: 'Diamant (multiplicateur)', oreNetherite: 'Netherite (multiplicateur)',
  day1Len: 'Durée du jour 1 (s)', dayLen: 'Durée d\'un jour (s)', nightLen: 'Durée de la nuit (s)', councilLen: 'Durée du Conseil (s)', assemblyLen: 'Durée de l\'assemblée (s)',
  cycleLimit: 'Nombre de jours maximum (0 = automatique : loups + 4)', foodHeal: 'Soin de la nourriture (multiplicateur)', botFood: 'Les bots mangent (0/1)',
  advA2: 'Avantage bots : savent qui est dans leur zone (0/1)', advA3: 'Avantage bots : flair des loups (0/1)',
  advA4: 'Avantage bots : intuition des villageois (0/1)', advA5: 'Avantage bots : vérifient parfois les alibis (0/1)', advA6: 'Avantage bots : entendent les cris de la nuit (0/1)',
  botLevel: 'Niveau des bots : 0 Facile, 1 Normal, 2 Difficile',
  botLevelAlly: 'Niveau des bots du camp des joueurs (si tous sont du même camp ; −1 : comme ci-dessus)',
  botLevelFoe: 'Niveau des bots du camp d\'en face (même condition ; −1 : comme ci-dessus)',
  roleMode: 'Composition des rôles : 0 auto, 1 libre (cases ci-dessous)', revealOnDeath: 'Révélé à la mort : 0 rien, 1 le camp, 2 le rôle'
};
// une case par rôle spécial, lue seulement en composition libre
for (const r of Object.values(rolesCfg.roles) as { id: string; name: string; icon: string; wave: number }[]) if (r.wave > 0) RULE_LABELS['role_' + r.id] = 'Rôle ' + r.icon + ' ' + r.name + ' (0/1, composition libre)';
