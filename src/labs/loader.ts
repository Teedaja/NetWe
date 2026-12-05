import {
  Device,
  LabDefinition,
  LabManifest,
  Link,
} from '../engine/models/types';

export function validateLabDefinition(raw: unknown): raw is LabDefinition {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.schemaVersion !== 'string' ||
    !obj.metadata ||
    !obj.briefing ||
    !obj.topology ||
    !obj.grading
  ) {
    return false;
  }
  const topo = obj.topology as Record<string, unknown>;
  return Array.isArray(topo.devices) && Array.isArray(topo.links);
}

export async function fetchRemoteManifest(manifestUrl: string): Promise<LabManifest> {
  const res = await fetch(manifestUrl, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to fetch manifest (${res.status})`);
  }
  const data = (await res.json()) as LabManifest;
  if (!data || !Array.isArray(data.labs)) {
    throw new Error('Invalid manifest format');
  }
  return data;
}

export async function fetchLabFromUrl(labUrl: string): Promise<LabDefinition> {
  const res = await fetch(labUrl, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load lab (${res.status})`);
  }
  const data = await res.json();
  if (!validateLabDefinition(data)) {
    throw new Error('Invalid .netlab.json schema');
  }
  return data;
}

export function exportTopologyAsLab(
  title: string,
  scenario: string,
  devices: Device[],
  links: Link[]
): string {
  const lab: LabDefinition = {
    schemaVersion: '1.0',
    metadata: {
      id: `custom-${Date.now()}`,
      version: '1.0.0',
      title: title || 'Custom Network & Security Lab',
      category: 'Custom Lab',
      difficulty: 'Intermediate',
      estimatedMinutes: 15,
      tags: ['Custom', 'Topology'],
    },
    briefing: {
      scenario: scenario || 'โจทย์ที่สร้างขึ้นเองจาก Lab Creator Studio',
      objectives: ['กำหนดเป้าหมายการทดสอบและกฎการตรวจคำตอบในไฟล์ JSON'],
      hints: ['สามารถแก้ไขไฟล์ .netlab.json นี้เพิ่มเติมและนำไปอัปโหลดขึ้น Manifest ได้ทันที'],
    },
    topology: {
      devices,
      links,
    },
    constraints: {
      lockedDeviceIds: [],
      lockedLinkIds: [],
      allowAddDevices: true,
      editableFields: ['*'],
    },
    grading: {
      rules: [],
    },
  };
  return JSON.stringify(lab, null, 2);
}
