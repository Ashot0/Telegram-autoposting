const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// Isolate application dependencies without connecting to MongoDB or Telegram.
module.exports = (relativePath, dependencies = {}) => {
	const filename = path.resolve(__dirname, '..', relativePath);
	const loaded = new Module(filename, module);
	loaded.filename = filename;
	loaded.paths = Module._nodeModulePaths(path.dirname(filename));
	const originalRequire = loaded.require.bind(loaded);
	loaded.require = (name) => Object.hasOwn(dependencies, name)
		? dependencies[name] : originalRequire(name);
	loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
	return loaded.exports;
};
