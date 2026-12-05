export type DeviceType =
  | 'pc'
  | 'server'
  | 'switch'
  | 'router'
  | 'firewall'
  | 'attacker';

export type InterfaceMode = 'access' | 'trunk' | 'routed';

export interface PortSecurityConfig {
  enabled: boolean;
  maxMac: number;
  allowedMacs: string[];
  violationMode: 'shutdown' | 'restrict';
}

export interface NetworkInterface {
  id: string;
  name: string;
  mac: string;
  ip: string;
  subnetMask: string;
  vlan: number;
  mode: InterfaceMode;
  allowedVlans: number[];
  isUp: boolean;
  portSecurity?: PortSecurityConfig;
}

export interface RouteEntry {
  id: string;
  network: string;
  mask: string;
  nextHop: string;
  interfaceId: string;
  type: 'connected' | 'static';
}

export interface ArpEntry {
  mac: string;
  interfaceId: string;
  isStatic?: boolean;
  isSpoofed?: boolean;
}

export interface MacTableEntry {
  mac: string;
  interfaceId: string;
  vlan: number;
}

export type AclProtocol = 'any' | 'icmp' | 'tcp' | 'udp';
export type AclAction = 'permit' | 'deny';
export type AclDirection = 'inbound' | 'outbound';

export interface AclRule {
  id: string;
  priority: number;
  direction: AclDirection;
  interfaceId: string; // '*' for all interfaces or specific interface id
  action: AclAction;
  protocol: AclProtocol;
  srcCidr: string; // e.g. '0.0.0.0/0' or '192.168.1.0/24'
  dstCidr: string;
  dstPort: number | 'any';
  stateful: boolean;
}

export interface NatRule {
  id: string;
  type: 'DNAT' | 'SNAT' | 'MASQUERADE';
  outInterfaceId: string;
  publicIp: string;
  publicPort?: number;
  privateIp: string;
  privatePort?: number;
  protocol?: 'tcp' | 'udp' | 'any';
}

export interface ConnectionEntry {
  id: string;
  srcIp: string;
  srcPort: number;
  dstIp: string;
  dstPort: number;
  protocol: 'tcp' | 'udp' | 'icmp';
  state: 'SYN_SENT' | 'SYN_RECV' | 'ESTABLISHED';
  createdAt: number;
}

export interface Device {
  id: string;
  type: DeviceType;
  name: string;
  position: { x: number; y: number };
  defaultGateway?: string;
  dnsServer?: string;
  interfaces: NetworkInterface[];
  routingTable: RouteEntry[];
  arpTable: Record<string, ArpEntry>;
  macTable: MacTableEntry[];
  aclRules: AclRule[];
  natRules: NatRule[];
  connectionTable: ConnectionEntry[];
  services: string[]; // e.g. ['http', 'https', 'ssh', 'postgresql', 'dns']
  synFloodProtection?: boolean;
  maxConnections?: number;
  isCompromised?: boolean;
}

export interface Link {
  id: string;
  sourceDeviceId: string;
  sourceInterfaceId: string;
  targetDeviceId: string;
  targetInterfaceId: string;
  type: 'copper' | 'fiber';
  isUp: boolean;
}

export interface PacketLayers {
  l2: {
    srcMac: string;
    dstMac: string;
    etherType: string;
    vlanTag?: number;
  };
  l3: {
    srcIp: string;
    dstIp: string;
    ttl: number;
    protocol: 'ICMP' | 'TCP' | 'UDP' | 'ARP';
  };
  l4?: {
    srcPort: number;
    dstPort: number;
    flags?: string[];
    seq?: number;
    ack?: number;
  };
  l7?: {
    protocol: string;
    summary: string;
    payload: string;
    encrypted: boolean;
  };
}

export type LayerFocus = 'L1' | 'L2' | 'L3' | 'L4' | 'L7' | 'SEC';

export interface PacketTraceStep {
  stepNumber: number;
  deviceId: string;
  deviceName: string;
  action: string;
  detail: string;
  layerFocus: LayerFocus;
  linkId?: string;
  fromDeviceId?: string;
  toDeviceId?: string;
  status: 'ok' | 'drop' | 'spoof' | 'deliver';
  packetSnapshot: PacketLayers;
}

export interface SimulationRun {
  id: string;
  title: string;
  protocol: 'ICMP' | 'TCP' | 'UDP' | 'ARP';
  sourceDeviceId: string;
  targetIp: string;
  targetPort?: number;
  steps: PacketTraceStep[];
  finalStatus: 'success' | 'dropped' | 'unreachable' | 'spoofed';
  summary: string;
  dropReason?: string;
}

export type LabDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface GradingRule {
  id: string;
  description: string;
  type: 'connectivity' | 'config_assert' | 'arp_clean' | 'port_security';
  // For connectivity:
  from?: string;
  to?: string;
  protocol?: 'icmp' | 'tcp' | 'udp';
  port?: number;
  expected?: 'success' | 'blocked';
  // For config_assert:
  targetDevice?: string;
  assertType?: 'has_acl_deny' | 'has_stateful_acl' | 'has_port_security' | 'has_syn_protection' | 'has_vlan';
  expectedValue?: string | number | boolean;
}

export interface GradingResult {
  ruleId: string;
  description: string;
  passed: boolean;
  detail: string;
}

export interface LabDefinition {
  schemaVersion: string;
  metadata: {
    id: string;
    version: string;
    title: string;
    category: string;
    difficulty: LabDifficulty;
    estimatedMinutes: number;
    tags: string[];
  };
  briefing: {
    scenario: string;
    objectives: string[];
    hints: string[];
  };
  topology: {
    devices: Device[];
    links: Link[];
  };
  constraints: {
    lockedDeviceIds: string[];
    lockedLinkIds: string[];
    allowAddDevices: boolean;
    editableFields: string[];
  };
  grading: {
    rules: GradingRule[];
  };
}

export interface LabManifestEntry {
  id: string;
  title: string;
  category: string;
  difficulty: LabDifficulty;
  version: string;
  url: string;
  tags: string[];
}

export interface LabManifest {
  updatedAt: string;
  labs: LabManifestEntry[];
}
