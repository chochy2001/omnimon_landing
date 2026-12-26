// One `astro preview` of this checkout for a browser test file.
import { spawn } from 'bun';
import { createServer, type AddressInfo } from 'node:net';

// A port nobody holds right now. A fixed one is shared with every other run on
// the same machine, and the readiness probe would accept a neighbour's server.
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

// astro preview can run as a detached daemon, which outlives the spawned process.
async function stopDaemon(): Promise<void> {
  await spawn({ cmd: ['bun', 'run', 'astro', 'preview', 'stop'], cwd: process.cwd(), stdout: 'ignore', stderr: 'ignore' }).exited;
}

export async function startPreview(): Promise<{ origin: string; stop: () => Promise<void> }> {
  await stopDaemon();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn({
    cmd: ['bun', 'run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    cwd: process.cwd(),
    stdout: 'ignore',
    stderr: 'ignore',
  });
  const stop = async () => {
    server.kill();
    await server.exited;
    await stopDaemon();
  };

  // A non-zero exit means it could not serve: whatever answers there is not ours.
  for (let attempt = 0; attempt < 300 && !server.exitCode; attempt += 1) {
    try {
      if ((await fetch(origin)).ok) return { origin, stop };
    } catch {
      // not listening yet
    }
    await Bun.sleep(100);
  }
  await stop();
  throw new Error('Astro preview did not become ready');
}
