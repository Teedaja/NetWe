import React, { useRef, useState } from 'react';
import {
  Cable,
  Link2Off,
  Lock,
  Monitor,
  Network,
  Plus,
  RotateCcw,
  Router,
  Server,
  Shield,
  Skull,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Device, DeviceType } from '../../engine/models/types';
import { useNetStore } from '../../store/useNetStore';

function DeviceIcon({ type, className }: { type: DeviceType; className?: string }) {
  switch (type) {
    case 'pc':
      return <Monitor className={className} />;
    case 'server':
      return <Server className={className} />;
    case 'switch':
      return <Network className={className} />;
    case 'router':
      return <Router className={className} />;
    case 'firewall':
      return <Shield className={className} />;
    case 'attacker':
      return <Skull className={className} />;
  }
}

const DEVICE_ACCENT: Record<DeviceType, { icon: string; dot: string }> = {
  pc: { icon: 'text-zinc-200', dot: 'bg-sky-400' },
  server: { icon: 'text-zinc-200', dot: 'bg-indigo-400' },
  switch: { icon: 'text-zinc-200', dot: 'bg-teal-400' },
  router: { icon: 'text-zinc-200', dot: 'bg-amber-400' },
  firewall: { icon: 'text-emerald-400', dot: 'bg-emerald-400' },
  attacker: { icon: 'text-rose-400', dot: 'bg-rose-500' },
};

