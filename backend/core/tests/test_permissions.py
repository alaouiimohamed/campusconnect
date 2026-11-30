from django.test import TestCase
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory, force_authenticate
from rest_framework.views import APIView

from accounts.models import User
from ..permissions import EstAdmin, EstEtudiant, EstOrganisateurOuProfesseur


class DummyEtudiantView(APIView):
    permission_classes = [IsAuthenticated, EstEtudiant]

    def get(self, request):
        return Response({"ok": True})


class DummyOrganisateurView(APIView):
    permission_classes = [IsAuthenticated, EstOrganisateurOuProfesseur]

    def get(self, request):
        return Response({"ok": True})


class DummyAdminView(APIView):
    permission_classes = [IsAuthenticated, EstAdmin]

    def get(self, request):
        return Response({"ok": True})


class RolePermissionsTest(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.etudiant = User.objects.create_user(
            email="etudiant@campus.ma",
            password="Password123!",
            role=User.Role.ETUDIANT,
        )
        self.organisateur = User.objects.create_user(
            email="orga@campus.ma",
            password="Password123!",
            role=User.Role.ORGANISATEUR,
        )
        self.professeur = User.objects.create_user(
            email="prof@campus.ma",
            password="Password123!",
            role=User.Role.PROFESSEUR,
        )
        self.admin = User.objects.create_superuser(
            email="admin@campus.ma",
            password="Password123!",
        )

    def _call(self, view_cls, user=None):
        request = self.factory.get("/test/")
        if user is not None:
            force_authenticate(request, user=user)
        return view_cls.as_view()(request)

    def test_unauthenticated_returns_401(self):
        for view_cls in (DummyEtudiantView, DummyOrganisateurView, DummyAdminView):
            response = self._call(view_cls)
            self.assertEqual(response.status_code, 401)

    def test_est_etudiant_permission(self):
        self.assertEqual(self._call(DummyEtudiantView, self.etudiant).status_code, 200)
        self.assertEqual(self._call(DummyEtudiantView, self.organisateur).status_code, 403)
        self.assertEqual(self._call(DummyEtudiantView, self.professeur).status_code, 403)
        self.assertEqual(self._call(DummyEtudiantView, self.admin).status_code, 403)

    def test_est_organisateur_ou_professeur_permission(self):
        self.assertEqual(self._call(DummyOrganisateurView, self.organisateur).status_code, 200)
        self.assertEqual(self._call(DummyOrganisateurView, self.professeur).status_code, 200)
        self.assertEqual(self._call(DummyOrganisateurView, self.etudiant).status_code, 403)
        self.assertEqual(self._call(DummyOrganisateurView, self.admin).status_code, 403)

    def test_est_admin_permission(self):
        self.assertEqual(self._call(DummyAdminView, self.admin).status_code, 200)
        self.assertEqual(self._call(DummyAdminView, self.etudiant).status_code, 403)
        self.assertEqual(self._call(DummyAdminView, self.organisateur).status_code, 403)
        self.assertEqual(self._call(DummyAdminView, self.professeur).status_code, 403)