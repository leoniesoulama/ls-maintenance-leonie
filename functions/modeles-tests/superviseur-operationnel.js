// =============================================================
// Test en ligne « Superviseur opérationnel » (v609, demande de Mme SOULAMA du 29/12/2026 : « générer pour test en
// ligne un test superviseur opérationnel »). Même forme que le test du superviseur de maintenance (v606) :
// 5 parties, 100 points, 90 minutes, QCM et tests visuels corrigés tout seuls, réponses écrites et orales notées par
// la RH avec un corrigé. Serveur seulement : contient les bonnes réponses, jamais importé par l'application.
// Noms et lieux des questions : fictifs.
// =============================================================

const PARTIES = {
  A: "Partie A – Exploitation et transport sur site",
  B: "Partie B – Lecture d'images et de documents",
  C: "Partie C – Sécurité et décisions de départ",
  D: "Partie D – Calculs, rendement et planning",
  E: "Partie E – Encadrement, intégrité et communication",
};

const q = (id, partie, type, texte, extra = {}) => ({ id, partie: PARTIES[partie], type, texte, points: 1, ...extra });
const qcm = (id, partie, texte, choix, bonne, extra = {}) => q(id, partie, "qcm", texte, { choix, bonne, ...extra });
const visuel = (id, partie, fichier, texte, choix, bonne, extra = {}) => q(id, partie, "image", texte, { image: { fichier }, choix, bonne, ...extra });
const ecrit = (id, partie, texte, points, corrige, extra = {}) => q(id, partie, "ecrit", texte, { points, corrige, ...extra });
const oral = (id, partie, texte, points, dureeOral, corrige) => q(id, partie, "oral", texte, { points, dureeOral, corrige });

const VOYANTS = [
  "Pression d'huile moteur",
  "Température du liquide de refroidissement",
  "Charge de la batterie (alternateur)",
  "Défaut du circuit de freinage / frein de stationnement",
  "Préchauffage du moteur diesel",
  "Réserve de carburant",
];

