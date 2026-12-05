import {
  Device,
  Link,
  NetworkInterface,
  PacketLayers,
  PacketTraceStep,
  RouteEntry,
  SimulationRun,
} from './models/types';
import { isIpInSubnet, maskToPrefix } from './protocols/ipUtils';
import {
  applyDnat,
  applySnat,
  checkPortSecurity,
  evaluateAcl,
} from './security/securityEngine';

const SERVICE_PORT_MAP: Record<number, string> = {
  22: 'ssh',
  53: 'dns',
  80: 'http',
  443: 'https',
  3389: 'rdp',
  5432: 'postgresql',
};

export interface SimulateOptions {
  protocol: 'ICMP' | 'TCP' | 'UDP';
  sourceDeviceId: string;
  targetIp: string;
  targetPort?: number;
  srcPort?: number;
  payloadSummary?: string;
}

function cloneLayers(layers: PacketLayers): PacketLayers {
  return JSON.parse(JSON.stringify(layers));
}

function findConnectedNeighbor(
  devices: Device[],
  links: Link[],
  deviceId: string,
  interfaceId: string
): { link: Link; neighbor: Device; neighborIface: NetworkInterface } | null {
  for (const link of links) {
    if (!link.isUp) continue;
    if (link.sourceDeviceId === deviceId && link.sourceInterfaceId === interfaceId) {
      const neighbor = devices.find((d) => d.id === link.targetDeviceId);
      const neighborIface = neighbor?.interfaces.find((i) => i.id === link.targetInterfaceId);
      if (neighbor && neighborIface) return { link, neighbor, neighborIface };
    }
    if (link.targetDeviceId === deviceId && link.targetInterfaceId === interfaceId) {
      const neighbor = devices.find((d) => d.id === link.sourceDeviceId);
      const neighborIface = neighbor?.interfaces.find((i) => i.id === link.sourceInterfaceId);
      if (neighbor && neighborIface) return { link, neighbor, neighborIface };
    }
  }
  return null;
}

function findBestRoute(device: Device, dstIp: string): {
  nextHopIp: string;
  outInterface: NetworkInterface;
  routeNote: string;
} | null {
  // 1. Directly connected subnets
  for (const iface of device.interfaces) {
    if (!iface.isUp || !iface.ip || !iface.subnetMask) continue;
    if (isIpInSubnet(dstIp, iface.ip, iface.subnetMask)) {
      return {
        nextHopIp: dstIp,
        outInterface: iface,
        routeNote: `Directly connected via ${iface.name}`,
      };
    }
  }

  // 2. Longest Prefix Match in routingTable
  const candidates: { route: RouteEntry; prefix: number }[] = [];
  for (const r of device.routingTable) {
    if (isIpInSubnet(dstIp, r.network, r.mask)) {
      candidates.push({ route: r, prefix: maskToPrefix(r.mask) });
    }
  }
  candidates.sort((a, b) => b.prefix - a.prefix);

  for (const { route } of candidates) {
    const outIface = device.interfaces.find((i) => i.id === route.interfaceId && i.isUp);
    if (outIface) {
      return {
        nextHopIp: route.nextHop === '0.0.0.0' || !route.nextHop ? dstIp : route.nextHop,
        outInterface: outIface,
        routeNote: `Matched route ${route.network}/${maskToPrefix(route.mask)} via ${route.nextHop || 'direct'}`,
      };
    }
  }

  // 3. Default gateway on end-devices
  if (device.defaultGateway) {
    for (const iface of device.interfaces) {
      if (!iface.isUp || !iface.ip || !iface.subnetMask) continue;
      if (isIpInSubnet(device.defaultGateway, iface.ip, iface.subnetMask)) {
        return {
          nextHopIp: device.defaultGateway,
          outInterface: iface,
          routeNote: `Default Gateway ${device.defaultGateway}`,
        };
      }
    }
  }

  return null;
}

