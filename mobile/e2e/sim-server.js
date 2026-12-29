// The example server of the simulator walk (sim-walk.sh): it knows nothing,
// the screens walked show the app's own sample data (src/lib/storeDemo.ts).
const http = require('http');
http.createServer((req, res) => {
  console.log(req.method, new URL(req.url, 'http://x').pathname);
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end('{"detail":"Not in this test"}');
}).listen(8787, '127.0.0.1');
