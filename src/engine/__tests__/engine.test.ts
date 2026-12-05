import { describe, expect, it } from 'vitest';
import { BUILTIN_LABS } from '../../labs/packs';
import { validateLabDefinition } from '../../labs/loader';
import { executeCliCommand } from '../cli';
import { gradeLab } from '../grader';
import { getSubnetInfo, isIpInCidr, isIpInSubnet } from '../protocols/ipUtils';
import { runPortScan, simulatePacket } from '../simulator';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

describe('IPv4 & Subnetting Utils', () => {
  it('computes /26 subnet info accurately', () => {
    const info = getSubnetInfo('192.168.10.10', 26);
    expect(info.mask).toBe('255.255.255.192');
    expect(info.networkAddress).toBe('192.168.10.0');
    expect(info.broadcastAddress).toBe('192.168.10.63');
    expect(info.usableHosts).toBe(62);
    expect(isIpInSubnet('192.168.10.10', '192.168.10.1', '255.255.255.192')).toBe(true);
    expect(isIpInCidr('10.0.0.50', '10.0.0.0/24')).toBe(true);
  });
});

describe('Built-in Labs & Auto-Grader', () => {
  it('validates all built-in lab schemas', () => {
    for (const lab of BUILTIN_LABS) {
      expect(validateLabDefinition(lab)).toBe(true);
    }
  });

  it('Lab 1: fails initially and passes after fixing defaultGateway', () => {
    const lab = clone(BUILTIN_LABS[0]);
    const initialGrade = gradeLab(lab.topology.devices, lab.topology.links, lab.grading.rules);
    expect(initialGrade.allPassed).toBe(false);

    const pc = lab.topology.devices.find((d) => d.id === 'pc-admin')!;
    pc.defaultGateway = '192.168.10.1';

    const fixedGrade = gradeLab(lab.topology.devices, lab.topology.links, lab.grading.rules);
    expect(fixedGrade.allPassed).toBe(true);
  });

  it('Lab 2: nmap exposes DB initially, passes after Stateful ACL hardening', () => {
    const lab = clone(BUILTIN_LABS[1]);
    const scanBefore = runPortScan(
      lab.topology.devices,
      lab.topology.links,
      'ext-attacker',
      '10.0.0.50',
      [22, 5432]
    );
    expect(scanBefore.find((r) => r.port === 5432)?.state).toBe('open');

    const fw = lab.topology.devices.find((d) => d.id === 'fw-1')!;
    fw.aclRules = [
      {
        id: 'r-allow-https',
        priority: 10,
        direction: 'inbound',
        interfaceId: 'eth0',
        action: 'permit',
        protocol: 'tcp',
        srcCidr: '0.0.0.0/0',
        dstCidr: '172.16.10.10/32',
        dstPort: 443,
        stateful: true,
      },
      {
        id: 'r-deny-db',
        priority: 20,
        direction: 'inbound',
        interfaceId: 'eth0',
        action: 'deny',
        protocol: 'any',
        srcCidr: '0.0.0.0/0',
        dstCidr: '10.0.0.0/24',
        dstPort: 'any',
        stateful: false,
      },
    ];

    const gradeAfter = gradeLab(lab.topology.devices, lab.topology.links, lab.grading.rules);
    expect(gradeAfter.allPassed).toBe(true);
  });

  it('Lab 3: detects ARP spoof via CLI and passes after arp -d + Port Security', () => {
    const lab = clone(BUILTIN_LABS[2]);
    const victim = lab.topology.devices.find((d) => d.id === 'victim-pc')!;
    const arpCheck = executeCliCommand('arp -a', victim, lab.topology.devices, lab.topology.links);
    expect(arpCheck.output.some((l) => l.includes('SPOOFED'))).toBe(true);

    executeCliCommand('arp -d', victim, lab.topology.devices, lab.topology.links);
    const sw = lab.topology.devices.find((d) => d.id === 'core-sw')!;
    sw.interfaces[1].portSecurity!.enabled = true;

    const gradeAfter = gradeLab(lab.topology.devices, lab.topology.links, lab.grading.rules);
    expect(gradeAfter.allPassed).toBe(true);
  });

  it('Lab 4: SYN Flood blocks legit client until protection + ACL deny are added', () => {
    const lab = clone(BUILTIN_LABS[3]);
    const simBefore = simulatePacket(lab.topology.devices, lab.topology.links, {
      protocol: 'TCP',
      sourceDeviceId: 'legit-client',
      targetIp: '172.16.20.10',
      targetPort: 443,
    });
    expect(simBefore.finalStatus).toBe('dropped');

    const api = lab.topology.devices.find((d) => d.id === 'public-api')!;
    api.synFloodProtection = true;
    const fw = lab.topology.devices.find((d) => d.id === 'fw-edge')!;
    fw.aclRules.push({
      id: 'block-botnet',
      priority: 5,
      direction: 'inbound',
      interfaceId: 'eth0',
      action: 'deny',
      protocol: 'any',
      srcCidr: '198.51.100.50/32',
      dstCidr: '0.0.0.0/0',
      dstPort: 'any',
      stateful: false,
    });

    const gradeAfter = gradeLab(lab.topology.devices, lab.topology.links, lab.grading.rules);
    expect(gradeAfter.allPassed).toBe(true);
  });
});
