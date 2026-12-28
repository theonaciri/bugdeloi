#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "mlang.h"

/* One line of name/value pairs per household. Output columns follow argv. */
int main(int argc, char **argv) {
    char line[2048];
    unsigned long household = 0;
    while (fgets(line, sizeof line, stdin)) {
        T_irdata *data = cree_irdata();
        ++household;
        char *name = strtok(line, " \n");
        while (name) {
            char *value = strtok(NULL, " \n");
            T_varinfo *variable = cherche_varinfo(data, name);
            if (!variable || !value) {
                fprintf(stderr, "Foyer %lu : entrée M invalide %s\n", household, name);
                return 1;
            }
            ecris_varinfo(data, ESPACE_PAR_DEFAUT, variable, 1, strtod(value, NULL));
            name = strtok(NULL, " \n");
        }
        enchainement_primitif_interpreteur(data);
        if (data->nb_err_sortie) {
            for (int i = 0; i < data->nb_err_sortie; ++i) {
                fprintf(stderr, "Foyer %lu : %s\n", household, data->err_sortie[i]);
            }
            return 1;
        }
        for (int i = 1; i < argc; ++i) {
            T_varinfo *variable = cherche_varinfo(data, argv[i]);
            if (!variable) {
                fprintf(stderr, "Sortie M inconnue %s\n", argv[i]);
                return 1;
            }
            char defined = 0;
            double value = 0.0;
            lis_varinfo(data, ESPACE_PAR_DEFAUT, variable, &defined, &value);
#ifdef PRESENCE
            /* Protocol v2: a variable M left undefined is written NA, never 0. */
            if (!defined) {
                printf("%sNA", i == 1 ? "" : "\t");
                continue;
            }
#endif
            printf("%s%.17g", i == 1 ? "" : "\t", defined ? value : 0.0);
        }
        putchar('\n');
        detruis_irdata(data);
    }
    return ferror(stdin) ? 1 : 0;
}