export const TopologyCanvas: React.FC = () => {
  const {
    activeLab,
    devices,
    links,
    selectedDeviceId,
    selectedLinkId,
    isConnectMode,
    connectSourceDeviceId,
    currentSim,
    currentStepIndex,
    selectDevice,
    selectLink,
    moveDevice,
    addDevice,
    deleteDevice,
    toggleConnectMode,
    handleDeviceTapForConnect,
    toggleLinkUp,
    deleteLink,
  } = useNetStore();

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showAddMenu, setShowAddMenu] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  const dragRef = useRef<{
    type: 'device' | 'pan';
    deviceId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const canAddDevices = !activeLab || activeLab.constraints.allowAddDevices;
  const activeStep = currentSim?.steps[currentStepIndex];

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isMiddleMouse = e.button === 1;
    if (!isMiddleMouse && e.target !== e.currentTarget) return;
    if (isMiddleMouse) e.preventDefault();

    if (!isMiddleMouse) {
      selectDevice(null);
      selectLink(null);
    }
    dragRef.current = {
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.min(2, Math.max(0.4, +(zoom * factor).toFixed(3)));
      const ratio = nextZoom / zoom;
      setPan((p) => ({
        x: mouseX - (mouseX - p.x) * ratio,
        y: mouseY - (mouseY - p.y) * ratio,
      }));
      setZoom(nextZoom);
      return;
    }

    if (e.shiftKey) {
      setPan((p) => ({ x: p.x - e.deltaY, y: p.y }));
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  const handleDevicePointerDown = (e: React.PointerEvent<HTMLDivElement>, dev: Device) => {
    e.stopPropagation();
    if (isConnectMode) {
      handleDeviceTapForConnect(dev.id);
      return;
    }
    selectDevice(dev.id);
    dragRef.current = {
      type: 'device',
      deviceId: dev.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: dev.position.x,
      origY: dev.position.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startX) / zoom;
    const dy = (e.clientY - drag.startY) / zoom;

    if (drag.type === 'device' && drag.deviceId) {
      moveDevice(drag.deviceId, {
        x: Math.round(drag.origX + dx),
        y: Math.round(drag.origY + dy),
      });
    } else if (drag.type === 'pan') {
      setPan({
        x: drag.origX + (e.clientX - drag.startX),
        y: drag.origY + (e.clientY - drag.startY),
      });
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const selectedLink = links.find((l) => l.id === selectedLinkId);

  return (
    <div
      ref={canvasRef}
      className="relative w-full h-full overflow-hidden canvas-grid touch-none cursor-grab active:cursor-grabbing"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      {/* Connect Mode Banner */}
      {isConnectMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-zinc-900/95 border border-zinc-700 text-zinc-100 px-3.5 py-1.5 rounded-full text-xs font-medium shadow-lg backdrop-blur flex items-center gap-2">
          <Cable className="w-3.5 h-3.5 text-blue-400" />
          <span>
            {connectSourceDeviceId
              ? 'แตะอุปกรณ์ปลายทางเพื่อเชื่อมต่อ'
              : 'แตะอุปกรณ์ต้นทาง'}
          </span>
          <button
            onClick={toggleConnectMode}
            className="ml-1 text-[11px] bg-zinc-800 hover:bg-zinc-700 px-2 py-0.5 rounded-full text-zinc-300"
          >
            ยกเลิก
          </button>
        </div>
      )}

      {/* Zoom Controls */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-0.5 bg-zinc-900/90 border border-zinc-800 rounded-lg p-1 backdrop-blur">
        <button
          onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
          className="p-1.5 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-200"
          title="Zoom Out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] font-mono text-zinc-400 px-1.5 min-w-[42px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
          className="p-1.5 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-200"
          title="Zoom In"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1.5 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-200"
          title="Reset View"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Selected Link Action Bar */}
      {selectedLink && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 bg-zinc-900/95 border border-zinc-700 rounded-xl px-3 py-1.5 flex items-center gap-2.5 shadow-xl backdrop-blur">
          <span className="text-xs text-zinc-300">
            {selectedLink.type} link —{' '}
            <strong className={selectedLink.isUp ? 'text-emerald-400' : 'text-rose-400'}>
              {selectedLink.isUp ? 'UP' : 'DOWN'}
            </strong>
          </span>
          <button
            onClick={() => toggleLinkUp(selectedLink.id)}
            className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 flex items-center gap-1"
          >
            <Link2Off className="w-3.5 h-3.5" />
            {selectedLink.isUp ? 'Cut Link' : 'Restore'}
          </button>
          {!activeLab?.constraints.lockedLinkIds.includes(selectedLink.id) && (
            <button
              onClick={() => deleteLink(selectedLink.id)}
              className="text-xs p-1 rounded-lg text-rose-400 hover:bg-zinc-800"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Transformed World Layer */}
      <div
        className="absolute inset-0 origin-top-left pointer-events-none"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <svg className="w-[3000px] h-[2000px] overflow-visible pointer-events-none">
          {links.map((link) => {
            const src = devices.find((d) => d.id === link.sourceDeviceId);
            const dst = devices.find((d) => d.id === link.targetDeviceId);
            if (!src || !dst) return null;

            const x1 = src.position.x + 42;
            const y1 = src.position.y + 32;
            const x2 = dst.position.x + 42;
            const y2 = dst.position.y + 32;

            const isActiveLink = activeStep?.linkId === link.id;
            const isSelected = selectedLinkId === link.id;

            let stroke = link.type === 'fiber' ? '#27272a' : '#3f3f46';
            if (link.type === 'fiber') stroke = '#10b981';
            if (!link.isUp) stroke = '#ef4444';
            if (isSelected) stroke = '#3b82f6';
            if (isActiveLink) {
              stroke =
                activeStep?.status === 'drop'
                  ? '#f43f5e'
                  : activeStep?.status === 'spoof'
                    ? '#f59e0b'
                    : '#3b82f6';
            }

            return (
              <g
                key={link.id}
                onClick={(e) => {
                  e.stopPropagation();
                  selectLink(link.id);
                }}
                className="cursor-pointer pointer-events-auto"
              >
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={22} />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeOpacity={link.type === 'fiber' && !isActiveLink && link.isUp ? 0.55 : 1}
                  strokeWidth={isActiveLink || isSelected ? 3 : 2}
                  strokeDasharray={!link.isUp ? '5 5' : undefined}
                />
                {!link.isUp && (
                  <text
                    x={(x1 + x2) / 2}
                    y={(y1 + y2) / 2 - 6}
                    textAnchor="middle"
                    className="fill-rose-400 text-[10px] font-mono font-semibold"
                  >
                    DOWN
                  </text>
                )}
              </g>
            );
          })}

          {activeStep && activeStep.fromDeviceId && activeStep.toDeviceId && (() => {
            const fromDev = devices.find((d) => d.id === activeStep.fromDeviceId);
            const toDev = devices.find((d) => d.id === activeStep.toDeviceId);
            if (!fromDev || !toDev) return null;
            const mx = (fromDev.position.x + toDev.position.x) / 2 + 42;
            const my = (fromDev.position.y + toDev.position.y) / 2 + 32;
            const pktColor =
              activeStep.status === 'drop'
                ? '#f43f5e'
                : activeStep.status === 'spoof'
                  ? '#f59e0b'
                  : activeStep.status === 'deliver'
                    ? '#10b981'
                    : '#3b82f6';

            return (
              <g>
                <circle cx={mx} cy={my} r={10} fill={pktColor} fillOpacity={0.22} />
                <circle cx={mx} cy={my} r={5.5} fill={pktColor} stroke="#09090b" strokeWidth={2} />
              </g>
            );
          })()}
        </svg>

        {/* Devices Layer */}
        {devices.map((dev) => {
          const isSelected = selectedDeviceId === dev.id;
          const isConnectSrc = connectSourceDeviceId === dev.id;
          const isActiveStepDev = activeStep?.deviceId === dev.id;
          const isLocked = activeLab?.constraints.lockedDeviceIds.includes(dev.id);
          const primaryIp = dev.interfaces.find((i) => i.ip)?.ip;
          const accent = DEVICE_ACCENT[dev.type];

          return (
            <div
              key={dev.id}
              onPointerDown={(e) => handleDevicePointerDown(e, dev)}
              style={{
                left: dev.position.x,
                top: dev.position.y,
              }}
              className={`absolute pointer-events-auto cursor-grab active:cursor-grabbing w-[84px] flex flex-col items-center transition-transform ${
                isSelected ? 'z-20' : 'z-10'
              }`}
            >
              {isActiveStepDev && activeStep && (
                <div
                  className={`absolute -top-7 whitespace-nowrap px-2 py-0.5 rounded-md text-[10px] font-medium shadow-md border ${
                    activeStep.status === 'drop'
                      ? 'bg-rose-950/95 border-rose-700 text-rose-200'
                      : activeStep.status === 'spoof'
                        ? 'bg-amber-950/95 border-amber-700 text-amber-200'
                        : activeStep.status === 'deliver'
                          ? 'bg-emerald-950/95 border-emerald-700 text-emerald-200'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-100'
                  }`}
                >
                  {activeStep.action}
                </div>
              )}

              <div
                className={`relative w-[64px] h-[64px] rounded-2xl border bg-zinc-900/95 flex items-center justify-center shadow-lg transition-all ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/30'
                    : isConnectSrc
                      ? 'border-amber-400 ring-2 ring-amber-400/30'
                      : 'border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <span className={`absolute top-2 left-2 w-1.5 h-1.5 rounded-full ${accent.dot}`} />
                <DeviceIcon type={dev.type} className={`w-7 h-7 ${accent.icon}`} />
                {isLocked && (
                  <span
                    title="Locked by Lab"
                    className="absolute -top-1.5 -right-1.5 bg-zinc-900 border border-zinc-700 rounded-full p-0.5 text-zinc-500"
                  >
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
                {isSelected && !isLocked && canAddDevices && (
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteDevice(dev.id);
                    }}
                    className="absolute -top-2 -left-2 bg-rose-600 hover:bg-rose-500 text-white rounded-full p-1 shadow"
                    title="Delete Device"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="mt-1.5 text-center">
                <div className="text-[11px] font-medium text-zinc-100 leading-tight px-1.5 py-0.5 rounded-md bg-zinc-900/90 border border-zinc-800/90">
                  {dev.name}
                </div>
                {primaryIp && (
                  <div className="text-[10px] font-mono text-zinc-500 mt-0.5">{primaryIp}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 bg-zinc-900/90 border border-zinc-800 rounded-xl p-1 shadow-2xl backdrop-blur-md max-w-[95vw] overflow-x-auto">
        <button
          onClick={toggleConnectMode}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 transition ${
            isConnectMode
              ? 'bg-blue-600 text-white'
              : 'hover:bg-zinc-800 text-zinc-300'
          }`}
        >
          <Cable className="w-3.5 h-3.5" />
          <span>Connect</span>
        </button>

        {canAddDevices && (
          <>
            <div className="w-px h-5 bg-zinc-800 mx-0.5 shrink-0" />
            <div className="hidden sm:flex items-center gap-0.5">
              {(
                [
                  ['pc', 'PC'],
                  ['server', 'Server'],
                  ['switch', 'Switch'],
                  ['router', 'Router'],
                  ['firewall', 'Firewall'],
                  ['attacker', 'Attacker'],
                ] as [DeviceType, string][]
              ).map(([type, label]) => (
                <button
                  key={type}
                  onClick={() => addDevice(type)}
                  className="px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-zinc-100 text-xs font-medium flex items-center gap-1.5 shrink-0 transition"
                >
                  <DeviceIcon type={type} className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="relative sm:hidden">
              <button
                onClick={() => setShowAddMenu((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-100 text-xs font-medium flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
              {showAddMenu && (
                <div className="absolute bottom-11 left-0 bg-zinc-900 border border-zinc-800 rounded-xl p-1.5 shadow-2xl grid grid-cols-2 gap-1 w-44">
                  {(
                    [
                      ['pc', 'PC'],
                      ['server', 'Server'],
                      ['switch', 'Switch'],
                      ['router', 'Router'],
                      ['firewall', 'Firewall'],
                      ['attacker', 'Attacker'],
                    ] as [DeviceType, string][]
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      onClick={() => {
                        addDevice(type);
                        setShowAddMenu(false);
                      }}
                      className="px-2 py-2 rounded-lg hover:bg-zinc-800 text-xs text-zinc-200 flex items-center gap-1.5"
                    >
                      <DeviceIcon type={type} className="w-3.5 h-3.5 text-zinc-400" />
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
