const test = require('node:test');
const assert = require('node:assert/strict');
const loadMobile = require('../test-support/loadMobile.cjs');

test('background server synchronization never starts the pull-to-refresh spinner and suspends in background', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const slots = [], effects = [];
	let cursor = 0, event, streamSignal, appStateHandler, calls = 0;
	const changed = (old, deps) => !old || deps.some((value, index) => value !== old[index]);
	const hooks = {
		createContext: () => ({ Provider: 'Provider' }),
		useState(initial) { const index = cursor++; if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
			return [slots[index].value, (value) => { slots[index].value = typeof value === 'function' ? value(slots[index].value) : value; }]; },
		useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
		useCallback(fn, deps) { const index = cursor++; if (changed(slots[index]?.deps, deps)) slots[index] = { fn, deps }; return slots[index].fn; },
		useEffect(fn, deps) { const index = cursor++; if (changed(slots[index]?.deps, deps)) { slots[index]?.cleanup?.(); slots[index] = { deps }; effects.push(() => { slots[index].cleanup = fn(); }); } },
	};
	const appState = { currentState: 'active', addEventListener: (_name, fn) => { appStateHandler = fn; return { remove() {} }; } };
	const { ControlProvider } = loadMobile('mobile/src/control.tsx', {
		react: hooks, 'react-native': { AppState: appState },
		'expo-secure-store': { getItemAsync: async () => JSON.stringify({ baseUrl: 'https://control.invalid', token: 'secret' }) },
		'expo-file-system': {}, 'expo-sharing': {},
		'./events': { streamControl: (_credentials, onEvent, signal) => { event = onEvent; streamSignal = signal; return new Promise(() => {}); } },
		'./api': { normalizeAddress: (value) => value, ApiError: class extends Error {}, apiRequest: async (_credentials, _method, endpoint) => {
			calls++;
			return ({ '/status': { botReady: true }, '/metrics': {}, '/database': {}, '/queue': { tasks: [] }, '/scheduled': { tasks: [], total: 0 }, '/logs?after=0': { entries: [] } })[endpoint];
		} },
	});
	const render = () => { cursor = 0; return ControlProvider({ children: null }).props.value; };
	render(); while (effects.length) effects.shift()();
	await new Promise(setImmediate);
	let value = render(); while (effects.length) effects.shift()();
	assert.equal(typeof event, 'function');
	event('refresh', {}); t.mock.timers.tick(100);
	assert.equal(render().refreshing, false);
	await new Promise(setImmediate);
	const previous = calls;
	event('metrics', { cpuPercent: 5 });
	assert.equal(render().metrics.cpuPercent, 5); assert.equal(calls, previous);
	value = render(); const manual = value.refresh();
	assert.equal(render().refreshing, true);
	await manual; assert.equal(render().refreshing, false);
	appState.currentState = 'background'; appStateHandler('background');
	assert.equal(streamSignal.aborted, true);
});
