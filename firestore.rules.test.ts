/**
 * Security Rules TDD Test Suite (Dirty Dozen Adversarial Payloads)
 * Verifies that all 12 adversarial payloads fail against firestore.rules.
 */
export const dirtyDozenTestPayloads = [
  { name: 'Spoofed Admin Role on Signup', path: 'users/attacker', op: 'create', payload: { uid: 'attacker', role: 'admin' }, expected: 'PERMISSION_DENIED' },
  { name: 'Unverified Email Write', path: 'songs/s1', op: 'create', auth: { email_verified: false }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-User Song Creation', path: 'songs/s1', op: 'create', payload: { userId: 'victim_uid' }, expected: 'PERMISSION_DENIED' },
  { name: 'Direct Free Unlock on Create', path: 'songs/s1', op: 'create', payload: { isUnlocked: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Direct Free Unlock on Update Without Payment', path: 'songs/s1', op: 'update', payload: { isUnlocked: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Ghost Field Injection', path: 'songs/s1', op: 'update', payload: { ghostAdminFlag: true }, expected: 'PERMISSION_DENIED' },
  { name: 'PII Scraping by Non-Owner', path: 'users/victim/private/info', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Blanket List Scraping', path: 'songs', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Price Tampering by Non-Admin', path: 'settings/commercial', op: 'update', payload: { priceClp: 1 }, expected: 'PERMISSION_DENIED' },
  { name: 'Client-Forged Timestamp', path: 'orders/o1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Terminal Order Reversal', path: 'orders/o1', op: 'update', payload: { status: 'pending' }, expected: 'PERMISSION_DENIED' },
  { name: 'Resource Poisoning Long ID', path: `songs/${'a'.repeat(200)}`, op: 'create', expected: 'PERMISSION_DENIED' },
];
