/**
 * CarbonFlow Firestore Security Rules Specification Tests (Dirty Dozen)
 * Run against @firebase/rules-unit-testing when local Firestore emulator is available.
 */
export const DIRTY_DOZEN_CASES = [
  { name: '01_unauthenticated_read', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '02_unverified_email_create', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '03_cross_tenant_read', path: 'projects/proj-other', expected: 'PERMISSION_DENIED' },
  { name: '04_unfiltered_list', path: 'projects', expected: 'PERMISSION_DENIED' },
  { name: '05_owner_spoofing_create', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '06_shadow_field_create', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '07_ownership_hijack_update', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '08_backdated_timestamp', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '09_path_id_poisoning', path: 'projects/bad..id', expected: 'PERMISSION_DENIED' },
  { name: '10_invalid_status_enum', path: 'projects/proj-1', expected: 'PERMISSION_DENIED' },
  { name: '11_cross_user_pii_read', path: 'users/victim-uid', expected: 'PERMISSION_DENIED' },
  { name: '12_shadow_secret_field', path: 'users/uid/settings/integrations', expected: 'PERMISSION_DENIED' },
] as const;
