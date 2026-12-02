"""Données de démonstration de l'espace communautaire.

Utilise les comptes et les événements créés par `seed_demo` (adresses en
@demo.campusconnect.ma, plus amina.demo et admin.demo) :
- communautés thématiques supplémentaires, créées par des organisateurs ou
  des étudiants (qui en deviennent modérateurs) ;
- adhésions des étudiants de démonstration ;
- une trentaine de publications façon Reddit, certaines liées à un
  événement du catalogue, avec des fils de commentaires imbriqués ;
- des votes, pour que les tris « Populaires » et « Plus commentés » aient
  du sens. Les dates sont réparties sur les trois dernières semaines.

Tout le contenu a un auteur de démonstration : `supprimer()` l'efface sans
toucher aux publications des vrais utilisateurs.
"""

import random
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone
from django.utils.text import slugify

from accounts.models import User
from core.models import Evenement

from .models import (
    Adhesion,
    Commentaire,
    Communaute,
    Publication,
    VoteCommentaire,
    VotePublication,
)

DOMAINE = "demo.campusconnect.ma"
AMINA = "amina.demo@usms.ac.ma"
ADMIN = "admin.demo@usms.ac.ma"

# Communautés ajoutées aux six communautés par défaut : (nom, description, créateur).
COMMUNAUTES = [
    (
        "Cybersécurité",
        "CTF, failles célèbres, bonnes pratiques et veille sécurité.",
        "cyber",
    ),
    (
        "Robotique et électronique",
        "Arduino, capteurs, impression 3D et robots suiveurs de ligne.",
        "robot",
    ),
    (
        "Culture et arts",
        "Expos, ciné-club, musique, photo : partagez vos sorties et vos créations.",
        "culture",
    ),
    (
        "Campus vert",
        "Écologie au quotidien, actions de nettoyage et projets durables.",
        "green",
    ),
    (
        "Stages et carrières",
        "Offres de stage, retours d'entretiens, CV et conseils d'orientation.",
        "carriere",
    ),
    (
        "Entrepreneuriat",
        "Startups étudiantes, projets solidaires, pitchs et recherche d'associés.",
        "enactus",
    ),
    (
        "Mèmes de la FPK",
        "L'humour du campus. Restez bienveillants : on rit avec, pas contre.",
        "e07",
    ),
    (
        "Lecture et débat",
        "Livres du mois, clubs de lecture et préparation aux tournois de débat.",
        "lecture",
    ),
]

# Modérateurs des communautés par défaut (créées sans auteur par la migration).
MODERATEURS = {
    "vie-etudiante": ["bde"],
    "evenements-du-campus": ["bde"],
    "tech-et-ia": ["ia", "amina"],
    "sport": ["sport"],
    "entraide-et-cours": ["e12"],
    "clubs-et-associations": ["bde"],
}

# Communautés rejointes par Amina (compte de démonstration principal).
COMMUNAUTES_AMINA = [
    "tech-et-ia",
    "entraide-et-cours",
    "evenements-du-campus",
    "cybersecurite",
    "stages-et-carrieres",
    "memes-de-la-fpk",
]

