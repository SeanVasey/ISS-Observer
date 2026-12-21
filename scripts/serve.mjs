// Older local setup instructions use this entry point and port 5173.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { port: Number(process.env.PORT || 5173) }
});
await server.listen();
server.printUrls();
