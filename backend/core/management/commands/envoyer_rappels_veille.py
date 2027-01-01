from django.core.management.base import BaseCommand

from core.notifications import notifier_rappels_veille


class Command(BaseCommand):
    help = "Envoie les rappels (notification + e-mail) pour les événements de demain."

    def handle(self, *args, **options):
        nb_notifs, nb_emails = notifier_rappels_veille()
        self.stdout.write(
            self.style.SUCCESS(
                f"{nb_notifs} notification(s) et {nb_emails} "
                "e-mail(s) de rappel envoyé(s)."
            )
        )