# Publications : (communauté, auteur, titre, contenu, événement lié, âge en
# heures, popularité, commentaires). Un commentaire : (auteur, texte, réponses).
PUBLICATIONS = [
    (
        "tech-et-ia",
        "amina",
        "Qui monte une équipe pour le Hackathon campus 24 h ?",
        "Je suis en L3 SMI, plutôt à l'aise en Python et en back-end. "
        "Je cherche 2 ou 3 personnes motivées, idéalement quelqu'un en front "
        "et quelqu'un qui aime le design. On peut se voir à la bibliothèque "
        "jeudi pour discuter des idées !",
        "Hackathon campus 24 h",
        5,
        34,
        [
            (
                "e03",
                "Partant ! Je fais du React depuis un an, j'ai déjà fait deux "
                "hackathons en ligne.",
                [
                    (
                        "amina",
                        "Parfait, c'est exactement ce qu'il nous faut. Je t'ajoute "
                        "au groupe.",
                        [("e03", "Top, à jeudi 👍", [])],
                    ),
                ],
            ),
            (
                "e18",
                "Je ne code pas beaucoup mais je peux faire les maquettes Figma et "
                "le pitch final, ça vous intéresse ?",
                [
                    (
                        "amina",
                        "Carrément, le pitch compte énormément dans la note. "
                        "Bienvenue !",
                        [],
                    ),
                ],
            ),
            (
                "ia",
                "Petit rappel du Club IA : les équipes vont jusqu'à 4 personnes, et "
                "les inscriptions ferment la veille à minuit.",
                [],
            ),
        ],
    ),
    (
        "tech-et-ia",
        "ia",
        "[Ressources] Tout ce qu'il faut pour préparer l'atelier IA générative",
        "Avant l'atelier, installez Python 3.12 et créez un compte sur une "
        "plateforme de notebooks en ligne. On travaillera sur des exemples "
        "concrets : résumé de cours, génération de quiz, et les limites de ces "
        "outils (hallucinations, biais, plagiat). Posez vos questions ici, on y "
        "répond avant le jour J.",
        "Atelier IA générative",
        30,
        41,
        [
            (
                "e22",
                "Est-ce qu'il faut un ordinateur puissant ? Le mien a 8 Go de RAM.",
                [
                    (
                        "ia",
                        "Aucun souci, tout tourne dans le navigateur. Un ordinateur "
                        "portable classique suffit.",
                        [],
                    ),
                ],
            ),
            (
                "e41",
                "Vous parlerez aussi de l'usage de l'IA pour les rapports de "
                "stage ? Les profs ont des avis très différents là-dessus.",
                [
                    (
                        "ia",
                        "Oui, une partie entière est consacrée à l'usage honnête : "
                        "ce qui est accepté, comment citer, comment vérifier.",
                        [],
                    ),
                    (
                        "e12",
                        "Bonne question, en SMA on nous a demandé de déclarer "
                        "chaque utilisation.",
                        [],
                    ),
                ],
            ),
        ],
    ),
    (
        "tech-et-ia",
        "e33",
        "Mon premier modèle de machine learning prédit… n'importe quoi 😅",
        "J'ai suivi un tuto de régression linéaire sur les prix des logements, "
        "95 % de précision à l'entraînement et des résultats absurdes sur les "
        "nouvelles données. Quelqu'un peut m'expliquer ce que j'ai raté ?",
        None,
        52,
        18,
        [
            (
                "e12",
                "Classique : surapprentissage. Tu as séparé tes données en jeu "
                "d'entraînement et jeu de test avant de normaliser ?",
                [
                    (
                        "e33",
                        "… non, j'ai normalisé tout le jeu de données d'un coup.",
                        [
                            (
                                "e12",
                                "Voilà la fuite de données. Normalise après la "
                                "séparation et refais le test.",
                                [],
                            ),
                        ],
                    ),
                ],
            ),
            (
                "amina",
                "L'atelier « Machine learning : de la théorie au premier modèle » "
                "couvre exactement ça, je te le conseille.",
                [],
            ),
        ],
    ),
    (
        "tech-et-ia",
        "e56",
        "VS Code, PyCharm ou Vim : votre éditeur pour les TP ?",
        "On débat depuis une semaine dans notre groupe de TP. Votez et " "justifiez !",
        None,
        120,
        9,
        [
            ("e03", "VS Code, les extensions font tout le travail.", []),
            (
                "e77",
                "Vim. Une fois qu'on a appris à le quitter, on ne revient pas.",
                [("e56", "« Une fois qu'on a appris à le quitter » 😂", [])],
            ),
            ("e90", "PyCharm pour les gros projets Python, sans hésiter.", []),
        ],
    ),
    (
        "entraide-et-cours",
        "e12",
        "Fiches de révision Analyse 2 (SMA S2), partagées en libre accès",
        "J'ai mis au propre mes fiches : intégrales généralisées, séries "
        "numériques, séries entières. Elles sont dans le dossier partagé du "
        "groupe de promo. Si vous trouvez une erreur, dites-le en commentaire "
        "et je corrige.",
        None,
        16,
        57,
        [
            ("e25", "Merci infiniment, tu nous sauves pour le contrôle !", []),
            (
                "e61",
                "Petite coquille page 3 : le critère de d'Alembert donne une "
                "limite strictement inférieure à 1, pas inférieure ou égale.",
                [("e12", "Bien vu, corrigé. Merci !", [])],
            ),
            (
                "e09",
                "Tu comptes faire la même chose pour l'algèbre linéaire ?",
                [("e12", "Oui, d'ici la fin de la semaine prochaine.", [])],
            ),
        ],
    ),
    (
        "entraide-et-cours",
        "e47",
        "Quelqu'un comprend les pointeurs en C ? Je bloque complètement",
        "Le TP de demain porte sur les listes chaînées et je ne comprends "
        "toujours pas la différence entre *p et &p. Je suis prêt à payer un "
        "café à qui m'explique 😩",
        None,
        9,
        22,
        [
            (
                "e77",
                "&x c'est l'adresse de x (où il habite), *p c'est ce qu'il y a à "
                "l'adresse stockée dans p (qui habite là). Dessine des boîtes "
                "avec des flèches, ça change tout.",
                [
                    (
                        "e47",
                        "L'analogie de l'adresse vient de débloquer quelque chose "
                        "dans mon cerveau. Merci !",
                        [],
                    ),
                ],
            ),
            (
                "e12",
                "On fait une séance de révision C à la bibliothèque mercredi à "
                "16 h, viens si tu veux.",
                [],
            ),
        ],
    ),
    (
        "entraide-et-cours",
        "e84",
        "Groupe de révision pour les partiels de physique ?",
        "Mécanique du point et thermodynamique. On serait 4-5, deux fois par "
        "semaine en salle d'étude. Qui est partant ?",
        None,
        70,
        11,
        [
            ("e29", "Moi ! Le mardi et le jeudi après 16 h, ça vous va ?", []),
            ("e102", "Je viens pour la thermo, la mécanique ça va.", []),
        ],
    ),
    (
        "entraide-et-cours",
        "amina",
        "Comment vous organisez vos révisions avec les TP et les projets ?",
        "Entre les rendus de projets et les partiels, j'ai l'impression de "
        "courir après le temps. Vous utilisez quoi : planning papier, "
        "application, méthode Pomodoro ?",
        "Atelier gestion du stress avant les examens",
        200,
        26,
        [
            (
                "e25",
                "Pomodoro + une liste de tâches par jour, pas plus de 3 priorités.",
                [],
            ),
            (
                "e61",
                "Je bloque mes créneaux dans un agenda comme des rendez-vous. Si "
                "ce n'est pas dans l'agenda, ça n'existe pas.",
                [("amina", "Je vais essayer ça, merci.", [])],
            ),
            (
                "carriere",
                "L'atelier gestion du stress donne aussi de bonnes techniques "
                "pour planifier les révisions, il reste quelques places.",
                [],
            ),
        ],
    ),
    (
        "vie-etudiante",
        "bde",
        "📌 Bienvenue dans la communauté ! Règles et bons usages",
        "1. Respect avant tout : pas d'attaques personnelles.\n"
        "2. Pas de partage d'informations personnelles d'autrui.\n"
        "3. Utilisez la bonne communauté pour vos publications.\n"
        "4. Signalez aux modérateurs tout contenu problématique.\n\n"
        "Bonnes discussions à toutes et à tous !",
        None,
        480,
        63,
        [
            ("e05", "Merci au BDE pour cet espace, c'était attendu !", []),
            ("admin", "L'équipe de la plateforme veille aussi. Bienvenue à tous.", []),
        ],
    ),
    (
        "vie-etudiante",
        "e19",
        "Les meilleurs coins pour travailler au calme sur le campus ?",
        "La bibliothèque est pleine dès 10 h en période d'examens. Vous avez "
        "des spots secrets à partager ?",
        None,
        40,
        38,
        [
            (
                "e66",
                "Le deuxième étage du bâtiment B, côté labo, quasi désert "
                "l'après-midi.",
                [("e19", "Je ne savais même pas qu'on pouvait y aller 😮", [])],
            ),
            ("e88", "La salle d'étude près de l'amphi C après 17 h.", []),
            (
                "e03",
                "Ne dévoilez pas tous les spots, après on ne trouvera plus de "
                "place 😂",
                [],
            ),
        ],
    ),
    (
        "vie-etudiante",
        "e71",
        "Colocation : je cherche une chambre près de la fac pour février",
        "Étudiante en M1, calme et non-fumeuse. Budget autour de 900 DH. Si "
        "vous avez un plan ou une colocation qui cherche quelqu'un, "
        "écrivez-moi ici.",
        None,
        26,
        7,
        [
            (
                "e95",
                "Une chambre se libère dans notre colocation à 10 minutes à pied. "
                "Je te donne les détails en message !",
                [],
            ),
        ],
    ),
    (
        "vie-etudiante",
        "e104",
        "Le resto U a servi du couscous vendredi et c'était incroyable",
        "Juste ça. Il fallait que ce soit dit. Merci à l'équipe de cuisine.",
        None,
        75,
        48,
        [
            ("e05", "Validé à 100 %. Le meilleur jour de la semaine.", []),
            (
                "e33",
                "Arrivé à 13 h 15, il n'en restait plus. Je suis en deuil.",
                [("e104", "Il faut arriver avant midi, c'est la règle.", [])],
            ),
        ],
    ),
    (
        "evenements-du-campus",
        "bde",
        "Retour en photos sur la conférence d'ouverture 🎓",
        "Merci aux plus de 300 personnes présentes ! Les photos sont "
        "disponibles sur la page du BDE. Dites-nous en commentaire ce que vous "
        "aimeriez voir cette année.",
        "Conférence d'ouverture de l'année universitaire",
        420,
        44,
        [
            (
                "e22",
                "Plus d'événements le soir pour ceux qui ont TP l'après-midi !",
                [],
            ),
            (
                "e50",
                "Un tournoi de jeux vidéo inter-filières, ce serait génial.",
                [("bde", "Noté ! On en parle à la prochaine réunion.", [])],
            ),
        ],
    ),
    (
        "evenements-du-campus",
        "e28",
        "Festival Abidat Rma : qui y va ? On se retrouve devant l'entrée ?",
        "Première fois que j'y vais, et je ne connais personne qui y va. Si "
        "d'autres sont dans le même cas, on peut y aller ensemble.",
        "Festival Abidat Rma",
        14,
        19,
        [
            ("e71", "Je suis dans le même cas, partante !", []),
            ("culture", "Le Club Culture organise un point de rendez-vous à 18 h.", []),
        ],
    ),
    (
        "evenements-du-campus",
        "e40",
        "Avis sur l'atelier Git et GitHub de la semaine dernière ?",
        "Je n'ai pas pu venir. C'était utile pour quelqu'un qui débute ? Les "
        "supports sont disponibles quelque part ?",
        "Atelier Git et GitHub",
        250,
        15,
        [
            (
                "amina",
                "Très bien pour débuter : branches, pull requests et résolution "
                "de conflits. Les supports sont sur le dépôt du Club IA.",
                [("e40", "Merci Amina !", [])],
            ),
        ],
    ),
    (
        "cybersecurite",
        "cyber",
        "CTF d'initiation : les inscriptions sont ouvertes 🚩",
        "Pas besoin d'être expert : les épreuves vont du très facile "
        "(cryptographie de base) au plus avancé (web, forensic). Venez en "
        "équipe de 2 ou 3. On ouvre un fil d'entraînement ici.",
        "Capture the Flag : initiation",
        20,
        29,
        [
            (
                "e77",
                "Des plateformes pour s'entraîner avant ? Je n'ai jamais fait de "
                "CTF.",
                [
                    (
                        "cyber",
                        "Commencez par les défis débutants des plateformes "
                        "d'entraînement en ligne, catégorie « web » et "
                        "« crypto ». On fera aussi une séance de préparation.",
                        [],
                    ),
                ],
            ),
            ("amina", "Inscrite avec mon binôme ! Hâte d'y être.", []),
        ],
    ),
    (
        "cybersecurite",
        "e62",
        "PSA : changez vos mots de passe réutilisés, sérieusement",
        "Un ami s'est fait voler son compte de réseau social parce qu'il "
        "utilisait le même mot de passe partout. Gestionnaire de mots de passe "
        "+ double authentification, ça prend 10 minutes.",
        "Conférence cybersécurité : protéger son identité numérique",
        90,
        35,
        [
            ("e14", "Des recommandations de gestionnaire gratuit ?", []),
            (
                "cyber",
                "On en parle justement à la conférence sur l'identité numérique.",
                [],
            ),
        ],
    ),
    (
        "robotique-et-electronique",
        "robot",
        "Compétition suiveurs de ligne : partagez l'avancement de vos robots !",
        "Postez vos photos, vos schémas et vos galères. Les membres du club "
        "sont dispos le samedi matin à l'atelier pour vous aider.",
        "Compétition de robotique : suiveurs de ligne",
        60,
        21,
        [
            (
                "e53",
                "Notre robot tourne en rond dès qu'il y a un virage serré. "
                "Capteurs trop espacés ?",
                [
                    (
                        "robot",
                        "Probablement, et vérifiez aussi le gain de votre "
                        "correcteur PID. Passez samedi, on regarde ensemble.",
                        [],
                    ),
                ],
            ),
        ],
    ),
    (
        "robotique-et-electronique",
        "e53",
        "Où acheter des composants Arduino pas chers à Khouribga ?",
        "Je cherche des capteurs infrarouges et un pont en H. En ligne, la "
        "livraison prend des semaines.",
        "Atelier Arduino : premiers montages",
        150,
        8,
        [
            (
                "robot",
                "Le club prête du matériel aux membres pour les projets. Viens à "
                "l'atelier Arduino, on fera l'inventaire.",
                [],
            ),
        ],
    ),
    (
        "sport",
        "sport",
        "Tournoi de football inter-filières : formez vos équipes ⚽",
        "7 joueurs par équipe dont 2 remplaçants. Les inscriptions se font "
        "par filière. Les capitaines, présentez-vous en commentaire !",
        "Tournoi de football inter-filières",
        36,
        31,
        [
            ("e08", "Capitaine SMI ici. On a déjà 6 joueurs, il en manque un !", []),
            (
                "e44",
                "SMA est prête, et cette année on gagne 😤",
                [("e08", "On en reparle en finale 😏", [])],
            ),
        ],
    ),
    (
        "sport",
        "e81",
        "Footing le matin autour du campus, des motivés ?",
        "Je cours 5 km trois fois par semaine vers 7 h. Rythme tranquille, "
        "tous niveaux bienvenus.",
        "Course solidaire du campus",
        110,
        12,
        [("e16", "Je suis partant pour le mardi et le jeudi !", [])],
    ),
    (
        "culture-et-arts",
        "culture",
        "Ciné-club : votez pour le film de la prochaine séance 🎬",
        "Trois films marocains en lice. Commentez votre choix, le film le plus "
        "demandé sera projeté et suivi d'un débat.",
        "Ciné-club : projection et débat",
        44,
        17,
        [
            ("e28", "Je vote pour le drame, on aura plus de choses à débattre.", []),
            ("e71", "Une comédie, on a besoin de rire avant les partiels !", []),
        ],
    ),
    (
        "culture-et-arts",
        "e36",
        "Mes photos de l'atelier photographie de rue",
        "Premières sorties avec un vrai appareil, je suis assez fier de "
        "certaines. Les critiques constructives sont bienvenues !",
        "Atelier photographie de rue",
        130,
        24,
        [
            ("culture", "Très beau travail sur la lumière. Continue !", []),
            ("e19", "Tu devrais les proposer pour l'exposition de fin d'année.", []),
        ],
    ),
    (
        "campus-vert",
        "green",
        "Nettoyage du parc urbain : bilan de 120 kg de déchets ramassés 🌱",
        "Merci aux 45 bénévoles ! Prochaine action : la plantation d'arbres "
        "au campus. On a besoin de bras et de gourdes réutilisables.",
        "Plantation d'arbres au campus",
        100,
        39,
        [
            ("e66", "Super initiative, je serai là pour la plantation.", []),
            (
                "e95",
                "Est-ce qu'on pourrait installer des poubelles de tri près des "
                "amphis ?",
                [("green", "C'est dans notre proposition à la direction !", [])],
            ),
        ],
    ),
    (
        "stages-et-carrieres",
        "carriere",
        "Forum stages et emploi : la liste des entreprises présentes",
        "Une trentaine d'entreprises seront présentes : industrie, banque, "
        "informatique, énergie. Préparez un CV à jour et un pitch de "
        "30 secondes. L'atelier CV a lieu la semaine précédente.",
        "Forum stages et emploi 2026",
        48,
        46,
        [
            (
                "e41",
                "Il y aura des offres de stage pour les L3 ou seulement pour les "
                "masters ?",
                [
                    (
                        "carriere",
                        "Plusieurs entreprises recrutent des stagiaires de L3 "
                        "pour l'été. Venez !",
                        [],
                    ),
                ],
            ),
            ("amina", "Je m'inscris à l'atelier CV d'abord, merci pour l'info.", []),
        ],
    ),
    (
        "stages-et-carrieres",
        "e88",
        "Retour d'expérience : mon premier entretien de stage (et mes erreurs)",
        "J'ai raté la question « parlez-moi de vous » en récitant mon CV. "
        "Leçon retenue : raconter un parcours, pas une liste. J'ai quand même "
        "eu le stage au deuxième entretien !",
        "Atelier CV et entretien",
        160,
        52,
        [
            ("e25", "Merci pour le partage, ça rassure !", []),
            (
                "e61",
                "Quelles questions techniques on t'a posées ?",
                [
                    (
                        "e88",
                        "SQL de base, un peu d'algorithmique, et surtout des "
                        "questions sur mon projet de fin d'année.",
                        [],
                    ),
                ],
            ),
        ],
    ),
    (
        "entrepreneuriat",
        "enactus",
        "Startup Weekend : cherchez vos associés ici 🚀",
        "Présentez votre idée en 3 lignes et le profil que vous cherchez. "
        "Développeurs, designers, commerciaux : tout le monde a sa place.",
        "Startup Weekend Khouribga",
        80,
        23,
        [
            (
                "e50",
                "Idée : appli de covoiturage entre étudiants pour les retours du "
                "week-end. Je cherche un dev mobile.",
                [("e03", "Intéressé, je t'écris !", [])],
            ),
            (
                "e18",
                "Je suis designer, ouverte à tout projet à impact social.",
                [],
            ),
        ],
    ),
    (
        "memes-de-la-fpk",
        "e07",
        "Quand le prof dit « c'est trivial » au tableau",
        "Moi, en train de chercher pendant 3 heures pourquoi c'est trivial 🫠",
        None,
        12,
        72,
        [
            ("e33", "« La démonstration est laissée en exercice au lecteur » 💀", []),
            (
                "amina",
                "Le pire c'est quand c'est vraiment trivial une fois qu'on a "
                "compris.",
                [("e07", "Ça, c'est le vrai traumatisme.", [])],
            ),
        ],
    ),
    (
        "memes-de-la-fpk",
        "e90",
        "Le Wi-Fi du campus pendant les inscriptions en ligne",
        "Chargement… chargement… chargement… session expirée.",
        None,
        66,
        55,
        [
            ("e104", "Je me suis inscrit à 3 h du matin pour être tranquille 😂", []),
            (
                "admin",
                "Message transmis à l'équipe réseau. On compatit 🙏",
                [],
            ),
        ],
    ),
    (
        "lecture-et-debat",
        "lecture",
        "Livre du mois : votre avis sur notre sélection de littérature marocaine",
        "On en discute en direct au club de lecture, mais lancez le débat ici : "
        "qu'avez-vous pensé de la fin ?",
        "Club de lecture : littérature marocaine",
        140,
        14,
        [
            (
                "e36",
                "La fin ouverte m'a frustré au début, puis j'ai compris qu'elle "
                "était le message du livre.",
                [],
            ),
        ],
    ),
    (
        "clubs-et-associations",
        "e14",
        "Création d'un club d'échecs : qui serait intéressé ?",
        "Après le tournoi d'échecs du campus, on est quelques-uns à vouloir "
        "se retrouver chaque semaine. Il nous faut 10 membres pour créer le "
        "club officiellement.",
        "Tournoi d'échecs du campus",
        55,
        20,
        [
            ("e47", "Moi ! Niveau débutant mais motivé.", []),
            (
                "bde",
                "Le BDE peut vous aider pour les démarches et la salle. "
                "Contactez-nous.",
                [],
            ),
        ],
    ),
]


