import React, { useState } from 'react';
import { getSubnetInfo, isValidIp } from '../../engine/protocols/ipUtils';

export const SubnetCalculator: React.FC = () => {
  const [ip, setIp] = useState('192.168.10.10');
  const [prefix, setPrefix] = useState(26);

  const valid = isValidIp(ip);
  const info = valid ? getSubnetInfo(ip, prefix) : null;

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-3">
        <div className="font-semibold text-zinc-200 flex items-center justify-between">
          <span>Subnetting & Binary Visualizer</span>
          <span className="font-mono text-blue-400">/{prefix}</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <label className="block">
            <span className="text-zinc-400 text-[11px]">IPv4 Address</span>
            <input
              type="text"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              className="mt-1 w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-600"
              placeholder="192.168.10.10"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-zinc-400 text-[11px]">
              <span>CIDR Prefix</span>
              <span className="font-mono text-zinc-200">
                /{prefix} ({info?.mask ?? '-'})
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={30}
              value={prefix}
              onChange={(e) => setPrefix(Number(e.target.value))}
              className="mt-1.5 w-full accent-blue-500 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
            />
          </label>
        </div>
      </div>

      {info ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500">Network Address</div>
              <div className="font-mono text-sm text-zinc-100 font-semibold mt-0.5">
                {info.networkAddress}
              </div>
            </div>
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500">Broadcast Address</div>
              <div className="font-mono text-sm text-zinc-100 font-semibold mt-0.5">
                {info.broadcastAddress}
              </div>
            </div>
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500">Usable Host Range</div>
              <div className="font-mono text-[11px] text-zinc-200 mt-0.5">
                {info.firstUsableHost} - {info.lastUsableHost}
              </div>
            </div>
            <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500">Usable Hosts</div>
              <div className="font-mono text-sm text-blue-400 font-semibold mt-0.5">
                {info.usableHosts.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2">
            <div className="text-[11px] text-zinc-300 font-medium">
              Binary Breakdown
            </div>
            <div className="text-[10px] text-zinc-400 flex gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-400" /> Network ({prefix} bits)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> Host ({32 - prefix} bits)
              </span>
            </div>
            <div className="font-mono text-[11px] bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 overflow-x-auto">
              <div className="text-zinc-500 mb-0.5">IP:</div>
              <div className="tracking-wider">
                {(() => {
                  const raw = info.ipBinary.replace(/\./g, '');
                  return (
                    <>
                      <span className="text-blue-400">{raw.slice(0, prefix)}</span>
                      <span className="text-amber-400">{raw.slice(prefix)}</span>
                    </>
                  );
                })()}
              </div>
              <div className="text-zinc-500 mt-2 mb-0.5">Mask:</div>
              <div className="text-zinc-300 tracking-wider">
                {info.maskBinary.replace(/\./g, '')}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-rose-400 bg-rose-950/25 border border-rose-800/40 rounded-xl p-3">
          รูปแบบ IPv4 ไม่ถูกต้อง
        </div>
      )}
    </div>
  );
};
