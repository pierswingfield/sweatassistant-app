// The background poller and calendar rely on node-cron actually firing tasks.
const assert = require('node:assert/strict');
const cron = require('node-cron');

async function main() {
  for (const expression of ['* * * * *', '*/15 * * * *', '25 */6 * * *', '40 3 * * *', '0 */3 * * *']) {
    assert.equal(cron.validate(expression), true, `invalid background schedule: ${expression}`);
  }
  let fired = 0;
  const task = cron.schedule('* * * * * *', () => { fired++; });
  try {
    assert.ok(task.getNextRun() instanceof Date, 'scheduled task has a next run');
    const deadline = Date.now() + 5000;
    while (!fired && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
    assert.ok(fired > 0, 'scheduled task fired');
    task.stop();
    const atStop = fired;
    await new Promise(resolve => setTimeout(resolve, 1200));
    assert.equal(fired, atStop, 'stopped task does not fire again');
  } finally {
    task.destroy();
  }
  console.log('PASS cron runtime: background expressions valid, task fires and stops');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