def _utilisateurs():
    """Comptes de démonstration par clé : amina, admin, ia, bde…, e01 à e120."""
    comptes = User.objects.filter(
        Q(email__endswith=f"@{DOMAINE}") | Q(email__in=[AMINA, ADMIN])
    )
    utilisateurs = {}
    for user in comptes:
        if user.email == AMINA:
            utilisateurs["amina"] = user
        elif user.email == ADMIN:
            utilisateurs["admin"] = user
        else:
            cle = user.email.split("@")[0]
            if cle.startswith("etudiant"):
                cle = f"e{int(cle.removeprefix('etudiant')):02d}"
            utilisateurs[cle] = user
    return utilisateurs


def demo_utilisateurs():
    return User.objects.filter(
        Q(email__endswith=f"@{DOMAINE}") | Q(email__in=[AMINA, ADMIN])
    )


def supprimer(demo=None):
    """Efface le contenu communautaire des comptes de démonstration."""
    demo = demo if demo is not None else demo_utilisateurs()
    Communaute.objects.filter(createur__in=demo).delete()
    Publication.objects.filter(auteur__in=demo).delete()
    Commentaire.objects.filter(auteur__in=demo).delete()
    Adhesion.objects.filter(user__in=demo).delete()
    VotePublication.objects.filter(user__in=demo).delete()
    VoteCommentaire.objects.filter(user__in=demo).delete()


