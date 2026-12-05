import { Device, GradingResult, GradingRule, Link } from './models/types';
import { simulatePacket } from './simulator';

function cloneState(devices: Device[], links: Link[]): { devices: Device[]; links: Link[] } {
  return {
    devices: JSON.parse(JSON.stringify(devices)),
    links: JSON.parse(JSON.stringify(links)),
  };
}

export function gradeLab(
  devices: Device[],
  links: Link[],
  rules: GradingRule[]
): { passedCount: number; totalCount: number; allPassed: boolean; results: GradingResult[] } {
  const results: GradingResult[] = rules.map((rule) => {
    if (rule.type === 'connectivity') {
      const { devices: simDevices, links: simLinks } = cloneState(devices, links);
      const targetDev = simDevices.find((d) => d.id === rule.to || d.name === rule.to);
      const targetIp = targetDev?.interfaces.find((i) => i.ip)?.ip ?? rule.to ?? '';
      const srcDev = simDevices.find((d) => d.id === rule.from || d.name === rule.from);

      if (!srcDev || !targetIp) {
        return {
          ruleId: rule.id,
          description: rule.description,
          passed: false,
          detail: 'ไม่พบอุปกรณ์ต้นทางหรือปลายทางในการตรวจสอบ',
        };
      }

      const proto = (rule.protocol ?? 'icmp').toUpperCase() as 'ICMP' | 'TCP' | 'UDP';
      const sim = simulatePacket(simDevices, simLinks, {
        protocol: proto,
        sourceDeviceId: srcDev.id,
        targetIp,
        targetPort: rule.port,
      });

      const isSuccess = sim.finalStatus === 'success';
      const expectedSuccess = rule.expected === 'success';
      const passed = expectedSuccess ? isSuccess : !isSuccess;

      return {
        ruleId: rule.id,
        description: rule.description,
        passed,
        detail: passed
          ? `ผ่าน (${sim.summary})`
          : `ไม่ผ่าน: คาดหวัง ${rule.expected}, แต่ผลลัพธ์คือ ${sim.finalStatus} (${sim.summary})`,
      };
    }

    if (rule.type === 'config_assert') {
      const dev = devices.find((d) => d.id === rule.targetDevice || d.name === rule.targetDevice);
      if (!dev) {
        return {
          ruleId: rule.id,
          description: rule.description,
          passed: false,
          detail: `ไม่พบอุปกรณ์ ${rule.targetDevice}`,
        };
      }

      let passed = false;
      let detail = '';

      switch (rule.assertType) {
        case 'has_acl_deny':
          passed = dev.aclRules.some((r) => r.action === 'deny');
          detail = passed ? 'พบกฎ ACL Deny แล้ว' : 'ยังไม่มีกฎ ACL Deny บนอุปกรณ์';
          break;
        case 'has_stateful_acl':
          passed = dev.aclRules.some((r) => r.stateful);
          detail = passed ? 'เปิดใช้งาน Stateful ACL แล้ว' : 'ยังไม่ได้เปิด Stateful Inspection บน ACL';
          break;
        case 'has_port_security':
          passed = dev.interfaces.some((i) => i.portSecurity?.enabled);
          detail = passed ? 'เปิดใช้งาน Port Security แล้ว' : 'ยังไม่ได้เปิด Port Security บนพอร์ตของ Switch';
          break;
        case 'has_syn_protection':
          passed = Boolean(dev.synFloodProtection);
          detail = passed ? 'เปิดใช้งาน SYN Flood Protection แล้ว' : 'ยังไม่ได้เปิด SYN Flood Protection';
          break;
        case 'has_vlan':
          passed = dev.interfaces.some((i) => i.vlan === Number(rule.expectedValue));
          detail = passed
            ? `พบพอร์ตใน VLAN ${rule.expectedValue} แล้ว`
            : `ยังไม่มีพอร์ตใน VLAN ${rule.expectedValue}`;
          break;
      }

      return {
        ruleId: rule.id,
        description: rule.description,
        passed,
        detail,
      };
    }

    if (rule.type === 'arp_clean') {
      const poisonedDevices = devices.filter((d) =>
        Object.values(d.arpTable).some((e) => e.isSpoofed)
      );
      const passed = poisonedDevices.length === 0;
      return {
        ruleId: rule.id,
        description: rule.description,
        passed,
        detail: passed
          ? 'ARP Cache ของทุกเครื่องสะอาดแล้ว'
          : `ยังพบ ARP Spoofed entry บน: ${poisonedDevices.map((d) => d.name).join(', ')}`,
      };
    }

    if (rule.type === 'port_security') {
      const targetDev = devices.find((d) => d.id === rule.targetDevice);
      const passed = Boolean(targetDev?.interfaces.some((i) => i.portSecurity?.enabled));
      return {
        ruleId: rule.id,
        description: rule.description,
        passed,
        detail: passed ? 'เปิด Port Security เรียบร้อย' : 'ยังไม่ได้เปิด Port Security',
      };
    }

    return {
      ruleId: rule.id,
      description: rule.description,
      passed: false,
      detail: 'Unknown rule type',
    };
  });

  const passedCount = results.filter((r) => r.passed).length;
  return {
    passedCount,
    totalCount: results.length,
    allPassed: results.length > 0 && passedCount === results.length,
    results,
  };
}
