"""python manage.py seed_communaute [--reset]

Données de démonstration de l'espace communautaire (voir communaute/demo.py).
À lancer après `seed_demo`, qui crée les comptes et les événements utilisés
(`seed_demo` appelle d'ailleurs déjà cette création). Sans --reset, la
commande ne fait rien si les publications de démonstration existent déjà.
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from communaute import demo


class Command(BaseCommand):
    help = "Crée les communautés, publications et commentaires de démonstration."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Supprime d'abord le contenu communautaire de démonstration.",
        )

    def handle(self, *args, **options):
        if demo.existe():
            if not options["reset"]:
                self.stdout.write(
                    "Données communautaires déjà présentes "
                    "(relancez avec --reset pour les recréer)."
                )
                return
            with transaction.atomic():
                demo.supprimer()
            self.stdout.write("Ancien contenu communautaire supprimé.")

        with transaction.atomic():
            resume = demo.creer()
        if resume is None:
            raise CommandError(
                "Comptes de démonstration introuvables : lancez d'abord "
                "`python manage.py seed_demo`."
            )
        self.stdout.write(self.style.SUCCESS(resume))
