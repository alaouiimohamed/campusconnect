"""In-app notifications for newly published, preference-matched events
and day-before reminders."""

from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.serializers import ModelSerializer, SerializerMethodField
from rest_framework.views import APIView

from accounts.models import User

from .inscriptions import STATUTS_ACTIFS
from .models import Evenement, Inscription, Notification, Preferences
from .recommandations import noter
from .statuts import STATUTS_PUBLICS


def notifier_evenement_publie(evenement):
    """Notify opted-in students when a published event matches their preferences."""
    maintenant = timezone.now()
    if (
        evenement.statut != Evenement.Statut.PUBLIE
        or evenement.date_debut is None
        or evenement.date_debut <= maintenant
    ):
        return 0

    evenement = (
        Evenement.objects.filter(pk=evenement.pk)
        .prefetch_related("categories", "centres_interet", "filieres")
        .annotate(
            nb_inscrits_confirmes=Count(
                "inscriptions",
                filter=Q(inscriptions__statut=Inscription.Statut.CONFIRMEE),
                distinct=True,
            )
        )
        .get()
    )
    deja_inscrits = set(
        Inscription.objects.filter(
            evenement=evenement, statut__in=STATUTS_ACTIFS
        ).values_list("user_id", flat=True)
    )
    deja_notifies = set(
        Notification.objects.filter(evenements=evenement).values_list(
            "user_id", flat=True
        )
    )
    preferences = (
        Preferences.objects.filter(
            user__role=User.Role.ETUDIANT,
            user__is_active=True,
            notif_interets=True,
            notif_application=True,
        )
        .select_related("user")
        .prefetch_related("categories", "centres_interet")
    )

    created = 0
    for preference in preferences:
        user = preference.user
        if user.pk in deja_inscrits or user.pk in deja_notifies:
            continue
        _, raison = noter(evenement, preference, maintenant)
        if not raison:
            continue

        notification = Notification.objects.create(
            user=user,
            message=f"Nouvel événement recommandé : {raison}",
        )
        notification.evenements.add(evenement)
        created += 1

    return created


def notifier_rappels_veille():
    """Crée une notification et/ou envoie un e-mail la veille pour chaque inscrit."""
    demain = timezone.localdate() + timedelta(days=1)

    inscriptions = (
        Inscription.objects.filter(
            statut__in=STATUTS_ACTIFS,
            evenement__statut=Evenement.Statut.PUBLIE,
            evenement__date_debut__date=demain,
            user__is_active=True,
            user__preferences__rappel_evenements=True,
        )
        .filter(
            Q(user__preferences__notif_application=True)
            | Q(user__preferences__notif_email=True)
        )
        .select_related("user", "user__preferences", "evenement")
    )

    notifs_creees = 0
    emails_envoyes = 0

    for inscription in inscriptions:
        user = inscription.user
        pref = user.preferences
        evenement = inscription.evenement

        # Évite les doublons si la commande est lancée plusieurs fois le même jour
        deja_rappele = Notification.objects.filter(
            user=user,
            evenements=evenement,
            message__startswith="Rappel : ",
        ).exists()
        if deja_rappele:
            continue

        heure = timezone.localtime(evenement.date_debut).strftime("%H:%M")
        lieu = f" ({evenement.lieu})" if evenement.lieu else ""
        message = f"Rappel : « {evenement.titre} » a lieu demain à {heure}{lieu}."

        # 1. Notification dans l'application
        if pref.notif_application:
            notification = Notification.objects.create(
                user=user,
                message=message[:255],
            )
            notification.evenements.add(evenement)
            notifs_creees += 1

        # 2. Rappel par e-mail
        if pref.notif_email and user.email:
            nom = user.first_name or user.email
            corps_email = (
                f"Bonjour {nom},\n\n"
                f"Ceci est un rappel : vous êtes inscrit(e) à l'événement "
                f"« {evenement.titre} ».\n\n"
                f"Date : Demain à {heure}\n"
                f"Lieu : {evenement.lieu or 'Non précisé'}\n\n"
                f"À très bientôt sur Synapse !\n"
            )
            send_mail(
                subject=f"Rappel : {evenement.titre} a lieu demain",
                message=corps_email,
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
                recipient_list=[user.email],
                fail_silently=False,
            )
            emails_envoyes += 1

    return notifs_creees, emails_envoyes


class NotificationPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class NotificationSerializer(ModelSerializer):
    evenement = SerializerMethodField()

    class Meta:
        model = Notification
        fields = ["id", "message", "lu", "date_creation", "evenement"]
        read_only_fields = fields

    def get_evenement(self, notification):
        evenement = next(
            (
                item
                for item in notification.evenements.all()
                if item.statut in STATUTS_PUBLICS
            ),
            None,
        )
        if evenement is None:
            return None
        return {
            "id": evenement.pk,
            "titre": evenement.titre,
            "date_debut": evenement.date_debut,
            "lieu": evenement.lieu,
        }


class NotificationListView(generics.ListAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = NotificationPagination

    def get_queryset(self):
        return (
            Notification.objects.filter(user=self.request.user)
            .prefetch_related("evenements")
            .order_by("-date_creation", "-pk")
        )

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response.data["unread_count"] = Notification.objects.filter(
            user=request.user, lu=False
        ).count()
        return response


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(user=request.user, lu=False).count()
        return Response({"unread_count": count})


class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        notification = get_object_or_404(Notification, pk=pk, user=request.user)
        if not notification.lu:
            notification.lu = True
            notification.save(update_fields=["lu"])
        return Response({"id": notification.pk, "lu": notification.lu})


class NotificationReadAllView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        updated = Notification.objects.filter(user=request.user, lu=False).update(
            lu=True
        )
        return Response({"updated": updated})
