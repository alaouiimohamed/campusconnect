"""Données de référence du quiz de première connexion : départements et
filières de la FP Khouribga, centres d'intérêt. Idempotente (get_or_create)."""

from django.db import migrations

DEPARTEMENTS = {
    "Mathématiques et Informatique": [
        ("Mathématiques et Informatique", "SMI"),
        ("Mathématiques et Applications", "SMA"),
    ],
    "Physique": [("Sciences de la Matière Physique", "SMP")],
    "Chimie": [("Sciences de la Matière Chimie", "SMC")],
    "Biologie et Géologie": [
        ("Sciences de la Vie", "SVI"),
        ("Sciences de la Terre et de l'Univers", "STU"),
    ],
    "Économie et Gestion": [("Sciences Économiques et Gestion", "SEG")],
    "Droit": [("Droit en langue française", "DRF")],
    "Langues et Lettres": [
        ("Études françaises", "EF"),
        ("Études anglaises", "EA"),
    ],
}

CENTRES_INTERET = [
    ("Intelligence artificielle", "intelligence-artificielle"),
    ("Cybersécurité", "cybersecurite"),
    ("Programmation et hackathons", "programmation"),
    ("Entrepreneuriat", "entrepreneuriat"),
    ("Carrière et stages", "carriere"),
    ("Arts et culture", "arts-culture"),
    ("Sport", "sport"),
    ("Vie associative", "vie-associative"),
    ("Sciences et recherche", "sciences-recherche"),
    ("Environnement", "environnement"),
    ("Langues et international", "langues-international"),
    ("Santé et bien-être", "sante-bien-etre"),
]


def ajouter_referentiel(apps, schema_editor):
    Departement = apps.get_model("core", "Departement")
    Filiere = apps.get_model("core", "Filiere")
    CentreInteret = apps.get_model("core", "CentreInteret")

    for nom_departement, filieres in DEPARTEMENTS.items():
        departement, _ = Departement.objects.get_or_create(nom=nom_departement)
        for nom, abrv in filieres:
            Filiere.objects.get_or_create(
                abrv=abrv, defaults={"nom": nom, "departement": departement}
            )

    for nom, slug in CENTRES_INTERET:
        CentreInteret.objects.get_or_create(slug=slug, defaults={"nom": nom})


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0006_evenement_media_preferences"),
    ]

    operations = [
        migrations.RunPython(ajouter_referentiel, migrations.RunPython.noop),
    ]