/**
 * BFS over L2 switch fabric to locate which switch port leads toward a target IP or MAC
 */
function findL2EgressPort(
  devices: Device[],
  links: Link[],
  switchDevice: Device,
  incomingIface: NetworkInterface,
  dstMac: string,
  dstIp: string
): NetworkInterface | null {
  const vlan = incomingIface.vlan;

  // Check MAC table first
  const macHit = switchDevice.macTable.find(
    (m) => m.mac.toUpperCase() === dstMac.toUpperCase() && m.vlan === vlan
  );
  if (macHit) {
    const port = switchDevice.interfaces.find((i) => i.id === macHit.interfaceId && i.isUp);
    if (port) return port;
  }

  // Flood simulation: BFS through switches on same VLAN to see which local port reaches dstMac or dstIp
  const visited = new Set<string>([switchDevice.id]);
  for (const port of switchDevice.interfaces) {
    if (port.id === incomingIface.id || !port.isUp) continue;
    if (port.mode === 'access' && port.vlan !== vlan) continue;
    if (port.mode === 'trunk' && !port.allowedVlans.includes(vlan)) continue;

    const queue: { dev: Device; viaPort: NetworkInterface }[] = [];
    const conn = findConnectedNeighbor(devices, links, switchDevice.id, port.id);
    if (!conn || !conn.neighborIface.isUp) continue;
    queue.push({ dev: conn.neighbor, viaPort: port });

    while (queue.length > 0) {
      const item = queue.shift()!;
      if (visited.has(item.dev.id)) continue;
      visited.add(item.dev.id);

      const hasMac = item.dev.interfaces.some(
        (i) => i.mac.toUpperCase() === dstMac.toUpperCase() && i.isUp
      );
      const hasIp = item.dev.interfaces.some((i) => i.ip === dstIp && i.isUp);
      if (hasMac || hasIp) {
        return port;
      }

      if (item.dev.type === 'switch') {
        for (const swPort of item.dev.interfaces) {
          if (!swPort.isUp) continue;
          const nextConn = findConnectedNeighbor(devices, links, item.dev.id, swPort.id);
          if (nextConn && nextConn.neighborIface.isUp && !visited.has(nextConn.neighbor.id)) {
            queue.push({ dev: nextConn.neighbor, viaPort: port });
          }
        }
      }
    }
  }

  return null;
}

/**
 * Resolve ARP across an L2 segment (reaches through switches on the same VLAN)
 */
function resolveArpOnSegment(
  devices: Device[],
  links: Link[],
  startDevice: Device,
  outIface: NetworkInterface,
  targetIp: string
): { mac: string; isSpoofed: boolean } | null {
  // Check existing ARP cache first (could be poisoned!)
  const cached = startDevice.arpTable[targetIp];
  if (cached) {
    return { mac: cached.mac, isSpoofed: Boolean(cached.isSpoofed) };
  }

  // Broadcast ARP Request across L2 segment
  const visited = new Set<string>([startDevice.id]);
  const queue: { device: Device; vlan: number }[] = [];

  const firstHop = findConnectedNeighbor(devices, links, startDevice.id, outIface.id);
  if (!firstHop || !firstHop.neighborIface.isUp) return null;
  queue.push({ device: firstHop.neighbor, vlan: firstHop.neighborIface.vlan });

  while (queue.length > 0) {
    const { device, vlan } = queue.shift()!;
    if (visited.has(device.id)) continue;
    visited.add(device.id);

    const matchingIface = device.interfaces.find((i) => i.ip === targetIp && i.isUp);
    if (matchingIface) {
      startDevice.arpTable[targetIp] = {
        mac: matchingIface.mac,
        interfaceId: outIface.id,
        isSpoofed: false,
      };
      return { mac: matchingIface.mac, isSpoofed: false };
    }

    if (device.type === 'switch') {
      for (const swPort of device.interfaces) {
        if (!swPort.isUp) continue;
        if (swPort.mode === 'access' && swPort.vlan !== vlan) continue;
        if (swPort.mode === 'trunk' && !swPort.allowedVlans.includes(vlan)) continue;
        const conn = findConnectedNeighbor(devices, links, device.id, swPort.id);
        if (conn && conn.neighborIface.isUp && !visited.has(conn.neighbor.id)) {
          queue.push({ device: conn.neighbor, vlan });
        }
      }
    }
  }

  return null;
}

