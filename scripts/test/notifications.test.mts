import assert from 'node:assert/strict';
import { interpretNotificationAccess } from '../../src/utils/notificationAccess.ts';

assert.deepEqual(interpretNotificationAccess({ status: 'granted', granted: true, canAskAgain: true }), {
  enabled: true,
  canPrompt: false,
});
assert.deepEqual(interpretNotificationAccess({ status: 'undetermined', granted: false, canAskAgain: true }), {
  enabled: false,
  canPrompt: true,
});
assert.deepEqual(interpretNotificationAccess({ status: 'denied', granted: false, canAskAgain: true }), {
  enabled: false,
  canPrompt: true,
});
assert.deepEqual(interpretNotificationAccess({ status: 'denied', granted: false, canAskAgain: false }), {
  enabled: false,
  canPrompt: false,
});
// Runtime permission granted, but notifications disabled in system settings.
assert.deepEqual(interpretNotificationAccess({ status: 'denied', granted: true, canAskAgain: true }), {
  enabled: false,
  canPrompt: false,
});
console.log('notifications OK');
