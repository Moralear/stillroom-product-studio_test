import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { POST as upload } from './api/upload.js';
import { POST as generate } from './api/generate.js';
import { GET as image } from './api/image.js';

const root = fileURLToPath(new URL('./public/',import.meta.url));
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm'};
const port = Number(process.env.PORT || 4173);
const handlers = {'POST /api/upload':upload,'POST /api/generate':generate,'GET /api/image':image};
const server = http.createServer(async (incoming,outgoing) => {
  try {
    const url = new URL(incoming.url,'http://'+incoming.headers.host);
    const handler = handlers[incoming.method + ' ' + url.pathname];
    if (handler) {
      const abort = new AbortController();
      outgoing.on('close',() => { if (!outgoing.writableEnded) abort.abort(); });
      const req = new Request(url,{method:incoming.method,headers:incoming.headers,signal:abort.signal,...(incoming.method === 'POST' ? {body:Readable.toWeb(incoming),duplex:'half'} : {})});
      const res = await handler(req);
      outgoing.writeHead(res.status,Object.fromEntries(res.headers));
      if (res.body) Readable.fromWeb(res.body).on('error',() => outgoing.destroy()).pipe(outgoing);
      else outgoing.end();
    } else {
      if (incoming.method !== 'GET' && incoming.method !== 'HEAD') { outgoing.writeHead(405).end(); return; }
      const file = path.resolve(root,'.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!file.startsWith(root)) { outgoing.writeHead(404).end(); return; }
      const body = await readFile(file);
      outgoing.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream','X-Content-Type-Options':'nosniff'});
      outgoing.end(incoming.method === 'HEAD' ? undefined : body);
    }
  } catch { if (!outgoing.headersSent) outgoing.writeHead(404); outgoing.end(); }
});
server.listen(port,'127.0.0.1',() => console.log('Stillroom is running at http://127.0.0.1:'+port));
