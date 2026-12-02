"""python manage.py seed_demo [--reset]

Données de démonstration de la plateforme étudiante :
- 10 organisateurs (clubs et services de la FPK) ;
- une cinquantaine d'événements publiés, datés par rapport à aujourd'hui
  (quelques-uns déjà passés, d'autres complets avec liste d'attente), avec
  quelques événements payants, photos réelles sous licence libre, centres
  d'intérêt, filières visées, niveau, prérequis et programme ;
- 120 étudiants de remplissage (inscriptions) ;
- trois événements du Club IA en attente de validation ou en brouillon ;
- l'espace communautaire (communautés, publications, commentaires, votes :
  voir communaute/demo.py) ;
- des comptes de démonstration :
  * amina.demo@usms.ac.ma : quiz complété, inscriptions et favoris ;
  * nouveau.demo@usms.ac.ma : premier passage, le quiz s'affiche ;
  * ia@demo.campusconnect.ma : organisateur (Club IA FPK) ;
  * admin.demo@usms.ac.ma : administrateur.
  Mot de passe des comptes : DEMO_PASSWORD ci-dessous.

Tous les comptes créés ont une adresse en @demo.campusconnect.ma (ou les
deux comptes ci-dessus) : --reset les supprime avec leurs événements avant
de tout recréer. Sans --reset, la commande ne fait rien si les données
existent déjà.
"""

import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import User
from communaute import demo as demo_communaute
from core.models import (
    Categorie,
    CentreInteret,
    Evenement,
    Favori,
    Filiere,
    Inscription,
    Organisateur,
    Preferences,
)

from .demo_photos import PHOTOS

DOMAINE = "demo.campusconnect.ma"
DEMO_PASSWORD = "Synapse-Demo-2026!"
AMINA = "amina.demo@usms.ac.ma"
NOUVEAU = "nouveau.demo@usms.ac.ma"
ADMIN = "admin.demo@usms.ac.ma"

# Événements du Club IA pas encore publiés : (titre, statut, jours, motif).
NON_PUBLIES = [
    ("Atelier prompts pour chercheurs", "EN_ATTENTE", 33, ""),
    ("Journée IA et santé", "EN_ATTENTE", 47, ""),
    (
        "Café des clubs",
        "BROUILLON",
        52,
        "Merci de préciser la salle et l'horaire de fin.",
    ),
]

ORGANISATEURS = {
    "ia": ("Club IA FPK", "Salma", "Idrissi"),
    "cyber": ("Club Cybersécurité", "Yassine", "Berrada"),
    "bde": ("BDE de la FPK", "Youssef", "Alami"),
    "culture": ("Club Culture & Arts", "Imane", "Tazi"),
    "sport": ("Association sportive FPK", "Hamza", "El Fassi"),
    "enactus": ("Enactus FPK", "Nora", "Bennani"),
    "carriere": ("Service Orientation & Carrières", "Karim", "Ouazzani"),
    "robot": ("Club Robotique", "Mehdi", "Chraibi"),
    "green": ("Green FPK", "Sara", "Lahlou"),
    "lecture": ("Club Lecture & Débat", "Omar", "Benjelloun"),
}

# Programme type par catégorie : (décalage en minutes, titre).
PROGRAMMES = {
    "Atelier": [
        (0, "Accueil et présentation des objectifs"),
        (20, "Notions essentielles"),
        (75, "Mise en pratique en petits groupes"),
        (150, "Restitution, questions et ressources"),
    ],
    "Conférence": [
        (0, "Accueil des participants"),
        (15, "Intervention principale"),
        (75, "Table ronde"),
        (105, "Questions du public"),
    ],
    "Compétition": [
        (0, "Accueil et constitution des équipes"),
        (30, "Lancement des épreuves"),
        (240, "Présentation des projets au jury"),
        (300, "Délibération et remise des prix"),
    ],
    "Culture": [
        (0, "Ouverture des portes"),
        (30, "Début du programme"),
        (90, "Entracte"),
        (110, "Seconde partie et clôture"),
    ],
    "Associatif": [
        (0, "Accueil et café"),
        (20, "Présentation de l'action"),
        (40, "Action sur le terrain"),
        (150, "Bilan et photo de groupe"),
    ],
}

