import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useNetStore } from '../../store/useNetStore';

export const PacketInspector: React.FC = () => {
  const { currentSim, currentStepIndex, nextStep, prevStep, setStepIndex } = useNetStore();

  if (!currentSim) {
    return (
      <div className="text-xs text-zinc-400 bg-zinc-900/50 border border-zinc-800 rounded-xl p-4 text-center space-y-1.5">
        <div className="font-medium text-zinc-200">Packet Inspector</div>
        <p className="text-[11px]">
          ทดสอบส่ง Packet ด้วยปุ่ม Ping / Test TCP หรือคำสั่งใน CLI เพื่อดู Header แต่ละ Layer
        </p>
      </div>
    );
  }

  const step = currentSim.steps[currentStepIndex];
  const pkt = step?.packetSnapshot;

  return (
    <div className="space-y-3 text-xs">
      <div
        className={`rounded-xl p-3 border ${
          currentSim.finalStatus === 'success'
            ? 'bg-emerald-950/25 border-emerald-800/40 text-emerald-200'
            : currentSim.finalStatus === 'spoofed'
              ? 'bg-amber-950/25 border-amber-800/40 text-amber-200'
              : 'bg-rose-950/25 border-rose-800/40 text-rose-200'
        }`}
      >
        <div className="font-medium flex items-center justify-between">
          <span>{currentSim.title}</span>
          <span className="uppercase text-[10px] font-mono px-2 py-0.5 rounded bg-black/30">
            {currentSim.finalStatus}
          </span>
        </div>
        <div className="text-[11px] opacity-85 mt-1">{currentSim.summary}</div>
      </div>

      <div className="flex items-center justify-between bg-zinc-900/60 border border-zinc-800 rounded-xl p-1.5">
        <button
          onClick={prevStep}
          disabled={currentStepIndex === 0}
          className="px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-35 flex items-center gap-1 text-zinc-300"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <span className="font-mono text-zinc-300">
          Step {currentStepIndex + 1} / {currentSim.steps.length}
        </span>
        <button
          onClick={nextStep}
          disabled={currentStepIndex >= currentSim.steps.length - 1}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium disabled:opacity-35 flex items-center gap-1"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1">
        {currentSim.steps.map((s, idx) => (
          <button
            key={s.stepNumber}
            onClick={() => setStepIndex(idx)}
            className={`px-2 py-1 rounded-md text-[10px] font-mono shrink-0 border transition ${
              idx === currentStepIndex
                ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                : s.status === 'drop'
                  ? 'bg-rose-950/30 border-rose-800/50 text-rose-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
            }`}
          >
            #{s.stepNumber} {s.deviceName}
          </button>
        ))}
      </div>

      {step && (
        <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium text-zinc-100">
              [{step.layerFocus}] {step.action}
            </span>
            <span className="text-[10px] text-zinc-400">{step.deviceName}</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">{step.detail}</p>
        </div>
      )}

      {pkt && (
        <div className="space-y-2 font-mono text-[11px]">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
            <div className="text-zinc-300 font-semibold mb-1">
              Layer 2 — Ethernet II ({pkt.l2.etherType})
            </div>
            <div className="text-zinc-400 pl-2 space-y-0.5">
              <div>Src MAC: {pkt.l2.srcMac}</div>
              <div>Dst MAC: {pkt.l2.dstMac}</div>
            </div>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
            <div className="text-zinc-300 font-semibold mb-1">
              Layer 3 — IPv4 ({pkt.l3.protocol})
            </div>
            <div className="text-zinc-400 pl-2 space-y-0.5">
              <div>Src IP: {pkt.l3.srcIp}</div>
              <div>Dst IP: {pkt.l3.dstIp}</div>
              <div>TTL: {pkt.l3.ttl}</div>
            </div>
          </div>

          {pkt.l4 && (
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-zinc-300 font-semibold mb-1">
                Layer 4 — {pkt.l3.protocol}
              </div>
              <div className="text-zinc-400 pl-2 space-y-0.5">
                <div>
                  Port: {pkt.l4.srcPort} → {pkt.l4.dstPort}
                </div>
                {pkt.l4.flags && <div>Flags: [{pkt.l4.flags.join(', ')}]</div>}
              </div>
            </div>
          )}

          {pkt.l7 && (
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5">
              <div className="flex items-center justify-between text-zinc-300 font-semibold mb-1">
                <span>Layer 7 — {pkt.l7.protocol}</span>
                {pkt.l7.encrypted ? (
                  <span className="flex items-center gap-1 text-[10px] text-emerald-400">
                    <Lock className="w-3 h-3" /> Encrypted
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-rose-400">
                    <Unlock className="w-3 h-3" /> Plaintext
                  </span>
                )}
              </div>
              <div className="text-zinc-400 pl-2 break-all">{pkt.l7.payload}</div>
            </div>
          )}

          {step?.status === 'drop' && (
            <div className="flex items-center gap-2 text-rose-300 bg-rose-950/25 border border-rose-800/40 rounded-xl p-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Packet Dropped at {step.deviceName}</span>
            </div>
          )}
          {step?.status === 'deliver' && (
            <div className="flex items-center gap-2 text-emerald-300 bg-emerald-950/25 border border-emerald-800/40 rounded-xl p-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Packet Delivered</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
