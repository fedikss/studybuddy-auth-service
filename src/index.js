'use strict';

const { createServer } = require('./server');
const { createAccounts } = require('./accounts');

if (process.env.NODE_ENV === 'production' && (!process.env.AUTH_SECRET || !process.env.INTERNAL_KEY)) {
  process.stderr.write('В production нужно задать AUTH_SECRET и INTERNAL_KEY\n');
  process.exit(1);
}

const port = Number(process.env.PORT || 4001);
const accounts = createAccounts({ file: process.env.DATA_FILE || null });
const server = createServer({ accounts }).listen(port, () => {
  process.stdout.write(`auth-service слушает порт ${port}${process.env.DATA_FILE ? `, база ${process.env.DATA_FILE}` : ' (данные в памяти)'}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => {
    accounts.close();
    process.exit(0);
  }));
}
