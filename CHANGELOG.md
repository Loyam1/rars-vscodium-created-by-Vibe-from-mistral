# Changelog

Toutes les modifications notables de cette extension sont documentées dans ce
fichier.
## [1.4.0] - 2026

### Ajouté

- Section « Mémoire » dans le panneau de débogage, inspirée de la fenêtre
  « Data Segment » de RARS : table d'adresses et de mots de 32 bits
  (little-endian) avec colonne d'adresse et 4 colonnes de valeurs ;
- Sélecteur de catégorie de mémoire : `.data`, `.extern`, `heap`, `gp`, `sp`,
  `.text`, `MMIO` — pour `gp` et `sp`, la fenêtre est ancrée sur la valeur
  courante du registre (la valeur la plus récemment empilée apparaît en
  première ligne) ;
- Options d'affichage par cases à cocher : adresses hexadécimales, valeurs
  hexadécimales, ASCII (4 caractères par cellule) ;
- Suivi de la mémoire au fur et à mesure de l'exécution : lecture possible
  pendant l'exécution continue côté pont (sans échange d'instance mémoire) et
  rafraîchissement périodique côté panneau, avec conservation de la position
  de défilement ;
- Registres entiers et flottants affichés côte à côte lorsque le panneau est
  élargi ;
- Section « Mémoire » ouverte par défaut.

## [1.3.5] - 2025

### Corrigé

- Affichage des registres virgule flottante dans le panneau de débogage : pour
  les doubles, la valeur brute 64 bits dépassait la précision des nombres JSON
  (au-delà de 2^53) et les valeurs « rondes » (2.0, 0.5…) s'affichaient 0. Le
  pont envoie désormais pour chaque registre FP ses bits bruts en hexadécimal
  (8 chiffres pour un float, 16 pour un double) et la valeur déjà interprétée,
  que le panneau affiche directement.

## [1.3.2] - 2025

Republication de la version 1.3.1 (numéro définitivement réservé sur Open VSX
après suppression) : aucun changement fonctionnel, contenu identique à la
1.3.1.

## [1.3.1] - 2025

### Corrigé

- URL du dépôt dans `package.json` (renvoi vers le dépôt GitHub actuel).

## [1.3.0] - 2025

### Ajouté

- Ce fichier `CHANGELOG.md`, qui documente désormais toutes les modifications
  notables de l'extension version par version ;
- Signalement des problèmes : en cas d'erreur d'exécution, un message avec un
  bouton ouvre directement la création d'une nouvelle issue GitHub (URL aussi
  renseignée dans le champ `bugs` de `package.json` et dans le README).

## [1.2.2]

### Modifié

- Suppression du bouton interface graphique ;
- Correctifs sur le pont de débogage et le panneau.

## [1.2.1]

### Corrigé

- Correctifs divers.

## [1.2.0]

### Ajouté

- Exécution et débogage via le pont Java (`resources/bridge/RarsBridge.java`) ;
- Auto-complétion des instructions RISC-V avec arguments en texte fantôme ;
- Étiquettes de registres dynamiques via commentaires (`# t0="compteur"`) ;
- Balise `# @pause` pour marquer une pause dans l'exécution.

## [1.1.0]

### Modifié

- Fermer le panneau de débogage termine la session.

## [1.0.0]

### Ajouté

- Première publication : exécution du fichier `.asm` actif avec RARS depuis
  VSCodium, plateau de débogage (Lancer/Arrêter, Continuer/Pause, Pas-à-pas),
  points d'arrêt, sortie du programme capturée.
