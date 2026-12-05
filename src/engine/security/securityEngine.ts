import {
  AclDirection,
  AclRule,
  ConnectionEntry,
  Device,
  NatRule,
  NetworkInterface,
} from '../models/types';
import { isIpInCidr } from '../protocols/ipUtils';

export interface AclEvalResult {
  allowed: boolean;
  matchedRule?: AclRule;
  reason: string;
  isStatefulHit?: boolean;
}

export function evaluateAcl(
  device: Device,
  direction: AclDirection,
  interfaceId: string,
  protocol: 'icmp' | 'tcp' | 'udp',
  srcIp: string,
  dstIp: string,
  dstPort: number,
  srcPort = 0
): AclEvalResult {
  const rules = [...device.aclRules]
    .filter((r) => r.direction === direction && (r.interfaceId === '*' || r.interfaceId === interfaceId))
    .sort((a, b) => a.priority - b.priority);

  // If no ACL rules are configured on this direction/interface, default permit (router/switch behavior)
  if (rules.length === 0) {
    return { allowed: true, reason: 'No ACL configured (default permit)' };
  }

  // Check Stateful Connection Table for return traffic if any rule uses stateful inspection
  const hasStateful = rules.some((r) => r.stateful);
  if (hasStateful) {
    const established = device.connectionTable.find(
      (c) =>
        c.protocol === protocol &&
        ((c.srcIp === srcIp && c.dstIp === dstIp && c.dstPort === dstPort) ||
          (c.srcIp === dstIp && c.dstIp === srcIp && (protocol === 'icmp' || c.srcPort === dstPort)))
    );
    if (established) {
      return {
        allowed: true,
        isStatefulHit: true,
        reason: `Stateful Connection Table hit (${established.state})`,
      };
    }
  }

  for (const rule of rules) {
    const protoMatch = rule.protocol === 'any' || rule.protocol === protocol;
    const srcMatch = isIpInCidr(srcIp, rule.srcCidr);
    const dstMatch = isIpInCidr(dstIp, rule.dstCidr);
    const portMatch =
      rule.dstPort === 'any' || protocol === 'icmp' || rule.dstPort === dstPort;

    if (protoMatch && srcMatch && dstMatch && portMatch) {
      if (rule.action === 'permit') {
        if (rule.stateful) {
          const exists = device.connectionTable.some(
            (c) =>
              c.srcIp === srcIp &&
              c.dstIp === dstIp &&
              c.dstPort === dstPort &&
              c.protocol === protocol
          );
          if (!exists) {
            const entry: ConnectionEntry = {
              id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              srcIp,
              srcPort,
              dstIp,
              dstPort,
              protocol,
              state: 'ESTABLISHED',
              createdAt: Date.now(),
            };
            device.connectionTable.push(entry);
          }
        }
        return {
          allowed: true,
          matchedRule: rule,
          reason: `Matched ACL #${rule.priority} PERMIT (${rule.protocol.toUpperCase()} ${rule.srcCidr} -> ${rule.dstCidr}:${rule.dstPort})`,
        };
      } else {
        return {
          allowed: false,
          matchedRule: rule,
          reason: `Dropped by ACL #${rule.priority} DENY (${rule.protocol.toUpperCase()} ${rule.srcCidr} -> ${rule.dstCidr}:${rule.dstPort})`,
        };
      }
    }
  }

  // Implicit Deny at the end of an explicit ACL
  return {
    allowed: false,
    reason: `Dropped by Implicit Deny (no matching ${direction} ACL rule on ${interfaceId})`,
  };
}

export function applyDnat(
  device: Device,
  dstIp: string,
  dstPort: number,
  protocol: 'tcp' | 'udp' | 'icmp'
): { dstIp: string; dstPort: number; natApplied?: NatRule } {
  for (const nat of device.natRules) {
    if (nat.type !== 'DNAT') continue;
    const protoOk = !nat.protocol || nat.protocol === 'any' || nat.protocol === protocol;
    const ipOk = nat.publicIp === dstIp;
    const portOk = !nat.publicPort || nat.publicPort === dstPort;
    if (protoOk && ipOk && portOk) {
      return {
        dstIp: nat.privateIp,
        dstPort: nat.privatePort ?? dstPort,
        natApplied: nat,
      };
    }
  }
  return { dstIp, dstPort };
}

export function applySnat(
  device: Device,
  outInterface: NetworkInterface,
  srcIp: string
): { srcIp: string; natApplied?: NatRule } {
  for (const nat of device.natRules) {
    if (nat.type !== 'SNAT' && nat.type !== 'MASQUERADE') continue;
    if (nat.outInterfaceId === outInterface.id || nat.outInterfaceId === '*') {
      const translatedIp = nat.type === 'MASQUERADE' ? outInterface.ip : nat.publicIp;
      if (translatedIp && srcIp !== translatedIp) {
        return { srcIp: translatedIp, natApplied: nat };
      }
    }
  }
  return { srcIp };
}

export function checkPortSecurity(
  iface: NetworkInterface,
  srcMac: string
): { allowed: boolean; reason?: string } {
  const ps = iface.portSecurity;
  if (!ps || !ps.enabled) return { allowed: true };

  const normalizedMac = srcMac.toUpperCase();
  const allowedUpper = ps.allowedMacs.map((m) => m.toUpperCase());

  if (allowedUpper.includes(normalizedMac)) {
    return { allowed: true };
  }

  if (allowedUpper.length < ps.maxMac) {
    // Sticky learn
    ps.allowedMacs.push(normalizedMac);
    return { allowed: true };
  }

  if (ps.violationMode === 'shutdown') {
    iface.isUp = false;
  }
  return {
    allowed: false,
    reason: `Port Security Violation on ${iface.name}: unauthorized MAC ${normalizedMac} (mode: ${ps.violationMode})`,
  };
}
