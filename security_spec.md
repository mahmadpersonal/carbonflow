# CarbonFlow Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/projects/{projectId}` document belongs to a single `ownerId` matching `request.auth.uid`. Users cannot read, list, create, update, or delete projects owned by any other user.
2. **Verified Identity**: All read and write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Timestamps**: `ownerId`, `uid`, and `createdAt` cannot be modified after document creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Path ID Poisoning Protection**: All document ID path parameters (`userId`, `settingId`, `projectId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. **PII & Secret Isolation**: User profiles (`/users/{userId}`) and integration settings (`/users/{userId}/settings/{settingId}`) are strictly readable and writable only by the owning user. Raw API keys and OAuth tokens are never stored in Firestore.
6. **Strict Field Allowlists**: Both `create` and `update` operations validate exact key allowlists (`hasOnly` / `affectedKeys().hasOnly(...)`) to reject shadow fields or injection payloads.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Project Read**: `GET /projects/proj-1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Project Create**: `CREATE /projects/proj-1` with `email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Project Read**: `GET /projects/proj-other` where `resource.data.ownerId != auth.uid` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Project List (Unfiltered)**: `LIST /projects` without `where('ownerId', '==', auth.uid)` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /projects/proj-1` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Project Create**: `CREATE /projects/proj-1` including `"isAdmin": true` -> `PERMISSION_DENIED`.
7. **Ownership Hijack on Update**: `UPDATE /projects/proj-1` changing `ownerId` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Spoofing**: `CREATE /projects/proj-1` with `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: `CREATE /projects/invalid..id/with/slashes` or 1.5KB ID -> `PERMISSION_DENIED`.
10. **Invalid Status Enum Injection**: `UPDATE /projects/proj-1` with `status: "hacked_status"` -> `PERMISSION_DENIED`.
11. **Cross-User Profile PII Read**: `GET /users/victim-uid` as `attacker-uid` -> `PERMISSION_DENIED`.
12. **Shadow Field on Integration Settings**: `UPDATE /users/uid/settings/integrations` adding `"rawApiKey": "sk-123"` -> `PERMISSION_DENIED`.
