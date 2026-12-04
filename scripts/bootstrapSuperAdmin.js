const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const localMode = process.argv.includes('--local');
const remoteMode = process.argv.includes('--remote');
if (localMode === remoteMode) {
  throw new Error('Choose exactly one bootstrap target: --local or --remote.');
}
const envPath = localMode
  ? path.resolve(__dirname, '..', '.env.local')
  : process.env.EDUMANAGE_ENV_FILE || '.env';
let mongoose;

async function main() {
  if (localMode && !fs.existsSync(envPath)) {
    throw new Error('Create backend .env.local from .env.local.example before bootstrapping locally.');
  }
  const env = dotenv.config({ path: envPath, override: localMode });
  if (env.error) throw new Error(`Could not load the requested environment file: ${envPath}`);
  if (remoteMode && process.env.BOOTSTRAP_REMOTE_CONFIRMED !== 'true') {
    throw new Error('Set BOOTSTRAP_REMOTE_CONFIRMED=true only after verifying the remote database target.');
  }

  mongoose = require('mongoose');
  const User = require('../models/User');
  const { runWithTenantContext } = require('../utils/tenantContext');
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME?.trim();
  if (!process.env.MONGO_URI || !process.env.JWT_SECRET || !email || !name || !password || password.length < 14) {
    throw new Error('Set MONGO_URI, JWT_SECRET, SUPER_ADMIN_EMAIL, SUPER_ADMIN_NAME, and a SUPER_ADMIN_PASSWORD of at least 14 characters.');
  }
  await mongoose.connect(process.env.MONGO_URI);
  await runWithTenantContext({ role: 'super_admin', bypassTenant: true }, async () => {
    if (await User.exists({ role: 'super_admin' })) {
      throw new Error('A Super Admin already exists. Use the Super Admin UI to manage accounts.');
    }
    if (await User.exists({ email, schoolId: { $exists: true } })) {
      throw new Error('The Super Admin email must be different from every school account email.');
    }
    await User.create({ name, email, password, role: 'super_admin', isActive: true });
  });
  console.log(`Super Admin ${email} created. Credentials were not printed.`);
}

main()
  .catch((error) => {
    console.error(`Super Admin bootstrap failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose?.connection.readyState) await mongoose.disconnect();
  });
