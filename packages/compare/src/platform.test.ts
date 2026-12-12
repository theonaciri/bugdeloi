import { expect, test } from 'bun:test'
import { canonicalJson } from '@bugdeloi/sweep'
import { mlangLocks, pinsForPlatform } from './platform.ts'

const certificate = async (id: string) =>
  (
    await Bun.file(
      new URL(
        `../../../replications/c0.${id.startsWith('C10') ? '10-dgfip' : '9-compare'}/certificates/${id}.json`,
        import.meta.url,
      ),
    ).json()
  ).pinned

test('les certificats arm64 publiés restent inchangés sur arm64', async () => {
  for (const id of ['C10-a69680bd0afd', 'C09-b90dbb90028f']) {
    const pinned = await certificate(id)
    const result = await pinsForPlatform(pinned, 'arm64')
    expect(result.from).toBe('arm64')
    expect(canonicalJson(result.pinned)).toBe(canonicalJson(pinned))
  }
})

test('vers amd64, seules l’image Catala et le binaire DGFiP changent', async () => {
  const pinned = await certificate('C10-a69680bd0afd')
  const { pinned: local } = await pinsForPlatform(pinned, 'amd64')
  expect(local.catala_image).toStartWith('ghcr.io/theonaciri/bugdeloi-catala@sha256:')
  expect(local.oracle_versions.dgfip_m_binary_sha256).toBe(mlangLocks.amd64.binarySha256)
  const changed = Object.keys(pinned.oracle_versions).filter(
    (key) => local.oracle_versions[key] !== pinned.oracle_versions[key],
  )
  expect(changed.sort()).toEqual(['dgfip_m_binary_sha256', 'mlang_build_lock_sha256'])
  const { catala_image: _a, oracle_versions: _b, ...rest } = local
  expect(pinned).toMatchObject(rest)
  // Un aller-retour redonne le certificat d'origine.
  expect(canonicalJson((await pinsForPlatform(local, 'arm64')).pinned)).toBe(canonicalJson(pinned))
})

test('une épingle inconnue ou mélangée n’est jamais transposée', async () => {
  const pinned = await certificate('C10-a69680bd0afd')
  const unknownImage = { ...pinned, catala_image: 'autre image' }
  expect(await pinsForPlatform(unknownImage, 'amd64')).toEqual({ pinned: unknownImage, from: null })
  const mixed = {
    ...pinned,
    oracle_versions: {
      ...pinned.oracle_versions,
      dgfip_m_binary_sha256: mlangLocks.amd64.binarySha256,
    },
  }
  expect(await pinsForPlatform(mixed, 'amd64')).toEqual({ pinned: mixed, from: null })
})

test('les deux moteurs DGFiP viennent des mêmes sources et des mêmes outils', () => {
  const sources = ({ opamRepository, mlang, dgfip, gcc, dune }: typeof mlangLocks.arm64) => ({
    opamRepository,
    mlang,
    dgfip,
    gcc,
    dune,
  })
  expect(sources(mlangLocks.amd64)).toEqual(sources(mlangLocks.arm64))
})
