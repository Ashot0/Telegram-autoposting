const { EventEmitter } = require('node:events');
const events = new EventEmitter();
events.setMaxListeners(0);
module.exports = events;
