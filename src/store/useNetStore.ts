import { create } from 'zustand';
import { executeCliCommand } from '../engine/cli';
import { gradeLab } from '../engine/grader';
import {
  AclRule,
  Device,
  DeviceType,
  GradingResult,
  LabDefinition,
  Link,
  NatRule,
  NetworkInterface,
  RouteEntry,
  SimulationRun,
} from '../engine/models/types';
import { generateMac } from '../engine/protocols/ipUtils';
import { simulatePacket, SimulateOptions } from '../engine/simulator';
import { BUILTIN_LABS } from '../labs/packs';

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export type InspectorTab = 'config' | 'cli' | 'security' | 'tables' | 'packet' | 'subnet';

interface NetStoreState {
  availableLabs: LabDefinition[];
  activeLab: LabDefinition | null; // null = Free Sandbox Mode
  devices: Device[];
  links: Link[];

  selectedDeviceId: string | null;
  selectedLinkId: string | null;
  inspectorTab: InspectorTab;

  // Touch-First Tap-to-Connect state
  isConnectMode: boolean;
  connectSourceDeviceId: string | null;

  // Simulation & Step-by-Step Playback
  simMode: 'realtime' | 'step';
  currentSim: SimulationRun | null;
  currentStepIndex: number;

  // CLI History per device
  cliHistory: Record<string, string[]>;

  // Grading & Hints
  gradingResults: GradingResult[] | null;
  revealedHintsCount: number;

  // Actions
  loadLab: (labId: string) => void;
  enterSandbox: () => void;
  resetActiveLab: () => void;
  importLab: (lab: LabDefinition) => void;

  selectDevice: (id: string | null) => void;
  selectLink: (id: string | null) => void;
  setInspectorTab: (tab: InspectorTab) => void;

  addDevice: (type: DeviceType, position?: { x: number; y: number }) => void;
  moveDevice: (id: string, position: { x: number; y: number }) => void;
  deleteDevice: (id: string) => void;

  toggleConnectMode: () => void;
  handleDeviceTapForConnect: (deviceId: string) => void;
  createLink: (srcId: string, srcIfaceId: string, dstId: string, dstIfaceId: string, type?: 'copper' | 'fiber') => void;
  toggleLinkUp: (linkId: string) => void;
  deleteLink: (linkId: string) => void;

  updateDeviceField: (deviceId: string, patch: Partial<Device>) => void;
  updateInterface: (deviceId: string, ifaceId: string, patch: Partial<NetworkInterface>) => void;
  addAclRule: (deviceId: string, rule: Omit<AclRule, 'id'>) => void;
  removeAclRule: (deviceId: string, ruleId: string) => void;
  toggleAclStateful: (deviceId: string, ruleId: string) => void;
  addNatRule: (deviceId: string, rule: Omit<NatRule, 'id'>) => void;
  removeNatRule: (deviceId: string, ruleId: string) => void;
  addRoute: (deviceId: string, route: Omit<RouteEntry, 'id'>) => void;
  removeRoute: (deviceId: string, routeId: string) => void;

  setSimMode: (mode: 'realtime' | 'step') => void;
  runSimulation: (options: SimulateOptions) => SimulationRun;
  setStepIndex: (idx: number) => void;
  nextStep: () => void;
  prevStep: () => void;

  runCli: (deviceId: string, command: string) => void;
  runGrading: () => void;
  revealNextHint: () => void;
}

const initialLab = BUILTIN_LABS[0];

