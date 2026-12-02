"""In-app notifications for newly published, preference-matched events."""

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
