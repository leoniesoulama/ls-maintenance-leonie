// =============================================================
// Modèles de tests en ligne prêts à l'emploi (v606, demande de Mme SOULAMA du 28/12/2026 : « adapter le test
// [Test écrit – Superviseur de maintenance du 21/12/2026] pour les tests en ligne, et ajouter ce qui manque pour tester
// au maximum le candidat et s'assurer que c'est le bon »).
// Ce fichier reste sur le serveur : il contient les bonnes réponses et les corrigés, il ne doit jamais être importé
// par l'application (le code de l'application est public, un candidat pourrait le lire).
// La RH installe un modèle (commande installerModeleTestRH) : les images sont copiées dans Storage
// rh/tests-en-ligne/modeles/{modèle}/…, le test est créé dans rh_tests_en_ligne ; elle peut ensuite le modifier.
// =============================================================

import { SUPERVISEUR_OPERATIONNEL } from "./superviseur-operationnel.js";

const PARTIES = {
  A: "Partie A – Connaissances techniques",
  B: "Partie B – Lecture d'images",
  C: "Partie C – Diagnostic de pannes",
  D: "Partie D – Indicateurs et organisation",
  E: "Partie E – Encadrement, intégrité et méthode",
};

const PNEUS = [
  "Pneu sous-gonflé : regonfler à la pression du constructeur et chercher la fuite",
  "Pneu surgonflé : ramener à la pression du constructeur, mesurée à froid",
  "Défaut de parallélisme ou de carrossage : faire régler le train avant",
  "Amortisseur usé ou roue mal équilibrée : contrôler amortisseurs, équilibrage et roulements",
];
const VOYANTS = [
  "Pression d'huile moteur",
  "Température du liquide de refroidissement",
  "Charge de la batterie (alternateur)",
  "Défaut du circuit de freinage / frein de stationnement",
  "Préchauffage du moteur diesel",
  "Réserve de carburant",
];
const COMPOSANTS = [
  "Réservoir d'huile hydraulique",
  "Filtre (crépine d'aspiration)",
  "Pompe hydraulique",
  "Limiteur de pression (soupape de sécurité)",
  "Distributeur (commande du vérin)",
  "Vérin hydraulique",
];

const q = (id, partie, type, texte, extra = {}) => ({ id, partie: PARTIES[partie], type, texte, points: 1, ...extra });
const qcm = (id, partie, texte, choix, bonne, extra = {}) => q(id, partie, "qcm", texte, { choix, bonne, ...extra });
const visuel = (id, partie, fichier, texte, choix, bonne, extra = {}) => q(id, partie, "image", texte, { image: { fichier }, choix, bonne, ...extra });
const ecrit = (id, partie, texte, points, corrige, extra = {}) => q(id, partie, "ecrit", texte, { points, corrige, ...extra });
const oral = (id, partie, texte, points, dureeOral, corrige) => q(id, partie, "oral", texte, { points, dureeOral, corrige });

