"""Données de démonstration de l'espace communautaire."""

from io import StringIO

import pytest
from django.core.management import CommandError, call_command
from rest_framework.test import APIClient

from accounts.models import User
from communaute.demo import PUBLICATIONS
from communaute.models import Adhesion, Commentaire, Communaute, Publication


def commande(nom, *args):
    sortie = StringIO()
    call_command(nom, *args, stdout=sortie)
    return sortie.getvalue()


@pytest.mark.django_db
def test_seed_communaute_exige_les_comptes_de_demo():
    with pytest.raises(CommandError, match="seed_demo"):
        commande("seed_communaute")


@pytest.mark.django_db
def test_seed_demo_remplit_la_communaute_et_reset_la_recree():
    sortie = commande("seed_demo")
    assert f"{len(PUBLICATIONS)} publications" in sortie

    assert Publication.objects.count() == len(PUBLICATIONS)
    assert Communaute.objects.count() == 14
    # Fils imbriqués, publications liées à des événements du catalogue.
    assert Commentaire.objects.filter(parent__isnull=False).exists()
    assert Publication.objects.filter(evenement__isnull=False).count() >= 20
    # Les auteurs sont membres des communautés où ils publient.
    for publication in Publication.objects.all():
        assert Adhesion.objects.filter(
            user=publication.auteur, communaute=publication.communaute
        ).exists()

    amina = User.objects.get(email="amina.demo@usms.ac.ma")
    assert Adhesion.objects.filter(
        user=amina, communaute__slug="tech-et-ia", role="MODERATEUR"
    ).exists()

    # Le fil « Populaires » met en tête une publication bien notée.
    fil = APIClient().get("/api/publications/", {"tri": "populaire"}).data
    assert fil["results"][0]["score"] > 40
    assert fil["results"][0]["score"] >= fil["results"][-1]["score"]

    # Rejouable : rien n'est dupliqué, --reset recrée le même contenu.
    assert "déjà présentes" in commande("seed_communaute")
    commande("seed_communaute", "--reset")
    assert Publication.objects.count() == len(PUBLICATIONS)

    commande("seed_demo", "--reset")
    assert Publication.objects.count() == len(PUBLICATIONS)
    assert not Publication.objects.filter(auteur__isnull=True).exists()
    assert Communaute.objects.count() == 14
