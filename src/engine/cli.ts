import { Device, Link, SimulationRun } from './models/types';
import { maskToPrefix } from './protocols/ipUtils';
import {
  runArpSpoofAttack,
  runPortScan,
  runSynFloodAttack,
  simulatePacket,
} from './simulator';

export interface CliResult {
  output: string[];
  simulationRun?: SimulationRun;
  mutatedTopology?: boolean;
  clearScreen?: boolean;
}

export function executeCliCommand(
  rawCommand: string,
  device: Device,
  devices: Device[],
  links: Link[]
): CliResult {
  const trimmed = rawCommand.trim();
  if (!trimmed) return { output: [] };

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg1 = parts[1];
  const arg2 = parts[2];

  if (cmd === 'clear' || cmd === 'cls') {
    return { output: [], clearScreen: true };
  }

  if (cmd === 'help' || cmd === '?') {
    const base = [
      '=== Available Commands ===',
      '  ipconfig | ifconfig       Show interfaces, IP, MAC & VLAN',
      '  ping <ip>                 Send ICMP Echo Request (triggers visualizer)',
      '  curl <ip> [port]          Test TCP/HTTP/HTTPS service (default: 80)',
      '  nmap <ip>                 Port scan target IP (open/closed/filtered)',
      '  arp -a | show arp         Show ARP cache (detect spoofed entries)',
      '  arp -d | clear arp        Flush ARP cache',
      '  show ip route | route     Show Routing Table',
      '  netstat | show conn       Show active/half-open TCP connections',
      '  clear                     Clear terminal',
    ];
    if (device.type === 'switch') {
      base.push('  show mac                  Show Switch MAC Address Table');
    }
    if (device.type === 'router' || device.type === 'firewall') {
      base.push('  show acl                  Show Firewall/Router ACL Rules');
      base.push('  show nat                  Show NAT/DNAT/SNAT Rules');
    }
    if (device.type === 'attacker') {
      base.push('  --- Attacker Tools ---');
      base.push('  arp-spoof <victimIp> <gwIp>   Launch ARP Poisoning / MITM');
      base.push('  syn-flood <targetIp>          Launch TCP SYN Flood');
    }
    return { output: base };
  }

  if (cmd === 'ipconfig' || cmd === 'ifconfig') {
    const lines = [`Device: ${device.name} (${device.type.toUpperCase()})`];
    if (device.defaultGateway) lines.push(`Default Gateway: ${device.defaultGateway}`);
    for (const i of device.interfaces) {
      lines.push(
        `  ${i.name.padEnd(14)} [${i.isUp ? 'UP' : 'DOWN'}] MAC: ${i.mac} | IP: ${
          i.ip ? `${i.ip}/${maskToPrefix(i.subnetMask)}` : 'unassigned'
        } | VLAN: ${i.vlan} (${i.mode})`
      );
    }
    return { output: lines };
  }

  if (cmd === 'ping') {
    if (!arg1) return { output: ['Usage: ping <ip_address>'] };
    const sim = simulatePacket(devices, links, {
      protocol: 'ICMP',
      sourceDeviceId: device.id,
      targetIp: arg1,
    });
    const lines = [`Pinging ${arg1} from ${device.name} with 32 bytes of data:`];
    if (sim.finalStatus === 'success') {
      lines.push(`Reply from ${arg1}: bytes=32 time=2ms TTL=${sim.steps[sim.steps.length - 1]?.packetSnapshot.l3.ttl ?? 64}`);
      lines.push(`Reply from ${arg1}: bytes=32 time=1ms TTL=${sim.steps[sim.steps.length - 1]?.packetSnapshot.l3.ttl ?? 64}`);
      lines.push(`Ping statistics: Packets: Sent = 2, Received = 2, Lost = 0 (0% loss)`);
    } else if (sim.finalStatus === 'spoofed') {
      lines.push(`[!] WARNING: Traffic intercepted (${sim.summary})`);
    } else {
      lines.push(`Request timed out. (${sim.dropReason ?? sim.summary})`);
    }
    return { output: lines, simulationRun: sim, mutatedTopology: true };
  }

  if (cmd === 'curl' || cmd === 'http') {
    if (!arg1) return { output: ['Usage: curl <ip_address> [port]'] };
    const port = arg2 ? Number(arg2) : 80;
    const sim = simulatePacket(devices, links, {
      protocol: 'TCP',
      sourceDeviceId: device.id,
      targetIp: arg1,
      targetPort: port,
    });
    const lines = [`* Trying ${arg1}:${port}...`];
    if (sim.finalStatus === 'success') {
      lines.push(`* Connected to ${arg1} port ${port}`);
      lines.push(`< HTTP/1.1 200 OK`);
      lines.push(`< Server: NetSec-Sim/1.0`);
      lines.push(`{ "status": "ok", "encrypted": ${port === 443} }`);
    } else {
      lines.push(`* Connection failed: ${sim.dropReason ?? sim.summary}`);
    }
    return { output: lines, simulationRun: sim, mutatedTopology: true };
  }

  if (cmd === 'nmap') {
    if (!arg1) return { output: ['Usage: nmap <target_ip>'] };
    const results = runPortScan(devices, links, device.id, arg1);
    const lines = [
      `Starting NetSec Nmap Scan against ${arg1} from ${device.name}`,
      'PORT     STATE     SERVICE',
      ...results.map(
        (r) => `${`${r.port}/tcp`.padEnd(9)}${r.state.padEnd(10)}${r.service}`
      ),
    ];
    return { output: lines, mutatedTopology: true };
  }

  if (
    (cmd === 'arp' && arg1 === '-a') ||
    (cmd === 'show' && arg1?.toLowerCase() === 'arp')
  ) {
    const entries = Object.entries(device.arpTable);
    if (entries.length === 0) return { output: ['ARP Cache is empty.'] };
    const lines = ['Internet Address      Physical Address      Interface   Status'];
    for (const [ip, entry] of entries) {
      lines.push(
        `${ip.padEnd(22)}${entry.mac.padEnd(22)}${entry.interfaceId.padEnd(12)}${
          entry.isSpoofed ? '[! SPOOFED !]' : 'valid'
        }`
      );
    }
    return { output: lines };
  }

  if (
    (cmd === 'arp' && arg1 === '-d') ||
    (cmd === 'clear' && arg1?.toLowerCase() === 'arp')
  ) {
    device.arpTable = {};
    return { output: ['ARP Cache flushed.'], mutatedTopology: true };
  }

  if (
    cmd === 'route' ||
    (cmd === 'show' && arg1?.toLowerCase() === 'ip' && arg2?.toLowerCase() === 'route')
  ) {
    const lines = ['=== Routing Table ==='];
    for (const i of device.interfaces) {
      if (i.ip && i.isUp) {
        lines.push(`C   ${i.ip}/${maskToPrefix(i.subnetMask)} is directly connected, ${i.name}`);
      }
    }
    for (const r of device.routingTable) {
      lines.push(
        `S   ${r.network}/${maskToPrefix(r.mask)} via ${r.nextHop} (${r.interfaceId})`
      );
    }
    if (device.defaultGateway) {
      lines.push(`S*  0.0.0.0/0 via ${device.defaultGateway}`);
    }
    return { output: lines };
  }

  if (cmd === 'show' && arg1?.toLowerCase() === 'mac') {
    if (device.macTable.length === 0) return { output: ['MAC Address Table is empty.'] };
    const lines = ['VLAN   MAC Address         Port'];
    for (const m of device.macTable) {
      lines.push(`${String(m.vlan).padEnd(7)}${m.mac.padEnd(20)}${m.interfaceId}`);
    }
    return { output: lines };
  }

  if (cmd === 'show' && arg1?.toLowerCase() === 'acl') {
    if (device.aclRules.length === 0) return { output: ['No ACL rules configured.'] };
    const lines = ['PRIO  DIR       IFACE   ACTION  PROTO  SRC -> DST : PORT (STATEFUL)'];
    for (const r of [...device.aclRules].sort((a, b) => a.priority - b.priority)) {
      lines.push(
        `${String(r.priority).padEnd(6)}${r.direction.padEnd(10)}${r.interfaceId.padEnd(8)}${r.action
          .toUpperCase()
          .padEnd(8)}${r.protocol.padEnd(7)}${r.srcCidr} -> ${r.dstCidr}:${r.dstPort} (${
          r.stateful ? 'stateful' : 'stateless'
        })`
      );
    }
    return { output: lines };
  }

  if (cmd === 'show' && arg1?.toLowerCase() === 'nat') {
    if (device.natRules.length === 0) return { output: ['No NAT rules configured.'] };
    return {
      output: device.natRules.map(
        (n) =>
          `${n.type}: ${n.publicIp}${n.publicPort ? `:${n.publicPort}` : ''} <-> ${n.privateIp}${
            n.privatePort ? `:${n.privatePort}` : ''
          } (iface: ${n.outInterfaceId})`
      ),
    };
  }

  if (cmd === 'netstat' || (cmd === 'show' && arg1?.toLowerCase() === 'conn')) {
    if (device.connectionTable.length === 0) return { output: ['No active connections.'] };
    const lines = [
      `Active/Half-Open Connections (${device.connectionTable.length}/${
        device.maxConnections ?? 50
      }):`,
      ...device.connectionTable
        .slice(0, 15)
        .map(
          (c) =>
            `${c.protocol.toUpperCase()}  ${c.srcIp}:${c.srcPort} -> ${c.dstIp}:${c.dstPort}  [${c.state}]`
        ),
    ];
    if (device.connectionTable.length > 15) {
      lines.push(`... and ${device.connectionTable.length - 15} more entries`);
    }
    return { output: lines };
  }

  if (cmd === 'arp-spoof') {
    if (device.type !== 'attacker') {
      return { output: ['Error: arp-spoof is only available on Attacker nodes.'] };
    }
    if (!arg1 || !arg2) {
      return { output: ['Usage: arp-spoof <victimIp> <gatewayIp>'] };
    }
    const res = runArpSpoofAttack(devices, device.id, arg1, arg2);
    return { output: [res.message], mutatedTopology: res.success };
  }

  if (cmd === 'syn-flood') {
    if (device.type !== 'attacker') {
      return { output: ['Error: syn-flood is only available on Attacker nodes.'] };
    }
    if (!arg1) {
      return { output: ['Usage: syn-flood <targetIp>'] };
    }
    const res = runSynFloodAttack(devices, arg1);
    return { output: [res.message], mutatedTopology: res.success };
  }

  return {
    output: [`Unknown command '${cmd}'. Type 'help' to see supported commands.`],
  };
}
