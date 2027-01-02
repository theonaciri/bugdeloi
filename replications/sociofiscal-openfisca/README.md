# Moteur socio-fiscal contre OpenFisca-France

Compare [`@bugdeloi/sociofiscal`](../../packages/sociofiscal) à
[OpenFisca-France](https://github.com/openfisca/openfisca-france), développé à part, sur les foyers des essais.
Le calcul tourne sur votre machine et n'appelle aucun service. Résultats : [RAPPORT.md](RAPPORT.md).

```bash
python3.13 -m venv replications/sociofiscal-openfisca/.venv
replications/sociofiscal-openfisca/.venv/bin/pip install -r replications/sociofiscal-openfisca/requirements.lock.txt
bun replications/sociofiscal-openfisca/run.ts
```

Le rejeu dure moins d'une minute. Il sort en erreur s'il reste un écart sans cause connue, et réécrit alors le
rapport : lisez `resultats.json` pour voir les foyers. Ce rejeu n'attribue aucun niveau de preuve.

Les causes connues sont décidées dans [comparaison.ts](comparaison.ts), que les essais couvrent sans Python.