export const SUPERVISEUR_OPERATIONNEL = {
  titre: "Test superviseur opérationnel",
  description: "Superviseur d'exploitation de site (camions, chauffeurs, convois, sécurité) : 65 questions, 100 points, 90 minutes. QCM et tests visuels corrigés tout seuls ; 5 réponses écrites et 3 réponses orales à noter.",
  dureeMin: 90,
  melanger: true,
  consignes: [
    "Test de recrutement : superviseur opérationnel (exploitation d'un site de transport). Durée : 90 minutes. 100 points.",
    "5 parties : A exploitation et transport, B lecture d'images et de documents, C sécurité et décisions de départ, D calculs et planning, E encadrement, intégrité et communication.",
    "Une seule réponse par question à choix. Touchez une image pour l'agrandir.",
    "Réponses écrites : phrases courtes, allez à l'essentiel, donnez les actions dans l'ordre où vous les feriez.",
    "Réponses orales : vous parlez une seule fois, préparez votre réponse avant de toucher « enregistrer ».",
    "Pas de calculatrice : sortir de l'application termine le test. Les calculs sont simples, faites-les de tête ou sur une feuille.",
  ].join("\n"),
  guideRh: [
    "Seuils proposés : 70/100 et plus = entretien avec le responsable des opérations ; 55 à 69 = à revoir selon l'entretien ; moins de 55 = non retenu.",
    "Questions éliminatoires (marquées dans la correction) : sécurité (alcool, fatigue, freins, passager) et honnêteté (faux pointage, rations fictives, argent du client). Une seule réponse fausse est un signal grave, même avec une bonne note : à aborder en entretien avant toute décision.",
    "Regardez le résultat par partie : un bon superviseur doit avoir au moins la moitié des points en C (sécurité) et en D (calculs et planning). Un candidat fort en A mais faible en D connaît le terrain mais ne saura pas piloter la production.",
    "Écrits et oraux : faites noter les réponses par le responsable des opérations (M. KAMARA) ou le coordinateur, avec le corrigé. Comparez ce qu'il dit de son expérience (sites, nombre de camions et de chauffeurs dirigés) avec son CV et ses références.",
    "Après le test en ligne : entretien en vidéo ou sur site avec le responsable des opérations, sur des situations réelles (convoi, accident, chauffeur absent, client mécontent).",
  ].join("\n"),
  questions: [
    // ------------------------------------------------------------ Partie A – Exploitation et transport sur site (14 points)
    qcm("a01", "A", "Quel est le rôle principal d'un superviseur opérationnel sur un site ?", [
      "Réparer lui-même les camions en panne",
      "Faire produire les camions et les équipes du site en sécurité, suivre la production chaque jour et en rendre compte",
      "Tenir la comptabilité du site",
      "Conduire un camion quand un chauffeur manque",
    ], 1),
    qcm("a02", "A", "Le temps de cycle d'un camion benne comprend :", [
      "Seulement le trajet chargé",
      "Le chargement, le trajet chargé, le bennage, le retour à vide et les attentes",
      "Seulement le temps passé à la pelle",
      "Le temps de la pause de midi",
    ], 1),
    qcm("a03", "A", "À quoi sert d'abord le bon de livraison (BL) signé par le client ?", [
      "À calculer le salaire du chauffeur",
      "À prouver le travail fait, pour que le client accepte la facture",
      "À remplacer le pointage du chauffeur",
      "À rien : le client a ses propres chiffres",
    ], 1),
    qcm("a04", "A", "Le contrôle du camion par le chauffeur (tour du véhicule, niveaux, pneus, freins, feux) se fait :", [
      "Une fois par semaine, le lundi",
      "Avant chaque prise de poste, de jour comme de nuit",
      "Seulement quand le camion fait un bruit",
      "Seulement après une panne",
    ], 1),
    qcm("a05", "A", "Sur la piste d'une mine, qui fixe les priorités de passage et les vitesses ?", [
      "Le chauffeur le plus ancien",
      "Chaque chauffeur selon son habitude",
      "Le plan de circulation et les consignes du site (du client), que tout le monde respecte",
      "Le superviseur, comme il veut, chaque jour",
    ], 2),
    qcm("a06", "A", "Sur une piste poussiéreuse, quelle distance garde un camion derrière celui qui le précède ?", [
      "Il reste collé pour profiter du passage",
      "10 mètres suffisent",
      "La distance fixée par le site (souvent au moins 50 m), et plus encore quand la poussière gêne la vue",
      "La distance n'a pas d'importance sur une piste privée",
    ], 2),
    qcm("a07", "A", "Pourquoi refuse-t-on de surcharger un camion, même si le client le demande ?", [
      "Parce que cela fait moins de voyages",
      "Parce que cela use les pneus, les freins et le châssis, et augmente le risque d'accident et de renversement",
      "Parce que le chauffeur n'aime pas",
      "On ne refuse pas : le client paie à la tonne",
    ], 1),
    qcm("a08", "A", "Pendant que la pelle charge son camion, où se tient le chauffeur ?", [
      "À côté du camion, pour guider le godet",
      "Dans sa cabine, portière fermée, sauf consigne contraire du site — jamais sous le godet",
      "Derrière le camion",
      "Sur la benne, pour répartir la charge",
    ], 1),
    qcm("a09", "A", "Avant de lever la benne pour décharger, le chauffeur vérifie :", [
      "Seulement que le moteur tourne",
      "Que le sol est plat et solide, qu'il n'y a rien au-dessus (lignes électriques) et personne derrière",
      "Que la radio fonctionne",
      "Rien : il lève et repart vite",
    ], 1),
    qcm("a10", "A", "Au déchargement en bord de verse (talus), le chauffeur :", [
      "Recule jusqu'au bord pour décharger plus loin",
      "S'arrête contre le merlon de sécurité (bourrelet de terre) et ne le dépasse jamais",
      "Décharge en roulant",
      "Décharge où il veut si personne ne regarde",
    ], 1),
    qcm("a11", "A", "Un camion en bon état reste au parking toute la journée parce qu'on ne lui a pas donné de travail. Ce temps est :", [
      "Un temps de panne",
      "Un temps de repos normal",
      "Un camion disponible non utilisé : une perte de chiffre d'affaires à signaler tout de suite au responsable",
      "Sans importance",
    ], 2),
    qcm("a12", "A", "Pourquoi organise-t-on une rotation des chauffeurs (jours de travail puis jours de repos) ?", [
      "Pour payer moins de rations",
      "Pour éviter la fatigue, qui cause des accidents, et garder des chauffeurs en forme",
      "Parce que les chauffeurs le demandent",
      "Pour faire travailler les camions moins longtemps",
    ], 1),
    qcm("a13", "A", "Un chauffeur a fini son poste de nuit à 6 h. Le chef de chantier veut qu'il reprenne le poste de jour à 7 h. Que faites-vous ?", [
      "J'accepte : il est déjà sur place",
      "J'accepte s'il prend un café",
      "Je refuse : il doit se reposer ; je mets un autre chauffeur ou le camion attend",
      "Je le laisse décider",
    ], 2),
    qcm("a14", "A", "En début de journée, que fait d'abord le superviseur ?", [
      "Il attend les appels du client",
      "Il fait le point : camions disponibles et en panne, chauffeurs présents, consignes de sécurité du jour, programme donné à chacun",
      "Il remplit les rapports du mois",
      "Il fait le plein de son véhicule",
    ], 1),

    // ------------------------------------------------------------ Partie B – Lecture d'images et de documents (19 points)
    ...[1, 2, 4].map((n, i) => visuel(`b0${i + 1}`, "B", "voyants.jpg",
      `Figure 1 – Voyants du tableau de bord d'un camion. Comment s'appelle le voyant n° ${n} ?`, VOYANTS, n - 1)),
    visuel("b04", "B", "voyants.jpg", "Figure 1 – Un chauffeur vous appelle : le voyant n° 1 s'est allumé en roulant. Que lui dites-vous ?", [
      "Continue jusqu'au site, on regardera ce soir",
      "Ajoute du liquide de refroidissement",
      "Arrête-toi dès que possible en sécurité, coupe le moteur et ne redémarre pas : je préviens la maintenance",
    ], 2, { eliminatoire: true }),
    visuel("b05", "B", "manometre.jpg", "Figure 2 – Au démarrage, le manomètre d'air des freins indique ceci et l'alarme sonne. Le chauffeur est en retard pour le convoi. Que doit-il faire ?", [
      "Partir doucement : la pression montera en roulant",
      "Attendre, moteur tournant, que l'aiguille sorte de la zone rouge et que l'alarme s'arrête, puis essayer les freins avant de partir",
      "Partir et prévenir le mécanicien à l'arrivée",
    ], 1, { eliminatoire: true }),
    visuel("b06", "B", "pneus.jpg", "Figure 5 – Les zones rouges montrent où la gomme est usée. Quel pneu montre une usure due à un manque de gonflage (pneu pas assez gonflé) ?", [
      "Pneu A", "Pneu B", "Pneu C", "Pneu D",
    ], 1),
    visuel("b11", "B", "bon.jpg", "Figure 3 – Poids brut 62,4 t et tare 18,9 t. Quel est le vrai poids net ?", [
      "34,5 t, comme écrit sur le bon", "43,5 t", "81,3 t", "18,9 t",
    ], 1, { points: 2 }),
    visuel("b12", "B", "bon.jpg", "Figure 3 – Que remarquez-vous sur les heures écrites sur ce bon ?", [
      "Rien d'anormal",
      "Le déchargement (13 h 50) est écrit avant le chargement (14 h 20) : le bon est faux ou mal rempli",
      "Le voyage a duré trop longtemps",
    ], 1),
    visuel("b13", "B", "bon.jpg", "Figure 3 – Le chauffeur vous remet ce bon le soir. Que faites-vous ?", [
      "Je le classe tel quel",
      "Je signe moi-même à la place du client",
      "Je fais corriger le bon et je le fais signer et tamponner par le client (avec la pesée) avant de le remettre ; sans signature du client, il ne prouve rien",
      "Je le jette et j'en fais un nouveau",
    ], 2, { points: 2 }),
    visuel("b14", "B", "bon.jpg", "Figure 3 – Le vrai poids net (43,5 t) dépasse la charge utile du camion (32 t). Qu'est-ce que cela veut dire et que faites-vous ?", [
      "Bonne nouvelle : plus de tonnes facturées",
      "Le camion a été surchargé : je le signale au client et au responsable, et je demande que les prochains chargements respectent la charge utile",
      "Rien : c'est le problème du client",
    ], 1, { points: 2 }),
    visuel("b21", "B", "planning.jpg", "Figure 4 – Règle du site : 12 jours de travail d'affilée au plus, puis repos. Quel chauffeur ne respecte pas la règle ?", [
      "KOUASSI Jean", "TRAORE Ali", "BAMBA Issa", "DIALLO Sékou",
    ], 1, { points: 2 }),
    visuel("b22", "B", "planning.jpg", "Figure 4 – Combien de chauffeurs sont au travail le jeudi 24 ?", ["2", "3", "4", "5"], 1),
    visuel("b23", "B", "planning.jpg", "Figure 4 – Le samedi 26, TRAORE Ali doit partir en repos. Qui est le plus indiqué pour le remplacer ?", [
      "KOUASSI Jean, qui vient de commencer son repos",
      "YAO Marc, qui a déjà eu 5 jours de repos",
      "DIALLO Sékou, qui a eu 3 jours de repos",
      "Personne : TRAORE Ali continue",
    ], 1, { points: 2 }),
    visuel("b24", "B", "planning.jpg", "Figure 4 – Combien de jours de repos YAO Marc a-t-il eus du 15 au 28 ?", ["5", "6", "7", "8"], 2),

    // ------------------------------------------------------------ Partie C – Sécurité et décisions de départ (20 points)
    qcm("c01", "C", "À la prise de poste, un chauffeur sent l'alcool. Il dit qu'il a bu hier soir et qu'il va bien. Que faites-vous ?", [
      "Il conduit, puisqu'il dit qu'il va bien",
      "Il conduit, mais seulement sur le site",
      "Il ne conduit pas aujourd'hui : je le retire du poste, je fais faire le contrôle par le HSE et je fais un rapport",
      "Je lui donne de l'eau et il part une heure plus tard",
    ], 2, { points: 2, eliminatoire: true }),
    qcm("c02", "C", "Un chauffeur vous dit qu'il n'a dormi que deux heures et qu'il doit conduire cette nuit. Que faites-vous ?", [
      "Il conduit : il connaît bien la route",
      "Il ne conduit pas cette nuit : je le remplace ou le camion attend",
      "Il conduit en buvant du café",
      "Il conduit, mais moins vite",
    ], 1, { points: 2, eliminatoire: true }),
    qcm("c03", "C", "Au contrôle avant départ, l'avertisseur de recul d'un camion ne marche pas. Que décidez-vous ?", [
      "Il travaille quand même, le chauffeur fera attention",
      "Il ne travaille pas dans la zone de chargement tant que l'avertisseur n'est pas réparé : je préviens la maintenance",
      "Il travaille seulement la nuit",
    ], 1),
    qcm("c04", "C", "Un chauffeur descend de sa cabine dans la zone de chargement. Quels équipements doit-il porter au minimum ?", [
      "Aucun, il reste peu de temps",
      "Casquette et sandales",
      "Casque, gilet haute visibilité et chaussures de sécurité (plus lunettes et bouchons d'oreille si le site l'exige)",
      "Seulement le gilet",
    ], 2),
    qcm("c05", "C", "Un camion accroche un poteau sur le site. Personne n'est blessé. Que faites-vous en premier ?", [
      "On répare discrètement pour ne pas avoir d'histoire",
      "On sécurise la zone, on prévient le responsable et le HSE, on prend des photos et on déclare l'incident le jour même",
      "On attend la fin du mois pour en parler",
    ], 1),
    qcm("c06", "C", "Un chauffeur veut emmener un membre de sa famille dans sa cabine jusqu'au site. Que répondez-vous ?", [
      "D'accord si la personne reste calme",
      "Non : aucun passager non autorisé dans un camion de l'entreprise",
      "D'accord seulement la nuit",
    ], 1, { eliminatoire: true }),
    qcm("c07", "C", "Forte pluie : la piste devient glissante. Que faites-vous ?", [
      "On continue au même rythme pour tenir la production",
      "Je fais réduire la vitesse et je suis les consignes du site ; si la piste est dangereuse, j'arrête la circulation avec le client",
      "Chaque chauffeur décide",
    ], 1),
    qcm("c08", "C", "Un camion tombe en panne au milieu de la piste. Que doit faire le chauffeur d'abord ?", [
      "Commencer la réparation sous le camion",
      "Allumer les feux de détresse, baliser (triangles ou cônes), prévenir par radio ou téléphone et attendre en sécurité",
      "Laisser le camion et partir à pied",
    ], 1),
    qcm("c09", "C", "Vous voyez un chauffeur fumer en faisant le plein de gasoil. Que faites-vous ?", [
      "Rien, le gasoil brûle mal",
      "Je le fais arrêter tout de suite, je rappelle la règle et je le signale",
      "Je lui demande de fumer plus loin la prochaine fois",
    ], 1),
    qcm("c12", "C", "Sur la piste, un chauffeur arrive derrière une pelle ou un bulldozer qui recule. Il doit :", [
      "Klaxonner et passer vite",
      "S'arrêter à bonne distance, se faire voir de l'opérateur et attendre son signal avant de passer",
      "Passer derrière l'engin pendant qu'il recule",
    ], 1),
    ecrit("c10", "C", "Un camion s'est renversé sur la piste. Le chauffeur est blessé. Écrivez les 6 premières actions que vous menez, dans l'ordre.", 5,
      "Attendu, dans cet ordre (1 point par action juste et bien placée, 5 au plus) : 1. Sécuriser la zone (arrêter la circulation, baliser, couper le moteur si possible, risque d'incendie). 2. Porter secours sans se mettre en danger, appeler les secours du site (infirmerie, ambulance) et donner la position exacte. 3. Prévenir le responsable des opérations, le HSE et la Direction. 4. Ne rien déplacer sauf pour sauver une vie ; photos, témoins, heures. 5. Organiser l'évacuation du blessé et un accompagnant. 6. Déclarer l'accident par écrit le jour même, réorganiser le programme des autres camions, et préparer l'enquête (causes). Sanctionner une réponse qui commence par la production ou par déplacer le camion."),
    ecrit("c11", "C", "Au contrôle avant départ, un chauffeur signale que les freins de son camion sont faibles. Le client presse pour la production. Écrivez ce que vous décidez et ce que vous dites au client.", 3,
      "Attendu : le camion ne part pas (immobilisé jusqu'à la réparation et l'essai) ; panne déclarée tout de suite à la maintenance ; chauffeur félicité d'avoir signalé ; message poli et clair au client : un camion de moins pour raison de sécurité, durée estimée, solution (camion de remplacement, autre chauffeur, réorganisation des rotations). 3 = décision juste + client informé avec une solution ; 2 = décision juste mais message incomplet ; 0 = le camion part."),

    // ------------------------------------------------------------ Partie D – Calculs, rendement et planning (22 points)
    qcm("d01", "D", "Un camion fait 6 rotations dans la journée, avec 30 tonnes à chaque rotation. Combien de tonnes a-t-il transportées ?", ["36 t", "150 t", "180 t", "210 t"], 2),
    qcm("d02", "D", "Même camion (180 t dans la journée). Le client paie 10 000 F la tonne. Quel chiffre d'affaires ce camion a-t-il fait dans la journée ?", [
      "180 000 F", "1 800 000 F", "18 000 000 F", "1 080 000 F",
    ], 1, { points: 2 }),
    qcm("d03", "D", "Chargement 8 min, trajet chargé 35 min, bennage 5 min, retour à vide 27 min, attente à la pelle 15 min. Quel est le temps de cycle ?", [
      "75 min", "80 min", "90 min", "100 min",
    ], 2),
    qcm("d04", "D", "Poste de 10 heures (600 minutes), moins 60 minutes de pause et de plein. Avec un cycle de 90 minutes, combien de rotations complètes un camion peut-il faire ?", ["5", "6", "7", "9"], 1, { points: 2 }),
    qcm("d05", "D", "On réduit l'attente à la pelle de 15 à 5 minutes. Chaque camion fait 6 rotations par jour et il y a 10 camions. Combien de temps gagne-t-on par jour au total ?", [
      "1 heure", "6 heures", "10 heures", "60 heures",
    ], 2, { points: 2 }),
    qcm("d06", "D", "Sur 20 camions du site : 3 sont en panne, 2 sont en bon état mais sans chauffeur, 15 travaillent. Quelle est la disponibilité technique de la flotte ?", [
      "75 %", "85 %", "90 %", "15 %",
    ], 1, { points: 2 }),
    qcm("d07", "D", "Mêmes chiffres (17 camions en bon état, 15 au travail). Quelle part des camions en bon état travaille ?", [
      "Environ 75 %", "Environ 85 %", "Environ 88 %", "100 %",
    ], 2, { points: 2 }),
    qcm("d08", "D", "Deux camions en bon état sont restés sans programme pendant 5 jours. Un camion rapporte en moyenne 450 000 F par jour. Combien l'entreprise a-t-elle perdu ?", [
      "900 000 F", "2 250 000 F", "4 500 000 F", "9 000 000 F",
    ], 2, { points: 2 }),
    qcm("d09", "D", "Un chauffeur arrive sur le site le 1er du mois et commence le jour même. Règle : 12 jours de travail, puis 7 jours de repos. Quel est son dernier jour de travail et quand reprend-il ?", [
      "Dernier jour le 12, reprise le 20",
      "Dernier jour le 13, reprise le 20",
      "Dernier jour le 12, reprise le 19",
      "Dernier jour le 11, reprise le 18",
    ], 0, { points: 2 }),
    qcm("d11", "D", "Une seule pelle charge 9 camions. À chaque rotation, les camions attendent 25 minutes à la pelle. Quelle est la meilleure décision ?", [
      "Ajouter encore des camions sur ce circuit",
      "Retirer des camions de ce circuit pour les mettre sur un autre travail, ou demander au client une deuxième pelle",
      "Demander aux chauffeurs de rouler plus vite",
      "Ne rien changer",
    ], 1, { points: 2 }),
    ecrit("d10", "D", "Vous démarrez un site avec 8 camions, travail de jour seulement, 7 jours sur 7. Règle : chaque chauffeur travaille 12 jours puis se repose 7 jours. On vous donne 11 chauffeurs. Montrez par un calcul simple si c'est suffisant, et expliquez comment vous organisez les équipes, les repos et les remplacements.", 4,
      "Attendu : un chauffeur n'est présent que 12 jours sur 19 (environ 63 %) ; pour avoir 8 chauffeurs chaque jour il en faut environ 8 ÷ 0,63 ≈ 13 ; 11 ne suffisent pas (il manque 2 chauffeurs, ou des camions resteront arrêtés certains jours). Organisation : décaler les départs en repos (pas tous en même temps), planning écrit à l'avance, réserve pour les malades, signaler le manque à la Direction et demander des recrutements. 4 = calcul juste + organisation complète ; 3 = calcul juste, organisation incomplète ; 2 = organisation sans calcul juste ; 1 = vague."),

    // ------------------------------------------------------------ Partie E – Encadrement, intégrité et communication (25 points)
    qcm("e01", "E", "Un chauffeur vous demande de le pointer présent aujourd'hui alors qu'il est resté au village. Que faites-vous ?", [
      "J'accepte une fois, pour l'aider",
      "Je refuse : je ne pointe que les personnes réellement présentes ; sa journée n'est pas comptée",
      "J'accepte s'il travaille demain à sa place",
    ], 1, { points: 2, eliminatoire: true }),
    qcm("e02", "E", "Un collègue vous propose d'ajouter deux noms fictifs à la liste des rations et de partager l'argent. Que faites-vous ?", [
      "J'accepte si c'est une petite somme",
      "Je refuse et j'en informe la Direction par écrit",
      "Je refuse mais je ne dis rien",
    ], 1, { points: 2, eliminatoire: true }),
    qcm("e03", "E", "Un camion consomme beaucoup plus de gasoil que les autres pour le même travail. Que faites-vous ?", [
      "Rien, c'est un vieux camion",
      "Je compare les relevés (compteur, pleins, voyages), je fais vérifier le camion par la maintenance et je signale l'écart au responsable",
      "Je retire le chauffeur sans rien vérifier",
    ], 1),
    qcm("e04", "E", "Le chef de chantier du client vous offre une enveloppe pour fermer les yeux sur des surcharges. Que faites-vous ?", [
      "J'accepte : c'est le client",
      "Je refuse et j'informe ma Direction",
      "J'accepte et je partage avec les chauffeurs",
    ], 1, { eliminatoire: true }),
    qcm("e05", "E", "Deux chauffeurs se disputent violemment sur le site. Que faites-vous ?", [
      "Je les laisse régler ça entre eux",
      "Je les sépare, je les écoute chacun seul à seul, je calme la situation et je fais un rapport aux RH",
      "Je sanctionne les deux devant tout le monde sans écouter",
    ], 1),
    qcm("e06", "E", "Un nouveau chauffeur arrive. Il ne connaît pas le site. Que faites-vous avant qu'il conduise seul ?", [
      "Rien, il apprendra en roulant",
      "Une visite du site et des règles de sécurité, puis quelques rotations avec un chauffeur expérimenté",
      "Je lui donne le plan de circulation à lire chez lui",
    ], 1),
    qcm("e07", "E", "Un chauffeur refuse de partir avec un camion dont il trouve les freins mauvais. Que faites-vous ?", [
      "Je le sanctionne pour refus de travail",
      "Je le remercie, je fais contrôler le camion et je ne le fais pas partir tant que ce n'est pas vérifié",
      "Je donne le camion à un autre chauffeur",
    ], 1),
    qcm("e08", "E", "Un chauffeur déclare une panne à 7 h. Quand prévenez-vous la maintenance ?", [
      "Le soir, dans le rapport",
      "Tout de suite, avec la description et une photo si possible",
      "Le lendemain",
    ], 1),
    qcm("e09", "E", "Le soir, vous devez confirmer les journées des chauffeurs. Un chauffeur que vous n'avez pas vu de la journée a pointé présent. Que faites-vous ?", [
      "Je confirme, il a pointé",
      "Je ne confirme pas avant d'avoir vérifié qu'il a bien travaillé (camion, voyages, témoins)",
      "Je confirme et je verrai plus tard",
    ], 1),
    oral("e10", "E", "Présentez-vous : vos derniers postes, les sites ou chantiers où vous avez travaillé, le nombre de camions et de chauffeurs que vous avez dirigés.", 3, 90,
      "Attendu : réponse claire et précise, sites et clients cités, nombre de camions et de personnes dirigées, dates. Comparer avec le CV. 3 = précis et cohérent ; 2 = correct mais vague ; 1 = très vague ou contradictoire ; 0 = pas de réponse."),
    oral("e11", "E", "Racontez une situation difficile que vous avez gérée sur un site (accident, production en retard, conflit, client mécontent) : ce qui s'est passé, ce que vous avez fait, le résultat.", 3, 120,
      "Attendu : un cas réel et détaillé, des actions concrètes dans un ordre logique, la sécurité d'abord, la communication avec la hiérarchie et le client, un résultat. Un récit flou ou général est un signal de faible expérience."),
    oral("e12", "E", "Faites le briefing de sécurité du matin comme si vos chauffeurs étaient devant vous (une minute).", 3, 90,
      "Attendu : ton clair et ferme, 4 ou 5 points concrets (contrôle avant départ, vitesse et distances sur la piste, ceinture et ÉPI, comportement à la pelle et au bennage, signaler toute panne ou tout danger, pas d'alcool ni de téléphone au volant), le programme du jour, une question aux chauffeurs. Des hésitations longues ou un discours sans consigne concrète = 1 ou 0."),
    ecrit("e13", "E", "Demain, 3 camions de moins seront disponibles (2 en panne, 1 chauffeur malade). Rédigez le message que vous envoyez au client.", 2,
      "Attendu : message court et poli ; nombre de camions disponibles demain ; cause en mots simples ; ce que vous faites (réparations en cours, chauffeur de remplacement, rotations réorganisées) ; quand la situation revient à la normale. 2 = complet et clair ; 1 = incomplet ; 0 = absent ou confus."),
    ecrit("e14", "E", "Rédigez votre rapport de fin de journée au responsable des opérations pour cette journée : 10 camions prévus, 8 ont travaillé, 2 en panne (embrayage, crevaison), 1 450 tonnes transportées, un chauffeur arrivé en retard, aucun accident.", 3,
      "Attendu : rapport court et structuré : date et site ; camions prévus / au travail / en panne avec les causes et ce qui est fait (maintenance prévenue, délai) ; production (1 450 t) ; personnel (retard du chauffeur et suite donnée) ; sécurité (aucun accident) ; programme ou besoins pour demain. 3 = complet et clair ; 2 = il manque un point ; 1 = désordonné ; 0 = absent."),
  ],
};
