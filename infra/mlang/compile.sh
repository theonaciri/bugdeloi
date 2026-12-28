#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
export OPAMJOBS=1
cd /work/mlang
[[ $(gcc -dumpfullversion) == "$1" && $(dune --version) == "$2" ]]
dune build --root /work/mlang --profile release -j 1 src/main.exe
mlang=_build/default/src/main.exe

run_mlang() {
    local year=$1 sources=$2 codes=$3
    shift 3
    local files=("$sources"/tgvI.m "$sources"/errI.m) file
    for file in "$sources"/*.m; do
        case "${file##*/}" in tgv*|err*|cibles.m) continue ;; esac
        files+=("$file")
    done
    "$mlang" -A iliad --display_time --precision double --income-year="$year" \
        --comparison_error_margin=0.000001 --mpp_function=enchainement_primitif_interpreteur \
        "$@" "${files[@]}" m_ext/"$year"/cibles.m "$codes" \
        m_ext/"$year"/{commence_par_5,commence_par_7,commence_par_H,correctif,main}.m
}

run_mlang 2023 /work/dgfip/sources2023m_8_0 m_ext/2023/codes_1731.m \
    --run_test=tests/2023/fuzzing/fuzzer_8464.irj

# The published 2025 tree omits these ten correction-only transfer inputs.
# Remove their guarded transfers from Mlang's auxiliary driver, leaving DGFiP's rules intact.
codes=m_ext/2025/codes_1731.m
unpublished='^si present\(RSOC(3[5-9]|4[0-4])_1\) alors CORR\.RSOC'
[[ $(grep -Ec "$unpublished" "$codes") == 10 ]]
grep -vE "$unpublished" "$codes" > /work/codes_1731_public.m
mkdir /work/generated
run_mlang 2025 /work/dgfip/sources2025m_3_11 /work/codes_1731_public.m \
    --dgfip_options=-g,-k4,-m2025,-X --backend dgfip_c --output /work/generated/enchain.c
cd /work/generated
for source in *.c; do
    gcc -O0 -c "$source"
done
gcc -O0 -I. /infra/bridge.c /work/mlang/examples/dgfip_c/ml_primitif/c_driver/irdata.c ./*.o -lm -o /work/dgfip-m
# Même calcul, protocole v2 : une sortie que M n'a pas définie s'écrit NA. Le binaire historique ne change pas.
gcc -O0 -DPRESENCE -I. /infra/bridge.c /work/mlang/examples/dgfip_c/ml_primitif/c_driver/irdata.c ./*.o -lm -o /work/dgfip-m-presence
