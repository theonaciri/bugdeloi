# Exécuté après compilation du module par buildPythonHarness.
import unicodedata


def enum(kind, label):
    ascii_label = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    return kind(kind.Code[ascii_label], rt.Unit())


def evaluate(case):
    out = mod.calcul_impot_revenu(mod.CalculImpotRevenuIn(
        revenu_net_imposable_in=rt.Money(case["revenuNetImposableCentimes"]),
        situation_familiale_in=enum(mod.SituationFamiliale, case["situationFamiliale"]),
        enfants_a_charge_exclusive_ou_principale_in=rt.Integer(case["enfantsAChargeExclusiveOuPrincipale"]),
        appreciation_vit_seul_in=rt.Bool(case["appreciationVitSeul"]),
        domicile_fiscal_in=enum(mod.DomicileFiscal, case["domicileFiscal"]),
    ))
    return {
        "nombreDeParts": float(out.nombre_de_parts),
        "impotBrutSansPlafond": int(out.impot_brut_sans_plafond),
        "impotApresPlafondQf": int(out.impot_apres_plafond_qf),
        "refactionOutreMer": int(out.refaction_outre_mer),
        "decote": int(out.decote),
        "impotNetAvantCredits": int(out.impot_net_avant_credits),
        "impotArrondiEuro": int(out.impot_arrondi_euro),
        "impotMisEnRecouvrement": int(out.impot_mis_en_recouvrement),
    }


with open("/work/input.json") as inputs:
    print(json.dumps({"results": [evaluate(case) for case in json.load(inputs)]}))
