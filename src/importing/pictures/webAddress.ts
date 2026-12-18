/** True for an address that starts with http: or https:. */
function isWebAddress(address: string): boolean {
  return /^https?:/i.test(address)
}

function ipv4Octets(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN))
  return octets.every((octet) => octet <= 255) ? octets : null
}

/** Address ranges that are never public: [first address, prefix length]. */
const BLOCKED_IPV4: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]

const BLOCKED_IPV6: ReadonlyArray<readonly [string, number]> = [
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
  ['2002::', 16],
  ['::ffff:0:0:0', 96],
]

/** IPv6 prefixes whose last 32 bits are an IPv4 address that must itself be public. */
const EMBEDDED_IPV4_PREFIXES: ReadonlyArray<readonly [string, number]> = [
  ['::', 96],
  ['::ffff:0:0', 96],
  ['64:ff9b::', 96],
]

function inPrefix(bits: readonly number[], prefix: readonly number[], length: number): boolean {
  return prefix.every((_, index) => {
    const covered = Math.max(0, Math.min(length - index * 16, 16))
    const mask = covered === 0 ? 0 : (0xffff << (16 - covered)) & 0xffff
    return ((bits[index] ?? 0) & mask) === ((prefix[index] ?? 0) & mask)
  })
}

function isBlockedIpv4(octets: readonly number[]): boolean {
  const asBits = (parts: readonly number[]): number[] => [((parts[0] ?? 0) << 8) | (parts[1] ?? 0), ((parts[2] ?? 0) << 8) | (parts[3] ?? 0)]
  return BLOCKED_IPV4.some(([first, length]) => inPrefix(asBits(octets), asBits((ipv4Octets(first) ?? [])), length))
}

/** The eight 16-bit groups of a normalised IPv6 host (the URL parser writes IPv4 tails as hex), or null. */
function ipv6Groups(host: string): number[] | null {
  const [head = '', tail, extra] = host.split('::')
  if (extra !== undefined) return null
  const groupsOf = (part: string): number[] => (part === '' ? [] : part.split(':').map((group) => Number.parseInt(group, 16)))
  const front = groupsOf(head)
  const back = tail === undefined ? [] : groupsOf(tail)
  const missing = 8 - front.length - back.length
  if (tail === undefined ? missing !== 0 : missing < 1) return null
  const groups = [...front, ...Array<number>(tail === undefined ? 0 : missing).fill(0), ...back]
  return groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff) ? groups : null
}

function isBlockedIpv6(groups: readonly number[]): boolean {
  const embedded = [groups[6] ?? 0, groups[7] ?? 0].flatMap((group) => [group >> 8, group & 0xff])
  const carriesIpv4 = EMBEDDED_IPV4_PREFIXES.some(([prefix, length]) => inPrefix(groups, ipv6Groups(prefix) ?? [], length))
  if (carriesIpv4 && isBlockedIpv4(embedded)) return true
  return BLOCKED_IPV6.some(([prefix, length]) => inPrefix(groups, ipv6Groups(prefix) ?? [], length))
}

/** True when the address is http(s) and its host is not a local name or a loopback, private, link-local, CGNAT or unspecified IP literal. */
export function isPublicWebAddress(address: string): boolean {
  if (!isWebAddress(address) || !URL.canParse(address)) return false
  const host = new URL(address).hostname.toLowerCase().replace(/\.$/, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
  if (host.startsWith('[') && host.endsWith(']')) {
    const groups = ipv6Groups(host.slice(1, -1))
    return groups !== null && !isBlockedIpv6(groups)
  }
  const octets = ipv4Octets(host)
  return octets === null || !isBlockedIpv4(octets)
}
