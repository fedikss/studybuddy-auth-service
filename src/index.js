'use strict';

const { createServer } = require('./server');
const { createAccounts } = require('./accounts');

if (process.env.NODE_ENV === 'production' && (!process.env.AUTH_SECRET || !process.env.INTERNAL_KEY)) {
  process.stderr.write('В production нужно задать AUTH_SECRET и INTERNAL_KEY\n');
  process.exit(1);
}

const port = Number(process.env.PORT || 4001);
createServer({ accounts: createAccounts({ file: process.env.DATA_FILE || null }) }).listen(port, () => {
  process.stdout.write(`auth-service слушает порт ${port}\n`);
});
