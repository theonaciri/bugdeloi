"""Balayage au pas de 1 € du noyau IR compilé par Catala. Lu par exhaustive-cliff.ts."""

import json
import sys
import unicodedata

profile = json.load(open('/work/input.json'))


def enum(cls, value):
    label = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode()
    return cls(cls.Code[label], rt.Unit())


scope = mod.calcul_impot_revenu
situation = enum(mod.SituationFamiliale, profile['situationFamiliale'])
domicile = enum(mod.DomicileFiscal, profile['domicileFiscal'])
enfants = rt.Integer(profile['enfants'])
vit_seul = rt.Bool(profile['appreciationVitSeul'])

previous = None
transitions = []
count = 0
for income in range(0, profile['maxEuros'] + 1):
    out = scope(mod.CalculImpotRevenuIn(
        revenu_net_imposable_in=rt.Money(income * 100),
        situation_familiale_in=situation,
        enfants_a_charge_exclusive_ou_principale_in=enfants,
        appreciation_vit_seul_in=vit_seul,
        domicile_fiscal_in=domicile,
    ))
    tax = int(out.impot_mis_en_recouvrement)
    rounded = int(out.impot_arrondi_euro)
    count += 1
    # Montants en centimes. Revenu net après impôt : revenu − impôt mis en recouvrement.
    if previous is not None and (income * 100 - tax) < ((income - 1) * 100 - previous[0]):
        transitions.append([income - 1, income, previous[0] // 100, tax // 100, previous[1] // 100, rounded // 100])
    previous = (tax, rounded)
sys.stdout.write(json.dumps({'evaluations': count, 'transitions': transitions}))
