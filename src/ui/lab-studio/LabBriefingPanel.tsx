import React from 'react';
import {
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useNetStore } from '../../store/useNetStore';

export const LabBriefingPanel: React.FC = () => {
  const {
    availableLabs,
    activeLab,
    gradingResults,
    revealedHintsCount,
    loadLab,
    enterSandbox,
    resetActiveLab,
    runGrading,
    revealNextHint,
  } = useNetStore();

  const passedCount = gradingResults?.filter((r) => r.passed).length ?? 0;
  const totalCount = gradingResults?.length ?? 0;

  return (
    <div className="flex flex-col h-full bg-[#0c0c0e] border-r border-zinc-800/80 overflow-y-auto p-3.5 space-y-4 text-xs">
      {/* Lab Selector */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-zinc-400">
          บทเรียน / โจทย์ปฏิบัติ
        </label>
        <select
          value={activeLab?.metadata.id ?? 'sandbox'}
          onChange={(e) => {
            if (e.target.value === 'sandbox') enterSandbox();
            else loadLab(e.target.value);
          }}
          className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-100 font-medium focus:outline-none focus:border-zinc-600"
        >
          {availableLabs.map((l) => (
            <option key={l.metadata.id} value={l.metadata.id}>
              {l.metadata.title} ({l.metadata.difficulty})
            </option>
          ))}
          <option value="sandbox">Free Sandbox Mode</option>
        </select>
      </div>

      {activeLab ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-[10px] font-medium">
              {activeLab.metadata.category}
            </span>
            {activeLab.metadata.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-md bg-zinc-900/60 text-zinc-400 text-[10px]"
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-3 space-y-1.5">
            <div className="font-semibold text-zinc-200">สถานการณ์</div>
            <p className="text-zinc-400 leading-relaxed">{activeLab.briefing.scenario}</p>
          </div>

          <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-xl p-3 space-y-2">
            <div className="font-semibold text-zinc-200">ภารกิจ</div>
            <ul className="space-y-2">
              {activeLab.briefing.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2 text-zinc-300">
                  <span className="w-4 h-4 rounded bg-zinc-800 text-zinc-300 font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{obj}</span>
                </li>
              ))}
            </ul>
          </div>

          {activeLab.briefing.hints.length > 0 && (
            <div className="space-y-2">
              <button
                onClick={revealNextHint}
                disabled={revealedHintsCount >= activeLab.briefing.hints.length}
                className="w-full py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
              >
                <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                คำใบ้ ({revealedHintsCount}/{activeLab.briefing.hints.length})
              </button>

              {revealedHintsCount > 0 && (
                <div className="space-y-1.5">
                  {activeLab.briefing.hints.slice(0, revealedHintsCount).map((h, i) => (
                    <div
                      key={i}
                      className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-2.5 text-[11px] text-zinc-300 flex items-start gap-2"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={runGrading}
              className="py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center justify-center gap-1.5 transition"
            >
              <ShieldCheck className="w-4 h-4" />
              ตรวจคำตอบ
            </button>
            <button
              onClick={resetActiveLab}
              className="py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-medium flex items-center justify-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              รีเซ็ต
            </button>
          </div>

          {gradingResults && (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between font-medium">
                <span className="text-zinc-200">ผลการตรวจ</span>
                <span
                  className={
                    passedCount === totalCount ? 'text-emerald-400' : 'text-amber-400'
                  }
                >
                  {passedCount} / {totalCount} ผ่าน
                </span>
              </div>
              <div className="space-y-1.5">
                {gradingResults.map((res) => (
                  <div
                    key={res.ruleId}
                    className={`p-2 rounded-lg border text-[11px] flex items-start gap-2 ${
                      res.passed
                        ? 'bg-emerald-950/25 border-emerald-800/40 text-emerald-200'
                        : 'bg-rose-950/25 border-rose-800/40 text-rose-200'
                    }`}
                  >
                    {res.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-medium">{res.description}</div>
                      <div className="opacity-75 text-[10px] mt-0.5">{res.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 space-y-2.5">
          <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-zinc-400" /> Free Sandbox Mode
          </div>
          <p className="text-zinc-400 leading-relaxed">
            เพิ่มอุปกรณ์ เชื่อมต่อสาย ตั้งค่า IP, ACL, Routing และส่งออกเป็นไฟล์{' '}
            <code className="text-zinc-200">.netlab.json</code> ผ่านเมนู Labs ด้านบนได้ทันที
          </p>
          <button
            onClick={resetActiveLab}
            className="w-full py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-medium flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> รีเซ็ต Sandbox
          </button>
        </div>
      )}
    </div>
  );
};
