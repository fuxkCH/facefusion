const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'facefusion', 'uis', 'assets', 'bilingual.js');
const scriptSource = fs.readFileSync(scriptPath, 'utf8');


function createStorage(initial) {
	const data = new Map(Object.entries(initial || {}));
	return {
		getItem(key) {
			return data.has(key) ? data.get(key) : null;
		},
		setItem(key, value) {
			data.set(key, String(value));
		},
		removeItem(key) {
			data.delete(key);
		}
	};
}


function loadBilingual(options = {}) {
	const timers = new Map();
	const warnings = [];
	let nextTimerId = 1;
	const storage = createStorage(options.storage);
	let mutation;
	const window = {
		__FF_HELP_DRAWER__: options.drawer,
		localStorage: storage,
		navigator: { language: options.navigatorLanguage || 'zh-CN' },
		__FF_DOM_ZH__: {},
		__FF_I18N_TEST_HOOK__: true,
		setTimeout(fn) {
			const id = nextTimerId++;
			timers.set(id, fn);
			return id;
		},
		clearTimeout(id) {
			timers.delete(id);
		},
		setInterval() {
			return 0;
		},
		clearInterval() {}
	};
	const document = {
		readyState: options.readyState || 'loading',
		body: options.body || null,
		addEventListener() {},
		querySelector(selector) {
			if (selector === '#ff-help-content-en' || selector === '#ff-help-content-zh') {
				return options.helpNodes ? options.helpNodes[selector] : null;
			}
			return options.stubDom ? {} : null;
		},
		querySelectorAll() {
			return [];
		}
	};
	const context = {
		window,
		document,
		Node: { ELEMENT_NODE: 1, TEXT_NODE: 3, DOCUMENT_FRAGMENT_NODE: 11 },
		MutationObserver: class { constructor(fn) { mutation = fn; } observe() {} },
		NodeFilter: { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
		performance: { getEntriesByType: () => [] },
		console: {
			warn: (...args) => warnings.push(args.map(String).join(' ')),
			log() {},
			error: (...args) => warnings.push(args.map(String).join(' '))
		}
	};
	vm.createContext(context);
	vm.runInContext(scriptSource, context, { filename: scriptPath });
	return {
		hook: window.__FF_I18N_TEST_HOOK__,
		storage,
		warnings,
		mutate() { mutation([]); },
		runTimers() {
			const pending = [...timers.values()];
			timers.clear();
			pending.forEach((fn) => fn());
		}
	};
}


test('help language visibility follows locale without replacing content', () => {
	const en = { style: {}, textContent: 'English guide' };
	const zh = { style: {}, textContent: '中文帮助' };
	const env = loadBilingual({ helpNodes: { '#ff-help-content-en': en, '#ff-help-content-zh': zh } });
	env.hook.setLocale('zh-CN');
	assert.equal(en.style.display, 'none');
	assert.equal(zh.style.display, '');
	env.hook.setLocale('en');
	assert.equal(en.style.display, '');
	assert.equal(zh.style.display, 'none');
	assert.equal(en.textContent, 'English guide');
	assert.equal(zh.textContent, '中文帮助');
});

test('drawer chrome follows startup locale, top toggle, Settings and late-mount mutations', () => {
	const calls = [];
	const env = loadBilingual({
		readyState: 'complete', stubDom: true, body: {}, navigatorLanguage: 'en-US',
		drawer: { syncLocale(locale) { calls.push(locale); } }
	});
	assert.equal(calls.at(-1), 'en');
	const gradio = createStore('en'); env.hook.setGradioModule(gradio.module); env.runTimers();
	env.hook.setLocale('zh-CN');
	assert.equal(calls.at(-1), 'zh-CN');
	env.runTimers(); gradio.store.set('ja');
	assert.equal(calls.at(-1), 'en');
	const before = calls.length; env.mutate();
	assert.ok(calls.length > before);
	assert.equal(calls.at(-1), 'en');
});

function createStore(initialValue, options = {}) {
	const subscribers = [];
	const calls = [];
	let value = initialValue;
	const store = {
		subscribe(fn) {
			subscribers.push(fn);
			fn(value);
			return () => {};
		},
		set(next) {
			value = next;
			subscribers.forEach((fn) => fn(value));
		}
	};
	const module = {
		r: store,
		e(locale) {
			calls.push(locale);
			if (options.rejectLocale === locale) {
				return Promise.reject(new Error('chunk failed'));
			}
			store.set(locale);
			return Promise.resolve();
		}
	};
	return { module, store, calls, getValue: () => value };
}


test('saved locale overrides browser default then yields to Settings', () => {
	const env = loadBilingual({ storage: { facefusion_locale: 'zh-CN' }, navigatorLanguage: 'en-US' });
	const gradio = createStore('en');
	env.hook.setGradioModule(gradio.module);
	assert.equal(env.hook.getState().currentLocale, 'zh-CN');
	assert.equal(gradio.getValue(), 'zh-CN');
	assert.equal(env.storage.getItem('facefusion_locale'), 'zh-CN');
	env.runTimers();
	assert.equal(env.hook.getState().restoreTarget, null);

	gradio.store.set('en');
	assert.equal(env.hook.getState().currentLocale, 'en');
	assert.equal(env.hook.getState().savedLocale, 'en');
	assert.equal(env.storage.getItem('facefusion_locale'), 'en');
	assert.equal(gradio.getValue(), 'en');
});


test('third Gradio language falls back to English without overwriting saved locale', () => {
	const env = loadBilingual({ storage: { facefusion_locale: 'zh-CN' }, navigatorLanguage: 'en-US' });
	const gradio = createStore('en');
	env.hook.setGradioModule(gradio.module);
	env.runTimers();

	gradio.store.set('ja');
	assert.equal(env.hook.getState().currentLocale, 'en');
	assert.equal(env.hook.getState().savedLocale, 'zh-CN');
	assert.equal(env.storage.getItem('facefusion_locale'), 'zh-CN');
	assert.equal(gradio.getValue(), 'ja');
});


test('Chinese browser without saved locale forces zh-CN and does not write storage on first visit', () => {
	const env = loadBilingual({ navigatorLanguage: 'zh-HK' });
	const gradio = createStore('en');
	env.hook.setGradioModule(gradio.module);
	assert.equal(env.hook.getState().currentLocale, 'zh-CN');
	assert.equal(gradio.getValue(), 'zh-CN');
	assert.equal(env.storage.getItem('facefusion_locale'), null);
	env.runTimers();

	gradio.store.set('en');
	assert.equal(env.hook.getState().currentLocale, 'en');
	assert.equal(env.storage.getItem('facefusion_locale'), 'en');
});


test('top toggle wins over stale async emissions', () => {
	const env = loadBilingual({ navigatorLanguage: 'en-US' });
	const gradio = createStore('en');
	env.hook.setGradioModule(gradio.module);
	env.runTimers();

	env.hook.setLocale('zh-CN');
	env.hook.setLocale('en');
	gradio.store.set('zh-CN');
	assert.equal(env.hook.getState().currentLocale, 'en');
	assert.equal(env.hook.getState().savedLocale, 'en');
	assert.equal(env.storage.getItem('facefusion_locale'), 'en');
	assert.equal(gradio.getValue(), 'en');
	env.runTimers();
	assert.equal(env.hook.getState().restoreTarget, null);
});


test('start applies saved or browser locale immediately', () => {
	const saved = loadBilingual({ readyState: 'complete', stubDom: true, storage: { facefusion_locale: 'en' }, navigatorLanguage: 'zh-CN' });
	assert.equal(saved.hook.getState().currentLocale, 'en');
	const browser = loadBilingual({ readyState: 'complete', stubDom: true, navigatorLanguage: 'zh-HK' });
	assert.equal(browser.hook.getState().currentLocale, 'zh-CN');
});


test('lazy locale chunk rejection is caught and leaves saved state intact', async () => {
	const env = loadBilingual({ readyState: 'complete', stubDom: true, storage: { facefusion_locale: 'zh-CN' }, navigatorLanguage: 'en-US' });
	const gradio = createStore('en', { rejectLocale: 'zh-CN' });
	env.hook.setGradioModule(gradio.module);
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(env.hook.getState().currentLocale, 'zh-CN');
	assert.equal(env.storage.getItem('facefusion_locale'), 'zh-CN');
	assert.ok(env.warnings.some((warning) => warning.includes('unable to apply Gradio locale')));
});
