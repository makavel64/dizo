// seedAdmin.js
// Usage: node seedAdmin.js <username> <password>
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('Usage: node seedAdmin.js <username> <password>');
  process.exit(1);
}
const [user, pass] = args;
const hash = bcrypt.hashSync(pass, 10);
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const adminFile = path.join(dataDir, 'admin.json');
fs.writeFileSync(adminFile, JSON.stringify({ user, hash }, null, 2), 'utf8');
console.log('Wrote admin credentials to', adminFile);