function createDefaultDevice(type: DeviceType, index: number, position: { x: number; y: number }): Device {
  const id = `${type}-${Date.now().toString(36)}-${index}`;
  const labelMap: Record<DeviceType, string> = {
    pc: `PC-${index}`,
    server: `Server-${index}`,
    switch: `Switch-${index}`,
    router: `Router-${index}`,
    firewall: `Firewall-${index}`,
    attacker: `Attacker-${index}`,
  };

  const makeIface = (idx: number, name: string, mode: 'access' | 'routed'): NetworkInterface => ({
    id: `if-${idx}`,
    name,
    mac: generateMac(index * 10 + idx),
    ip: '',
    subnetMask: '255.255.255.0',
    vlan: 1,
    mode,
    allowedVlans: [1],
    isUp: true,
    portSecurity: type === 'switch' ? { enabled: false, maxMac: 1, allowedMacs: [], violationMode: 'shutdown' } : undefined,
  });

  let interfaces: NetworkInterface[] = [];
  if (type === 'switch') {
    interfaces = [
      makeIface(1, 'Fa0/1', 'access'),
      makeIface(2, 'Fa0/2', 'access'),
      makeIface(3, 'Fa0/3', 'access'),
      makeIface(4, 'Fa0/4', 'access'),
    ];
  } else if (type === 'router' || type === 'firewall') {
    interfaces = [
      makeIface(1, 'eth0', 'routed'),
      makeIface(2, 'eth1', 'routed'),
      makeIface(3, 'eth2', 'routed'),
    ];
  } else {
    interfaces = [makeIface(1, 'eth0', 'access')];
  }

  return {
    id,
    type,
    name: labelMap[type],
    position,
    interfaces,
    routingTable: [],
    arpTable: {},
    macTable: [],
    aclRules: [],
    natRules: [],
    connectionTable: [],
    services: type === 'server' ? ['http', 'https'] : [],
  };
}

