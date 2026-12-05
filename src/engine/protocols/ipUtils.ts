export function isValidIp(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d+$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map(Number);
  return (
    (((parts[0] ?? 0) << 24) |
      ((parts[1] ?? 0) << 16) |
      ((parts[2] ?? 0) << 8) |
      (parts[3] ?? 0)) >>>
    0
  );
}

export function intToIp(num: number): string {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255,
  ].join('.');
}

export function maskToPrefix(mask: string): number {
  if (!isValidIp(mask)) return 24;
  const intMask = ipToInt(mask);
  let count = 0;
  for (let i = 31; i >= 0; i--) {
    if ((intMask & (1 << i)) !== 0) count++;
    else break;
  }
  return count;
}

export function prefixToMask(prefix: number): string {
  const clamped = Math.max(0, Math.min(32, prefix));
  if (clamped === 0) return '0.0.0.0';
  const intMask = (0xffffffff << (32 - clamped)) >>> 0;
  return intToIp(intMask);
}

export function getNetworkAddress(ip: string, mask: string): string {
  return intToIp((ipToInt(ip) & ipToInt(mask)) >>> 0);
}

export function getBroadcastAddress(ip: string, mask: string): string {
  const net = ipToInt(ip) & ipToInt(mask);
  const invMask = (~ipToInt(mask)) >>> 0;
  return intToIp((net | invMask) >>> 0);
}

export function isIpInSubnet(ip: string, network: string, mask: string): boolean {
  if (!isValidIp(ip) || !isValidIp(network) || !isValidIp(mask)) return false;
  const maskInt = ipToInt(mask);
  return ((ipToInt(ip) & maskInt) >>> 0) === ((ipToInt(network) & maskInt) >>> 0);
}

export function isIpInCidr(ip: string, cidr: string): boolean {
  if (cidr === '0.0.0.0/0' || cidr.toLowerCase() === 'any') return true;
  if (!cidr.includes('/')) {
    return ip === cidr;
  }
  const [net, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  if (!isValidIp(net) || Number.isNaN(prefix)) return false;
  return isIpInSubnet(ip, net, prefixToMask(prefix));
}

export interface SubnetInfo {
  ip: string;
  mask: string;
  prefix: number;
  networkAddress: string;
  broadcastAddress: string;
  firstUsableHost: string;
  lastUsableHost: string;
  totalHosts: number;
  usableHosts: number;
  ipBinary: string;
  maskBinary: string;
}

function toBinaryOctets(ip: string): string {
  return ip
    .split('.')
    .map((o) => Number(o).toString(2).padStart(8, '0'))
    .join('.');
}

export function getSubnetInfo(ip: string, maskOrPrefix: string | number): SubnetInfo {
  const mask =
    typeof maskOrPrefix === 'number'
      ? prefixToMask(maskOrPrefix)
      : maskOrPrefix.includes('.')
        ? maskOrPrefix
        : prefixToMask(Number(maskOrPrefix));

  const prefix = maskToPrefix(mask);
  const netInt = (ipToInt(ip) & ipToInt(mask)) >>> 0;
  const bcastInt = (netInt | ((~ipToInt(mask)) >>> 0)) >>> 0;
  const totalHosts = Math.pow(2, 32 - prefix);
  const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.max(0, totalHosts - 2);

  const firstUsableHost = prefix >= 31 ? intToIp(netInt) : intToIp((netInt + 1) >>> 0);
  const lastUsableHost = prefix >= 31 ? intToIp(bcastInt) : intToIp((bcastInt - 1) >>> 0);

  return {
    ip,
    mask,
    prefix,
    networkAddress: intToIp(netInt),
    broadcastAddress: intToIp(bcastInt),
    firstUsableHost,
    lastUsableHost,
    totalHosts,
    usableHosts,
    ipBinary: toBinaryOctets(ip),
    maskBinary: toBinaryOctets(mask),
  };
}

export function generateMac(seed?: number): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  const r = (i: number) =>
    seed !== undefined ? (seed * 37 + i * 19) % 256 : Math.floor(Math.random() * 256);
  return `02:${hex(r(1))}:${hex(r(2))}:${hex(r(3))}:${hex(r(4))}:${hex(r(5))}`;
}
