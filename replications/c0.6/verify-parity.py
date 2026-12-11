"""Évalue un lot de foyers avec le noyau IR compilé par Catala. Lu par verify-parity.ts."""

import json
import sys
import unicodedata


def enum(cls, value):
    label = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode()
    return cls(cls.Code[label], rt.Unit())


results = []
for e in json.load(open('/work/input.json')):
    out = mod.calcul_impot_revenu(mod.CalculImpotRevenuIn(
        revenu_net_imposable_in=rt.Money(e['revenuNetImposableCentimes']),
        situation_familiale_in=enum(mod.SituationFamiliale, e['situationFamiliale']),
        enfants_a_charge_exclusive_ou_principale_in=rt.Integer(e['enfantsAChargeExclusiveOuPrincipale']),
        appreciation_vit_seul_in=rt.Bool(e['appreciationVitSeul']),
        domicile_fiscal_in=enum(mod.DomicileFiscal, e['domicileFiscal']),
    ))
    # Mêmes noms que ResultatIR2026 (ir2026.ts). Montants en centimes.
    results.append({
        'nombreDeParts': float(out.nombre_de_parts),
        'impotBrutSansPlafond': int(out.impot_brut_sans_plafond),
        'impotApresPlafondQf': int(out.impot_apres_plafond_qf),
        'refactionOutreMer': int(out.refaction_outre_mer),
        'decote': int(out.decote),
        'impotNetAvantCredits': int(out.impot_net_avant_credits),
        'impotArrondiEuro': int(out.impot_arrondi_euro),
        'impotMisEnRecouvrement': int(out.impot_mis_en_recouvrement),
    })
sys.stdout.write(json.dumps(results))
