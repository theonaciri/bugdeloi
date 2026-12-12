"""Référence de l'article R412-30 (LEGIARTI000039478725), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section5/article_r412-30.catala_fr"


def ref(i):
    # Premier alinéa : arrêt absolu avant la limite, sauf transport exceptionnel escorté au vert.
    feu_rouge_non_respecte = bool(
        i["feu_rouge_fixe_ou_clignotant"]
        and not i["transport_exceptionnel_escorte_engagé_au_vert"]
        and (not i["arrêt_absolu_effectué"] or i["dépasse_limite_arrêt"])
    )
    # Dernier alinéa : piste cyclable contiguë à un passage piéton, sans signalisation spécifique.
    piste_non_respectee = bool(
        i["piste_cycle_contiguë_passage_piétons_feu"]
        and i["feu_piétons_non_respecté"]
        and not i["signalisation_spécifique_cycles"]
    )
    infraction = feu_rouge_non_respecte or piste_non_respectee
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "réduction_de_points": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
