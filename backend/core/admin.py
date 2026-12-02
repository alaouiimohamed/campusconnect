from django.contrib import admin

from .models import Categorie, CentreInteret, Evenement, Filiere, Preferences


@admin.register(Categorie)
class CategorieAdmin(admin.ModelAdmin):
    list_display = ["nom", "abrv", "description"]
    search_fields = ["nom", "abrv", "description"]
    ordering = ["nom"]


@admin.register(Evenement)
class EvenementAdmin(admin.ModelAdmin):
    list_display = ("titre", "statut", "date_debut", "organisateur")
    list_filter = ("statut", "categories")
    search_fields = ("titre",)
    filter_horizontal = ("categories", "centres_interet", "filieres")


@admin.register(CentreInteret)
class CentreInteretAdmin(admin.ModelAdmin):
    list_display = ("nom", "slug")
    prepopulated_fields = {"slug": ("nom",)}


@admin.register(Filiere)
class FiliereAdmin(admin.ModelAdmin):
    list_display = ("abrv", "nom", "departement")


@admin.register(Preferences)
class PreferencesAdmin(admin.ModelAdmin):
    list_display = ("user", "filiere", "niveau", "statut_quiz", "date_maj")
    list_filter = ("statut_quiz", "niveau")