# (titre, catégorie, centres, filières, jours, heure, durée (h), lieu,
#  capacité, photo, organisateur, niveau, prérequis, description)
EVENEMENTS = [
    (
        "Atelier IA générative",
        "Atelier",
        ["intelligence-artificielle", "programmation"],
        ["SMI", "SMA"],
        4,
        14,
        3,
        "Salle 3, FPK",
        40,
        "atelier",
        "ia",
        "Débutant",
        "Aucun",
        "Initiation pratique aux modèles génératifs : rédiger de bons prompts, comprendre les cas d'usage et les limites (biais, hallucinations, droits d'auteur). Chaque participant repart avec un carnet de prompts testés en séance.",
    ),
    (
        "Conférence cybersécurité : protéger son identité numérique",
        "Conférence",
        ["cybersecurite"],
        ["SMI"],
        6,
        16,
        2,
        "Amphi A, FPK",
        120,
        "conference",
        "cyber",
        "Tous niveaux",
        "Aucun",
        "Hameçonnage, mots de passe, double authentification : un expert en sécurité explique les attaques les plus courantes contre les étudiants et les réflexes simples pour s'en protéger.",
    ),
    (
        "Hackathon campus 24 h",
        "Compétition",
        ["programmation", "intelligence-artificielle", "entrepreneuriat"],
        ["SMI", "SMA", "SEG"],
        11,
        9,
        24,
        "Bibliothèque universitaire",
        40,
        "hackathon",
        "bde",
        "Intermédiaire",
        "Venir en équipe de 3 à 5, ordinateur portable",
        "24 heures pour imaginer et prototyper une solution numérique pour la vie du campus. Mentors, repas et nuit sur place ; trois prix et un accompagnement par l'incubateur pour l'équipe gagnante.",
    ),
    (
        "Atelier CV et entretien",
        "Atelier",
        ["carriere"],
        [],
        8,
        14,
        2,
        "Salle 1, FPK",
        30,
        "carriere",
        "carriere",
        "Tous niveaux",
        "Apporter son CV imprimé ou sur clé USB",
        "Relecture de CV en binômes, simulation d'entretiens filmés et conseils personnalisés des conseillers du service Orientation & Carrières.",
    ),
    (
        "Festival Abidat Rma",
        "Culture",
        ["arts-culture"],
        [],
        13,
        18,
        4,
        "Place de la municipalité, Khouribga",
        300,
        "musique",
        "culture",
        "",
        "",
        "Soirée consacrée à l'aïta et à l'Abidat Rma, patrimoine musical de la Chaouia : concert, présentation des instruments et rencontre avec les musiciens.",
    ),
    (
        "Mine d'Art : exposition",
        "Culture",
        ["arts-culture"],
        [],
        15,
        10,
        8,
        "Galerie de la Maison de la culture, Khouribga",
        150,
        "expo",
        "culture",
        "",
        "",
        "Exposition d'œuvres d'étudiants et d'artistes de la région autour de la mémoire minière de Khouribga. Visites commentées toutes les heures.",
    ),
    (
        "Initiation à Python pour l'analyse de données",
        "Atelier",
        ["programmation", "sciences-recherche"],
        ["SMI", "SMA", "SMP", "SEG"],
        5,
        10,
        3,
        "Salle informatique 2, FPK",
        25,
        "code",
        "ia",
        "Débutant",
        "Ordinateur portable avec Python 3 installé",
        "Variables, listes, fichiers CSV et premiers graphiques avec pandas et matplotlib, à partir de données ouvertes marocaines.",
    ),
    (
        "Machine learning : de la théorie au premier modèle",
        "Atelier",
        ["intelligence-artificielle", "programmation"],
        ["SMI", "SMA"],
        18,
        14,
        3,
        "Salle informatique 1, FPK",
        25,
        "math",
        "ia",
        "Intermédiaire",
        "Bases de Python",
        "Régression, classification et évaluation d'un modèle avec scikit-learn, sur un jeu de données réel. Les notions mathématiques sont expliquées pas à pas.",
    ),
    (
        "Conférence : l'IA au service de l'agriculture",
        "Conférence",
        ["intelligence-artificielle", "environnement", "sciences-recherche"],
        ["SMI", "SVI", "STU"],
        20,
        15,
        2,
        "Amphi B, FPK",
        150,
        "conference",
        "ia",
        "Tous niveaux",
        "Aucun",
        "Chercheurs et ingénieurs présentent des usages concrets de l'IA pour l'irrigation, la détection de maladies des cultures et la gestion des sols au Maroc.",
    ),
    (
        "Capture the Flag : initiation",
        "Compétition",
        ["cybersecurite", "programmation"],
        ["SMI"],
        9,
        14,
        4,
        "Salle informatique 1, FPK",
        30,
        "hackathon",
        "cyber",
        "Débutant",
        "Ordinateur portable, notions de ligne de commande",
        "Premier CTF du club : défis de cryptographie, web et forensique classés par difficulté. Un formateur accompagne les débutants tout au long de l'après-midi.",
    ),
    (
        "Atelier Linux et ligne de commande",
        "Atelier",
        ["cybersecurite", "programmation"],
        ["SMI", "SMA"],
        3,
        10,
        2,
        "Salle informatique 2, FPK",
        25,
        "code",
        "cyber",
        "Débutant",
        "Aucun",
        "Naviguer dans les fichiers, gérer les droits, écrire ses premiers scripts : les bases indispensables pour la sécurité informatique et le développement.",
    ),
    (
        "Forum stages et emploi 2026",
        "Conférence",
        ["carriere", "entrepreneuriat"],
        [],
        22,
        9,
        7,
        "Hall principal, FPK",
        500,
        "carriere",
        "carriere",
        "Tous niveaux",
        "Apporter plusieurs CV",
        "Une trentaine d'entreprises de la région (OCP, banques, bureaux d'études, start-up) rencontrent les étudiants pour des stages, des alternances et des premiers emplois.",
    ),
    (
        "LinkedIn : construire son profil professionnel",
        "Atelier",
        ["carriere"],
        [],
        12,
        15,
        2,
        "Salle 4, FPK",
        35,
        "networking",
        "carriere",
        "Tous niveaux",
        "Créer un compte LinkedIn avant l'atelier",
        "Photo, titre, expériences et réseau : comment rendre son profil visible des recruteurs, avec relecture en direct de profils volontaires.",
    ),
    (
        "Startup Weekend Khouribga",
        "Compétition",
        ["entrepreneuriat", "vie-associative"],
        ["SEG", "SMI"],
        25,
        18,
        48,
        "Incubateur de la FPK",
        60,
        "networking",
        "enactus",
        "Tous niveaux",
        "Aucun",
        "Du vendredi soir au dimanche : former une équipe autour d'une idée, la tester auprès de vrais clients et la présenter à un jury d'entrepreneurs.",
    ),
    (
        "Enactus : présentation des projets solidaires",
        "Associatif",
        ["entrepreneuriat", "vie-associative"],
        [],
        7,
        17,
        2,
        "Amphi C, FPK",
        80,
        "conference",
        "enactus",
        "",
        "",
        "Les équipes Enactus présentent leurs projets d'entrepreneuriat social et recrutent de nouveaux membres pour l'année.",
    ),
    (
        "Tournoi de football inter-filières",
        "Compétition",
        ["sport", "vie-associative"],
        [],
        10,
        9,
        8,
        "Terrain de sport, FPK",
        160,
        "foot",
        "sport",
        "",
        "Équipes de 7 joueurs, inscription individuelle possible",
        "Phases de poules le matin, finale l'après-midi. Les inscrits sans équipe sont répartis par les organisateurs.",
    ),
    (
        "Initiation au basketball",
        "Atelier",
        ["sport", "sante-bien-etre"],
        [],
        6,
        17,
        2,
        "Salle omnisports, Khouribga",
        30,
        "basket",
        "sport",
        "Débutant",
        "Tenue de sport",
        "Dribble, passe et tir : séance encadrée par l'entraîneur de l'équipe universitaire, ouverte à tous les niveaux.",
    ),
    (
        "Course solidaire du campus",
        "Associatif",
        ["sport", "sante-bien-etre", "vie-associative"],
        [],
        27,
        8,
        3,
        "Départ devant la FPK",
        250,
        "foot",
        "sport",
        "",
        "",
        "Parcours de 5 km autour du campus ; les droits d'inscription sont reversés à une association locale d'aide aux enfants.",
    ),
    (
        "Compétition de robotique : suiveurs de ligne",
        "Compétition",
        ["programmation", "sciences-recherche"],
        ["SMI", "SMP"],
        30,
        9,
        7,
        "Hall des TP, FPK",
        24,
        "robot",
        "robot",
        "Intermédiaire",
        "Équipe de 2 à 4, robot construit ou kit fourni",
        "Chaque équipe programme un robot capable de suivre un parcours le plus vite possible. Kits Arduino prêtés aux équipes qui n'en ont pas.",
    ),
    (
        "Atelier Arduino : premiers montages",
        "Atelier",
        ["programmation", "sciences-recherche"],
        ["SMI", "SMP", "SMC"],
        14,
        14,
        3,
        "Salle de TP électronique, FPK",
        20,
        "robot",
        "robot",
        "Débutant",
        "Aucun",
        "Led, capteurs et moteurs : réaliser ses premiers montages électroniques et les programmer avec Arduino. Matériel fourni.",
    ),
    (
        "Plantation d'arbres au campus",
        "Associatif",
        ["environnement", "vie-associative"],
        [],
        9,
        9,
        3,
        "Jardin nord de la FPK",
        60,
        "environnement",
        "green",
        "",
        "Prévoir des gants",
        "Plantation d'une centaine d'arbres adaptés au climat local avec le soutien de la commune. Outils et eau fournis.",
    ),
    (
        "Nettoyage du parc urbain",
        "Associatif",
        ["environnement", "vie-associative"],
        [],
        16,
        9,
        3,
        "Parc urbain de Khouribga",
        80,
        "benevolat",
        "green",
        "",
        "",
        "Ramassage des déchets et tri sélectif, suivis d'un petit-déjeuner offert aux bénévoles.",
    ),
    (
        "Conférence : eau et changement climatique au Maroc",
        "Conférence",
        ["environnement", "sciences-recherche"],
        ["STU", "SVI", "SMC"],
        19,
        15,
        2,
        "Amphi A, FPK",
        120,
        "amphi",
        "green",
        "Tous niveaux",
        "Aucun",
        "État des ressources en eau, sécheresses récentes et solutions de dessalement et de réutilisation : regards croisés de géologues et d'hydrologues.",
    ),
    (
        "Ciné-club : projection et débat",
        "Culture",
        ["arts-culture", "langues-international"],
        [],
        5,
        19,
        3,
        "Salle de conférence, FPK",
        90,
        "cinema",
        "culture",
        "",
        "",
        "Projection d'un film marocain récent suivie d'un débat avec un critique de cinéma.",
    ),
    (
        "Soirée musicale de fin de semestre",
        "Culture",
        ["arts-culture", "vie-associative"],
        [],
        32,
        19,
        4,
        "Esplanade de la FPK",
        400,
        "concert",
        "bde",
        "",
        "",
        "Les talents de la FPK sur scène : groupes, chanteurs et DJ étudiants pour fêter la fin du semestre.",
    ),
    (
        "Atelier photographie de rue",
        "Atelier",
        ["arts-culture"],
        [],
        17,
        15,
        3,
        "Départ : hall principal, FPK",
        20,
        "photo",
        "culture",
        "Débutant",
        "Un appareil photo ou un smartphone",
        "Cadrage, lumière et composition, puis sortie photo dans le centre de Khouribga. Les meilleures images seront exposées au campus.",
    ),
    (
        "Spectacle de danse contemporaine",
        "Culture",
        ["arts-culture"],
        [],
        24,
        19,
        2,
        "Maison de la culture, Khouribga",
        200,
        "danse",
        "culture",
        "",
        "",
        "La troupe de danse de l'université présente sa nouvelle création, suivie d'un échange avec les danseurs.",
    ),
    (
        "Club de lecture : littérature marocaine",
        "Associatif",
        ["arts-culture", "langues-international"],
        ["EF", "EA"],
        8,
        17,
        2,
        "Bibliothèque universitaire",
        25,
        "lecture",
        "lecture",
        "",
        "Avoir lu le roman du mois",
        "Discussion autour du roman du mois, lectures à voix haute et choix du prochain livre.",
    ),
    (
        "Tournoi de débat universitaire",
        "Compétition",
        ["langues-international", "vie-associative"],
        ["DRF", "SEG", "EF", "EA"],
        21,
        14,
        4,
        "Amphi C, FPK",
        48,
        "debat",
        "lecture",
        "Intermédiaire",
        "Équipes de 3",
        "Joutes oratoires en français et en anglais sur des sujets de société. Les finalistes représenteront la FPK au championnat national.",
    ),
    (
        "Café des langues",
        "Associatif",
        ["langues-international", "vie-associative"],
        [],
        4,
        17,
        2,
        "Cafétéria de la FPK",
        40,
        "langues",
        "lecture",
        "",
        "",
        "Tables de conversation en anglais, espagnol, allemand et amazigh, animées par des étudiants et des enseignants.",
    ),
    (
        "Tournoi d'échecs du campus",
        "Compétition",
        ["vie-associative"],
        [],
        12,
        14,
        5,
        "Salle polyvalente, FPK",
        32,
        "echecs",
        "bde",
        "Tous niveaux",
        "Connaître les règles",
        "Tournoi en rondes suisses, cadence rapide. Échiquiers fournis.",
    ),
    (
        "Soirée observation du ciel",
        "Culture",
        ["sciences-recherche", "environnement"],
        ["SMP", "STU"],
        23,
        20,
        3,
        "Terrain de sport, FPK",
        50,
        "astronomie",
        "robot",
        "",
        "Vêtements chauds",
        "Observation de la Lune et des planètes au télescope, avec une introduction à l'astronomie par un enseignant du département de physique.",
    ),
    (
        "Mathématiques : préparation aux olympiades",
        "Atelier",
        ["sciences-recherche"],
        ["SMA", "SMI"],
        7,
        10,
        3,
        "Salle 6, FPK",
        30,
        "math",
        "lecture",
        "Avancé",
        "Bon niveau en analyse et algèbre",
        "Séance d'entraînement aux problèmes d'olympiades universitaires, corrigés commentés.",
    ),
    (
        "Journée portes ouvertes des laboratoires",
        "Conférence",
        ["sciences-recherche"],
        ["SMP", "SMC", "SVI", "STU"],
        26,
        9,
        6,
        "Laboratoires de la FPK",
        200,
        "amphi",
        "bde",
        "Tous niveaux",
        "Aucun",
        "Visite des laboratoires de recherche et rencontre avec les doctorants : une journée pour découvrir les métiers de la recherche.",
    ),
    (
        "Data science : visualiser des données ouvertes",
        "Atelier",
        ["programmation", "intelligence-artificielle"],
        ["SMI", "SMA", "SEG"],
        28,
        14,
        3,
        "Salle informatique 1, FPK",
        25,
        "code",
        "ia",
        "Intermédiaire",
        "Bases de Python",
        "Nettoyer et visualiser des données ouvertes marocaines, puis raconter une histoire avec des graphiques clairs.",
    ),
    (
        "Conférence : réussir son orientation en master",
        "Conférence",
        ["carriere", "sciences-recherche"],
        [],
        15,
        16,
        2,
        "Amphi B, FPK",
        150,
        "amphi",
        "carriere",
        "Licence 3",
        "Aucun",
        "Masters de l'USMS et d'ailleurs, candidatures, bourses et témoignages d'anciens étudiants de la FPK.",
    ),
    (
        "Don du sang",
        "Associatif",
        ["sante-bien-etre", "vie-associative"],
        [],
        11,
        9,
        6,
        "Infirmerie de la FPK",
        100,
        "benevolat",
        "bde",
        "",
        "Être âgé de 18 à 65 ans, avoir pris un repas",
        "Collecte organisée avec le Centre régional de transfusion sanguine. Collation offerte aux donneurs.",
    ),
    (
        "Atelier gestion du stress avant les examens",
        "Atelier",
        ["sante-bien-etre"],
        [],
        29,
        16,
        2,
        "Salle 2, FPK",
        25,
        "atelier",
        "bde",
        "Tous niveaux",
        "Aucun",
        "Techniques de respiration, organisation des révisions et sommeil : un atelier animé par la psychologue de l'université.",
    ),
    (
        "Pitch ton projet en 3 minutes",
        "Compétition",
        ["entrepreneuriat"],
        ["SEG"],
        34,
        15,
        3,
        "Incubateur de la FPK",
        30,
        "networking",
        "enactus",
        "Tous niveaux",
        "Avoir une idée de projet",
        "Trois minutes pour convaincre un jury d'entrepreneurs et de financeurs ; ateliers de préparation offerts la semaine précédente.",
    ),
    (
        "Introduction à la blockchain",
        "Conférence",
        ["programmation", "entrepreneuriat"],
        ["SMI", "SEG"],
        36,
        16,
        2,
        "Amphi C, FPK",
        100,
        "conference",
        "cyber",
        "Tous niveaux",
        "Aucun",
        "Fonctionnement d'une blockchain, cas d'usage réels au-delà des cryptomonnaies et limites de la technologie.",
    ),
    (
        "Atelier vision par ordinateur",
        "Atelier",
        ["intelligence-artificielle", "programmation"],
        ["SMI", "SMA"],
        38,
        14,
        3,
        "Salle informatique 2, FPK",
        20,
        "code",
        "ia",
        "Avancé",
        "Python, bases du machine learning",
        "Détection d'objets avec un modèle pré-entraîné et application à des images du campus.",
    ),
    (
        "Journée du bénévolat associatif",
        "Associatif",
        ["vie-associative"],
        [],
        40,
        10,
        5,
        "Hall principal, FPK",
        300,
        "benevolat",
        "bde",
        "",
        "",
        "Stands de toutes les associations de Khouribga : trouvez la cause qui vous ressemble et engagez-vous.",
    ),
    (
        "Exposition des projets de fin d'études",
        "Culture",
        ["sciences-recherche", "programmation"],
        [],
        44,
        10,
        6,
        "Hall des TP, FPK",
        250,
        "expo",
        "bde",
        "",
        "",
        "Les étudiants de licence présentent leurs projets de fin d'études : applications, prototypes et travaux de recherche.",
    ),
    # Événements passés (onglet « Terminés »)
    (
        "Atelier Git et GitHub",
        "Atelier",
        ["programmation"],
        ["SMI"],
        -12,
        14,
        2,
        "Salle informatique 2, FPK",
        25,
        "code",
        "ia",
        "Débutant",
        "Aucun",
        "Versionner son code, travailler à plusieurs et publier un projet sur GitHub.",
    ),
    (
        "Conférence d'ouverture de l'année universitaire",
        "Conférence",
        ["vie-associative"],
        [],
        -30,
        10,
        2,
        "Amphi A, FPK",
        300,
        "amphi",
        "bde",
        "Tous niveaux",
        "Aucun",
        "Présentation des clubs, des services et du calendrier de l'année.",
    ),
    (
        "Tournoi de basketball 3x3",
        "Compétition",
        ["sport"],
        [],
        -6,
        14,
        4,
        "Salle omnisports, Khouribga",
        48,
        "basket",
        "sport",
        "",
        "Équipes de 3",
        "Tournoi rapide en 3 contre 3, finale à 17 h.",
    ),
]

