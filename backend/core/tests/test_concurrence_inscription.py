import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from django.db import connections
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Inscription, Organisateur

pytestmark = pytest.mark.django_db(transaction=True, serialized_rollback=True)


def _creer_contexte(capacite=1, nb_etudiants=5):
    orga_user = User.objects.create_user(
        email="conc.orga@fpk.ac.ma",
        password="Campus-Connect-2026!",
        first_name="Salma",
        last_name="Idrissi",
        role=User.Role.ORGANISATEUR,
    )
    organisateur = Organisateur.objects.create(user=orga_user, organisation="Club Tech")
    categorie, _ = Categorie.objects.get_or_create(nom="Conférence")
    debut = timezone.now() + timedelta(days=7)
    evenement = Evenement.objects.create(
        titre="Atelier Concurrence",
        description="Test dernière place.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=2),
        lieu="Amphi A",
        capacite=capacite,
        statut=Evenement.Statut.PUBLIE,
        organisateur=organisateur,
    )
    evenement.categories.add(categorie)

    etudiants = [
        User.objects.create_user(
            email=f"conc.etudiant{i}@fpk.ac.ma",
            password="Campus-Connect-2026!",
            first_name=f"Etudiant{i}",
            last_name="Test",
            role=User.Role.ETUDIANT,
        )
        for i in range(nb_etudiants)
    ]
    return evenement, etudiants


def test_inscriptions_simultanees_derniere_place():
    evenement, etudiants = _creer_contexte(capacite=1, nb_etudiants=5)
    url = reverse("evenement-inscription", kwargs={"pk": evenement.pk})
    barriere = threading.Barrier(len(etudiants))

    def inscrire(etudiant):
        client = APIClient()
        client.force_authenticate(user=etudiant)
        try:
            barriere.wait(timeout=5)
            return client.post(url)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=len(etudiants)) as pool:
        reponses = list(pool.map(inscrire, etudiants))

    assert all(r.status_code == 201 for r in reponses)

    statuts = [r.data["statut"] for r in reponses]
    assert statuts.count(Inscription.Statut.CONFIRMEE) == 1
    assert statuts.count(Inscription.Statut.LISTE_ATTENTE) == len(etudiants) - 1

    # Vérification en base : capacité strictement respectée
    nb_confirmes = Inscription.objects.filter(
        evenement=evenement, statut=Inscription.Statut.CONFIRMEE
    ).count()
    nb_attente = Inscription.objects.filter(
        evenement=evenement, statut=Inscription.Statut.LISTE_ATTENTE
    ).count()
    assert nb_confirmes == 1
    assert nb_attente == len(etudiants) - 1

    evenement.refresh_from_db()
    assert evenement.statut == Evenement.Statut.COMPLET


def test_inscription_et_annulation_simultanees_sans_depassement():
    evenement, etudiants = _creer_contexte(capacite=1, nb_etudiants=2)
    inscrit_initial, nouveau = etudiants

    Inscription.objects.create(
        user=inscrit_initial,
        evenement=evenement,
        statut=Inscription.Statut.CONFIRMEE,
    )
    evenement.statut = Evenement.Statut.COMPLET
    evenement.save(update_fields=["statut"])

    url = reverse("evenement-inscription", kwargs={"pk": evenement.pk})
    barriere = threading.Barrier(2)

    def annuler():
        client = APIClient()
        client.force_authenticate(user=inscrit_initial)
        try:
            barriere.wait(timeout=5)
            return client.delete(url)
        finally:
            connections.close_all()

    def inscrire():
        client = APIClient()
        client.force_authenticate(user=nouveau)
        try:
            barriere.wait(timeout=5)
            return client.post(url)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_annul = pool.submit(annuler)
        f_inscr = pool.submit(inscrire)
        res_annul = f_annul.result()
        res_inscr = f_inscr.result()

    assert res_annul.status_code == 200
    assert res_inscr.status_code == 201

    # Quel que soit l'ordre d'exécution, le nouvel étudiant finit CONFIRMEE
    # (soit directement, soit promu automatiquement par l'annulation)
    assert (
        Inscription.objects.filter(
            evenement=evenement, statut=Inscription.Statut.CONFIRMEE
        ).count()
        == 1
    )
    assert (
        Inscription.objects.get(evenement=evenement, user=nouveau).statut
        == Inscription.Statut.CONFIRMEE
    )
