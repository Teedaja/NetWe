import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Calculator,
  Cpu,
  Globe,
  Plus,
  Send,
  Shield,
  Table as TableIcon,
  Terminal as TerminalIcon,
  Trash2,
} from 'lucide-react';
import { AclAction, AclDirection, AclProtocol } from '../../engine/models/types';
import { InspectorTab, useNetStore } from '../../store/useNetStore';
import { PacketInspector } from './PacketInspector';
import { SubnetCalculator } from './SubnetCalculator';

export const DeviceInspector: React.FC = () => {
  const {
    devices,
    selectedDeviceId,
    inspectorTab,
    setInspectorTab,
    updateDeviceField,
    updateInterface,
    addAclRule,
    removeAclRule,
    toggleAclStateful,
    addRoute,
    removeRoute,
    runSimulation,
    runCli,
    cliHistory,
  } = useNetStore();

  const device = devices.find((d) => d.id === selectedDeviceId);

  const [quickTargetIp, setQuickTargetIp] = useState('');
  const [quickPort, setQuickPort] = useState('443');

  const [cliInput, setCliInput] = useState('');
  const cliEndRef = useRef<HTMLDivElement>(null);

  const [aclPrio, setAclPrio] = useState(10);
  const [aclDir, setAclDir] = useState<AclDirection>('inbound');
  const [aclIface, setAclIface] = useState('*');
  const [aclAction, setAclAction] = useState<AclAction>('deny');
  const [aclProto, setAclProto] = useState<AclProtocol>('any');
  const [aclSrc, setAclSrc] = useState('0.0.0.0/0');
  const [aclDst, setAclDst] = useState('10.0.0.0/24');
  const [aclPort, setAclPort] = useState('any');
  const [aclStateful, setAclStateful] = useState(true);

  const [rtNet, setRtNet] = useState('0.0.0.0');
  const [rtMask, setRtMask] = useState('0.0.0.0');
  const [rtHop, setRtHop] = useState('');
  const [rtIface, setRtIface] = useState('');

  useEffect(() => {
    cliEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [cliHistory, selectedDeviceId, inspectorTab]);

  useEffect(() => {
    const otherIp = devices
      .filter((d) => d.id !== selectedDeviceId)
      .flatMap((d) => d.interfaces)
      .find((i) => i.ip)?.ip;
    if (otherIp) setQuickTargetIp(otherIp);
    if (device?.interfaces[0]) setRtIface(device.interfaces[0].id);
  }, [selectedDeviceId]);

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'config', label: 'Config', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'cli', label: 'CLI', icon: <TerminalIcon className="w-3.5 h-3.5" /> },
    { id: 'security', label: 'Security', icon: <Shield className="w-3.5 h-3.5" /> },
    { id: 'tables', label: 'Tables', icon: <TableIcon className="w-3.5 h-3.5" /> },
    { id: 'packet', label: 'Packet', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'subnet', label: 'Subnet', icon: <Calculator className="w-3.5 h-3.5" /> },
  ];

  const handleCliSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!device || !cliInput.trim()) return;
    runCli(device.id, cliInput);
    setCliInput('');
  };

  const quickCommands =
    device?.type === 'attacker'
      ? ['help', 'ipconfig', 'nmap ', 'arp-spoof ', 'syn-flood ', 'clear']
      : ['help', 'ipconfig', 'ping ', 'nmap ', 'arp -a', 'arp -d', 'show acl', 'netstat', 'clear'];

  return (
    <div className="flex flex-col h-full bg-[#0c0c0e] border-l border-zinc-800/80">
      {/* Tab Bar */}
      <div className="flex items-center gap-0.5 p-2 border-b border-zinc-800 overflow-x-auto shrink-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setInspectorTab(t.id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 transition ${
              inspectorTab === t.id
                ? 'bg-zinc-100 text-zinc-950'
                : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {inspectorTab === 'packet' && <PacketInspector />}
        {inspectorTab === 'subnet' && <SubnetCalculator />}

        {inspectorTab !== 'packet' && inspectorTab !== 'subnet' && !device && (
          <div className="text-xs text-zinc-500 text-center py-10">
            เลือกอุปกรณ์บนกระดาน Topology เพื่อตั้งค่าหรือเปิด CLI
          </div>
        )}

        {/* CONFIG TAB */}
        {inspectorTab === 'config' && device && (
          <div className="space-y-4 text-xs">
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-100 text-sm">{device.name}</span>
                <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                  {device.type}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <label className="block">
                  <span className="text-zinc-400 text-[11px]">Device Name</span>
                  <input
                    type="text"
                    value={device.name}
                    onChange={(e) => updateDeviceField(device.id, { name: e.target.value })}
                    className="mt-1 w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100 focus:outline-none focus:border-zinc-600"
                  />
                </label>

                {(device.type === 'pc' || device.type === 'server' || device.type === 'attacker') && (
                  <label className="block">
                    <span className="text-zinc-400 text-[11px]">Default Gateway</span>
                    <input
                      type="text"
                      value={device.defaultGateway ?? ''}
                      onChange={(e) =>
                        updateDeviceField(device.id, { defaultGateway: e.target.value })
                      }
                      placeholder="e.g. 192.168.10.1"
                      className="mt-1 w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 font-mono text-zinc-100 focus:outline-none focus:border-zinc-600"
                    />
                  </label>
                )}
              </div>

              {device.type === 'server' && (
                <div className="pt-2 border-t border-zinc-800 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-zinc-200">SYN Flood Protection</div>
                    <div className="text-[10px] text-zinc-400">
                      SYN Cookies & Rate Limiting
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      updateDeviceField(device.id, {
                        synFloodProtection: !device.synFloodProtection,
                      })
                    }
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
                      device.synFloodProtection
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {device.synFloodProtection ? 'ENABLED' : 'OFF'}
                  </button>
                </div>
              )}
            </div>

            {device.type !== 'switch' && (
              <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                <div className="font-medium text-zinc-200 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-zinc-400" />
                  ทดสอบส่ง Packet
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={quickTargetIp}
                    onChange={(e) => setQuickTargetIp(e.target.value)}
                    placeholder="Target IP"
                    className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={quickPort}
                    onChange={(e) => setQuickPort(e.target.value)}
                    placeholder="Port"
                    className="w-16 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 font-mono text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() =>
                      runSimulation({
                        protocol: 'ICMP',
                        sourceDeviceId: device.id,
                        targetIp: quickTargetIp,
                      })
                    }
                    className="py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> Ping
                  </button>
                  <button
                    onClick={() =>
                      runSimulation({
                        protocol: 'TCP',
                        sourceDeviceId: device.id,
                        targetIp: quickTargetIp,
                        targetPort: Number(quickPort) || 443,
                      })
                    }
                    className="py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> TCP:{quickPort}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="font-medium text-zinc-300">Network Interfaces</div>
              {device.interfaces.map((iface) => (
                <div
                  key={iface.id}
                  className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-zinc-100">{iface.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-zinc-500">{iface.mac}</span>
                      <button
                        onClick={() =>
                          updateInterface(device.id, iface.id, { isUp: !iface.isUp })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          iface.isUp
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {iface.isUp ? 'UP' : 'DOWN'}
                      </button>
                    </div>
                  </div>

                  {device.type !== 'switch' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={iface.ip}
                        onChange={(e) =>
                          updateInterface(device.id, iface.id, { ip: e.target.value })
                        }
                        placeholder="IP Address"
                        className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                      <input
                        type="text"
                        value={iface.subnetMask}
                        onChange={(e) =>
                          updateInterface(device.id, iface.id, { subnetMask: e.target.value })
                        }
                        placeholder="Subnet Mask"
                        className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                        <span>VLAN:</span>
                        <input
                          type="number"
                          value={iface.vlan}
                          onChange={(e) =>
                            updateInterface(device.id, iface.id, {
                              vlan: Number(e.target.value) || 1,
                            })
                          }
                          className="w-16 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono"
                        />
                      </label>
                      {iface.portSecurity && (
                        <button
                          onClick={() =>
                            updateInterface(device.id, iface.id, {
                              portSecurity: {
                                ...iface.portSecurity!,
                                enabled: !iface.portSecurity!.enabled,
                              },
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border ${
                            iface.portSecurity.enabled
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-zinc-800 border-zinc-700 text-zinc-400'
                          }`}
                        >
                          Port Security: {iface.portSecurity.enabled ? 'ON' : 'OFF'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CLI TAB */}
        {inspectorTab === 'cli' && device && (
          <div className="flex flex-col h-full min-h-[340px]">
            <div className="flex-1 bg-[#070709] border border-zinc-800 rounded-t-xl p-3 font-mono text-[11px] text-zinc-200 overflow-y-auto space-y-1">
              {(
                cliHistory[device.id] ?? [
                  `NetSec OS — ${device.name} (type 'help' for commands)`,
                ]
              ).map((line, i) => (
                <div key={i} className="whitespace-pre-wrap break-all">
                  {line}
                </div>
              ))}
              <div ref={cliEndRef} />
            </div>

            <div className="bg-zinc-900 border-x border-zinc-800 px-2 py-1.5 flex gap-1 overflow-x-auto">
              {quickCommands.map((qc) => (
                <button
                  key={qc}
                  type="button"
                  onClick={() => {
                    if (qc.endsWith(' ')) setCliInput(qc);
                    else runCli(device.id, qc);
                  }}
                  className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-mono text-[11px] shrink-0"
                >
                  {qc.trim()}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleCliSubmit}
              className="flex items-center bg-zinc-950 border border-zinc-800 rounded-b-xl px-2.5 py-2 gap-2"
            >
              <span className="font-mono text-xs text-blue-400 shrink-0">{device.name}&gt;</span>
              <input
                type="text"
                value={cliInput}
                onChange={(e) => setCliInput(e.target.value)}
                placeholder="Type command..."
                className="flex-1 bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
              >
                Run
              </button>
            </form>
          </div>
        )}

        {/* SECURITY TAB */}
        {inspectorTab === 'security' && device && (
          <div className="space-y-4 text-xs">
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-3">
              <div className="font-medium text-zinc-200 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-zinc-400" /> Firewall / ACL Rules
              </div>

              {device.aclRules.length === 0 ? (
                <div className="text-[11px] text-zinc-500">
                  No ACL rules configured (Default Permit)
                </div>
              ) : (
                <div className="space-y-1.5">
                  {[...device.aclRules]
                    .sort((a, b) => a.priority - b.priority)
                    .map((r) => (
                      <div
                        key={r.id}
                        className="bg-zinc-950 border border-zinc-800 rounded-lg p-2 flex items-center justify-between gap-2"
                      >
                        <div className="font-mono text-[10px] space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-500">#{r.priority}</span>
                            <span
                              className={`px-1.5 py-0.2 rounded font-semibold uppercase ${
                                r.action === 'permit'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {r.action}
                            </span>
                            <span className="text-zinc-200 uppercase">{r.protocol}</span>
                            <span className="text-zinc-500">({r.direction})</span>
                          </div>
                          <div className="text-zinc-300">
                            {r.srcCidr} → {r.dstCidr}:{r.dstPort}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => toggleAclStateful(device.id, r.id)}
                            className={`px-2 py-1 rounded text-[10px] font-medium ${
                              r.stateful
                                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {r.stateful ? 'Stateful' : 'Stateless'}
                          </button>
                          <button
                            onClick={() => removeAclRule(device.id, r.id)}
                            className="p-1 text-zinc-500 hover:text-rose-400 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              <div className="pt-2 border-t border-zinc-800 space-y-2">
                <div className="text-[11px] font-medium text-zinc-300">เพิ่มกฎ ACL</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    value={aclPrio}
                    onChange={(e) => setAclPrio(Number(e.target.value))}
                    placeholder="Prio"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono"
                  />
                  <select
                    value={aclAction}
                    onChange={(e) => setAclAction(e.target.value as AclAction)}
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1"
                  >
                    <option value="permit">PERMIT</option>
                    <option value="deny">DENY</option>
                  </select>
                  <select
                    value={aclProto}
                    onChange={(e) => setAclProto(e.target.value as AclProtocol)}
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1"
                  >
                    <option value="any">ANY</option>
                    <option value="tcp">TCP</option>
                    <option value="udp">UDP</option>
                    <option value="icmp">ICMP</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={aclDir}
                    onChange={(e) => setAclDir(e.target.value as AclDirection)}
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1"
                  >
                    <option value="inbound">Inbound</option>
                    <option value="outbound">Outbound</option>
                  </select>
                  <select
                    value={aclIface}
                    onChange={(e) => setAclIface(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1"
                  >
                    <option value="*">All Interfaces (*)</option>
                    {device.interfaces.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    value={aclSrc}
                    onChange={(e) => setAclSrc(e.target.value)}
                    placeholder="Src CIDR"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={aclDst}
                    onChange={(e) => setAclDst(e.target.value)}
                    placeholder="Dst CIDR"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={aclPort}
                    onChange={(e) => setAclPort(e.target.value)}
                    placeholder="Port / any"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={aclStateful}
                      onChange={(e) => setAclStateful(e.target.checked)}
                      className="accent-blue-500"
                    />
                    Stateful Inspection
                  </label>
                  <button
                    onClick={() =>
                      addAclRule(device.id, {
                        priority: aclPrio,
                        direction: aclDir,
                        interfaceId: aclIface,
                        action: aclAction,
                        protocol: aclProto,
                        srcCidr: aclSrc,
                        dstCidr: aclDst,
                        dstPort: aclPort === 'any' ? 'any' : Number(aclPort) || 'any',
                        stateful: aclStateful,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add ACL
                  </button>
                </div>
              </div>
            </div>

            {(device.type === 'router' || device.type === 'firewall') && (
              <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2">
                <div className="font-medium text-zinc-200">Static Routing Table</div>
                {device.routingTable.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span>
                      {r.network} ({r.mask}) → {r.nextHop}
                    </span>
                    <button
                      onClick={() => removeRoute(device.id, r.id)}
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <input
                    type="text"
                    value={rtNet}
                    onChange={(e) => setRtNet(e.target.value)}
                    placeholder="Network"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={rtMask}
                    onChange={(e) => setRtMask(e.target.value)}
                    placeholder="Mask"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={rtHop}
                    onChange={(e) => setRtHop(e.target.value)}
                    placeholder="Next Hop IP"
                    className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 font-mono text-[11px]"
                  />
                  <button
                    onClick={() => {
                      if (!rtHop || !rtIface) return;
                      addRoute(device.id, {
                        network: rtNet,
                        mask: rtMask,
                        nextHop: rtHop,
                        interfaceId: rtIface,
                        type: 'static',
                      });
                    }}
                    className="bg-zinc-100 hover:bg-white text-zinc-950 font-medium rounded py-1"
                  >
                    + Add Route
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TABLES TAB */}
        {inspectorTab === 'tables' && device && (
          <div className="space-y-3 text-xs font-mono">
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3">
              <div className="font-sans font-medium text-zinc-200 mb-2">ARP Cache</div>
              {Object.keys(device.arpTable).length === 0 ? (
                <div className="text-zinc-500 text-[11px]">Empty</div>
              ) : (
                Object.entries(device.arpTable).map(([ip, entry]) => (
                  <div
                    key={ip}
                    className={`flex justify-between py-1 border-b border-zinc-800/60 text-[11px] ${
                      entry.isSpoofed ? 'text-rose-400 font-semibold' : 'text-zinc-300'
                    }`}
                  >
                    <span>{ip}</span>
                    <span>
                      {entry.mac} {entry.isSpoofed ? '[SPOOFED]' : ''}
                    </span>
                  </div>
                ))
              )}
            </div>

            {device.type === 'switch' && (
              <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3">
                <div className="font-sans font-medium text-zinc-200 mb-2">MAC Address Table</div>
                {device.macTable.length === 0 ? (
                  <div className="text-zinc-500 text-[11px]">Empty</div>
                ) : (
                  device.macTable.map((m, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between py-1 border-b border-zinc-800/60 text-[11px] text-zinc-300"
                    >
                      <span>
                        VLAN {m.vlan} | {m.mac}
                      </span>
                      <span className="text-zinc-400">{m.interfaceId}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3">
              <div className="font-sans font-medium text-zinc-200 mb-2">
                Connection Table ({device.connectionTable.length}/{device.maxConnections ?? 50})
              </div>
              {device.connectionTable.length === 0 ? (
                <div className="text-zinc-500 text-[11px]">No active connections</div>
              ) : (
                device.connectionTable.slice(0, 12).map((c) => (
                  <div
                    key={c.id}
                    className="flex justify-between py-1 border-b border-zinc-800/60 text-[10px] text-zinc-300"
                  >
                    <span>
                      {c.srcIp} → {c.dstIp}:{c.dstPort}
                    </span>
                    <span className={c.state === 'SYN_RECV' ? 'text-amber-400' : 'text-emerald-400'}>
                      {c.state}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
