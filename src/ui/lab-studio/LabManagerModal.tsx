import React, { useState } from 'react';
import { CloudDownload, Download, Upload, X } from 'lucide-react';
import {
  exportTopologyAsLab,
  fetchLabFromUrl,
  fetchRemoteManifest,
  validateLabDefinition,
} from '../../labs/loader';
import { useNetStore } from '../../store/useNetStore';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const LabManagerModal: React.FC<Props> = ({ open, onClose }) => {
  const { devices, links, importLab } = useNetStore();

  const [manifestUrl, setManifestUrl] = useState('./labs/manifest.json');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exportTitle, setExportTitle] = useState('Custom Security Lab');
  const [exportScenario, setExportScenario] = useState(
    'จงตั้งค่า Firewall และ Routing ให้ถูกต้องตามนโยบายความปลอดภัย'
  );

  if (!open) return null;

  const handleSyncManifest = async () => {
    try {
      setStatusMsg('กำลังตรวจสอบชุดโจทย์จาก Manifest...');
      const manifest = await fetchRemoteManifest(manifestUrl);
      let loaded = 0;
      for (const entry of manifest.labs) {
        const lab = await fetchLabFromUrl(entry.url);
        importLab(lab);
        loaded++;
      }
      setStatusMsg(`อัปเดตสำเร็จ โหลดโจทย์ ${loaded} ชุดเรียบร้อยแล้ว`);
    } catch (err) {
      setStatusMsg(`เกิดข้อผิดพลาด: ${(err as Error).message}`);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!validateLabDefinition(parsed)) {
        setStatusMsg('ไฟล์ .netlab.json ไม่ถูกต้องตาม Schema');
        return;
      }
      importLab(parsed);
      setStatusMsg(`นำเข้าโจทย์ "${parsed.metadata.title}" สำเร็จ`);
    } catch {
      setStatusMsg('ไม่สามารถอ่านไฟล์ JSON ได้');
    }
  };

  const handleExport = () => {
    const json = exportTopologyAsLab(exportTitle, exportScenario, devices, links);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportTitle.toLowerCase().replace(/\s+/g, '-')}.netlab.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('ส่งออกไฟล์ .netlab.json เรียบร้อยแล้ว');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#0c0c0e] border border-zinc-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">
            Lab Updates & Creator Studio
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-medium text-zinc-200 flex items-center gap-1.5">
            <CloudDownload className="w-4 h-4 text-blue-400" /> อัปเดตโจทย์จาก Remote Manifest
          </div>
          <p className="text-zinc-400 text-[11px]">
            ดึงชุดโจทย์ใหม่จาก URL (เช่น GitHub Repo) โดยไม่ต้องอัปเดตตัวโปรแกรม
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 font-mono text-zinc-200 focus:outline-none focus:border-zinc-600"
            />
            <button
              onClick={handleSyncManifest}
              className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium shrink-0"
            >
              Sync Labs
            </button>
          </div>
        </div>

        <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3.5 space-y-2">
          <div className="font-medium text-zinc-200 flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-zinc-400" /> นำเข้าไฟล์โจทย์ (.netlab.json)
          </div>
          <input
            type="file"
            accept=".json,.netlab.json"
            onChange={handleFileImport}
            className="block w-full text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-zinc-700 file:bg-zinc-800 file:text-zinc-200 hover:file:bg-zinc-700 cursor-pointer"
          />
        </div>

        <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-medium text-zinc-200 flex items-center gap-1.5">
            <Download className="w-4 h-4 text-zinc-400" /> ส่งออก Topology ปัจจุบันเป็นโจทย์ใหม่
          </div>
          <input
            type="text"
            value={exportTitle}
            onChange={(e) => setExportTitle(e.target.value)}
            placeholder="ชื่อโจทย์"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
          />
          <textarea
            rows={2}
            value={exportScenario}
            onChange={(e) => setExportScenario(e.target.value)}
            placeholder="คำอธิบายสถานการณ์"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-100"
          />
          <button
            onClick={handleExport}
            className="w-full py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold"
          >
            Export .netlab.json
          </button>
        </div>

        {statusMsg && (
          <div className="bg-zinc-900 border border-zinc-700 text-zinc-200 rounded-xl p-2.5 text-center">
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
};
