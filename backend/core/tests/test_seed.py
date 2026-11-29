import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command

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


@pytest.mark.django_db
def test_seed_command_creates_data_and_is_idempotent():
    categories_count_before = Categorie.objects.count()

    # Premier lancement
    call_command("seed")

    assert Departement.objects.count() == 3
    assert Filiere.objects.count() == 4
    assert User.objects.count() == 4
    assert Etudiant.objects.filter(code_apogee="21004589").exists()
    assert Organisateur.objects.filter(organisation="BDE & Clubs FPK").exists()
    assert Professeur.objects.filter(code_prof="PROF-FPK-001").exists()
    assert Admin.objects.count() == 1
    assert Club.objects.count() == 3
    assert Evenement.objects.filter(statut=Evenement.Statut.PUBLIE).count() == 3
    assert Categorie.objects.count() == categories_count_before

    etudiant = User.objects.get(email="etudiant@campusconnect.ma")
    assert etudiant.check_password("TestPassword123!")

    # Deuxième lancement : aucun doublon ne doit être créé
    call_command("seed")

    assert Departement.objects.count() == 3
    assert Filiere.objects.count() == 4
    assert User.objects.count() == 4
    assert Club.objects.count() == 3
    assert Evenement.objects.count() == 3
    assert Categorie.objects.count() == categories_count_before
