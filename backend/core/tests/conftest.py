"""Fixtures partagées par les tests de l'inscription (US09) et de
l'annulation (US10). Un module de test qui définit sa propre fixture du même
nom (par exemple `organisateur`) garde la sienne."""

import pytest

from core.models import Organisateur
from core.tests.test_inscriptions import User, creer_utilisateur


@pytest.fixture
def organisateur(db):
    user = creer_utilisateur("contact@bde-fpk.org", User.Role.ORGANISATEUR)
    return Organisateur.objects.create(user=user, organisation="BDE de la FPK")


@pytest.fixture
def etudiant(db):
    return creer_utilisateur("amina.benali@usms.ac.ma")
