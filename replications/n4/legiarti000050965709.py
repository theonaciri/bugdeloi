"""Référence de l'article R412-23 (LEGIARTI000050965709), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section3/article_r412-23.catala_fr"


def ref(i):
    cas_inter_files = i["cas_inter_files_R412_11_3"]
    # 1° voies générales non spécialisées : voie la plus à droite, franchissement limité.
    voie_generale = bool(
        i["voies_générales_non_spécialisées"]
        and (
            (i["marche_normale"] and not i["occupe_voie_la_plus_à_droite"])
            or (
                i["franchit_ou_chevauche_ligne"]
                and not i["dépassement_conforme_chapitre_IV"]
                and not i["nécessité_de_traverser_chaussée"]
            )
        )
    )
    # 2° voie réservée : franchissement seulement pour quitter ou aborder la chaussée.
    voie_reservee = bool(
        i["voie_réservée_à_certaines_catégories"]
        and i["véhicule_hors_catégorie_réservée"]
        and i["franchit_ou_chevauche_ligne"]
        and not i["quitte_ou_aborde_chaussée"]
    )
    # I bis : articles non applicables dans les cas de R. 412-11-3.
    infraction = bool((not cas_inter_files) and (voie_generale or voie_reservee))
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
