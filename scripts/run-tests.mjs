// หน้าที่: รันเทสใน tests/local ทั้งหมดด้วยคำสั่งเดียว (npm test) บนฐานข้อมูลจำลองในเครื่อง ไม่แตะ Cloudflare จริง
// ใช้: npm test            รันทั้งหมด
//      npm test -- auth    รันเฉพาะไฟล์ที่ชื่อมีคำว่า auth
import { spawn, spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// ต้องเตรียมเบราว์เซอร์ เซิร์ฟเวอร์ หรือไฟล์ข้อมูลเองก่อน จึงรันแยก
const MANUAL = /browser|real-flow|rehearsal|fixture-server|production-quota-readiness/;
const TIMEOUT_MS = 120_000;

const filter = process.argv[2] || '';
const tests = (await readdir(new URL('../tests/local/', import.meta.url)))
  .filter((name) => name.endsWith('.mjs') && !MANUAL.test(name) && name.includes(filter))
  .sort();
if (!tests.length) {
  console.error(`No test matches "${filter}"`);
  process.exit(1);
}

// Miniflare มีโปรเซสลูก (workerd) จึงต้องปิดทั้งกลุ่มเมื่อค้าง
function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)]);
  else process.kill(-child.pid, 'SIGKILL');
}

function run(name) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [`tests/local/${name}`], { cwd: root, detached: process.platform !== 'win32' });
    let output = '';
    let timedOut = false;
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && !timedOut, output, timedOut });
    });
  });
}

const started = Date.now();
const failed = [];
for (const name of tests) {
  const result = await run(name);
  if (result.ok) continue;
  failed.push(name);
  console.log(`FAIL ${name}${result.timedOut ? ' (timeout)' : ''}`);
  console.log(result.output.split('\n').slice(-20).join('\n'));
}
console.log(`${tests.length - failed.length} passed, ${failed.length} failed, ${Math.round((Date.now() - started) / 1000)}s`);
process.exit(failed.length ? 1 : 0);
