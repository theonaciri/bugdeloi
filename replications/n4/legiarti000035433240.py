"""Référence de l'article R322-5 (LEGIARTI000035433240), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre2/section1/article_r322-5.catala_fr"


def ref(i):
    def ajout_mois(d, n):
        mois = d.month - 1 + n
        annee = d.year + mois // 12
        mois = mois % 12 + 1
        jour = min(d.day, calendar.monthrange(annee, mois)[1])
        return datetime.date(annee, mois, jour)

    cession = i["jour_cession"]
    constat = i["jour_du_constat"]
    if constat < cession:
        return None
    echeance = ajout_mois(cession, 1)

    justificatifs = bool(
        i["assurance_conforme"]
        and i["declaration_cession_sans_transformation"]
        and (not i["personne_physique"] or i["permis_correspondant"])
        and i["domicile_declare"]
        and i["ancien_certificat_barre_signe"]
        and (not i["visite_technique_requise"] or i["conformite_visite_technique"])
    )
    provisoire = bool(cession <= constat <= echeance)
    infraction = bool(
        i["maintien_en_circulation"]
        and not i["certificat_obtenu_dans_conditions"]
        and not provisoire
    )
    return {
        "justificatifs_complets": justificatifs,
        "circulation_provisoire_possible": provisoire,
        "infraction_maintien_sans_certificat": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
