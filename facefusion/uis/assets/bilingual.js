(function () {
	'use strict';

	var STORAGE_KEY = 'facefusion_locale';
	var LOCALE_ZH = 'zh-CN';
	var LOCALE_EN = 'en';
	var DOM_ZH = window.__FF_DOM_ZH__ || {};
	var SKIP_SELECTOR = 'script,style,textarea,input,code,pre,noscript,[data-ff-lang-switch]';
	var currentLocale = null;
	var savedLocale = readSavedLocale();
	var restoreTarget = savedLocale;
	var restoreTimer = null;
	var pendingLocale = null;
	var lastStoreValue = null;
	var initialLocaleResolved = false;
	var gradioModule = null;
	var originalText = new WeakMap();
	var translatedNodes = new Set();
	var initPromise = null;
	var started = false;
	var observer = null;

	function normalizeLocale(value) {
		if (!value) {
			return null;
		}
		var lower = String(value).toLowerCase();
		if (lower === 'zh' || lower.indexOf('zh-') === 0) {
			return LOCALE_ZH;
		}
		return LOCALE_EN;
	}

	function readSavedLocale() {
		try {
			var raw = window.localStorage.getItem(STORAGE_KEY);
			if (raw) {
				var lower = raw.toLowerCase();
				if (lower === 'zh' || lower.indexOf('zh-') === 0) {
					return LOCALE_ZH;
				}
				if (lower === 'en' || lower.indexOf('en-') === 0) {
					return LOCALE_EN;
				}
			}
		} catch (error) {
			console.warn('[facefusion-i18n] unable to read stored locale', error);
		}
		return null;
	}

	function writeSavedLocale(locale) {
		try {
			window.localStorage.setItem(STORAGE_KEY, locale);
		} catch (error) {
			console.warn('[facefusion-i18n] unable to store locale', error);
		}
	}

	function createToggle() {
		if (document.querySelector('[data-ff-lang-switch]')) {
			return;
		}
		var style = document.createElement('style');
		style.id = 'ff-lang-switch-style';
		style.textContent = [
			'#ff-lang-switch {',
			'	position: fixed;',
			'	top: 10px;',
			'	right: 12px;',
			'	z-index: 10000;',
			'	display: inline-flex;',
			'	align-items: center;',
			'	gap: 2px;',
			'	padding: 3px;',
			'	border: 1px solid #e5e5e5;',
			'	border-radius: 999px;',
			'	background: rgba(255, 255, 255, 0.92);',
			'	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);',
			'	backdrop-filter: blur(6px);',
			'	font-family: "Open Sans", "Segoe UI", "Microsoft YaHei", sans-serif;',
			'	font-size: 13px;',
			'	line-height: 1;',
			'}',
			'#ff-lang-switch button {',
			'	appearance: none;',
			'	border: 0;',
			'	background: transparent;',
			'	color: #525252;',
			'	cursor: pointer;',
			'	padding: 6px 10px;',
			'	border-radius: 999px;',
			'	font: inherit;',
			'	font-weight: 600;',
			'	transition: background-color 0.15s ease, color 0.15s ease;',
			'}',
			'#ff-lang-switch button:hover {',
			'	background: #f5f5f5;',
			'	color: #171717;',
			'}',
			'#ff-lang-switch button.active,',
			'#ff-lang-switch button.active:hover {',
			'	background: #ef4444;',
			'	color: #ffffff;',
			'}',
			'.dark #ff-lang-switch {',
			'	background: rgba(23, 23, 23, 0.92);',
			'	border-color: #404040;',
			'}',
			'.dark #ff-lang-switch button {',
			'	color: #d4d4d4;',
			'}',
			'.dark #ff-lang-switch button:hover {',
			'	background: #262626;',
			'	color: #ffffff;',
			'}',
			'.dark #ff-lang-switch button.active,',
			'.dark #ff-lang-switch button.active:hover {',
			'	background: #ef4444;',
			'	color: #ffffff;',
			'}'
		].join('\n');
		document.head.appendChild(style);

		var container = document.createElement('div');
		container.id = 'ff-lang-switch';
		container.setAttribute('data-ff-lang-switch', '');
		container.setAttribute('role', 'group');
		container.setAttribute('aria-label', 'Language / 语言');

		var options = [
			{ locale: LOCALE_ZH, label: '中文' },
			{ locale: LOCALE_EN, label: 'English' }
		];

		options.forEach(function (option) {
			var button = document.createElement('button');
			button.type = 'button';
			button.setAttribute('data-locale', option.locale);
			button.textContent = option.label;
			button.addEventListener('click', function () {
				setLocale(option.locale);
			});
			container.appendChild(button);
		});
		document.body.appendChild(container);
		updateToggle();
	}

	function updateToggle() {
		var buttons = document.querySelectorAll('[data-ff-lang-switch] button[data-locale]');
		Array.prototype.forEach.call(buttons, function (button) {
			var active = normalizeLocale(button.getAttribute('data-locale')) === currentLocale;
			button.classList.toggle('active', active);
			button.setAttribute('aria-pressed', active ? 'true' : 'false');
		});
	}

	function shouldSkipNode(node) {
		var element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
		if (!element) {
			return true;
		}
		return Boolean(element.closest(SKIP_SELECTOR));
	}

	function translateTextNode(node) {
		if (!node || node.nodeType !== Node.TEXT_NODE || shouldSkipNode(node)) {
			return;
		}
		var value = node.nodeValue;
		if (typeof value !== 'string') {
			return;
		}
		var trimmed = value.trim();
		if (!trimmed) {
			return;
		}
		var previousOriginal = originalText.get(node);
		if (previousOriginal !== undefined) {
			var previousTrimmed = previousOriginal.trim();
			if (Object.prototype.hasOwnProperty.call(DOM_ZH, previousTrimmed) && trimmed === DOM_ZH[previousTrimmed]) {
				return;
			}
		}
		if (Object.prototype.hasOwnProperty.call(DOM_ZH, trimmed)) {
			var translated = DOM_ZH[trimmed];
			if (value !== translated) {
				originalText.set(node, value);
				translatedNodes.add(node);
				var start = value.indexOf(trimmed);
				node.nodeValue = value.slice(0, start) + translated + value.slice(start + trimmed.length);
			}
		} else if (previousOriginal !== undefined) {
			originalText.delete(node);
			translatedNodes.delete(node);
		}
	}

	function translateSubtree(root) {
		if (currentLocale !== LOCALE_ZH || !root) {
			return;
		}
		if (root.nodeType === Node.TEXT_NODE) {
			translateTextNode(root);
			return;
		}
		if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
			return;
		}
		if (root.nodeType === Node.ELEMENT_NODE && shouldSkipNode(root)) {
			return;
		}
		var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
			acceptNode: function (node) {
				return shouldSkipNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
			}
		});
		var node = walker.nextNode();
		while (node) {
			translateTextNode(node);
			node = walker.nextNode();
		}
	}

	function restoreAll() {
		translatedNodes.forEach(function (node) {
			if (originalText.has(node)) {
				node.nodeValue = originalText.get(node);
			}
		});
		translatedNodes.clear();
		originalText = new WeakMap();
	}

	function handleMutations(mutations) {
		updateHelpVisibility();
		if (currentLocale !== LOCALE_ZH) {
			return;
		}
		mutations.forEach(function (mutation) {
			if (mutation.type === 'characterData') {
				translateTextNode(mutation.target);
			} else if (mutation.type === 'childList') {
				mutation.addedNodes.forEach(function (node) {
					if (node.nodeType === Node.TEXT_NODE) {
						translateTextNode(node);
					} else {
						translateSubtree(node);
					}
				});
			}
		});
	}

	function startObserver() {
		if (observer || !document.body) {
			return;
		}
		observer = new MutationObserver(handleMutations);
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true
		});
	}

	function setLocaleState(locale) {
		var normalized = normalizeLocale(locale);
		if (!normalized) {
			return;
		}
		currentLocale = normalized;
		updateToggle();
		if (normalized === LOCALE_ZH) {
			translateSubtree(document.body);
		} else {
			restoreAll();
		}
		updateHelpVisibility();
	}

	function updateHelpVisibility() {
		var englishHelp = document.querySelector('#ff-help-content-en');
		var chineseHelp = document.querySelector('#ff-help-content-zh');
		if (englishHelp && chineseHelp) {
			englishHelp.style.display = currentLocale === LOCALE_ZH ? 'none' : '';
			chineseHelp.style.display = currentLocale === LOCALE_ZH ? '' : 'none';
		}
		if (window.__FF_HELP_DRAWER__) {
			window.__FF_HELP_DRAWER__.syncLocale(currentLocale);
		}
	}

	function applyGradioLocale(locale) {
		if (gradioModule && typeof gradioModule.e === 'function') {
			try {
				var result = gradioModule.e(locale);
				if (result && typeof result.catch === 'function') {
					result.catch(function (error) {
						console.warn('[facefusion-i18n] unable to apply Gradio locale', error);
					});
				}
				return true;
			} catch (error) {
				console.warn('[facefusion-i18n] unable to apply Gradio locale', error);
			}
		}
		return false;
	}

	function scheduleRestoreClear(locale) {
		if (restoreTimer) {
			window.clearTimeout(restoreTimer);
		}
		restoreTimer = window.setTimeout(function () {
			if (restoreTarget === locale) {
				restoreTarget = null;
				pendingLocale = null;
			}
			restoreTimer = null;
		}, 600);
	}

	function setLocale(locale) {
		var normalized = normalizeLocale(locale);
		if (!normalized) {
			return;
		}
		savedLocale = normalized;
		writeSavedLocale(normalized);
		setLocaleState(normalized);
		initialLocaleResolved = true;
		if (restoreTimer) {
			window.clearTimeout(restoreTimer);
			restoreTimer = null;
		}
		if (pendingLocale === null && lastStoreValue !== null && String(lastStoreValue) === normalized) {
			restoreTarget = null;
			return;
		}
		pendingLocale = normalized;
		restoreTarget = normalized;
		if (!applyGradioLocale(normalized)) {
			console.warn('[facefusion-i18n] Gradio locale module is not ready yet, applied DOM translation only');
		}
	}

	function handleStoreLocale(value) {
		if (value === undefined || value === null || value === '') {
			return;
		}
		var raw = String(value);
		var normalized = normalizeLocale(raw);
		lastStoreValue = raw;
		if (restoreTarget) {
			if (raw === restoreTarget) {
				pendingLocale = null;
				initialLocaleResolved = true;
				setLocaleState(normalized);
				scheduleRestoreClear(restoreTarget);
			} else {
				pendingLocale = restoreTarget;
				applyGradioLocale(restoreTarget);
			}
			return;
		}
		var wasResolved = initialLocaleResolved;
		if (!initialLocaleResolved) {
			initialLocaleResolved = true;
			if (!savedLocale && normalizeLocale(window.navigator.language) === LOCALE_ZH && raw !== LOCALE_ZH) {
				pendingLocale = LOCALE_ZH;
				restoreTarget = LOCALE_ZH;
				setLocaleState(LOCALE_ZH);
				applyGradioLocale(LOCALE_ZH);
				return;
			}
		}
		if (wasResolved && (raw === LOCALE_ZH || raw === LOCALE_EN) && savedLocale !== raw) {
			savedLocale = raw;
			writeSavedLocale(raw);
		}
		setLocaleState(normalized);
	}

	function startGradioSync(module) {
		if (!module || typeof module.e !== 'function' || !module.r || typeof module.r.subscribe !== 'function') {
			throw new Error('Gradio init module does not expose the expected locale exports');
		}
		gradioModule = module;
		module.r.subscribe(function (value) {
			handleStoreLocale(value);
		});
	}

	function getInitUrlFromResources() {
		var entries = performance.getEntriesByType('resource');
		for (var index = 0; index < entries.length; index += 1) {
			var name = entries[index].name || '';
			if (/\/assets\/init-[^/]+\.js(\?|$)/.test(name)) {
				return name;
			}
		}
		return null;
	}

	function findInitUrlByFetch() {
		var scripts = document.querySelectorAll('script[type="module"][src]');
		var mainScript = null;
		for (var index = 0; index < scripts.length; index += 1) {
			if (/assets\/index-[^/]+\.js(\?|$)/.test(scripts[index].src)) {
				mainScript = scripts[index];
				break;
			}
		}
		if (!mainScript) {
			return Promise.resolve(null);
		}
		var mainUrl = mainScript.src;
		return fetch(mainUrl).then(function (response) {
			if (!response.ok) {
				throw new Error('Unable to fetch Gradio entry script: ' + response.status);
			}
			return response.text();
		}).then(function (text) {
			var match = text.match(/init-[A-Za-z0-9_-]+\.js/);
			return match ? new URL(match[0], mainUrl).href : null;
		});
	}

	function findInitUrl() {
		var immediate = getInitUrlFromResources();
		if (immediate) {
			return Promise.resolve(immediate);
		}
		return new Promise(function (resolve) {
			var startedAt = Date.now();
			var timer = window.setInterval(function () {
				var found = getInitUrlFromResources();
				if (found) {
					window.clearInterval(timer);
					resolve(found);
				} else if (Date.now() - startedAt >= 3000) {
					window.clearInterval(timer);
					resolve(findInitUrlByFetch());
				}
			}, 100);
		});
	}

	function startFallback() {
		var locale = savedLocale || normalizeLocale(window.navigator.language) || LOCALE_EN;
		setLocaleState(locale);
	}

	function loadGradioModule() {
		if (initPromise) {
			return initPromise;
		}
		initPromise = findInitUrl().then(function (url) {
			if (!url) {
				throw new Error('Unable to locate the Gradio init module');
			}
			return import(url);
		}).then(function (module) {
			startGradioSync(module);
			return module;
		}).catch(function (error) {
			console.warn('[facefusion-i18n] Gradio locale sync unavailable, falling back to DOM translation only', error);
			startFallback();
			return null;
		});
		return initPromise;
	}

	function start() {
		if (started) {
			return;
		}
		started = true;
		createToggle();
		startObserver();
		setLocaleState(savedLocale || normalizeLocale(window.navigator.language) || LOCALE_EN);
		loadGradioModule();
	}

	if (window.__FF_I18N_TEST_HOOK__) {
		window.__FF_I18N_TEST_HOOK__ = {
			setLocale: setLocale,
			handleStoreLocale: handleStoreLocale,
			setGradioModule: startGradioSync,
			getState: function () {
				return {
					currentLocale: currentLocale,
					savedLocale: savedLocale,
					restoreTarget: restoreTarget,
					pendingLocale: pendingLocale,
					lastStoreValue: lastStoreValue,
					initialLocaleResolved: initialLocaleResolved
				};
			}
		};
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', start);
	} else {
		start();
	}
})();
