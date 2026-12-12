"""Référence de l'article R322-8 (LEGIARTI000035433248), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre2/section1/article_r322-8.catala_fr"


def ref(i):
    def ajout_mois(d, n):
        mois = d.month - 1 + n
        annee = d.year + mois // 12
        mois = mois % 12 + 1
        jour = min(d.day, calendar.monthrange(annee, mois)[1])
        return datetime.date(annee, mois, jour)

    transformation = i["jour_transformation"]
    declaration = i["jour_declaration_transformation"]
    constat = i["jour_du_constat"]
    if declaration < transformation:
        return None
    echeance = ajout_mois(transformation, 1)
    electronique = i["declaration_transformation_electronique"]

    dans_delai = bool(electronique and declaration <= echeance)
    validite = bool(not i["transformation_realisee"] or dans_delai)
    fin_provisoire = ajout_mois(declaration, 1)
    provisoire = bool(
        i["transformation_realisee"]
        and electronique
        and declaration <= constat <= fin_provisoire
    )
    infraction = bool(
        i["transformation_realisee"] and not dans_delai and constat > echeance
    )
    return {
        "validite_certificat_maintenue": validite,
        "circulation_provisoire_possible": provisoire,
        "infraction_transformation": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
