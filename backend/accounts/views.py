from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import (
    TokenBlacklistView,
    TokenObtainPairView,
    TokenRefreshView,
)

from .serializers import (
    LoginSerializer,
    ProfilSerializer,
    RegisterSerializer,
    UserSerializer,
)

User = get_user_model()


def envoyer_email_verification(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    lien = f"{settings.FRONTEND_URL}/verifier-email/{uid}/{token}"

    sujet = "Confirmez votre inscription sur Synapse"
    prenom = getattr(user, "first_name", "") or ""
    message = (
        f"Bonjour {prenom},\n\n"
        "Merci de vous être inscrit sur Synapse !\n"
        "Pour activer votre compte, veuillez cliquer sur le lien ci-dessous :\n\n"
        f"{lien}\n\n"
        "Si vous n'êtes pas à l'origine de cette inscription, ignorez cet e-mail."
    )
    send_mail(
        sujet,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [user.email],
        fail_silently=False,
    )


class RegisterView(generics.CreateAPIView):
    """POST /api/auth/register/ : création de compte (US01).

    Accessible sans authentification ; limité par le scope de throttling
    "register" (voir REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]).
    Le compte est créé inactif jusqu'à la confirmation de l'adresse e-mail.
    """

    serializer_class = RegisterSerializer
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def perform_create(self, serializer):
        user = serializer.save()
        user.is_active = False
        user.save(update_fields=["is_active"])
        envoyer_email_verification(user)


class VerifyEmailView(APIView):
    """GET /api/auth/verify-email/<uidb64>/<token>/ : active le compte."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, uidb64, token):
        try:
            uid = force_str(urlsafe_base64_decode(uidb64))
            user = User.objects.get(pk=uid)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response(
                {"detail": "Lien de vérification invalide."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.is_active:
            return Response(
                {"detail": "Votre compte est déjà activé."},
                status=status.HTTP_200_OK,
            )

        if default_token_generator.check_token(user, token):
            user.is_active = True
            user.save(update_fields=["is_active"])
            return Response(
                {
                    "detail": (
                        "Votre adresse e-mail est confirmée. "
                        "Vous pouvez maintenant vous connecter."
                    )
                },
                status=status.HTTP_200_OK,
            )

        return Response(
            {"detail": "Le lien de vérification est expiré ou invalide."},
            status=status.HTTP_400_BAD_REQUEST,
        )


class LoginView(TokenObtainPairView):
    """POST /api/auth/login/ : email + mot de passe -> access, refresh, user (US02).

    Public ; limité par le scope de throttling "login" (5 tentatives par minute
    et par adresse IP par défaut).
    """

    serializer_class = LoginSerializer
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class RefreshView(TokenRefreshView):
    """POST /api/auth/refresh/ : refresh -> nouveaux access et refresh (US02).

    Rotation activée : l'ancien jeton de rafraîchissement passe en liste noire.
    """

    authentication_classes = []
    permission_classes = [AllowAny]


class LogoutView(TokenBlacklistView):
    """POST /api/auth/logout/ : met le jeton de rafraîchissement en liste noire (US02).

    Public : posséder le jeton de rafraîchissement suffit, pour pouvoir se
    déconnecter même quand le jeton d'accès a expiré.
    """

    authentication_classes = []
    permission_classes = [AllowAny]


class MeView(APIView):
    """GET et PATCH /api/auth/me/ : utilisateur connecté (US02).

    PATCH modifie le nom et le prénom (profil) et renvoie l'utilisateur.
    401 sans jeton valide.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfilSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


def envoyer_email_reinitialisation(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    lien = f"{settings.FRONTEND_URL}/reinitialiser-mot-de-passe/{uid}/{token}"

    sujet = "Réinitialisation de votre mot de passe · Synapse"
    prenom = getattr(user, "first_name", "") or user.email
    message = (
        f"Bonjour {prenom},\n\n"
        "Vous avez demandé la réinitialisation de votre mot de passe sur Synapse.\n"
        "Cliquez sur le lien ci-dessous pour en choisir un nouveau :\n\n"
        f"{lien}\n\n"
        "Si vous n'êtes pas à l'origine de cette demande, "
        "ignorez simplement cet e-mail."
    )
    send_mail(
        sujet,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [user.email],
        fail_silently=False,
    )


class PasswordResetRequestView(APIView):
    """POST /api/auth/password-reset/ : envoie un lien de réinitialisation."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True).first()

        # Par sécurité, on renvoie toujours un succès même si le compte n'existe pas
        if user:
            envoyer_email_reinitialisation(user)

        return Response(
            {
                "detail": (
                    "Si un compte correspond à cette adresse e-mail, "
                    "un lien de réinitialisation a été envoyé."
                )
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    """POST /api/auth/password-reset/confirm/ : met à jour le mot de passe."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        uidb64 = request.data.get("uid", "")
        token = request.data.get("token", "")
        password = request.data.get("password", "")

        if len(password) < 8:
            return Response(
                {"detail": "Le mot de passe doit contenir au moins 8 caractères."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            uid = force_str(urlsafe_base64_decode(uidb64))
            user = User.objects.get(pk=uid, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response(
                {"detail": "Lien de réinitialisation invalide ou expiré."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "Lien de réinitialisation invalide ou expiré."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(password)
        user.save(update_fields=["password"])
        return Response(
            {"detail": "Votre mot de passe a été modifié avec succès."},
            status=status.HTTP_200_OK,
        )
