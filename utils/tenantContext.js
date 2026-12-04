const { AsyncLocalStorage } = require('async_hooks');

const tenantStorage = new AsyncLocalStorage();

function runWithTenantContext(context, callback) {
  return tenantStorage.run(context, callback);
}

function getTenantContext() {
  return tenantStorage.getStore();
}

function tenantEnforcementEnabled() {
  return process.env.TENANCY_ENFORCEMENT_ENABLED === 'true';
}

module.exports = { runWithTenantContext, getTenantContext, tenantEnforcementEnabled };
