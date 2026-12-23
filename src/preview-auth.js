import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const directory = new URL('../.preview/', import.meta.url);
const accountFile = new URL('account.json', directory);
const resetFile = new URL('reset.json', directory);
const lock = new URL('account-lock/', directory);
const derive = promisify(scrypt);

export async function prepareAccountStore() {
  await mkdir(directory, { mode: 0o700, recursive: true });
  const stat = await lstat(directory);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()) {
    throw new Error('.preview must be a private directory owned by the current user');
  }
}

function hash(password, salt) {
  return derive(password, Buffer.from(salt, 'hex'), 32, {
    N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024,
  });
}

const digest = value => createHash('sha256').update(value).digest();

export function validPassword(password) {
  return typeof password === 'string' && password.length <= 256 && [...password].length >= 15;
}

async function updateStore(action) {
  await mkdir(lock, { mode: 0o700 });
  try {
    return await action();
  } finally {
    await rmdir(lock);
  }
}

async function saveRecord(file, record) {
  const pending = new URL(randomBytes(16).toString('hex') + '.tmp', directory);
  await writeFile(pending, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
  await rename(pending, file);
}

async function newAccount(email, password) {
  const id = randomBytes(16).toString('hex');
  const salt = randomBytes(16).toString('hex');
  const verifier = (await hash(password, salt)).toString('hex');
  return { id, email: email.toLowerCase(), salt, verifier };
}

export async function setAccount(email, password) {
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid email address.');
  }
  if (!validPassword(password)) throw new Error('Choose a password with at least 15 characters.');
  await prepareAccountStore();
  const account = await newAccount(email, password);
  await updateStore(() => saveRecord(accountFile, account));
}

export async function issueResetCode() {
  await prepareAccountStore();
  return updateStore(async () => {
    const account = await readAccount();
    if (!account) throw new Error('Create a preview account first.');
    const code = randomBytes(24).toString('base64url');
    await saveRecord(resetFile, {
      accountId: account.id, digest: digest(code).toString('hex'), expiresAt: Date.now() + 10 * 60_000,
    });
    return code;
  });
}

async function matchingReset(email, code) {
  const account = await readAccount();
  if (!account || email.toLowerCase() !== account.email) return null;
  try {
    const reset = JSON.parse(await readFile(resetFile, 'utf8'));
    if (reset.accountId !== account.id || Date.now() >= reset.expiresAt ||
        !timingSafeEqual(digest(code), Buffer.from(reset.digest, 'hex'))) return null;
    return account;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

export async function resetPassword(email, code, password) {
  const account = await matchingReset(email, code);
  if (!account) return false;
  const replacement = await newAccount(account.email, password);
  return updateStore(async () => {
    if ((await matchingReset(email, code))?.id !== account.id) return false;
    await saveRecord(accountFile, replacement);
    return true;
  });
}

export async function readAccount() {
  try {
    return JSON.parse(await readFile(accountFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

export async function verifyCredentials(email, password) {
  const account = await readAccount();
  if (!account) return null;
  const candidate = await hash(password, account.salt);
  const matches = timingSafeEqual(candidate, Buffer.from(account.verifier, 'hex'));
  return matches && email.toLowerCase() === account.email ? account : null;
}
