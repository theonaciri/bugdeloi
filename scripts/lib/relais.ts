/**
 * Seule sortie réseau des clients confinés. Leur espace réseau est vide ; un socket Unix mène à ce relais, qui n'ouvre
 * que des tunnels HTTPS vers une liste d'hôtes, à une adresse publique. Aucun port de la machine n'est joignable.
 */
import { lookup } from 'node:dns/promises'
import net from 'node:net'

const ENTETE_MAX = 4096

const RESERVEES = new net.BlockList()
for (const plage of [
  ...['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12'],
  ...['192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15'],
  ...['198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4'],
  ...['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20'],
]) {
  const [adresse = '', prefixe] = plage.split('/')
  RESERVEES.addSubnet(adresse, Number(prefixe), net.isIPv4(adresse) ? 'ipv4' : 'ipv6')
}
const GLOBALES = new net.BlockList()
GLOBALES.addSubnet('2000::', 3, 'ipv6')

/** Adresse de l'internet public. Une IPv4 écrite en IPv6 est hors de 2000::/3, donc refusée. */
export function adressePublique(adresse: string): boolean {
  if (net.isIPv4(adresse)) return !RESERVEES.check(adresse, 'ipv4')
  return net.isIPv6(adresse) && GLOBALES.check(adresse, 'ipv6') && !RESERVEES.check(adresse, 'ipv6')
}

/** Remplaçables par les essais seulement. */
const RESEAU = {
  resoudre: async (hote: string): Promise<string[]> =>
    (await lookup(hote, { all: true, order: 'ipv4first' })).map((r) => r.address),
  connecter: (adresse: string): net.Socket => net.connect({ host: adresse, port: 443 }),
}

export async function ouvrirRelais(
  socket: string,
  hotes: readonly string[],
  { resoudre, connecter } = RESEAU,
): Promise<{ fermer: () => void }> {
  const ouverts = new Set<net.Socket>()
  const suivre = (s: net.Socket) => {
    ouverts.add(s)
    s.on('close', () => ouverts.delete(s))
    return s
  }
  const relier = (client: net.Socket, distant: net.Socket, reste: Buffer) => {
    suivre(distant).on('error', () => client.destroy())
    client.on('close', () => distant.destroy())
    distant.on('connect', () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n')
      if (reste.length) distant.write(reste)
      client.pipe(distant).pipe(client)
    })
  }
  const serveur = net.createServer((client) => {
    suivre(client).on('error', () => client.destroy())
    const refuser = () => client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    let entete = Buffer.alloc(0)
    const lire = (morceau: Buffer) => {
      entete = Buffer.concat([entete, morceau])
      const fin = entete.indexOf('\r\n\r\n')
      if ((fin < 0 ? entete.length : fin) > ENTETE_MAX) {
        client.destroy()
        return
      }
      if (fin < 0) return
      client.off('data', lire)
      client.pause()
      const hote = /^CONNECT ([a-z0-9.-]+):443 HTTP\/1\.1\r\n/.exec(entete.toString('latin1'))?.[1]
      if (!hote || !hotes.includes(hote)) {
        refuser()
        return
      }
      // Une seule résolution : l'adresse contrôlée est celle qu'on joint. Une seule adresse douteuse refuse l'hôte.
      resoudre(hote).then(
        (adresses) => {
          const [adresse] = adresses
          if (!adresse || !adresses.every(adressePublique)) refuser()
          else if (!client.destroyed) relier(client, connecter(adresse), entete.subarray(fin + 4))
        },
        () => client.destroy(),
      )
    }
    client.on('data', lire)
  })
  await new Promise<void>((pret, echec) => {
    serveur.once('error', echec)
    serveur.listen(socket, pret)
  })
  return {
    fermer: () => {
      serveur.close()
      for (const s of ouverts) s.destroy()
    },
  }
}

/** Première commande dans le confinement : relie 127.0.0.1:3128 au relais, puis lance le client. */
export const ENTREE = `const net = require('node:net')
const { spawn } = require('node:child_process')
const relais = net.createServer((c) => {
  const u = net.connect('/relais.sock')
  c.on('error', () => u.destroy())
  u.on('error', () => c.destroy())
  c.pipe(u).pipe(c)
})
relais.listen(3128, '127.0.0.1', () => {
  const adresse = 'http://127.0.0.1:3128'
  const [client, ...reste] = process.argv.slice(2)
  const p = spawn(client, reste, { stdio: 'inherit', env: { ...process.env, HTTPS_PROXY: adresse, HTTP_PROXY: adresse } })
  p.on('error', () => process.exit(1))
  p.on('exit', (code) => process.exit(code ?? 1))
})
`