export function simulatePacket(
  devices: Device[],
  links: Link[],
  options: SimulateOptions
): SimulationRun {
  const srcDevice = devices.find((d) => d.id === options.sourceDeviceId);
  const runId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const targetPort = options.targetPort ?? (options.protocol === 'ICMP' ? 0 : 80);
  const srcPort = options.srcPort ?? 51000 + Math.floor(Math.random() * 1000);

  if (!srcDevice) {
    return {
      id: runId,
      title: `${options.protocol} -> ${options.targetIp}`,
      protocol: options.protocol,
      sourceDeviceId: options.sourceDeviceId,
      targetIp: options.targetIp,
      targetPort,
      steps: [],
      finalStatus: 'unreachable',
      summary: 'Source device not found.',
    };
  }

  const steps: PacketTraceStep[] = [];
  let stepCounter = 1;

  // Determine source route
  const initialRoute = findBestRoute(srcDevice, options.targetIp);
  if (!initialRoute) {
    return {
      id: runId,
      title: `${srcDevice.name} -> ${options.targetIp}`,
      protocol: options.protocol,
      sourceDeviceId: srcDevice.id,
      targetIp: options.targetIp,
      targetPort,
      steps: [
        {
          stepNumber: 1,
          deviceId: srcDevice.id,
          deviceName: srcDevice.name,
          action: 'Routing Failed',
          detail: `No route or Default Gateway to reach ${options.targetIp}`,
          layerFocus: 'L3',
          status: 'drop',
          packetSnapshot: {
            l2: { srcMac: '00:00:00:00:00:00', dstMac: '00:00:00:00:00:00', etherType: '0x0800' },
            l3: { srcIp: '0.0.0.0', dstIp: options.targetIp, ttl: 64, protocol: options.protocol },
          },
        },
      ],
      finalStatus: 'unreachable',
      summary: `Unreachable: ${srcDevice.name} has no route to ${options.targetIp}`,
      dropReason: 'No route to host',
    };
  }

  const arpRes = resolveArpOnSegment(
    devices,
    links,
    srcDevice,
    initialRoute.outInterface,
    initialRoute.nextHopIp
  );

  if (!arpRes) {
    return {
      id: runId,
      title: `${srcDevice.name} -> ${options.targetIp}`,
      protocol: options.protocol,
      sourceDeviceId: srcDevice.id,
      targetIp: options.targetIp,
      targetPort,
      steps: [
        {
          stepNumber: 1,
          deviceId: srcDevice.id,
          deviceName: srcDevice.name,
          action: 'ARP Resolution Failed',
          detail: `ARP Request for ${initialRoute.nextHopIp} received no reply`,
          layerFocus: 'L2',
          status: 'drop',
          packetSnapshot: {
            l2: {
              srcMac: initialRoute.outInterface.mac,
              dstMac: 'FF:FF:FF:FF:FF:FF',
              etherType: '0x0806',
            },
            l3: {
              srcIp: initialRoute.outInterface.ip,
              dstIp: initialRoute.nextHopIp,
              ttl: 1,
              protocol: 'ARP',
            },
          },
        },
      ],
      finalStatus: 'unreachable',
      summary: `ARP failed for ${initialRoute.nextHopIp}`,
      dropReason: 'ARP timeout',
    };
  }

  const isEncrypted = targetPort === 443 || targetPort === 22;
  const serviceName = SERVICE_PORT_MAP[targetPort] ?? options.protocol;

  const packet: PacketLayers = {
    l2: {
      srcMac: initialRoute.outInterface.mac,
      dstMac: arpRes.mac,
      etherType: '0x0800',
    },
    l3: {
      srcIp: initialRoute.outInterface.ip,
      dstIp: options.targetIp,
      ttl: 64,
      protocol: options.protocol,
    },
    l4:
      options.protocol === 'ICMP'
        ? undefined
        : {
            srcPort,
            dstPort: targetPort,
            flags: options.protocol === 'TCP' ? ['SYN'] : undefined,
            seq: options.protocol === 'TCP' ? 1001 : undefined,
            ack: 0,
          },
    l7: {
      protocol: options.protocol === 'ICMP' ? 'ICMP Echo' : serviceName.toUpperCase(),
      summary:
        options.payloadSummary ??
        (options.protocol === 'ICMP'
          ? 'ICMP Echo Request (Ping)'
          : `${serviceName.toUpperCase()} Request to port ${targetPort}`),
      payload: isEncrypted
        ? '0x9f 0x4a 0xe2 [ENCRYPTED TLS/SSH PAYLOAD]'
        : `GET / HTTP/1.1 | Host: ${options.targetIp} | Auth: plain-text`,
      encrypted: isEncrypted,
    },
  };

  steps.push({
    stepNumber: stepCounter++,
    deviceId: srcDevice.id,
    deviceName: srcDevice.name,
    action: arpRes.isSpoofed ? 'Encapsulated (ARP Poisoned!)' : 'Encapsulated Packet',
    detail: `${initialRoute.routeNote} | Next-hop MAC: ${arpRes.mac}${
      arpRes.isSpoofed ? ' [SPOOFED ARP CACHE]' : ''
    }`,
    layerFocus: arpRes.isSpoofed ? 'SEC' : 'L3',
    status: arpRes.isSpoofed ? 'spoof' : 'ok',
    packetSnapshot: cloneLayers(packet),
  });

  let currentDevice: Device = srcDevice;
  let currentOutIface: NetworkInterface = initialRoute.outInterface;
  let wasSpoofed = arpRes.isSpoofed;

  for (let hop = 0; hop < 20; hop++) {
    const conn = findConnectedNeighbor(devices, links, currentDevice.id, currentOutIface.id);
    if (!conn || !conn.neighborIface.isUp) {
      steps.push({
        stepNumber: stepCounter++,
        deviceId: currentDevice.id,
        deviceName: currentDevice.name,
        action: 'Link Down',
        detail: `No active link on ${currentOutIface.name}`,
        layerFocus: 'L1',
        status: 'drop',
        packetSnapshot: cloneLayers(packet),
      });
      return {
        id: runId,
        title: `${srcDevice.name} -> ${options.targetIp}`,
        protocol: options.protocol,
        sourceDeviceId: srcDevice.id,
        targetIp: options.targetIp,
        targetPort,
        steps,
        finalStatus: 'dropped',
        summary: `Dropped: Link down on ${currentDevice.name}:${currentOutIface.name}`,
        dropReason: 'Link down',
      };
    }

    const { link, neighbor, neighborIface } = conn;

    // 1. Switch L2 Handling
    if (neighbor.type === 'switch') {
      const psCheck = checkPortSecurity(neighborIface, packet.l2.srcMac);
      if (!psCheck.allowed) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'Port Security Drop',
          detail: psCheck.reason ?? 'Port Security violation',
          layerFocus: 'SEC',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: psCheck.reason ?? 'Port Security violation',
          dropReason: psCheck.reason,
        };
      }

      // Learn MAC
      const alreadyLearned = neighbor.macTable.some(
        (m) =>
          m.mac.toUpperCase() === packet.l2.srcMac.toUpperCase() &&
          m.interfaceId === neighborIface.id &&
          m.vlan === neighborIface.vlan
      );
      if (!alreadyLearned) {
        neighbor.macTable.push({
          mac: packet.l2.srcMac,
          interfaceId: neighborIface.id,
          vlan: neighborIface.vlan,
        });
      }

      const egressPort = findL2EgressPort(
        devices,
        links,
        neighbor,
        neighborIface,
        packet.l2.dstMac,
        packet.l3.dstIp
      );

      if (!egressPort) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'L2 Drop / VLAN Mismatch',
          detail: `No egress port found on VLAN ${neighborIface.vlan} for MAC ${packet.l2.dstMac}`,
          layerFocus: 'L2',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: `L2 Drop on ${neighbor.name} (VLAN ${neighborIface.vlan})`,
          dropReason: 'L2 MAC/VLAN unreachable',
        };
      }

      steps.push({
        stepNumber: stepCounter++,
        deviceId: neighbor.id,
        deviceName: neighbor.name,
        action: 'L2 Switch Forward',
        detail: `Learned ${packet.l2.srcMac} on ${neighborIface.name} (VLAN ${neighborIface.vlan}) -> Forward to ${egressPort.name}`,
        layerFocus: 'L2',
        linkId: link.id,
        fromDeviceId: currentDevice.id,
        toDeviceId: neighbor.id,
        status: 'ok',
        packetSnapshot: cloneLayers(packet),
      });

      currentDevice = neighbor;
      currentOutIface = egressPort;
      continue;
    }

    // 2. Attacker MITM Intercept
    if (neighbor.type === 'attacker' && !neighbor.interfaces.some((i) => i.ip === packet.l3.dstIp)) {
      wasSpoofed = true;
      steps.push({
        stepNumber: stepCounter++,
        deviceId: neighbor.id,
        deviceName: neighbor.name,
        action: 'MITM Intercept!',
        detail: `Attacker sniffed ${packet.l7?.protocol ?? packet.l3.protocol} traffic (${
          packet.l7?.encrypted ? 'Encrypted - unreadable' : 'PLAINTEXT EXPOSED!'
        })`,
        layerFocus: 'SEC',
        linkId: link.id,
        fromDeviceId: currentDevice.id,
        toDeviceId: neighbor.id,
        status: 'spoof',
        packetSnapshot: cloneLayers(packet),
      });
      return {
        id: runId,
        title: `${srcDevice.name} -> ${options.targetIp}`,
        protocol: options.protocol,
        sourceDeviceId: srcDevice.id,
        targetIp: options.targetIp,
        targetPort,
        steps,
        finalStatus: 'spoofed',
        summary: `Traffic intercepted by ${neighbor.name} via ARP Spoofing!`,
        dropReason: 'MITM Interception',
      };
    }

    // 3. Router / Firewall L3 & Security Handling
    if (neighbor.type === 'router' || neighbor.type === 'firewall') {
      const protoLower = packet.l3.protocol.toLowerCase() as 'icmp' | 'tcp' | 'udp';
      const dPort = packet.l4?.dstPort ?? 0;
      const sPort = packet.l4?.srcPort ?? 0;

      // Inbound ACL
      const inAcl = evaluateAcl(
        neighbor,
        'inbound',
        neighborIface.id,
        protoLower,
        packet.l3.srcIp,
        packet.l3.dstIp,
        dPort,
        sPort
      );

      if (!inAcl.allowed) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'Firewall/ACL Drop (Inbound)',
          detail: inAcl.reason,
          layerFocus: 'SEC',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: inAcl.reason,
          dropReason: inAcl.reason,
        };
      }

      // DNAT
      const dnat = applyDnat(neighbor, packet.l3.dstIp, dPort, protoLower);
      if (dnat.natApplied) {
        packet.l3.dstIp = dnat.dstIp;
        if (packet.l4) packet.l4.dstPort = dnat.dstPort;
      }

      // Check if addressed to the router/firewall itself
      if (neighbor.interfaces.some((i) => i.ip === packet.l3.dstIp && i.isUp)) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'Delivered to Device',
          detail: `${inAcl.reason} | Reached ${neighbor.name} (${packet.l3.dstIp})`,
          layerFocus: 'L3',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'deliver',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'success',
          summary: `Success: Reached ${neighbor.name} (${packet.l3.dstIp})`,
        };
      }

      // TTL decrement
      packet.l3.ttl -= 1;
      if (packet.l3.ttl <= 0) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'TTL Expired',
          detail: 'TTL reached 0, packet dropped',
          layerFocus: 'L3',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: 'Dropped: TTL expired',
          dropReason: 'TTL expired',
        };
      }

      const nextRoute = findBestRoute(neighbor, packet.l3.dstIp);
      if (!nextRoute) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'No Route to Host',
          detail: `${neighbor.name} has no route to ${packet.l3.dstIp}`,
          layerFocus: 'L3',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'unreachable',
          summary: `No route on ${neighbor.name} to ${packet.l3.dstIp}`,
          dropReason: 'No route to host',
        };
      }

      // Outbound ACL
      const outAcl = evaluateAcl(
        neighbor,
        'outbound',
        nextRoute.outInterface.id,
        protoLower,
        packet.l3.srcIp,
        packet.l3.dstIp,
        packet.l4?.dstPort ?? 0,
        sPort
      );

      if (!outAcl.allowed) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'Firewall/ACL Drop (Outbound)',
          detail: outAcl.reason,
          layerFocus: 'SEC',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: outAcl.reason,
          dropReason: outAcl.reason,
        };
      }

      // SNAT / MASQUERADE
      const snat = applySnat(neighbor, nextRoute.outInterface, packet.l3.srcIp);
      if (snat.natApplied) {
        packet.l3.srcIp = snat.srcIp;
      }

      const nextArp = resolveArpOnSegment(
        devices,
        links,
        neighbor,
        nextRoute.outInterface,
        nextRoute.nextHopIp
      );

      if (!nextArp) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'ARP Failed at Router',
          detail: `Could not resolve MAC for ${nextRoute.nextHopIp}`,
          layerFocus: 'L2',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'unreachable',
          summary: `ARP failed for ${nextRoute.nextHopIp}`,
          dropReason: 'ARP timeout',
        };
      }

      packet.l2.srcMac = nextRoute.outInterface.mac;
      packet.l2.dstMac = nextArp.mac;
      if (nextArp.isSpoofed) wasSpoofed = true;

      steps.push({
        stepNumber: stepCounter++,
        deviceId: neighbor.id,
        deviceName: neighbor.name,
        action: dnat.natApplied || snat.natApplied ? 'L3 Route + NAT' : 'L3 Route & Forward',
        detail: `${inAcl.reason} | ${nextRoute.routeNote}${
          dnat.natApplied ? ` | DNAT -> ${packet.l3.dstIp}:${packet.l4?.dstPort ?? ''}` : ''
        }${snat.natApplied ? ` | SNAT -> ${packet.l3.srcIp}` : ''}`,
        layerFocus: inAcl.matchedRule || inAcl.isStatefulHit ? 'SEC' : 'L3',
        linkId: link.id,
        fromDeviceId: currentDevice.id,
        toDeviceId: neighbor.id,
        status: nextArp.isSpoofed ? 'spoof' : 'ok',
        packetSnapshot: cloneLayers(packet),
      });

      currentDevice = neighbor;
      currentOutIface = nextRoute.outInterface;
      continue;
    }

    // 4. End-Device Delivery (PC / Server / Attacker)
    const dstMatch = neighbor.interfaces.some((i) => i.ip === packet.l3.dstIp && i.isUp);
    if (!dstMatch) {
      steps.push({
        stepNumber: stepCounter++,
        deviceId: neighbor.id,
        deviceName: neighbor.name,
        action: 'IP Mismatch Drop',
        detail: `Packet destined for ${packet.l3.dstIp}, but ${neighbor.name} has ${
          neighborIface.ip || 'no IP'
        }`,
        layerFocus: 'L3',
        linkId: link.id,
        fromDeviceId: currentDevice.id,
        toDeviceId: neighbor.id,
        status: 'drop',
        packetSnapshot: cloneLayers(packet),
      });
      return {
        id: runId,
        title: `${srcDevice.name} -> ${options.targetIp}`,
        protocol: options.protocol,
        sourceDeviceId: srcDevice.id,
        targetIp: options.targetIp,
        targetPort,
        steps,
        finalStatus: 'dropped',
        summary: `IP mismatch at ${neighbor.name}`,
        dropReason: 'IP mismatch',
      };
    }

    // Check SYN Flood exhaustion
    const maxConn = neighbor.maxConnections ?? 50;
    if (
      options.protocol === 'TCP' &&
      !neighbor.synFloodProtection &&
      neighbor.connectionTable.length >= maxConn
    ) {
      steps.push({
        stepNumber: stepCounter++,
        deviceId: neighbor.id,
        deviceName: neighbor.name,
        action: 'Service Exhausted (SYN Flood)',
        detail: `${neighbor.name} connection table full (${neighbor.connectionTable.length}/${maxConn}) — SYN dropped!`,
        layerFocus: 'SEC',
        linkId: link.id,
        fromDeviceId: currentDevice.id,
        toDeviceId: neighbor.id,
        status: 'drop',
        packetSnapshot: cloneLayers(packet),
      });
      return {
        id: runId,
        title: `${srcDevice.name} -> ${options.targetIp}`,
        protocol: options.protocol,
        sourceDeviceId: srcDevice.id,
        targetIp: options.targetIp,
        targetPort,
        steps,
        finalStatus: 'dropped',
        summary: `Target ${neighbor.name} overwhelmed by SYN Flood`,
        dropReason: 'SYN Flood exhaustion',
      };
    }

    // Check Service Port for TCP/UDP
    if (options.protocol === 'TCP' || options.protocol === 'UDP') {
      const expectedService = SERVICE_PORT_MAP[targetPort];
      const hasService =
        (expectedService && neighbor.services.includes(expectedService)) ||
        neighbor.services.includes(String(targetPort));

      if (!hasService) {
        steps.push({
          stepNumber: stepCounter++,
          deviceId: neighbor.id,
          deviceName: neighbor.name,
          action: 'Port Closed (TCP RST)',
          detail: `Port ${targetPort} (${expectedService ?? 'unknown'}) is not listening on ${neighbor.name}`,
          layerFocus: 'L4',
          linkId: link.id,
          fromDeviceId: currentDevice.id,
          toDeviceId: neighbor.id,
          status: 'drop',
          packetSnapshot: cloneLayers(packet),
        });
        return {
          id: runId,
          title: `${srcDevice.name} -> ${options.targetIp}:${targetPort}`,
          protocol: options.protocol,
          sourceDeviceId: srcDevice.id,
          targetIp: options.targetIp,
          targetPort,
          steps,
          finalStatus: 'dropped',
          summary: `Port ${targetPort} closed on ${neighbor.name}`,
          dropReason: `Port ${targetPort} closed`,
        };
      }
    }

    steps.push({
      stepNumber: stepCounter++,
      deviceId: neighbor.id,
      deviceName: neighbor.name,
      action:
        options.protocol === 'ICMP'
          ? 'ICMP Echo Reply Sent'
          : `Delivered to ${serviceName.toUpperCase()} (:${targetPort})`,
      detail: `${neighbor.name} accepted ${options.protocol} packet from ${packet.l3.srcIp}`,
      layerFocus: options.protocol === 'ICMP' ? 'L3' : 'L7',
      linkId: link.id,
      fromDeviceId: currentDevice.id,
      toDeviceId: neighbor.id,
      status: 'deliver',
      packetSnapshot: cloneLayers(packet),
    });

    return {
      id: runId,
      title: `${srcDevice.name} -> ${options.targetIp}${targetPort ? `:${targetPort}` : ''}`,
      protocol: options.protocol,
      sourceDeviceId: srcDevice.id,
      targetIp: options.targetIp,
      targetPort,
      steps,
      finalStatus: wasSpoofed ? 'spoofed' : 'success',
      summary: `Success: ${srcDevice.name} reached ${neighbor.name} (${packet.l3.dstIp}${
        targetPort ? `:${targetPort}` : ''
      }) in ${steps.length} steps`,
    };
  }

  return {
    id: runId,
    title: `${srcDevice.name} -> ${options.targetIp}`,
    protocol: options.protocol,
    sourceDeviceId: srcDevice.id,
    targetIp: options.targetIp,
    targetPort,
    steps,
    finalStatus: 'dropped',
    summary: 'Dropped: Max hop limit exceeded (Routing loop)',
    dropReason: 'Max hop limit exceeded',
  };
}