# Événements remplis pour la démonstration : titre -> (confirmées, en attente).
REMPLISSAGE = {
    "Hackathon campus 24 h": (40, 3),
    "Atelier CV et entretien": (21, 0),
    "Atelier IA générative": (22, 0),
    "Capture the Flag : initiation": (30, 2),
    "Atelier Arduino : premiers montages": (20, 1),
    "Atelier photographie de rue": (14, 0),
    "Initiation à Python pour l'analyse de données": (19, 0),
    "Club de lecture : littérature marocaine": (25, 0),
    "Conférence cybersécurité : protéger son identité numérique": (78, 0),
    "Café des langues": (12, 0),
    "Tournoi de football inter-filières": (95, 0),
    "Atelier Git et GitHub": (24, 0),
}

# Événements de démonstration avec un tarif en MAD.
PRIX_EVENEMENTS = {
    "Festival Abidat Rma": Decimal("75.00"),
    "Startup Weekend Khouribga": Decimal("120.00"),
    "Compétition de robotique : suiveurs de ligne": Decimal("25.00"),
}


def _date(jours, heure):
    jour = timezone.localdate() + timedelta(days=jours)
    return timezone.make_aware(datetime.combine(jour, time(hour=heure)))


def _programme(categorie, debut):
    etapes = []
    for minutes, titre in PROGRAMMES[categorie]:
        moment = timezone.localtime(debut + timedelta(minutes=minutes))
        etapes.append({"heure": moment.strftime("%H:%M"), "titre": titre})
    return etapes


