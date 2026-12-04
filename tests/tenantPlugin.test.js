const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const tenantPlugin = require('../models/tenantPlugin');
const { runWithTenantContext } = require('../utils/tenantContext');

const schema = new mongoose.Schema({ label: String });
schema.plugin(tenantPlugin);
const TenantProbe = mongoose.models.TenantIsolationProbe
  || mongoose.model('TenantIsolationProbe', schema);

function runPreHook(operation, target, context) {
  return runWithTenantContext(context, () => new Promise((resolve, reject) => {
    schema.s.hooks.execPre(operation, target, [target], (error) => {
      if (error) reject(error);
      else resolve();
    });
  }));
}

async function withEnforcement(callback) {
  const previous = process.env.TENANCY_ENFORCEMENT_ENABLED;
  process.env.TENANCY_ENFORCEMENT_ENABLED = 'true';
  try {
    await callback();
  } finally {
    if (previous === undefined) delete process.env.TENANCY_ENFORCEMENT_ENABLED;
    else process.env.TENANCY_ENFORCEMENT_ENABLED = previous;
  }
}

test('scopes tenant queries to the authenticated school', async () => {
  await withEnforcement(async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const query = TenantProbe.find({ label: 'record' });
    await runPreHook('find', query, { role: 'tenant', schoolId: String(schoolId) });
    const filter = query.getQuery();
    assert.equal(filter.$and[0].label, 'record');
    assert.equal(filter.$and[1].schoolId.toString(), schoolId.toString());
  });
});

test('does not allow tenant updates to reassign school ownership', async () => {
  await withEnforcement(async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const query = TenantProbe.updateOne(
      { label: 'record' },
      { $set: { label: 'updated', schoolId: new mongoose.Types.ObjectId() } },
    );
    await runPreHook('updateOne', query, { role: 'tenant', schoolId: String(schoolId) });
    assert.equal(query.getQuery().$and[1].schoolId.toString(), schoolId.toString());
    assert.equal(Object.hasOwn(query.getUpdate().$set, 'schoolId'), false);
  });
});

test('scopes tenant aggregation pipelines before grouping', async () => {
  await withEnforcement(async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const aggregate = TenantProbe.aggregate([{ $group: { _id: '$label' } }]);
    await runPreHook('aggregate', aggregate, { role: 'tenant', schoolId: String(schoolId) });
    assert.equal(aggregate.pipeline()[0].$match.schoolId.toString(), schoolId.toString());
  });
});

test('requires tenant context for school data queries', async () => {
  await withEnforcement(async () => {
    await assert.rejects(
      runPreHook('find', TenantProbe.find({}), undefined),
      /Tenant context is required/,
    );
  });
});

test('allows an explicit Super Admin tenant bypass', async () => {
  await withEnforcement(async () => {
    const query = TenantProbe.find({ label: 'global' });
    await runPreHook('find', query, { role: 'super_admin', bypassTenant: true });
    assert.deepEqual(query.getQuery(), { label: 'global' });
  });
});
