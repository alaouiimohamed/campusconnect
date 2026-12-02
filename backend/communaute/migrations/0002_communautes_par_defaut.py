"""Communautés de départ, pour que l'espace ne soit pas vide au lancement."""

from django.db import migrations

COMMUNAUTES = [
    (
        "Vie étudiante",
        "vie-etudiante",
        "Logement, transport, bons plans et tout ce qui fait la vie sur le campus.",
    ),
    (
        "Entraide et cours",
        "entraide-et-cours",
        "Questions sur les cours, partage de ressources et révisions en groupe.",
    ),
    (
        "Événements du campus",
        "evenements-du-campus",
        "Avant, pendant et après : on discute des événements de la plateforme.",
    ),
    (
        "Clubs et associations",
        "clubs-et-associations",
        "Présentez votre club, recrutez des membres, montez des projets ensemble.",
    ),
    (
        "Tech et IA",
        "tech-et-ia",
        "Programmation, intelligence artificielle, hackathons et projets tech.",
    ),
    (
        "Sport",
        "sport",
        "Matchs, entraînements, tournois et partenaires de sport.",
    ),
]


def creer(apps, schema_editor):
    Communaute = apps.get_model("communaute", "Communaute")
    for nom, slug, description in COMMUNAUTES:
        Communaute.objects.get_or_create(
            slug=slug, defaults={"nom": nom, "description": description}
        )


def supprimer(apps, schema_editor):
    Communaute = apps.get_model("communaute", "Communaute")
    Communaute.objects.filter(
        slug__in=[slug for _, slug, _ in COMMUNAUTES], publications__isnull=True
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("communaute", "0001_initial")]

    operations = [migrations.RunPython(creer, supprimer)]
