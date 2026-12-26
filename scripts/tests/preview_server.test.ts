// The browser tests share their CI machine with other runs. Whoever holds the
// ports they used to hardcode (4328, 4329) must not end up being tested.
import { expect, test } from 'bun:test';
import { createServer, type Server } from 'node:http';
import { startPreview } from './preview_server';

function neighbourOn(port: number): Promise<Server | null> {
  const server = createServer((_req, res) => res.end('another run'));
  return new Promise((resolve) => {
    // Already taken by a real neighbour: that serves the purpose too.
    server.once('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

test('the preview serves this checkout while a neighbour holds the old fixed ports', async () => {
  const neighbours = [await neighbourOn(4328), await neighbourOn(4329)];
  try {
    const preview = await startPreview();
    try {
      const html = await (await fetch(preview.origin)).text();
      expect(html).toContain('name="omnimon-build"');
    } finally {
      await preview.stop();
    }
  } finally {
    for (const neighbour of neighbours) neighbour?.close();
  }
}, 60_000);
