const { IncomingMessage, ServerResponse } = require('node:http');
const { Duplex } = require('node:stream');

// Exercise the real Express middleware stack without opening a listening port.
module.exports = (app, url, options = {}) => new Promise((resolve, reject) => {
	const socket = new Duplex({ read() {}, write(_chunk, _encoding, callback) { callback(); } });
	const req = new IncomingMessage(socket);
	req.url = url;
	req.method = options.method || 'GET';
	req.headers = Object.fromEntries(Object.entries(options.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
	if (options.body) req.headers['content-length'] = Buffer.byteLength(options.body);
	const res = new ServerResponse(req);
	const chunks = [];
	res.write = (chunk) => { chunks.push(Buffer.from(chunk)); return true; };
	res.end = (chunk) => {
		if (chunk) chunks.push(Buffer.from(chunk));
		resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.getHeaders() }));
		return res;
	};
	app.handle(req, res, (error) => reject(error || new Error(`Unhandled route: ${url}`)));
	if (options.body) req.push(options.body);
	req.push(null);
});
