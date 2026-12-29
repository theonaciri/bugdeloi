/**
 * Seule sortie réseau des clients confinés. Leur espace réseau est vide ; un socket Unix mène à ce relais, qui n'ouvre
 * que des tunnels HTTPS vers une liste d'hôtes. Aucun port de la machine n'est joignable.
 */
import net from 'node:net'

const ENTETE_MAX = 4096

export async function ouvrirRelais(
  socket: string,
  hotes: readonly string[],
): Promise<{ fermer: () => void }> {
  const ouverts = new Set<net.Socket>()
  const suivre = (s: net.Socket) => {
    ouverts.add(s)
    s.on('close', () => ouverts.delete(s))
    return s
  }
  const serveur = net.createServer((client) => {
    suivre(client).on('error', () => client.destroy())
    let entete = Buffer.alloc(0)
    const lire = (morceau: Buffer) => {
      entete = Buffer.concat([entete, morceau])
      const fin = entete.indexOf('\r\n\r\n')
      if (fin < 0) {
        if (entete.length > ENTETE_MAX) client.destroy()
        return
      }
      client.off('data', lire)
      const hote = /^CONNECT ([a-z0-9.-]+):443 HTTP\/1\.1\r\n/.exec(entete.toString('latin1'))?.[1]
      if (!hote || !hotes.includes(hote)) {
        client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
        return
      }
      const distant = suivre(net.connect(443, hote))
      distant.on('error', () => client.destroy())
      client.on('close', () => distant.destroy())
      distant.on('connect', () => {
        client.write('HTTP/1.1 200 OK\r\n\r\n')
        const reste = entete.subarray(fin + 4)
        if (reste.length) distant.write(reste)
        client.pipe(distant).pipe(client)
      })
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