class Command(BaseCommand):
    help = "Crée des événements, organisateurs et étudiants de démonstration."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Supprime d'abord les données de démonstration existantes.",
        )

    def handle(self, *args, **options):
        demo = User.objects.filter(
            Q(email__endswith=f"@{DOMAINE}") | Q(email__in=[AMINA, NOUVEAU, ADMIN])
        )
        if demo.exists():
            if not options["reset"]:
                self.stdout.write(
                    "Données de démonstration déjà présentes "
                    "(relancez avec --reset pour les recréer)."
                )
                return
            with transaction.atomic():
                # Publications de démonstration d'abord : sinon elles
                # resteraient en ligne sans auteur.
                demo_communaute.supprimer(demo)
                Evenement.objects.filter(organisateur__user__in=demo).delete()
                demo.delete()
            self.stdout.write("Anciennes données de démonstration supprimées.")

        random.seed(2026)
        with transaction.atomic():
            resume = self._creer()
            resume_communaute = demo_communaute.creer()
        self.stdout.write(self.style.SUCCESS(resume))
        if resume_communaute:
            self.stdout.write(self.style.SUCCESS(resume_communaute))

    # ------------------------------------------------------------------
    def _utilisateur(self, email, prenom, nom, role):
        # Même mot de passe pour tous : haché une seule fois (création rapide).
        if not hasattr(self, "_mot_de_passe"):
            self._mot_de_passe = make_password(DEMO_PASSWORD)
        return User.objects.create(
            email=email,
            password=self._mot_de_passe,
            first_name=prenom,
            last_name=nom,
            role=role,
        )

    def _creer(self):
        categories = {c.nom: c for c in Categorie.objects.all()}
        centres = {c.slug: c for c in CentreInteret.objects.all()}
        filieres = {f.abrv: f for f in Filiere.objects.all()}

        organisateurs = {}
        for cle, (organisation, prenom, nom) in ORGANISATEURS.items():
            user = self._utilisateur(
                f"{cle}@{DOMAINE}", prenom, nom, User.Role.ORGANISATEUR
            )
            organisateurs[cle] = Organisateur.objects.create(
                user=user, organisation=organisation
            )

        etudiants = [
            self._utilisateur(
                f"etudiant{n:02d}@{DOMAINE}",
                random.choice(["Adam", "Rim", "Ilyas", "Hiba", "Anas", "Douae"]),
                random.choice(["Amrani", "Saidi", "Naciri", "Kettani", "Zahiri"]),
                User.Role.ETUDIANT,
            )
            for n in range(1, 121)
        ]
        filieres_liste = list(Filiere.objects.all())
        for etudiant in etudiants:
            Preferences.objects.create(
                user=etudiant,
                filiere=random.choice(filieres_liste),
                niveau=random.choice(Preferences.Niveau.values[:5]),
                statut_quiz=Preferences.StatutQuiz.COMPLETE,
            )

        utilisation = {}
        evenements = {}
        for (
            titre,
            categorie,
            slugs,
            abrvs,
            jours,
            heure,
            duree,
            lieu,
            capacite,
            theme,
            organisateur,
            niveau,
            prerequis,
            description,
        ) in EVENEMENTS:
            photos = PHOTOS[theme]
            url, credit = photos[utilisation.get(theme, 0) % len(photos)]
            utilisation[theme] = utilisation.get(theme, 0) + 1
            debut = _date(jours, heure)
            evenement = Evenement.objects.create(
                titre=titre,
                description=description,
                date_debut=debut,
                date_fin=debut + timedelta(hours=duree),
                lieu=lieu,
                capacite=capacite,
                prix=PRIX_EVENEMENTS.get(titre),
                statut=(
                    Evenement.Statut.TERMINE if jours < 0 else Evenement.Statut.PUBLIE
                ),
                organisateur=organisateurs[organisateur],
                image_url=url,
                image_credit=credit,
                niveau=niveau,
                prerequis=prerequis,
                programme=_programme(categorie, debut),
            )
            evenement.categories.add(categories[categorie])
            evenement.centres_interet.add(*(centres[s] for s in slugs))
            evenement.filieres.add(*(filieres[a] for a in abrvs))
            evenements[titre] = evenement

        # Inscriptions de remplissage ; COMPLET quand toutes les places sont prises.
        for titre, (confirmees, en_attente) in REMPLISSAGE.items():
            evenement = evenements[titre]
            inscrits = random.sample(etudiants, confirmees + en_attente)
            for index, etudiant in enumerate(inscrits):
                Inscription.objects.create(
                    user=etudiant,
                    evenement=evenement,
                    statut=(
                        Inscription.Statut.CONFIRMEE
                        if index < confirmees
                        else Inscription.Statut.LISTE_ATTENTE
                    ),
                )
            if (
                evenement.statut == Evenement.Statut.PUBLIE
                and confirmees >= evenement.capacite
            ):
                evenement.statut = Evenement.Statut.COMPLET
                evenement.save(update_fields=["statut"])

        for titre, statut, jours, motif in NON_PUBLIES:
            debut = _date(jours, 14)
            evenement = Evenement.objects.create(
                titre=titre,
                description="Événement en préparation par le Club IA FPK.",
                date_debut=debut,
                date_fin=debut + timedelta(hours=2),
                lieu="Salle 5, FPK",
                capacite=30,
                statut=statut,
                motif_refus=motif,
                organisateur=organisateurs["ia"],
                image_url=PHOTOS["atelier"][0][0],
                image_credit=PHOTOS["atelier"][0][1],
                programme=_programme("Atelier", debut),
            )
            evenement.categories.add(categories["Atelier"])
            evenement.centres_interet.add(centres["intelligence-artificielle"])
            evenements[titre] = evenement

        self._comptes_demo(evenements, centres, categories, filieres)
        self._utilisateur(ADMIN, "Nadia", "Rami", User.Role.ADMIN)
        return (
            f"{len(evenements)} événements, {len(organisateurs)} organisateurs et "
            f"{len(etudiants)} étudiants créés.\n"
            f"Comptes de démonstration (mot de passe {DEMO_PASSWORD}) :\n"
            f"  {AMINA} (quiz complété, inscriptions, favoris)\n"
            f"  {NOUVEAU} (premier passage : quiz de bienvenue)\n"
            f"  ia@{DOMAINE} (organisateur, Club IA FPK)\n"
            f"  {ADMIN} (administrateur)"
        )

    def _comptes_demo(self, evenements, centres, categories, filieres):
        amina = self._utilisateur(AMINA, "Amina", "Benali", User.Role.ETUDIANT)
        preferences = Preferences.objects.create(
            user=amina,
            filiere=filieres["SMI"],
            niveau=Preferences.Niveau.L3,
            statut_quiz=Preferences.StatutQuiz.COMPLETE,
        )
        preferences.categories.add(categories["Conférence"], categories["Atelier"])
        preferences.centres_interet.add(
            centres["intelligence-artificielle"],
            centres["cybersecurite"],
            centres["carriere"],
        )
        for titre, statut in (
            ("Atelier IA générative", Inscription.Statut.CONFIRMEE),
            (
                "Conférence cybersécurité : protéger son identité numérique",
                Inscription.Statut.CONFIRMEE,
            ),
            ("Hackathon campus 24 h", Inscription.Statut.LISTE_ATTENTE),
            ("Atelier Git et GitHub", Inscription.Statut.CONFIRMEE),
        ):
            Inscription.objects.create(
                user=amina, evenement=evenements[titre], statut=statut
            )
        for titre in ("Festival Abidat Rma", "Mine d'Art : exposition"):
            Favori.objects.create(user=amina, evenement=evenements[titre])

        nouveau = self._utilisateur(NOUVEAU, "Yasmine", "Alaoui", User.Role.ETUDIANT)
        Preferences.objects.create(user=nouveau)
