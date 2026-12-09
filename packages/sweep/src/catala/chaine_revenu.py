"""Adaptateurs de CGI 12 et du noyau IR. Les paies et le RNI sont fournis en entrée."""

from python import Rattachement_chain as rattachement

SORTIES_IR_ARGENT = (
    "impot_brut_sans_plafond", "impot_apres_plafond_qf", "refaction_outre_mer",
    "decote", "impot_net_avant_credits", "impot_arrondi_euro", "impot_mis_en_recouvrement",
)


def evaluer(trajectoire):
    paies = trajectoire["paies"]
    rni = trajectoire["revenuNetImposableCentimes"]
    annee = 2025

    def rattacher(montants):
        donnees = rattachement.RattachementAnnuelRevenusIrIn(
            date_d_application_in=rt.Date((annee, 12, 31)),
            annee_d_imposition_in=rt.Integer(annee),
            benefices_ou_revenus_realises_ou_disponibles_par_annee_in=rt.Array([
                rattachement.RattachementAnnuelRevenusIrMontant(
                    annee=rt.Integer(int(date[:4])), montant=rt.Money(montant),
                )
                for date, montant in montants
            ]),
        )
        sortie = rattachement.rattachement_annuel_revenus_ir(donnees)
        return [int(v) for v in sortie.revenus_rattaches_a_l_annee]

    salaires_rattaches = rattacher([(p["mois"], p["salaire_imposable"]) for p in paies])
    base = sum(rattacher([("2025", rni)]))
    ir = mod.calcul_impot_revenu(mod.CalculImpotRevenuIn(
        revenu_net_imposable_in=rt.Money(base),
        situation_familiale_in=mod.SituationFamiliale(mod.SituationFamiliale.Code.Celibataire, rt.Unit()),
        enfants_a_charge_exclusive_ou_principale_in=rt.Integer(0),
        appreciation_vit_seul_in=rt.Bool(True),
        domicile_fiscal_in=mod.DomicileFiscal(mod.DomicileFiscal.Code.Metropole, rt.Unit()),
    ))
    net_avant_ir = sum(p["salaire_net"] for p in paies)
    return {
        "salairesFiscauxRattachesCentimes": salaires_rattaches,
        "salaireFiscalAnnuelCentimes": sum(salaires_rattaches),
        "revenuNetImposableRattacheCentimes": base,
        "salaireNetAvantIrCentimes": net_avant_ir,
        "parts": float(ir.nombre_de_parts),
        "impotCentimes": {nom: int(getattr(ir, nom)) for nom in SORTIES_IR_ARGENT},
        "salaireNetApresIrCentimes": net_avant_ir - int(ir.impot_mis_en_recouvrement),
    }


with open('/work/input.json', encoding='utf-8') as donnees:
    print(json.dumps([evaluer(t) for t in json.load(donnees)], allow_nan=False))
