const test = require('node:test');
const assert = require('node:assert/strict');
const tenantUploadGuard = require('../middleware/tenantUploadGuard');

test('blocks public uploads when tenant enforcement is enabled', () => {
  const previous = process.env.TENANCY_ENFORCEMENT_ENABLED;
  process.env.TENANCY_ENFORCEMENT_ENABLED = 'true';
  let statusCode;
  let body;
  try {
    tenantUploadGuard({}, {
      status(code) {
        statusCode = code;
        return this;
      },
      json(value) {
        body = value;
      },
    }, () => assert.fail('Public upload middleware must not continue.'));
    assert.equal(statusCode, 403);
    assert.equal(body.success, false);
  } finally {
    if (previous === undefined) delete process.env.TENANCY_ENFORCEMENT_ENABLED;
    else process.env.TENANCY_ENFORCEMENT_ENABLED = previous;
  }
});

test('preserves legacy public uploads while tenant enforcement is disabled', () => {
  const previous = process.env.TENANCY_ENFORCEMENT_ENABLED;
  delete process.env.TENANCY_ENFORCEMENT_ENABLED;
  let continued = false;
  try {
    tenantUploadGuard({}, {}, () => {
      continued = true;
    });
    assert.equal(continued, true);
  } finally {
    if (previous !== undefined) process.env.TENANCY_ENFORCEMENT_ENABLED = previous;
  }
});