export interface PortScanResult {
  port: number;
  service: string;
  state: 'open' | 'closed' | 'filtered';
}

export function runPortScan(
  devices: Device[],
  links: Link[],
  sourceDeviceId: string,
  targetIp: string,
  ports = [22, 53, 80, 443, 3389, 5432]
): PortScanResult[] {
  return ports.map((port) => {
    const sim = simulatePacket(devices, links, {
      protocol: 'TCP',
      sourceDeviceId,
      targetIp,
      targetPort: port,
    });
    let state: 'open' | 'closed' | 'filtered' = 'filtered';
    if (sim.finalStatus === 'success') state = 'open';
    else if (sim.dropReason?.includes('closed')) state = 'closed';
    else state = 'filtered';

    return {
      port,
      service: SERVICE_PORT_MAP[port] ?? 'unknown',
      state,
    };
  });
}

export function runArpSpoofAttack(
  devices: Device[],
  attackerId: string,
  victimIp: string,
  gatewayIp: string
): { success: boolean; message: string } {
  const attacker = devices.find((d) => d.id === attackerId);
  const victim = devices.find((d) => d.interfaces.some((i) => i.ip === victimIp));
  if (!attacker || !victim) {
    return { success: false, message: 'Attacker or Victim IP not found in topology.' };
  }
  const attackerMac = attacker.interfaces[0]?.mac;
  const victimIface = victim.interfaces[0];
  if (!attackerMac || !victimIface) {
    return { success: false, message: 'Missing network interface.' };
  }

  victim.arpTable[gatewayIp] = {
    mac: attackerMac,
    interfaceId: victimIface.id,
    isSpoofed: true,
  };

  return {
    success: true,
    message: `ARP Poisoning sent: ${victim.name} now maps ${gatewayIp} -> ${attackerMac} (${attacker.name})`,
  };
}

export function runSynFloodAttack(
  devices: Device[],
  targetIp: string,
  count = 55
): { success: boolean; message: string } {
  const target = devices.find((d) => d.interfaces.some((i) => i.ip === targetIp));
  if (!target) {
    return { success: false, message: `Target ${targetIp} not found.` };
  }
  if (target.synFloodProtection) {
    return {
      success: true,
      message: `SYN Flood mitigated! ${target.name} has SYN Cookies / Rate Limiting enabled.`,
    };
  }
  for (let i = 0; i < count; i++) {
    target.connectionTable.push({
      id: `syn-${Date.now()}-${i}`,
      srcIp: `198.51.100.${(i % 200) + 1}`,
      srcPort: 40000 + i,
      dstIp: targetIp,
      dstPort: 443,
      protocol: 'tcp',
      state: 'SYN_RECV',
      createdAt: Date.now(),
    });
  }
  return {
    success: true,
    message: `SYN Flood launched! ${target.name} half-open table filled (${target.connectionTable.length}/${
      target.maxConnections ?? 50
    }).`,
  };
}
