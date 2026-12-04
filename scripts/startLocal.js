const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const localEnvPath = path.resolve(__dirname, '..', '.env.local');
if (!fs.existsSync(localEnvPath)) {
  console.error('Create backend .env.local from .env.local.example before starting local development.');
  process.exit(1);
}

const localConfig = dotenv.parse(fs.readFileSync(localEnvPath));
if (!localConfig.MONGO_URI?.trim() || !localConfig.JWT_SECRET?.trim()) {
  console.error('Backend .env.local must define MONGO_URI and JWT_SECRET.');
  process.exit(1);
}

dotenv.config({ path: localEnvPath, override: true });
process.env.EDUMANAGE_ENV_FILE = localEnvPath;
process.env.NODE_ENV = process.env.NODE_ENV || 'development';

require('../app');