export const useNetStore = create<NetStoreState>((set, get) => ({
  availableLabs: BUILTIN_LABS,
  activeLab: initialLab,
  devices: deepClone(initialLab.topology.devices),
  links: deepClone(initialLab.topology.links),

  selectedDeviceId: initialLab.topology.devices[0]?.id ?? null,
  selectedLinkId: null,
  inspectorTab: 'config',

  isConnectMode: false,
  connectSourceDeviceId: null,

  simMode: 'step',
  currentSim: null,
  currentStepIndex: 0,

  cliHistory: {},
  gradingResults: null,
  revealedHintsCount: 0,

  loadLab: (labId) => {
    const lab = get().availableLabs.find((l) => l.metadata.id === labId);
    if (!lab) return;
    set({
      activeLab: lab,
      devices: deepClone(lab.topology.devices),
      links: deepClone(lab.topology.links),
      selectedDeviceId: lab.topology.devices[0]?.id ?? null,
      selectedLinkId: null,
      isConnectMode: false,
      connectSourceDeviceId: null,
      currentSim: null,
      currentStepIndex: 0,
      cliHistory: {},
      gradingResults: null,
      revealedHintsCount: 0,
    });
  },

  enterSandbox: () => {
    const pc = createDefaultDevice('pc', 1, { x: 180, y: 220 });
    pc.interfaces[0].ip = '192.168.1.10';
    pc.defaultGateway = '192.168.1.1';
    const fw = createDefaultDevice('firewall', 1, { x: 420, y: 220 });
    fw.interfaces[0].ip = '192.168.1.1';
    fw.interfaces[1].ip = '10.0.0.1';
    const srv = createDefaultDevice('server', 1, { x: 660, y: 220 });
    srv.interfaces[0].ip = '10.0.0.50';
    srv.defaultGateway = '10.0.0.1';

    set({
      activeLab: null,
      devices: [pc, fw, srv],
      links: [
        { id: 'sb-1', sourceDeviceId: pc.id, sourceInterfaceId: pc.interfaces[0].id, targetDeviceId: fw.id, targetInterfaceId: fw.interfaces[0].id, type: 'copper', isUp: true },
        { id: 'sb-2', sourceDeviceId: fw.id, sourceInterfaceId: fw.interfaces[1].id, targetDeviceId: srv.id, targetInterfaceId: srv.interfaces[0].id, type: 'fiber', isUp: true },
      ],
      selectedDeviceId: pc.id,
      selectedLinkId: null,
      isConnectMode: false,
      connectSourceDeviceId: null,
      currentSim: null,
      currentStepIndex: 0,
      cliHistory: {},
      gradingResults: null,
      revealedHintsCount: 0,
    });
  },

  resetActiveLab: () => {
    const lab = get().activeLab;
    if (lab) {
      get().loadLab(lab.metadata.id);
    } else {
      get().enterSandbox();
    }
  },

  importLab: (lab) => {
    set((state) => {
      const exists = state.availableLabs.some((l) => l.metadata.id === lab.metadata.id);
      const updated = exists
        ? state.availableLabs.map((l) => (l.metadata.id === lab.metadata.id ? lab : l))
        : [...state.availableLabs, lab];
      return { availableLabs: updated };
    });
    get().loadLab(lab.metadata.id);
  },

  selectDevice: (id) => set({ selectedDeviceId: id, selectedLinkId: null }),
  selectLink: (id) => set({ selectedLinkId: id, selectedDeviceId: null }),
  setInspectorTab: (tab) => set({ inspectorTab: tab }),

  addDevice: (type, position) => {
    const devices = get().devices;
    const pos = position ?? {
      x: 160 + ((devices.length * 70) % 450),
      y: 140 + ((devices.length * 55) % 240),
    };
    const newDev = createDefaultDevice(type, devices.length + 1, pos);
    set({ devices: [...devices, newDev], selectedDeviceId: newDev.id });
  },

  moveDevice: (id, position) => {
    set((state) => ({
      devices: state.devices.map((d) => (d.id === id ? { ...d, position } : d)),
    }));
  },

  deleteDevice: (id) => {
    const lab = get().activeLab;
    if (lab?.constraints.lockedDeviceIds.includes(id)) return;
    set((state) => ({
      devices: state.devices.filter((d) => d.id !== id),
      links: state.links.filter((l) => l.sourceDeviceId !== id && l.targetDeviceId !== id),
      selectedDeviceId: state.selectedDeviceId === id ? null : state.selectedDeviceId,
    }));
  },

  toggleConnectMode: () =>
    set((state) => ({
      isConnectMode: !state.isConnectMode,
      connectSourceDeviceId: null,
    })),

  handleDeviceTapForConnect: (deviceId) => {
    const { connectSourceDeviceId, devices, links } = get();
    if (!connectSourceDeviceId) {
      set({ connectSourceDeviceId: deviceId });
      return;
    }
    if (connectSourceDeviceId === deviceId) {
      set({ connectSourceDeviceId: null });
      return;
    }

    const srcDev = devices.find((d) => d.id === connectSourceDeviceId);
    const dstDev = devices.find((d) => d.id === deviceId);
    if (!srcDev || !dstDev) return;

    const isPortBusy = (devId: string, ifaceId: string) =>
      links.some(
        (l) =>
          (l.sourceDeviceId === devId && l.sourceInterfaceId === ifaceId) ||
          (l.targetDeviceId === devId && l.targetInterfaceId === ifaceId)
      );

    const freeSrc = srcDev.interfaces.find((i) => !isPortBusy(srcDev.id, i.id));
    const freeDst = dstDev.interfaces.find((i) => !isPortBusy(dstDev.id, i.id));

    if (freeSrc && freeDst) {
      get().createLink(srcDev.id, freeSrc.id, dstDev.id, freeDst.id, 'copper');
    }
    set({ connectSourceDeviceId: null, isConnectMode: false });
  },

  createLink: (sourceDeviceId, sourceInterfaceId, targetDeviceId, targetInterfaceId, type = 'copper') => {
    const newLink: Link = {
      id: `link-${Date.now().toString(36)}`,
      sourceDeviceId,
      sourceInterfaceId,
      targetDeviceId,
      targetInterfaceId,
      type,
      isUp: true,
    };
    set((state) => ({ links: [...state.links, newLink] }));
  },

  toggleLinkUp: (linkId) => {
    set((state) => ({
      links: state.links.map((l) => (l.id === linkId ? { ...l, isUp: !l.isUp } : l)),
    }));
  },

  deleteLink: (linkId) => {
    const lab = get().activeLab;
    if (lab?.constraints.lockedLinkIds.includes(linkId)) return;
    set((state) => ({
      links: state.links.filter((l) => l.id !== linkId),
      selectedLinkId: state.selectedLinkId === linkId ? null : state.selectedLinkId,
    }));
  },

  updateDeviceField: (deviceId, patch) => {
    set((state) => ({
      devices: state.devices.map((d) => (d.id === deviceId ? { ...d, ...patch } : d)),
    }));
  },

  updateInterface: (deviceId, ifaceId, patch) => {
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              interfaces: d.interfaces.map((i) => (i.id === ifaceId ? { ...i, ...patch } : i)),
            }
          : d
      ),
    }));
  },

  addAclRule: (deviceId, rule) => {
    const newRule: AclRule = { ...rule, id: `acl-${Date.now().toString(36)}` };
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId ? { ...d, aclRules: [...d.aclRules, newRule] } : d
      ),
    }));
  },

  removeAclRule: (deviceId, ruleId) => {
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId
          ? { ...d, aclRules: d.aclRules.filter((r) => r.id !== ruleId) }
          : d
      ),
    }));
  },

  toggleAclStateful: (deviceId, ruleId) => {
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              aclRules: d.aclRules.map((r) =>
                r.id === ruleId ? { ...r, stateful: !r.stateful } : r
              ),
            }
          : d
      ),
    }));
  },

  addNatRule: (deviceId, rule) => {
    const newNat: NatRule = { ...rule, id: `nat-${Date.now().toString(36)}` };
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId ? { ...d, natRules: [...d.natRules, newNat] } : d
      ),
    }));
  },

  removeNatRule: (deviceId, ruleId) => {
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId
          ? { ...d, natRules: d.natRules.filter((n) => n.id !== ruleId) }
          : d
      ),
    }));
  },

  addRoute: (deviceId, route) => {
    const newRoute: RouteEntry = { ...route, id: `rt-${Date.now().toString(36)}` };
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId ? { ...d, routingTable: [...d.routingTable, newRoute] } : d
      ),
    }));
  },

  removeRoute: (deviceId, routeId) => {
    set((state) => ({
      devices: state.devices.map((d) =>
        d.id === deviceId
          ? { ...d, routingTable: d.routingTable.filter((r) => r.id !== routeId) }
          : d
      ),
    }));
  },

  setSimMode: (mode) => set({ simMode: mode }),

  runSimulation: (options) => {
    const devices = deepClone(get().devices);
    const links = get().links;
    const sim = simulatePacket(devices, links, options);
    const finalIdx =
      get().simMode === 'realtime' ? Math.max(0, sim.steps.length - 1) : 0;

    set({
      devices,
      currentSim: sim,
      currentStepIndex: finalIdx,
      inspectorTab: 'packet',
    });
    return sim;
  },

  setStepIndex: (idx) => {
    const sim = get().currentSim;
    if (!sim) return;
    const clamped = Math.max(0, Math.min(sim.steps.length - 1, idx));
    set({ currentStepIndex: clamped });
  },

  nextStep: () => {
    const { currentSim, currentStepIndex } = get();
    if (!currentSim) return;
    if (currentStepIndex < currentSim.steps.length - 1) {
      set({ currentStepIndex: currentStepIndex + 1 });
    }
  },

  prevStep: () => {
    const { currentSim, currentStepIndex } = get();
    if (!currentSim) return;
    if (currentStepIndex > 0) {
      set({ currentStepIndex: currentStepIndex - 1 });
    }
  },

  runCli: (deviceId, command) => {
    const devices = deepClone(get().devices);
    const links = get().links;
    const dev = devices.find((d) => d.id === deviceId);
    if (!dev) return;

    const result = executeCliCommand(command, dev, devices, links);

    set((state) => {
      const prevLines = state.cliHistory[deviceId] ?? [
        `NetSec OS Terminal — ${dev.name} (type 'help' for commands)`,
      ];
      const nextLines = result.clearScreen
        ? []
        : [...prevLines, `${dev.name}> ${command}`, ...result.output];

      return {
        devices: result.mutatedTopology ? devices : state.devices,
        cliHistory: { ...state.cliHistory, [deviceId]: nextLines },
        currentSim: result.simulationRun ?? state.currentSim,
        currentStepIndex: result.simulationRun
          ? state.simMode === 'realtime'
            ? Math.max(0, result.simulationRun.steps.length - 1)
            : 0
          : state.currentStepIndex,
      };
    });
  },

  runGrading: () => {
    const { activeLab, devices, links } = get();
    if (!activeLab) return;
    const res = gradeLab(devices, links, activeLab.grading.rules);
    set({ gradingResults: res.results });
  },

  revealNextHint: () => {
    set((state) => {
      const maxHints = state.activeLab?.briefing.hints.length ?? 0;
      return {
        revealedHintsCount: Math.min(maxHints, state.revealedHintsCount + 1),
      };
    });
  },
}));
