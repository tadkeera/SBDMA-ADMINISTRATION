/**
 * Local permissions — Deny by default, workflow aids only.
 * NOT secure authentication.
 */

export type Capability =
  | 'shipments:create' | 'shipments:view' | 'shipments:edit'
  | 'documents:verify' | 'documents:receive'
  | 'inspection:create' | 'samples:create' | 'samples:transfer'
  | 'lab:report' | 'lab:retest_decide'
  | 'temperature:record' | 'quarantine:create' | 'quarantine:release' | 'quarantine:visit'
  | 'clearance:temp_issue' | 'clearance:final_issue' | 'clearance:sign' | 'clearance:approve'
  | 'case:close' | 'reports:view' | 'backup:export' | 'backup:import'
  | 'settings:manage'
  | 'transport:create' | 'transport:view' | 'transport:approve' | 'transport:dispatch' | 'transport:receive' | 'transport:inspect';

export interface RoleDef {
  code: string;
  labelAr: string;
  labelEn: string;
  capabilities: Capability[];
}

export const ROLES: RoleDef[] = [
  { code: 'CORRESPONDENCE_CLERK', labelAr: 'موظف مراسلات', labelEn: 'Correspondence Clerk', capabilities: ['shipments:view'] },
  { code: 'DIRECTOR_SECRETARY', labelAr: 'سكرتير المدير', labelEn: "Director's Secretary", capabilities: ['shipments:view'] },
  { code: 'AUTHORITY_DIRECTOR', labelAr: 'مدير الهيئة', labelEn: 'Authority Director', capabilities: ['shipments:view','clearance:approve','case:close','reports:view'] },
  { code: 'CONTROL_DUTY_OFFICER', labelAr: 'ضابط مناوبة الرقابة', labelEn: 'Control Duty Officer', capabilities: ['shipments:create','shipments:view','shipments:edit','documents:receive','documents:verify','reports:view','transport:create','transport:view'] },
  { code: 'CONTROL_INSPECTOR', labelAr: 'مفتش رقابة', labelEn: 'Control Inspector', capabilities: ['shipments:view','inspection:create','samples:create','samples:transfer','temperature:record','quarantine:create','quarantine:visit','reports:view','transport:inspect','transport:view'] },
  { code: 'CONTROL_DIRECTOR', labelAr: 'مدير الرقابة', labelEn: 'Control Director', capabilities: ['shipments:view','shipments:edit','documents:verify','clearance:sign','clearance:temp_issue','quarantine:release','reports:view','backup:export','transport:approve','transport:dispatch','transport:view'] },
  { code: 'LAB_STAFF', labelAr: 'موظف مختبر', labelEn: 'Lab Staff', capabilities: ['shipments:view','lab:report','reports:view'] },
  { code: 'LAB_SUPERVISOR', labelAr: 'مشرف مختبر', labelEn: 'Lab Supervisor', capabilities: ['shipments:view','lab:report','lab:retest_decide','reports:view'] },
  { code: 'ARCHIVE_OFFICER', labelAr: 'موظف أرشيف', labelEn: 'Archive Officer', capabilities: ['shipments:view','reports:view','backup:export'] },
  { code: 'COMPANY_REP', labelAr: 'مندوب شركة', labelEn: 'Company Rep', capabilities: ['shipments:view'] },
  { code: 'ADMIN', labelAr: 'مسؤول نظام', labelEn: 'System Admin', capabilities: ['shipments:create','shipments:view','shipments:edit','documents:verify','documents:receive','inspection:create','samples:create','samples:transfer','lab:report','lab:retest_decide','temperature:record','quarantine:create','quarantine:release','quarantine:visit','clearance:temp_issue','clearance:final_issue','clearance:sign','clearance:approve','case:close','reports:view','backup:export','backup:import','settings:manage','transport:create','transport:view','transport:approve','transport:dispatch','transport:receive','transport:inspect'] },
];

export function hasCapability(roleCode: string, cap: Capability): boolean {
  const role = ROLES.find((r) => r.code === roleCode);
  if (!role) return false;
  return role.capabilities.includes(cap);
}

export function requireCapability(roleCode: string, cap: Capability): void {
  if (!hasCapability(roleCode, cap)) throw new Error(`صلاحية مرفوضة: ${cap} للدور ${roleCode}`);
}
