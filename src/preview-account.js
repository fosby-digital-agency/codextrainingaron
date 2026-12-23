import { readFile } from 'node:fs';
import { promisify } from 'node:util';
import { setAccount } from './preview-auth.js';

try {
  const password = await promisify(readFile)(0, 'utf8');
  await setAccount(process.argv[2] ?? '', password);
  console.log('Preview account saved. Any previous preview sessions have been revoked.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
