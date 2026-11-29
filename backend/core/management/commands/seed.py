from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from core.models import (
    Admin,
    Categorie,
    Club,
    Departement,
    Etudiant,
    Evenement,
    Filiere,
    Organisateur,
    Professeur,
)

User = get_user_model()

DEFAULT_TEST_PASSWORD = "TestPassword123!"


class Command(BaseCommand):
    help = "Peuple la base de données CampusConnect avec des données de test FPK."

    @transaction.atomic
    def handle(self, *args, **options):
        self.stdout.write("Démarrage du seed CampusConnect (FPK)...")

        # 1. Départements FPK
        dept_info, _ = Departement.objects.get_or_create(
            nom="Mathématiques et Informatique"
        )
        dept_phys, _ = Departement.objects.get_or_create(nom="Physique et Chimie")
        dept_eco, _ = Departement.objects.get_or_create(
            nom="Sciences Économiques et Gestion"
        )

        # 2. Filières FPK
        filiere_siia, _ = Filiere.objects.get_or_create(
            abrv="SIIA",
            defaults={
                "nom": "Master Systèmes d'Information et Intelligence Artificielle",
                "departement": dept_info,
            },
        )
        filiere_smi, _ = Filiere.objects.get_or_create(
            abrv="SMI",
            defaults={
                "nom": "Licence Sciences Mathématiques et Informatique",
                "departement": dept_info,
            },
        )
        Filiere.objects.get_or_create(
            abrv="SMP",
            defaults={
                "nom": "Licence Sciences de la Matière Physique",
                "departement": dept_phys,
            },
        )
        Filiere.objects.get_or_create(
            abrv="SEG",
            defaults={
                "nom": "Licence Sciences Économiques et Gestion",
                "departement": dept_eco,
            },
        )

        # 3. Comptes de test (mots de passe chiffrés via Django)
        admin_user = self._get_or_create_user(
            email="admin@campusconnect.ma",
            first_name="Admin",
            last_name="FPK",
            role=User.Role.ADMIN,
            is_staff=True,
            is_superuser=True,
        )
        Admin.objects.get_or_create(user=admin_user)

        prof_user = self._get_or_create_user(
            email="professeur@campusconnect.ma",
            first_name="Karim",
            last_name="Bennani",
            role=User.Role.PROFESSEUR,
        )
        prof_profil, _ = Professeur.objects.get_or_create(
            user=prof_user,
            defaults={
                "code_prof": "PROF-FPK-001",
                "departement": dept_info,
            },
        )
        prof_profil.filieres.add(filiere_siia, filiere_smi)

        org_user = self._get_or_create_user(
            email="organisateur@campusconnect.ma",
            first_name="Salma",
            last_name="Idrissi",
            role=User.Role.ORGANISATEUR,
        )
        org_profil, _ = Organisateur.objects.get_or_create(
            user=org_user,
            defaults={
                "organisation": "BDE & Clubs FPK",
                "telephone": "0600000001",
            },
        )

        etudiant_user = self._get_or_create_user(
            email="etudiant@campusconnect.ma",
            first_name="Wassim",
            last_name="Moussaif",
            role=User.Role.ETUDIANT,
        )
        etudiant_profil, _ = Etudiant.objects.get_or_create(
            user=etudiant_user,
            defaults={
                "code_apogee": "21004589",
                "filiere": filiere_siia,
            },
        )

        # 4. Clubs FPK
        club_ai, _ = Club.objects.get_or_create(
            nom="FPK AI & Data Club",
            defaults={
                "responsable": prof_profil,
            },
        )
        club_ai.membres.add(etudiant_profil)

        club_dev, _ = Club.objects.get_or_create(
            nom="FPK Coding & Open Source",
            defaults={
                "responsable": prof_profil,
            },
        )

        club_robotics, _ = Club.objects.get_or_create(
            nom="FPK Robotics & IoT",
            defaults={
                "responsable": prof_profil,
            },
        )

        # 5. Catégories existantes (créées par la migration PR #13)
        categories_existantes = list(Categorie.objects.all())

        # 6. Événements d'exemple (statut PUBLIE)
        now = timezone.now()

        evt1, _ = Evenement.objects.get_or_create(
            titre="Hackathon IA & Big Data FPK",
            defaults={
                "description": (
                    "Compétition de 24h autour de l'intelligence artificielle "
                    "et de l'analyse de données à la FPK."
                ),
                "date_debut": now + timedelta(days=7),
                "date_fin": now + timedelta(days=8),
                "lieu": "Amphithéâtre Ibn Battouta - FPK",
                "capacite": 120,
                "statut": Evenement.Statut.PUBLIE,
                "organisateur": org_profil,
            },
        )
        evt1.clubs.add(club_ai)
        if categories_existantes:
            evt1.categories.add(categories_existantes[0])

        evt2, _ = Evenement.objects.get_or_create(
            titre="Atelier Git, Docker & CI/CD",
            defaults={
                "description": (
                    "Initiation pratique aux outils DevOps modernes pour les "
                    "étudiants en informatique."
                ),
                "date_debut": now + timedelta(days=14),
                "date_fin": now + timedelta(days=14, hours=4),
                "lieu": "Salle TP Informatique 2 - FPK",
                "capacite": 40,
                "statut": Evenement.Statut.PUBLIE,
                "organisateur": org_profil,
            },
        )
        evt2.clubs.add(club_dev)
        if len(categories_existantes) > 1:
            evt2.categories.add(categories_existantes[1])
        elif categories_existantes:
            evt2.categories.add(categories_existantes[0])

        evt3, _ = Evenement.objects.get_or_create(
            titre="Journée Portes Ouvertes Robotique",
            defaults={
                "description": (
                    "Démonstrations de prototypes embarqués et systèmes "
                    "autonomes réalisés par les clubs de la faculté."
                ),
                "date_debut": now + timedelta(days=21),
                "date_fin": now + timedelta(days=21, hours=6),
                "lieu": "Hall Central - FPK Khouribga",
                "capacite": 80,
                "statut": Evenement.Statut.PUBLIE,
                "organisateur": org_profil,
            },
        )
        evt3.clubs.add(club_robotics)
        if categories_existantes:
            evt3.categories.add(categories_existantes[-1])

        self.stdout.write(self.style.SUCCESS("Seed exécuté avec succès."))

    def _get_or_create_user(
        self,
        email,
        first_name,
        last_name,
        role,
        is_staff=False,
        is_superuser=False,
    ):
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "first_name": first_name,
                "last_name": last_name,
                "role": role,
                "is_staff": is_staff,
                "is_superuser": is_superuser,
            },
        )
        if created:
            user.set_password(DEFAULT_TEST_PASSWORD)
            user.save(update_fields=["password"])
        return user
