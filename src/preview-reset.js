import { issueResetCode } from './preview-auth.js';

try {
  if (!process.stdout.isTTY) throw new Error('Generate the reset code in an interactive Coder terminal.');
  console.log(await issueResetCode());
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
