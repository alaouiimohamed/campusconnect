from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Categorie, Evenement, Organisateur

pytestmark = pytest.mark.django_db


@pytest.fixture
def client_api():
    return APIClient()


@pytest.fixture
def etudiant():
    return User.objects.create_user(
        email="sec.etudiant@fpk.ac.ma",
        password="Campus-Connect-2026!",
        first_name="Amina",
        last_name="Benali",
        role=User.Role.ETUDIANT,
    )


@pytest.fixture
def organisateur():
    user = User.objects.create_user(
        email="sec.orga@fpk.ac.ma",
        password="Campus-Connect-2026!",
        first_name="Salma",
        last_name="Idrissi",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club Tech")


@pytest.fixture
def autre_organisateur():
    user = User.objects.create_user(
        email="sec.orga2@fpk.ac.ma",
        password="Campus-Connect-2026!",
        first_name="Karim",
        last_name="Tazi",
        role=User.Role.ORGANISATEUR,
    )
    return Organisateur.objects.create(user=user, organisation="Club IA")


@pytest.fixture
def admin_user():
    return User.objects.create_user(
        email="sec.admin@fpk.ac.ma",
        password="Campus-Connect-2026!",
        first_name="Admin",
        last_name="FPK",
        role=User.Role.ADMIN,
    )


def _creer_evenement(organisateur, statut=Evenement.Statut.PUBLIE):
    cat, _ = Categorie.objects.get_or_create(nom="Conférence")
    debut = timezone.now() + timedelta(days=10)
    evt = Evenement.objects.create(
        titre="Séminaire Sécurité",
        description="Bonnes pratiques OWASP.",
        date_debut=debut,
        date_fin=debut + timedelta(hours=2),
        lieu="Amphi A",
        capacite=50,
        statut=statut,
        organisateur=organisateur,
    )
    evt.categories.add(cat)
    return evt


# ==========================================
# 1. Mots de passe hachés & non exposés
# ==========================================
def test_mot_de_passe_hache_et_jamais_expose(client_api):
    raw_password = "Campus-Connect-2026!"
    payload = {
        "first_name": "Nadia",
        "last_name": "Fassi",
        "email": "nadia.sec@fpk.ac.ma",
        "password": raw_password,
        "password_confirm": raw_password,
    }

    res_register = client_api.post("/api/auth/register/", payload, format="json")
    assert res_register.status_code == 201
    assert "password" not in res_register.data

    user = User.objects.get(email="nadia.sec@fpk.ac.ma")
    assert user.password != raw_password
    assert user.password.startswith("pbkdf2_sha256$")
    assert user.check_password(raw_password)

    res_login = client_api.post(
        "/api/auth/login/",
        {"email": "nadia.sec@fpk.ac.ma", "password": raw_password},
        format="json",
    )
    assert res_login.status_code == 200
    assert "password" not in res_login.data["user"]

    client_api.force_authenticate(user=user)
    res_me = client_api.get("/api/auth/me/")
    assert res_me.status_code == 200
    assert "password" not in res_me.data


# ==========================================
# 2. Contrôle d'accès par rôle (RBAC) & escalade de privilèges
# ==========================================
@pytest.mark.parametrize("role_interdit", ["ADMIN", "PROFESSEUR", "superuser"])
def test_escalade_privilege_inscription_bloquee(client_api, role_interdit):
    res = client_api.post(
        "/api/auth/register/",
        {
            "first_name": "Test",
            "last_name": "User",
            "email": f"escalade.{role_interdit.lower()}@fpk.ac.ma",
            "password": "Campus-Connect-2026!",
            "password_confirm": "Campus-Connect-2026!",
            "role": role_interdit,
        },
        format="json",
    )
    assert res.status_code == 400
    assert "role" in res.data


def test_rbac_endpoints_proteges(
    client_api, etudiant, organisateur, autre_organisateur, admin_user
):
    evt_publie = _creer_evenement(organisateur, statut=Evenement.Statut.PUBLIE)
    evt_brouillon = _creer_evenement(organisateur, statut=Evenement.Statut.BROUILLON)

    # Anonyme bloqué (401)
    assert client_api.get("/api/auth/me/").status_code == 401
    assert client_api.post(reverse("evenements"), {}, format="json").status_code == 401
    assert client_api.post(reverse("categories"), {}, format="json").status_code == 401
    assert (
        client_api.post(
            reverse("evenement-inscription", kwargs={"pk": evt_publie.pk})
        ).status_code
        == 401
    )

    # Étudiant ne peut ni créer un événement ni gérer les catégories
    client_api.force_authenticate(user=etudiant)
    assert client_api.post(reverse("evenements"), {}, format="json").status_code == 403
    assert client_api.post(reverse("categories"), {}, format="json").status_code == 403
    # Brouillon caché à l'étudiant (404 pour éviter la fuite d'existence)
    assert (
        client_api.get(
            reverse("evenement-detail", kwargs={"pk": evt_brouillon.pk})
        ).status_code
        == 404
    )

    # Autre organisateur ne peut pas modifier l'événement d'autrui (403)
    client_api.force_authenticate(user=autre_organisateur.user)
    assert (
        client_api.patch(
            reverse("evenement-detail", kwargs={"pk": evt_publie.pk}),
            {"lieu": "Piraté"},
            format="json",
        ).status_code
        == 403
    )

    # Organisateur ne peut pas s'inscrire à un événement (403)
    assert (
        client_api.post(
            reverse("evenement-inscription", kwargs={"pk": evt_publie.pk})
        ).status_code
        == 403
    )

    # Admin ne peut pas s'inscrire ni créer un événement (403)
    client_api.force_authenticate(user=admin_user)
    assert client_api.post(reverse("evenements"), {}, format="json").status_code == 403
    assert (
        client_api.post(
            reverse("evenement-inscription", kwargs={"pk": evt_publie.pk})
        ).status_code
        == 403
    )


# ==========================================
# 3. Validation des entrées
# ==========================================
def test_validation_entrees_evenement(client_api, organisateur):
    cat, _ = Categorie.objects.get_or_create(nom="Atelier")
    client_api.force_authenticate(user=organisateur.user)
    url = reverse("evenements")
    debut = timezone.now() + timedelta(days=5)

    # Capacité négative, titre trop long, statut PUBLIE interdit
    res = client_api.post(
        url,
        {
            "titre": "A" * 200,
            "categories": [cat.pk],
            "description": "Test",
            "date_debut": debut.isoformat(),
            "date_fin": (debut - timedelta(hours=1)).isoformat(),
            "lieu": "Salle 1",
            "capacite": -10,
            "statut": Evenement.Statut.PUBLIE,
        },
        format="json",
    )
    assert res.status_code == 400
    assert "titre" in res.data
    assert "capacite" in res.data
    assert "statut" in res.data


# ==========================================
# 4. Injections SQL & XSS
# ==========================================
@pytest.mark.parametrize(
    "payload_sqli",
    [
        "' OR '1'='1",
        "1; DROP TABLE core_evenement; --",
        "' UNION SELECT password FROM accounts_user --",
    ],
)
def test_resistance_injection_sql_catalogue(client_api, organisateur, payload_sqli):
    _creer_evenement(organisateur, statut=Evenement.Statut.PUBLIE)
    url = reverse("evenements")

    res_recherche = client_api.get(url, {"recherche": payload_sqli})
    assert res_recherche.status_code == 200
    assert res_recherche.data["results"] == []

    res_cat = client_api.get(url, {"categorie": payload_sqli})
    assert res_cat.status_code == 200
    assert res_cat.data["results"] == []

    # La table existe toujours et l'événement est intact
    assert Evenement.objects.count() == 1


def test_xss_renvoye_en_json_sans_execution_html(client_api, organisateur):
    cat, _ = Categorie.objects.get_or_create(nom="Conférence")
    client_api.force_authenticate(user=organisateur.user)
    debut = timezone.now() + timedelta(days=5)
    xss_payload = "<script>alert('xss')</script>"

    res = client_api.post(
        reverse("evenements"),
        {
            "titre": xss_payload,
            "categories": [cat.pk],
            "description": "<img src=x onerror=alert(1)>",
            "date_debut": debut.isoformat(),
            "date_fin": (debut + timedelta(hours=2)).isoformat(),
            "lieu": "Amphi A",
            "capacite": 30,
        },
        format="json",
    )
    assert res.status_code == 201
    assert res["Content-Type"].startswith("application/json")
    assert res.data["titre"] == xss_payload