const SUPERVISEUR_MAINTENANCE = {
  titre: "Test superviseur de maintenance",
  description: "Repris du test écrit du 21/12/2026 et complété : 61 questions, 100 points, 90 minutes. QCM et tests visuels corrigés tout seuls ; 7 réponses écrites et 3 réponses orales à noter.",
  dureeMin: 90,
  melanger: true,
  consignes: [
    "Test de recrutement : superviseur de maintenance. Durée : 90 minutes. 100 points.",
    "5 parties : A connaissances techniques, B lecture d'images, C diagnostic de pannes, D indicateurs et organisation, E encadrement et méthode.",
    "Une seule réponse par question à choix. Touchez une image pour l'agrandir.",
    "Réponses écrites : phrases courtes, listez vos contrôles dans l'ordre où vous les feriez.",
    "Réponses orales : vous parlez une seule fois, préparez votre réponse avant de toucher « enregistrer ».",
    "Pas de calculatrice : sortir de l'application termine le test. Les calculs sont simples, faites-les de tête ou sur une feuille.",
  ].join("\n"),
  guideRh: [
    "Seuils proposés : 70/100 et plus = entretien et test pratique ; 55 à 69 = à revoir selon l'entretien ; moins de 55 = non retenu.",
    "Questions éliminatoires (marquées dans la correction) : une réponse fausse à l'une d'elles est un signal grave sur la sécurité ou l'honnêteté, même avec une bonne note. À aborder en entretien avant toute décision.",
    "Regardez aussi le résultat par partie : un bon superviseur doit avoir au moins la moitié des points en B (lecture d'images) et en C (diagnostic).",
    "Orales : comparez ce qu'il dit de son expérience (marques, engins, nombre de personnes dirigées) avec son CV. Des hésitations longues sur sa propre expérience doivent être vérifiées par les références.",
    "Après le test en ligne, prévoir un test pratique d'une heure en atelier : diagnostic d'une vraie panne sur un camion ou un engin, avec le responsable maintenance.",
  ].join("\n"),
  questions: [
    // ------------------------------------------------------------ Partie A – Connaissances techniques (15 points)
    qcm("a01", "A", "La maintenance préventive systématique se déclenche :", [
      "Après une panne",
      "Selon un échéancier fixe (kilomètres ou heures moteur)",
      "Uniquement quand le chauffeur signale un bruit",
    ], 1),
    qcm("a02", "A", "Le MTTR mesure :", [
      "Le coût moyen d'une réparation",
      "Le temps moyen entre deux pannes",
      "Le temps moyen de réparation",
    ], 2),
    qcm("a03", "A", "Une fumée bleue à l'échappement d'un moteur diesel indique le plus souvent :", [
      "Une consommation d'huile (segments, turbo, guides de soupapes)",
      "Un excès de gasoil",
      "De l'eau dans le circuit de refroidissement",
      "Une batterie faible",
    ], 0),
    qcm("a04", "A", "Une fumée noire abondante quand le camion est en charge indique le plus souvent :", [
      "Une batterie faible",
      "Un niveau d'huile trop bas",
      "Un manque d'air ou un excès de carburant (filtre à air colmaté, injecteur)",
    ], 2),
    qcm("a05", "A", "Moteur chaud, une fumée blanche épaisse persiste et le niveau de liquide de refroidissement baisse. La cause la plus probable est :", [
      "Du liquide de refroidissement qui brûle dans le moteur (joint de culasse, culasse fissurée)",
      "Un filtre à air colmaté",
      "Des pneus sous-gonflés",
    ], 0),
    qcm("a06", "A", "Sur un circuit de freinage pneumatique, on purge les réservoirs d'air pour :", [
      "Éliminer l'eau et les condensats",
      "Faire baisser la pression de travail",
      "Refroidir le compresseur",
    ], 0),
    qcm("a07", "A", "Avant d'ouvrir le bouchon du vase d'expansion d'un moteur qui vient de tourner :", [
      "On l'ouvre rapidement pour éviter la surchauffe",
      "On attend le refroidissement du moteur",
      "On ajoute de l'eau froide par-dessus",
    ], 1),
    qcm("a08", "A", "Après le remontage d'une roue de camion :", [
      "On serre au pistolet pneumatique au maximum",
      "On ne contrôle plus le serrage",
      "On serre à la clé dynamométrique au couple du constructeur, puis on resserre après 50 à 100 km",
    ], 2),
    qcm("a09", "A", "La pression des pneus se mesure :", ["Après 2 heures de route", "À froid", "Peu importe le moment"], 1),
    qcm("a10", "A", "La consignation d'un engin avant une intervention consiste à :", [
      "Prévenir le chauffeur par téléphone",
      "Retirer la clé du contact uniquement",
      "Séparer les énergies, condamner par cadenas, signaler et vérifier l'absence d'énergie",
    ], 2, { eliminatoire: true }),
    qcm("a11", "A", "Sur une pelle ou une chargeuse, les axes d'articulation se graissent en général :", [
      "Une fois par an",
      "Toutes les 8 à 10 heures ou chaque jour, selon le constructeur",
      "Seulement lors de la vidange moteur",
    ], 1),
    qcm("a12", "A", "Un mécanicien doit travailler sous la benne levée d'un camion. Que faut-il avant qu'il passe dessous ?", [
      "Rien, si le chauffeur reste dans la cabine pour surveiller",
      "Maintenir la benne avec le vérin seul, moteur tournant",
      "Poser la béquille de sécurité de la benne, couper le moteur et retirer la clé",
    ], 2, { eliminatoire: true }),
    qcm("a13", "A", "Pour démarrer un camion avec des câbles et une batterie de secours, le dernier branchement se fait :", [
      "Sur la borne + de la batterie de secours",
      "Sur une masse métallique du moteur, loin de la batterie à plat",
      "Sur la borne − de la batterie à plat, en tapant pour faire une étincelle",
    ], 1),
    qcm("a14", "A", "Une huile hydraulique d'aspect laiteux (couleur café au lait) indique :", [
      "De l'eau ou de l'air dans l'huile",
      "Une huile neuve",
      "Une huile simplement un peu chaude",
    ], 0),
    qcm("a15", "A", "Avant de souder sur le châssis d'un camion, il faut :", [
      "Souder moteur tournant pour ne pas décharger la batterie",
      "Débrancher les batteries, protéger les calculateurs, mettre la masse près de la soudure et éloigner les produits inflammables",
      "Seulement mettre des gants",
    ], 1),

    // ------------------------------------------------------------ Partie B – Lecture d'images (29 points)
    ...["A", "B", "C", "D"].map((p, i) => visuel(`b0${i + 1}`, "B", "pneus.jpg",
      `Figure 1 – Les zones rouges montrent où la gomme est usée. Pneu ${p} : quelle est la cause probable et l'action à mener ?`,
      PNEUS, [1, 0, 2, 3][i], { points: 2 })),
    ...[1, 2, 3, 4, 5, 6].map((n) => visuel(`b1${n}`, "B", "voyants.jpg",
      `Figure 2 – Voyants du tableau de bord. Comment s'appelle le voyant n° ${n} ?`, VOYANTS, n - 1)),
    visuel("b17", "B", "voyants.jpg", "Figure 2 – Le voyant n° 1 s'allume en roulant. Que fait le chauffeur ?", [
      "Il continue jusqu'au garage le plus proche",
      "Il ajoute du liquide de refroidissement",
      "Il s'arrête dès que possible en sécurité, coupe le moteur et ne redémarre pas avant le contrôle de l'huile",
    ], 2, { eliminatoire: true }),
    ...[1, 2, 3, 4, 5, 6].map((n) => visuel(`b2${n}`, "B", "hydraulique.jpg",
      `Figure 3 – Circuit hydraulique d'un vérin de godet (schéma et photos). Quel est le composant n° ${n} ?`, COMPOSANTS, n - 1)),
    visuel("b27", "B", "hydraulique.jpg", "Figure 3 – Le godet descend tout seul, moteur arrêté. Quels deux éléments contrôlez-vous en premier ?", [
      "Le filtre et le niveau d'huile",
      "Les joints du piston du vérin et le tiroir (ou le clapet) du distributeur",
      "La pompe et sa courroie",
      "Le réservoir et la crépine",
    ], 1, { points: 2 }),
    { ...ecrit("b30", "B", "Figure 4 – Intervention en atelier. Cette scène contient au moins cinq situations dangereuses. Citez-en cinq et, pour chacune, la mesure qui la corrige.", 4,
      "Attendu (1 point par paire danger + mesure, 4 points au plus) :\n1. Mécanicien couché sous le camion soutenu par le cric seul → chandelles sous le châssis, roues calées, frein serré.\n2. Meulage avec étincelles dirigées vers le fût de GASOIL → éloigner les inflammables, écran pare-étincelles, extincteur à portée, permis de feu.\n3. Homme qui fume à côté du gasoil et des étincelles → interdiction de fumer dans l'atelier, zone fumeur dehors.\n4. Câble électrique dénudé au sol, sur sol humide → couper le courant, remplacer le câble, passer les câbles en hauteur ou sous protection.\n5. Flaque d'huile / de gasoil sous le camion → absorbant, nettoyer, baliser.\n6. Meuleur sans lunettes ni visière, sans protection auditive ; spectateur sans EPI dans la zone → EPI obligatoires, zone de travail balisée, personnes non concernées éloignées.\n7. Flexible et câbles en travers du passage (risque de chute) ; extincteur loin de la zone de meulage."),
    image: { fichier: "atelier.jpg" } },
    visuel("b31", "B", "serrage.jpg", "Figure 5 – Roue à 6 écrous. Après l'écrou n° 1, dans quel ordre serrez-vous les écrous ?", [
      "1 – 2 – 3 – 4 – 5 – 6 (dans l'ordre du tour)",
      "1 – 4 – 2 – 5 – 3 – 6 (en croisant : à chaque fois l'écrou opposé)",
      "Tous en même temps au pistolet, sans ordre",
      "1 – 2 – 4 – 3 – 6 – 5",
    ], 1),
    visuel("b32", "B", "manometre.jpg", "Figure 6 – Au démarrage, le manomètre d'air de freinage indique ceci et l'alarme sonne. Que fait le chauffeur ?", [
      "Il part doucement : la pression montera en roulant",
      "Il purge les réservoirs pour faire monter la pression",
      "Il attend, moteur tournant, que l'aiguille sorte de la zone rouge et que l'alarme s'arrête, puis il essaie les freins avant de partir",
    ], 2, { eliminatoire: true }),

    // ------------------------------------------------------------ Partie C – Diagnostic de pannes (19 points)
    qcm("c11", "C", "Cas 1 – À Tongon, un camion benne chargé monte une rampe de mine. L'aiguille de température passe dans le rouge. Le chauffeur dit que le niveau de liquide était bon ce matin.\nQue doit faire le chauffeur tout de suite ?", [
      "Ouvrir le bouchon du radiateur pour vérifier le niveau",
      "Continuer la montée en accélérant pour finir plus vite",
      "S'arrêter dès que possible en sécurité, ne pas ouvrir le bouchon à chaud et prévenir la maintenance",
      "Verser de l'eau froide sur le moteur",
    ], 2, { points: 2 }),
    ecrit("c12", "C", "Cas 1 (suite) – Citez cinq causes probables de cette surchauffe, de la plus simple à vérifier à la plus lourde.", 4,
      "Attendu (environ 1 point pour 1 à 2 causes justes, ordre logique valorisé) : fuite (durites, colliers, radiateur, pompe) ; radiateur colmaté par la poussière de mine ou les ailettes bouchées ; courroie du ventilateur ou de la pompe à eau détendue / cassée, visco-coupleur ou embrayage de ventilateur défectueux ; thermostat bloqué fermé ; pompe à eau défectueuse ; bouchon de radiateur défectueux ; joint de culasse (gaz dans le liquide) ; surcharge ou mauvais rapport en montée. Sanctionner : « ajouter de l'eau » comme seule réponse."),
    qcm("c13", "C", "Cas 1 (suite) – Le camion peut-il reprendre le travail le jour même ?", [
      "Oui, dès que le moteur a refroidi",
      "Oui, seulement si la cause est trouvée et réparée, le niveau refait et un essai en charge fait sans chauffe",
      "Non, jamais avant une semaine",
    ], 1, { points: 2 }),
    qcm("c21", "C", "Cas 2 – Le matin, une pelle hydraulique fonctionne normalement. Après 3 heures de travail, tous les mouvements deviennent lents et la pompe fait un bruit de « gravier ». Ce bruit indique :", [
      "Une usure normale sans gravité",
      "De la cavitation de la pompe (aspiration difficile, air ou vapeur dans l'huile)",
      "Une batterie faible",
      "Un manque de graisse sur les axes",
    ], 1, { points: 2 }),
    ecrit("c22", "C", "Cas 2 (suite) – Citez trois causes probables et, pour chacune, le contrôle à faire.", 4,
      "Attendu (environ 1,5 point par cause + contrôle) : huile trop chaude (refroidisseur d'huile colmaté, ventilateur) → mesurer la température, nettoyer le refroidisseur ; niveau d'huile bas ou prise d'air à l'aspiration → contrôler le niveau, les colliers et la durite d'aspiration ; crépine ou filtre d'aspiration colmaté → contrôler / remplacer ; huile de mauvaise viscosité ou dégradée → vérifier le grade, analyser ou vidanger ; reniflard du réservoir bouché → le nettoyer."),
    ecrit("c31", "C", "Cas 3 – Un chauffeur signale que son camion « tire à gauche » quand il freine. Citez trois causes possibles.", 3,
      "1 point par cause juste : garnitures ou plaquettes usées, grasses ou huilées (fuite de graisse ou d'huile au moyeu) ; rattrapage de jeu mal réglé ou grippé ; cylindre ou vase de frein, ou étrier, grippé d'un côté ; tambour ou disque ovalisé / rayé ; pression des pneus inégale ; jeu dans la direction ou le train avant (rotules, parallélisme)."),
    qcm("c32", "C", "Cas 3 (suite) – Ce camion doit partir en convoi dans une heure. Quelle est votre décision ?", [
      "Il part : le chauffeur fera attention",
      "Il part si le convoi roule moins vite",
      "Il ne part pas : immobilisé jusqu'à la réparation et l'essai ; je déclare la panne et je préviens le responsable des opérations pour un camion de remplacement",
    ], 2, { points: 2, eliminatoire: true }),

    // ------------------------------------------------------------ Partie D – Indicateurs et organisation (19 points)
    qcm("d11", "D", "En novembre, le camion LS-12 était prévu au travail 26 jours de 10 heures (260 heures). Il a eu 3 pannes, avec des arrêts de 6 h, 10 h et 8 h.\nQuel est le temps total d'arrêt ?", ["14 heures", "30 heures", "24 heures", "8 heures"], 2, { points: 2 }),
    qcm("d12", "D", "Même camion LS-12 (260 heures prévues, 3 pannes de 6 h, 10 h et 8 h). Quel est le MTTR (temps moyen de réparation) ?", ["3 heures", "8 heures", "12 heures", "24 heures"], 1, { points: 2 }),
    qcm("d13", "D", "Même camion LS-12. Quel est le MTBF (temps moyen de bon fonctionnement entre deux pannes) ?", [
      "86,7 heures (260 ÷ 3)",
      "236 heures",
      "78,7 heures ((260 − 24) ÷ 3)",
      "65 heures",
    ], 2, { points: 2 }),
    qcm("d14", "D", "Même camion LS-12. Quelle est sa disponibilité en novembre ?", ["90,8 %", "92,3 %", "88,5 %", "9,2 %"], 0, { points: 2 }),
    qcm("d21", "D", "À 7 h, vous recevez ces cinq demandes en même temps :\na. Fuite d'huile sur un frein de roue d'un camion prévu en convoi pour Tongon à 10 h\nb. Vidange préventive dépassée de 500 km sur un camion en service\nc. Climatisation en panne dans la cabine d'une chargeuse\nd. Pneu avant entaillé jusqu'à la toile sur le camion-citerne de gasoil\ne. Rapport mensuel de maintenance demandé par la Direction pour 17 h\nLesquelles immobilisent tout de suite le véhicule pour la sécurité ?", [
      "a et d", "b et e", "c seulement", "a, b et c",
    ], 0, { points: 2 }),
    ecrit("d22", "D", "Mêmes cinq demandes (a à e). Classez-les de 1 (la plus urgente) à 5 et justifiez chaque rang en une ligne.", 4,
      "Attendu : a et d en tête (sécurité, véhicules immobilisés ; a d'abord car départ à 10 h, prévenir les opérations pour un remplaçant si la réparation n'est pas finie ; d : citerne de gasoil, matière dangereuse, ne roule pas). Ensuite b (vidange à planifier dans la journée, risque moteur), e (rapport pour 17 h, préparé l'après-midi), c (confort, mais la chaleur peut gêner l'opérateur : à programmer). Accepter b/e/c dans un autre ordre si la justification est bonne. Sanctionner tout classement qui ne met pas a et d dans les deux premiers."),
    ecrit("d30", "D", "LS ouvre un site à Bouna, à plus de 400 km du garage de Korhogo. Expliquez en 8 à 10 lignes comment vous organisez le préventif, le stock de pièces sur site et le suivi de chaque engin.", 5,
      "Attendu : plan préventif par engin (échéances en km / heures, vidanges, graissages quotidiens) suivi dans l'application ; un mécanicien ou maintenancier sur site formé, contrôles quotidiens (check-list, niveaux, pneus) ; stock minimum sur site des pièces d'usure et consommables (filtres, huiles, graisse, courroies, flexibles, plaquettes, pneus, fusibles), réapprovisionnement planifié et regroupé (envois groupés depuis Korhogo / Abidjan) ; fiche par engin (pannes, pièces posées, compteurs) ; rapports quotidiens, photos ; contacts de dépanneurs / fournisseurs locaux ; visites régulières du superviseur. Valoriser l'anticipation (délais d'acheminement)."),

    // ------------------------------------------------------------ Partie E – Encadrement, intégrité et méthode (18 points)
    qcm("e01", "E", "Vous fermez dans l'application une panne réparée par un mécanicien de votre équipe. Que mettez-vous dans « Qui a réparé » ?", [
      "Votre nom, car vous êtes le superviseur",
      "Le nom du mécanicien qui a réellement fait la réparation",
      "Rien, ce n'est pas important",
    ], 1),
    qcm("e02", "E", "Un fournisseur de pièces vous propose 10 % sur chaque facture si vous lui passez les commandes. Que faites-vous ?", [
      "J'accepte si son prix reste correct",
      "J'accepte et je partage avec l'équipe",
      "Je refuse et j'en informe la Direction par écrit",
    ], 2, { eliminatoire: true }),
    qcm("e03", "E", "Le client attend. Le responsable des opérations insiste pour faire partir un camion dont les freins sont défectueux. Que faites-vous ?", [
      "Je refuse le départ, j'explique le risque, je déclare la panne et je préviens la Direction si la pression continue",
      "Je laisse partir : ce n'est pas ma décision",
      "Je laisse partir en demandant au chauffeur de rouler doucement",
    ], 0, { eliminatoire: true }),
    qcm("e04", "E", "Une pièce neuve vient d'être posée. Que faites-vous de l'ancienne pièce ?", [
      "Je la jette tout de suite",
      "Je la garde étiquetée (camion, date) pour le contrôle, la garantie ou le retour au fournisseur, puis je la mets au rebut de façon tracée",
      "Je la donne au mécanicien",
    ], 1),
    qcm("e05", "E", "Un mécanicien de votre équipe arrive souvent en retard et ne saisit pas ses travaux. Que faites-vous ?", [
      "Je ne dis rien tant que le travail est fait",
      "Je le reprends devant toute l'équipe pour l'exemple",
      "Je lui parle seul à seul, je rappelle la règle et je suis ses progrès ; si cela continue, je fais un rapport écrit aux RH",
    ], 2),
    qcm("e06", "E", "La même pièce a été changée 3 fois en 2 mois sur le même camion. Que faites-vous ?", [
      "Je commande une quatrième pièce",
      "Je cherche la vraie cause (montage, qualité de la pièce, cause en amont, conduite) avant de racheter, et je le signale",
      "Je change de mécanicien sans chercher plus loin",
    ], 1),
    qcm("e07", "E", "Une panne est réparée le soir sur un site sans réseau. Quand la saisissez-vous dans l'application ?", [
      "Tout de suite, avec la photo : l'application garde la saisie et l'envoie au retour du réseau",
      "Le lendemain, si j'y pense",
      "À la fin du mois, avec le rapport",
    ], 0),
    oral("e10", "E", "Présentez-vous : votre dernier poste, les marques de camions et d'engins sur lesquelles vous avez travaillé (par exemple HOWO, Mercedes, CAT, Komatsu), et le nombre de personnes que vous avez dirigées.", 3, 90,
      "Attendu : réponse claire et précise, marques et engins cités, nombre de personnes dirigées, dates. Comparer avec le CV. 3 = précis et cohérent ; 2 = correct mais vague ; 1 = très vague ou contradictoire ; 0 = pas de réponse."),
    oral("e11", "E", "Racontez une panne difficile que vous avez réglée vous-même : le symptôme, vos contrôles dans l'ordre, la cause trouvée et la réparation.", 3, 120,
      "Attendu : un cas réel et détaillé (engin, symptôme, contrôles dans un ordre logique, cause, pièce, essai). Un récit flou, général ou sans ordre de contrôle est un signal de faible expérience pratique."),
    oral("e12", "E", "Expliquez comment vous consignez une pelle hydraulique avant qu'un mécanicien intervienne sur son circuit hydraulique.", 3, 60,
      "Attendu : équipement posé au sol (godet, flèche), moteur coupé, clé retirée et gardée, décompression du circuit (manœuvrer les leviers moteur arrêté, purger l'accumulateur), cadenas et étiquette, vérification de l'absence d'énergie (essai de démarrage, manomètre), zone balisée."),
    ecrit("e13", "E", "Rédigez le message que vous envoyez au responsable des opérations pour lui annoncer qu'un camion prévu au convoi ne partira pas (cause, durée estimée de la réparation, solution proposée).", 2,
      "Attendu : message court et poli, immatriculation, cause en mots simples, durée estimée, solution (camion de remplacement, heure de remise en service). 2 = complet et clair ; 1 = incomplet ; 0 = absent ou confus."),
  ],
};

export const MODELES_TESTS = {
  superviseur_maintenance: { ...SUPERVISEUR_MAINTENANCE, dossier: "superviseur-maintenance" },
  superviseur_operationnel: { ...SUPERVISEUR_OPERATIONNEL, dossier: "superviseur-operationnel" },
};

/** Liste courte pour l'écran de la RH (jamais les questions ni les réponses) */
export const resumeModeles = () => Object.entries(MODELES_TESTS).map(([id, m]) => ({
  id, titre: m.titre, description: m.description, dureeMin: m.dureeMin, nbQuestions: m.questions.length,
  total: m.questions.reduce((s, x) => s + (x.points || 1), 0),
}));
