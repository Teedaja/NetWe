import React, { useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FolderSync,
  PanelLeft,
  PanelRight,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import { useNetStore } from './store/useNetStore';
import { TopologyCanvas } from './ui/canvas/TopologyCanvas';
import { DeviceInspector } from './ui/inspector/DeviceInspector';
import { LabBriefingPanel } from './ui/lab-studio/LabBriefingPanel';
import { LabManagerModal } from './ui/lab-studio/LabManagerModal';

export const App: React.FC = () => {
  const {
    activeLab,
    simMode,
    setSimMode,
    currentSim,
    currentStepIndex,
    nextStep,
    prevStep,
  } = useNetStore();

  const [showLeftPane, setShowLeftPane] = useState(true);
  const [showRightPane, setShowRightPane] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'lab' | 'inspector'>('none');
  const [labModalOpen, setLabModalOpen] = useState(false);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#09090b] text-zinc-100 overflow-hidden">
      {/* Top Header Bar */}
      <header className="h-12 border-b border-zinc-800/90 bg-[#0c0c0e] px-3 flex items-center justify-between gap-3 shrink-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-700/80 flex items-center justify-center text-zinc-100 shrink-0">
            <Shield className="w-4 h-4 text-blue-400" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm font-semibold tracking-tight text-zinc-100 shrink-0">
              NetSec Lab
            </span>
            <span className="text-zinc-600 hidden sm:inline">/</span>
            <span className="text-xs text-zinc-400 truncate hidden sm:inline">
              {activeLab ? activeLab.metadata.title : 'Sandbox'}
            </span>
          </div>
        </div>

        {/* Center: Sim Mode & Stepper */}
        <div className="hidden md:flex items-center gap-2">
          <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
            <button
              onClick={() => setSimMode('realtime')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                simMode === 'realtime'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Real-time
            </button>
            <button
              onClick={() => setSimMode('step')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                simMode === 'step'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Step-by-Step
            </button>
          </div>

          {currentSim && (
            <div className="flex items-center gap-0.5 bg-zinc-900 border border-zinc-800 rounded-lg px-1.5 py-0.5 text-xs">
              <button
                onClick={prevStep}
                disabled={currentStepIndex === 0}
                className="p-1 rounded hover:bg-zinc-800 disabled:opacity-30 text-zinc-300"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] px-1.5 text-zinc-300">
                {currentStepIndex + 1}/{currentSim.steps.length}
              </span>
              <button
                onClick={nextStep}
                disabled={currentStepIndex >= currentSim.steps.length - 1}
                className="p-1 rounded hover:bg-zinc-800 disabled:opacity-30 text-zinc-300"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setLabModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition"
            title="Import / Sync / Export Labs"
          >
            <FolderSync className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Labs</span>
          </button>

          {/* Desktop / iPad Landscape Pane Toggles */}
          <div className="hidden lg:flex items-center gap-1">
            <button
              onClick={() => setShowLeftPane((v) => !v)}
              className={`p-1.5 rounded-lg border transition ${
                showLeftPane
                  ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
              }`}
              title="Toggle Lab Briefing"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowRightPane((v) => !v)}
              className={`p-1.5 rounded-lg border transition ${
                showRightPane
                  ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
              }`}
              title="Toggle Inspector"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>

          {/* iPad Portrait / Mobile Drawer Toggles */}
          <div className="flex lg:hidden items-center gap-1">
            <button
              onClick={() => setMobileDrawer((d) => (d === 'lab' ? 'none' : 'lab'))}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                mobileDrawer === 'lab'
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Lab</span>
            </button>
            <button
              onClick={() =>
                setMobileDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'))
              }
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                mobileDrawer === 'inspector'
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Inspector</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex-1 flex overflow-hidden">
        {showLeftPane && (
          <aside className="hidden lg:block w-80 shrink-0 h-full">
            <LabBriefingPanel />
          </aside>
        )}

        <main className="flex-1 h-full relative">
          <TopologyCanvas />
        </main>

        {showRightPane && (
          <aside className="hidden lg:block w-96 shrink-0 h-full">
            <DeviceInspector />
          </aside>
        )}

        {mobileDrawer !== 'none' && (
          <div className="lg:hidden absolute inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-[2px]">
            <div className="h-[74vh] w-full bg-[#0c0c0e] border-t border-zinc-800 rounded-t-2xl flex flex-col overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/60">
                <span className="text-xs font-semibold text-zinc-200">
                  {mobileDrawer === 'lab' ? 'Lab Briefing' : 'Device Inspector & CLI'}
                </span>
                <button
                  onClick={() => setMobileDrawer('none')}
                  className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                {mobileDrawer === 'lab' ? <LabBriefingPanel /> : <DeviceInspector />}
              </div>
            </div>
          </div>
        )}
      </div>

      <LabManagerModal open={labModalOpen} onClose={() => setLabModalOpen(false)} />
    </div>
  );
};

export default App;
