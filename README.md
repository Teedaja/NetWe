# NetSec Lab

Interactive Network & Security Engineering Simulator สำหรับการเรียนการสอนระดับมหาวิทยาลัย รองรับการใช้งานบน Desktop และ iPad (Touch-First & PWA)

## ความสามารถหลัก
- **Interactive Topology & Fault Injection:** วาดและเชื่อมต่ออุปกรณ์ (PC, Server, Switch, Router, Firewall, Attacker), จำลองสายขาด (Cut/Restore Link), รองรับ Tap-to-Connect บน iPad
- **Real-time & Step-by-Step Simulation:** ดูการเดินทางของ Packet ทีละ Hop พร้อมตรวจสอบ Header ทุกระดับ (L2 Ethernet, L3 IPv4, L4 TCP/UDP, L7 Payload)
- **Security Engineering Labs:**
  - Stateless & Stateful Firewall ACL
  - NAT (DNAT / SNAT) & DMZ Segmentation
  - Port Scanning (`nmap`), ARP Spoofing (MITM) & Port Security, TCP SYN Flood & SYN Cookies
- **Virtual CLI + iPad Quick-Command Bar:** รองรับ `ipconfig`, `ping`, `curl`, `nmap`, `arp -a`, `arp -d`, `show acl`, `netstat`, `arp-spoof`, `syn-flood`
- **Extensible Lab System:** เพิ่มโจทย์ใหม่ในอนาคตได้ทันทีผ่านไฟล์ `.netlab.json` และ `public/labs/manifest.json` โดยไม่ต้องแก้ไขโค้ดโปรแกรม

## การ Deploy ขึ้น GitHub Pages
1. สร้าง Repository ใหม่บน GitHub (เช่น `netsec-lab`)
2. อัปโหลดโค้ดทั้งหมดขึ้น Branch `main`
3. ไปที่ **Settings → Pages → Source** แล้วเลือก **GitHub Actions**
4. ระบบจะรัน Test + Build และ Deploy อัตโนมัติผ่าน `.github/workflows/deploy.yml`

## การเพิ่มโจทย์ใหม่ในอนาคต
1. สร้างหรือ Export ไฟล์โจทย์ `.netlab.json` จากปุ่ม **Labs** ในโปรแกรม
2. นำไฟล์ไปวางใน `public/labs/` แล้วเพิ่มรายการใน `public/labs/manifest.json`
3. Push ขึ้น GitHub — เว็บจะอัปเดตโจทย์ใหม่ให้อัตโนมัติ
