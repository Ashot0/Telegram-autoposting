const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('../mobile/node_modules/typescript');

module.exports = function loadMobile(relativePath, dependencies = {}) {
	const filename = path.resolve(__dirname, '..', relativePath);
	const loaded = new Module(filename, module);
	loaded.filename = filename;
	loaded.paths = Module._nodeModulePaths(path.dirname(filename));
	const originalRequire = loaded.require.bind(loaded);
	loaded.require = (name) => {
		if (Object.hasOwn(dependencies, name)) return dependencies[name];
		if (name.startsWith('.')) for (const suffix of ['.ts', '.tsx']) {
			const target = path.resolve(path.dirname(filename), name + suffix);
			if (fs.existsSync(target)) return loadMobile(target, dependencies);
		}
		return originalRequire(name);
	};
	const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
		fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
	});
	loaded._compile(outputText, filename);
	return loaded.exports;
};
