const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '..', 'facefusion', 'uis', 'assets', 'help_drawer.js');

// Only DOM operations used at the controller boundary; geometry is checked in Chromium.
function environment(late = false) {
	const listeners = {};
	const nodes = {};
	let mutation;
	const classes = new Set();
	const document = {
		readyState: 'complete', activeElement: null,
		documentElement: { classList: { toggle(name, on) { on ? classes.add(name) : classes.delete(name); } } },
		addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
		querySelector(selector) { return nodes[selector] || null; },
		createElement(tag) { return element(tag); }
	};
	function element(id) {
		return {
			id, hidden: false, inert: false, style: {}, attrs: {}, children: [], scrollTop: 0, textContent: '',
			setAttribute(name, value) { this.attrs[name] = String(value); },
			getAttribute(name) { return this.attrs[name] ?? null; },
			focus() { document.activeElement = this; },
			contains(node) { return node === this || this.children.includes(node); },
			closest(selector) {
				return selector === '#' + this.id || (selector === '[data-ff-help-index]' && this.attrs['data-ff-help-index'] !== undefined) ? this : this.parent?.closest(selector) || null;
			},
			querySelectorAll(selector) { return selector === 'h2' ? this.headings || [] : this.spans || []; },
			appendChild(child) { child.parent = this; this.children.push(child); },
			replaceChildren() { this.children = []; },
			getBoundingClientRect() { return { top: this.top || 0 }; }
		};
	}
	function mount() {
		for (const id of ['ff-help-toggle', 'ff-usage-help', 'ff-help-close', 'ff-help-body', 'ff-help-toc', 'ff-help-content-en', 'ff-help-content-zh']) {
			nodes['#' + id] = element(id);
		}
		for (const lang of ['en', 'zh']) {
			const content = nodes['#ff-help-content-' + lang];
			content.headings = [element(lang + '-quick'), element(lang + '-quality')];
			content.headings[0].textContent = lang === 'zh' ? '快速上手' : 'Quick start';
			content.headings[1].textContent = lang === 'zh' ? '画质组合' : 'Quality settings';
			content.headings[1].top = 500;
		}
		const zh = element('zh-label'); zh.attrs['data-ff-help-lang'] = 'zh';
		const en = element('en-label'); en.attrs['data-ff-help-lang'] = 'en';
		nodes['#ff-usage-help'].spans = [zh, en];
		nodes['#ff-help-toggle'].spans = [element('toggle-zh'), element('toggle-en')];
		nodes['#ff-help-toggle'].spans[0].attrs['data-ff-help-lang'] = 'zh';
		nodes['#ff-help-toggle'].spans[1].attrs['data-ff-help-lang'] = 'en';
		nodes['#ff-usage-help'].children.push(nodes['#ff-help-close']);
		return nodes;
	}
	if (!late) mount();
	const input = { value: '512x512' };
	const file = { files: ['source.jpg'] };
	const window = {};
	const context = { document, window, MutationObserver: class { constructor(fn) { mutation = fn; } observe() {} } };
	vm.createContext(context);
	vm.runInContext(fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf8') : '', context);
	return {
		nodes, document, input, file, classes, mount,
		get api() { assert.ok(window.__FF_HELP_DRAWER__, 'drawer controller must be available'); return window.__FF_HELP_DRAWER__; },
		mutate() { if (mutation) mutation([]); },
		emit(type, target, extras = {}) {
			const event = { target, detail: 1, key: '', preventDefault() { this.prevented = true; }, ...extras };
			for (const fn of listeners[type] || []) fn(event);
			return event;
		}
	};
}

test('closed_on_first_mount', () => {
	const e = environment(); e.api.syncLocale('en');
	assert.equal(e.nodes['#ff-help-toggle'].getAttribute('aria-expanded'), 'false');
	assert.equal(e.nodes['#ff-usage-help'].hidden, true);
	assert.equal(e.nodes['#ff-usage-help'].inert, true);
	assert.equal(e.classes.has('ff-help-open'), false);
});

test('open_close_preserves_nodes_values_and_scroll', () => {
	const e = environment(); e.api.syncLocale('zh-CN');
	const body = e.nodes['#ff-help-body']; const input = e.input; const file = e.file;
	e.emit('click', e.nodes['#ff-help-toggle']);
	assert.equal(e.classes.has('ff-help-open'), true);
	assert.equal(e.nodes['#ff-help-toggle'].getAttribute('aria-expanded'), 'true');
	assert.equal(e.nodes['#ff-usage-help'].inert, false);
	body.scrollTop = 245;
	e.emit('click', e.nodes['#ff-help-close']);
	e.emit('click', e.nodes['#ff-help-toggle']);
	assert.equal(e.nodes['#ff-help-body'], body);
	assert.equal(body.scrollTop, 245);
	assert.equal(e.input, input); assert.equal(input.value, '512x512');
	assert.equal(e.file, file); assert.deepEqual(file.files, ['source.jpg']);
});

test('locale_keeps_open_and_focus', () => {
	const e = environment(); e.api.syncLocale('en');
	e.emit('click', e.nodes['#ff-help-toggle']);
	e.document.activeElement = e.input;
	for (const locale of ['zh', 'zh-CN', 'en', 'ja']) {
		e.api.syncLocale(locale);
		assert.equal(e.classes.has('ff-help-open'), true);
		assert.equal(e.document.activeElement, e.input);
	}
	assert.equal(e.nodes['#ff-help-close'].getAttribute('aria-label'), 'Close help');
	assert.equal(e.nodes['#ff-usage-help'].spans[0].hidden, true);
	assert.equal(e.nodes['#ff-help-toc'].children[0].textContent, 'Quick start');
});

test('escape_returns_focus_only_when_help_is_open', () => {
	const e = environment(); e.api.syncLocale('en');
	e.emit('click', e.nodes['#ff-help-toggle'], { detail: 0 });
	assert.equal(e.document.activeElement, e.nodes['#ff-help-close']);
	e.emit('keydown', e.nodes['#ff-help-close'], { key: 'Escape' });
	assert.equal(e.document.activeElement, e.nodes['#ff-help-toggle']);
	assert.equal(e.nodes['#ff-usage-help'].hidden, true);
	e.document.activeElement = e.input;
	e.emit('keydown', e.input, { key: 'Escape' });
	assert.equal(e.document.activeElement, e.input);
});

test('workspace_escape_does_not_close_help_or_steal_focus', () => {
	const e = environment(); e.api.syncLocale('en');
	e.emit('click', e.nodes['#ff-help-toggle']);
	e.document.activeElement = e.input;
	// Gradio dropdowns handle Escape without preventing its document-level default.
	const event = e.emit('keydown', e.input, { key: 'Escape' });
	assert.equal(e.nodes['#ff-usage-help'].hidden, false);
	assert.equal(e.document.activeElement, e.input);
	assert.notEqual(event.prevented, true);
});

test('late_mount_uses_latest_locale_and_binds_once', () => {
	const e = environment(true); e.api.syncLocale('zh-CN'); e.mount();
	e.mutate(); e.mutate();
	assert.equal(e.nodes['#ff-help-close'].getAttribute('aria-label'), '关闭帮助');
	assert.equal(e.nodes['#ff-usage-help'].spans[1].hidden, true);
	e.emit('click', e.nodes['#ff-help-toggle']);
	assert.equal(e.classes.has('ff-help-open'), true);
	e.emit('click', e.nodes['#ff-help-close']);
	assert.equal(e.classes.has('ff-help-open'), false);
});

test('toc_scrolls_body_not_document', () => {
	const e = environment(); e.api.syncLocale('en');
	const body = e.nodes['#ff-help-body']; body.top = 100;
	const link = e.nodes['#ff-help-toc'].children[1];
	const event = e.emit('click', link);
	assert.equal(event.prevented, true);
	assert.equal(body.scrollTop, 400);
});
