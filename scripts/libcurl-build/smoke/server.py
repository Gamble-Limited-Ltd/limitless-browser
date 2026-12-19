"""Smoke helper: static files + wsproxy bridge on :PORT, ClientHello capture on :PORT+1 (loopback only).
Usage: python3 -I server.py <dir-with-libcurl.js> [port]. Writes captures to <dir>/hello.json (hex of first TLS record)."""
import asyncio, json, sys, os
from aiohttp import web, WSMsgType

ROOT = os.path.abspath(sys.argv[1]); PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8700
CAP = []

async def hello(reader, writer):
    data = await reader.read(16384)
    CAP.append(data.hex())
    json.dump(CAP, open(os.path.join(ROOT, 'hello.json'), 'w'))
    writer.close()

async def wsproxy(req):
    host, port = req.match_info['hp'].rsplit(':', 1)
    if host not in ('127.0.0.1', 'localhost'):  # loopback only
        return web.Response(status=403)
    ws = web.WebSocketResponse(); await ws.prepare(req)
    r, w = await asyncio.open_connection(host, int(port))
    async def down():
        while (b := await r.read(65536)): await ws.send_bytes(b)
        await ws.close()
    t = asyncio.create_task(down())
    async for m in ws:
        if m.type == WSMsgType.BINARY: w.write(m.data); await w.drain()
        else: break
    w.close(); t.cancel(); return ws

app = web.Application()
app.router.add_get('/ws/{hp}', wsproxy)
app.router.add_static('/', ROOT)

async def main():
    await asyncio.start_server(hello, '127.0.0.1', PORT + 1)
    runner = web.AppRunner(app); await runner.setup()
    await web.TCPSite(runner, '127.0.0.1', PORT).start()
    print('ready', flush=True); await asyncio.Event().wait()
asyncio.run(main())