def existe():
    return Publication.objects.filter(auteur__in=demo_utilisateurs()).exists()


def _adherer(user, communaute, role=Adhesion.Role.MEMBRE):
    adhesion, cree = Adhesion.objects.get_or_create(
        user=user, communaute=communaute, defaults={"role": role}
    )
    if not cree and role == Adhesion.Role.MODERATEUR:
        adhesion.role = role
        adhesion.save(update_fields=["role"])


def _voter(vote_model, champ, cible, votants, popularite, rng):
    """Environ `popularite` points : surtout des votes pour, quelques contre."""
    contre = rng.randint(0, max(1, popularite // 8))
    pour = min(popularite + contre, len(votants))
    choisis = rng.sample(votants, min(len(votants), pour + contre))
    vote_model.objects.bulk_create(
        [
            vote_model(user=user, **{champ: cible}, valeur=1 if index < pour else -1)
            for index, user in enumerate(choisis)
        ]
    )


def creer():
    """Crée les données ; renvoie un résumé, ou None si les comptes manquent."""
    utilisateurs = _utilisateurs()
    if "amina" not in utilisateurs or "e01" not in utilisateurs:
        return None

    rng = random.Random(2026)
    maintenant = timezone.now()
    etudiants = [
        u for cle, u in utilisateurs.items() if cle[:1] == "e" and cle[1:].isdigit()
    ]
    tous = list(utilisateurs.values())

    communautes = {c.slug: c for c in Communaute.objects.all()}
    for nom, description, createur in COMMUNAUTES:
        slug = slugify(nom)
        communaute = communautes.get(slug)
        if communaute is None:
            communaute = Communaute.objects.create(
                nom=nom,
                slug=slug,
                description=description,
                createur=utilisateurs[createur],
            )
            communautes[slug] = communaute
        _adherer(utilisateurs[createur], communaute, Adhesion.Role.MODERATEUR)

    for slug, cles in MODERATEURS.items():
        if slug in communautes:
            for cle in cles:
                _adherer(utilisateurs[cle], communautes[slug], Adhesion.Role.MODERATEUR)

    for slug in COMMUNAUTES_AMINA:
        _adherer(utilisateurs["amina"], communautes[slug])

    # Les étudiants rejoignent 1 à 4 communautés ; les plus généralistes
    # attirent plus de monde.
    poids = {
        "vie-etudiante": 6,
        "entraide-et-cours": 5,
        "evenements-du-campus": 5,
        "memes-de-la-fpk": 4,
        "tech-et-ia": 3,
        "sport": 3,
        "stages-et-carrieres": 3,
    }
    slugs = list(communautes)
    ponderation = [poids.get(slug, 1) for slug in slugs]
    for etudiant in etudiants:
        for slug in set(rng.choices(slugs, ponderation, k=rng.randint(1, 4))):
            _adherer(etudiant, communautes[slug])

    evenements = {e.titre: e for e in Evenement.objects.all()}
    nb_publications = nb_commentaires = 0

    def commenter(publication, parent, commentaires, age_parent):
        nonlocal nb_commentaires
        for auteur, texte, reponses in commentaires:
            age = max(0.1, age_parent - rng.uniform(0.2, min(6, age_parent)))
            commentaire = Commentaire.objects.create(
                publication=publication,
                parent=parent,
                auteur=utilisateurs[auteur],
                contenu=texte,
            )
            date = maintenant - timedelta(hours=age)
            Commentaire.objects.filter(pk=commentaire.pk).update(
                date_creation=date, date_modification=date
            )
            _voter(
                VoteCommentaire,
                "commentaire",
                commentaire,
                tous,
                rng.randint(0, 12),
                rng,
            )
            nb_commentaires += 1
            commenter(publication, commentaire, reponses, age)

    for (
        slug,
        auteur,
        titre,
        contenu,
        evenement,
        age,
        popularite,
        commentaires,
    ) in PUBLICATIONS:
        communaute = communautes[slug]
        _adherer(utilisateurs[auteur], communaute)
        publication = Publication.objects.create(
            communaute=communaute,
            auteur=utilisateurs[auteur],
            titre=titre,
            contenu=contenu,
            evenement=evenements.get(evenement) if evenement else None,
        )
        date = maintenant - timedelta(hours=age)
        Publication.objects.filter(pk=publication.pk).update(
            date_creation=date, date_modification=date
        )
        _voter(VotePublication, "publication", publication, tous, popularite, rng)
        nb_publications += 1
        commenter(publication, None, commentaires, age)

    # Amina a déjà voté pour quelques publications (flèche active dans le fil).
    for publication in Publication.objects.filter(
        communaute__slug__in=COMMUNAUTES_AMINA
    ).exclude(auteur=utilisateurs["amina"])[:5]:
        VotePublication.objects.update_or_create(
            user=utilisateurs["amina"], publication=publication, defaults={"valeur": 1}
        )

    return (
        f"Communauté : {len(communautes)} communautés, {nb_publications} "
        f"publications, {nb_commentaires} commentaires."
    )
