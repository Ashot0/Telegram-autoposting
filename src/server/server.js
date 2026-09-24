const express = require('express');
const { PORT, CONTROL_API_TOKEN } = require('../config');
const botRouter = require('./botServer');
const createControlRouter = require('./controlRouter');

const app = express();

app.use(express.json());
app.use('/bot', botRouter);

function startServer(controls) {
	if (CONTROL_API_TOKEN) {
		app.use('/api/control', createControlRouter(CONTROL_API_TOKEN, controls));
	} else {
		console.warn('[CONTROL] API disabled: set CONTROL_API_TOKEN to enable remote control');
	}
	app.listen(PORT, () => {
		console.log(`[START] Server is running on port ${PORT}`);
	});
}

module.exports = { startServer };
