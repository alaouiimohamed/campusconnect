"""Commande seed_demo : données de démonstration cohérentes et rejouables."""

from decimal import Decimal
from io import StringIO

import pytest
from django.core.management import call_command

from accounts.models import User
from core.models import Evenement, Inscription, Preferences


def seed(*args):
    sortie = StringIO()
    call_command("seed_demo", *args, stdout=sortie)
    return sortie.getvalue()


@pytest.mark.django_db
def test_seed_demo_cree_des_donnees_coherentes():
    assert "49 événements" in seed()

    publics = Evenement.objects.filter(statut__in=["PUBLIE", "COMPLET"])
    assert publics.count() == 43
    assert Evenement.objects.filter(statut="TERMINE").count() == 3
    assert Evenement.objects.filter(statut="EN_ATTENTE").count() == 2
    assert User.objects.get(email="admin.demo@usms.ac.ma").role == "ADMIN"
    assert not Evenement.objects.filter(image_url="").exists()
    assert not Evenement.objects.filter(centres_interet=None).exists()

    tarifs_attendus = {
        "Festival Abidat Rma": Decimal("75.00"),
        "Startup Weekend Khouribga": Decimal("120.00"),
        "Compétition de robotique : suiveurs de ligne": Decimal("25.00"),
    }
    for titre, prix in tarifs_attendus.items():
        evenement = Evenement.objects.get(titre=titre)
        assert evenement.prix == prix
        assert evenement.statut == Evenement.Statut.PUBLIE
        assert not evenement.inscriptions.exists()

    # Un événement COMPLET n'a plus de place et garde une liste d'attente.
    hackathon = Evenement.objects.get(titre="Hackathon campus 24 h")
    assert hackathon.statut == "COMPLET"
    assert hackathon.inscriptions.filter(statut="CONFIRMEE").count() == 40
    # 3 étudiants de remplissage, puis Amina.
    assert hackathon.inscriptions.filter(statut="LISTE_ATTENTE").count() == 4

    amina = User.objects.get(email="amina.demo@usms.ac.ma")
    assert amina.check_password("Synapse-Demo-2026!")
    assert amina.preferences.statut_quiz == Preferences.StatutQuiz.COMPLETE
    assert Inscription.objects.filter(user=amina).count() == 4
    assert amina.favoris.count() == 2
    nouveau = User.objects.get(email="nouveau.demo@usms.ac.ma")
    assert nouveau.preferences.statut_quiz == Preferences.StatutQuiz.A_FAIRE


@pytest.mark.django_db
def test_seed_demo_ne_duplique_pas_et_reset_recree():
    seed()
    assert "déjà présentes" in seed()
    assert Evenement.objects.count() == 49

    seed("--reset")
    assert Evenement.objects.count() == 49
    assert User.objects.filter(email="amina.demo@usms.ac.ma").count() == 1
