# Journal des modifications

Toutes les modifications notables de cette extension sont documentees dans ce
fichier.

## [1.5.0] - 2026-12-18

### Ajoute

- Reglages du panneau de debogage, accessibles depuis le bouton « Parametres »
  du panneau et appliques en direct :
  - valeurs des registres entiers en hexadecimal, decimal ou les deux ;
  - noms ABI, numeros de registres ou les deux ;
  - ordre des registres par numero ou par groupes d'usage ABI ;
  - bits bruts, valeur interpretee ou les deux pour les registres virgule
    flottante ;
  - cases pour afficher ou masquer les registres virgule flottante, l'instruction
    courante, les etiquettes de registres, la mise en evidence des valeurs
    modifiees et la section Memoire ;
  - options initiales d'affichage de la memoire : adresses et valeurs
    hexadecimales, ASCII et segment par defaut.

### Corrige

- Les etiquettes de registres dynamiques ne sont desormais actives qu'apres
  l'execution de leur ligne de definition, et non des que le debogueur atteint
  cette ligne.

## [1.4.0] - 2026

### Ajoute

- Section « Memoire » dans le panneau de debogage, inspiree de la fenetre
  « Data Segment » de RARS : table d'adresses et de mots de 32 bits
  (little-endian) avec colonne d'adresse et 4 colonnes de valeurs ;
- Selecteur de categorie de memoire : `.data`, `.extern`, `heap`, `gp`, `sp`,
  `.text`, `MMIO` — pour `gp` et `sp`, la fenetre est ancree sur la valeur
  courante du registre (la valeur la plus recemment empilee apparait en
  premiere ligne) ;
- Options d'affichage par cases a cocher : adresses hexadecimales, valeurs
  hexadecimales, ASCII (4 caracteres par cellule) ;
- Suivi de la memoire au fur et a mesure de l'execution : lecture possible
  pendant l'execution continue cote pont (sans echange d'instance memoire) et
  rafraichissement periodique cote panneau, avec conservation de la position
  de defilement ;
- Registres entiers et flottants affiches cote a cote lorsque le panneau est
  elargi ;
- Section « Memoire » ouverte par defaut.

## [1.3.5] - 2025

### Corrige

- Affichage des registres virgule flottante dans le panneau de debogage : pour
  les doubles, la valeur brute 64 bits depassait la precision des nombres JSON
  (au-dela de 2^53) et les valeurs « rondes » (2.0, 0.5...) s'affichaient 0. Le
  pont envoie desormais pour chaque registre FP ses bits bruts en hexadecimal
  (8 chiffres pour un float, 16 pour un double) et la valeur deja interpretee,
  que le panneau affiche directement.

## [1.3.2] - 2025

Republication de la version 1.3.1 (numero definitivement reserve sur Open VSX
apres suppression) : aucun changement fonctionnel, contenu identique a la
1.3.1.

## [1.3.1] - 2025

### Corrige

- URL du depot dans `package.json` (renvoi vers le depot GitHub actuel).

## [1.3.0] - 2025

### Ajoute

- Ce fichier `CHANGELOG.md`, qui documente desormais toutes les modifications
  notables de l'extension version par version ;
- Signalement des problemes : en cas d'erreur d'execution, un message avec un
  bouton ouvre directement la creation d'une nouvelle issue GitHub (URL aussi
  renseignee dans le champ `bugs` de `package.json` et dans le README).

## [1.2.2]

### Modifie

- Suppression du bouton interface graphique ;
- Correctifs sur le pont de debogage et le panneau.

## [1.2.1]

### Corrige

- Correctifs divers.

## [1.2.0]

### Ajoute

- Execution et debogage via le pont Java (`resources/bridge/RarsBridge.java`) ;
- Auto-completion des instructions RISC-V avec arguments en texte fantome ;
- Etiquettes de registres dynamiques via commentaires (`# t0="compteur"`) ;
- Balise `# @pause` pour marquer une pause dans l'execution.

## [1.1.0]

### Modifie

- Fermer le panneau de debogage termine la session.

## [1.0.0]

### Ajoute

- Premiere publication : execution du fichier `.asm` actif avec RARS depuis
  VSCodium, plateau de debogage (Lancer/Arreter, Continuer/Pause, Pas-a-pas),
  points d'arret, sortie du programme capturee.
