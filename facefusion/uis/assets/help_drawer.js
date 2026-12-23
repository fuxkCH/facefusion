(function () {
	'use strict';

	var locale = 'en';
	var drawer = null;
	var isOpen = false;
	var tocHeadings = [];
	var tocLocale = null;

	function find(id) {
		return document.querySelector('#' + id);
	}

	function updateOpen() {
		var toggle = find('ff-help-toggle');
		if (!drawer || !toggle) {
			return;
		}
		drawer.hidden = !isOpen;
		drawer.inert = !isOpen;
		toggle.hidden = isOpen;
		toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
		document.documentElement.classList.toggle('ff-help-open', isOpen);
	}

	function updateToc() {
		var content = find('ff-help-content-' + locale);
		var toc = find('ff-help-toc');
		if (!content || !toc) {
			return;
		}
		var headings = Array.prototype.slice.call(content.querySelectorAll('h2'));
		if (tocLocale === locale && headings.length === tocHeadings.length && headings.every(function (heading, index) {
			return heading === tocHeadings[index];
		})) {
			return;
		}
		tocLocale = locale;
		tocHeadings = headings;
		toc.replaceChildren();
		toc.setAttribute('aria-label', locale === 'zh' ? '帮助章节' : 'Help sections');
		headings.forEach(function (heading, index) {
			var link = document.createElement('a');
			link.textContent = heading.textContent;
			link.setAttribute('href', '#' + heading.id);
			link.setAttribute('data-ff-help-index', index);
			toc.appendChild(link);
		});
	}

	function sync() {
		var current = find('ff-usage-help');
		if (!current || !find('ff-help-toggle')) {
			return;
		}
		if (drawer !== current) {
			drawer = current;
			tocLocale = null;
			drawer.setAttribute('role', 'complementary');
			drawer.setAttribute('aria-labelledby', 'ff-help-title');
			updateOpen();
		}
		[drawer, find('ff-help-toggle')].forEach(function (container) {
			Array.prototype.forEach.call(container.querySelectorAll('[data-ff-help-lang]'), function (label) {
				label.hidden = label.getAttribute('data-ff-help-lang') !== locale;
			});
		});
		var close = find('ff-help-close');
		if (close) {
			close.setAttribute('aria-label', locale === 'zh' ? '关闭帮助' : 'Close help');
		}
		updateToc();
	}

	function closeHelp() {
		isOpen = false;
		updateOpen();
		find('ff-help-toggle').focus();
	}

	function handleClick(event) {
		if (!drawer || !event.target.closest) {
			return;
		}
		if (event.target.closest('#ff-help-toggle')) {
			isOpen = true;
			updateOpen();
			find('ff-help-close').focus();
		} else if (event.target.closest('#ff-help-close')) {
			closeHelp();
		} else {
			var link = event.target.closest('[data-ff-help-index]');
			if (link && find('ff-help-toc').contains(link)) {
				var heading = tocHeadings[Number(link.getAttribute('data-ff-help-index'))];
				var body = find('ff-help-body');
				if (heading && body) {
					event.preventDefault();
					body.scrollTop += heading.getBoundingClientRect().top - body.getBoundingClientRect().top;
				}
			}
		}
	}

	window.__FF_HELP_DRAWER__ = {
		syncLocale: function (value) {
			locale = /^zh(?:-|$)/i.test(value || '') ? 'zh' : 'en';
			sync();
		}
	};

	function start() {
		document.addEventListener('click', handleClick);
		document.addEventListener('keydown', function (event) {
			if (isOpen && event.key === 'Escape' && !event.defaultPrevented && drawer.contains(document.activeElement)) {
				event.preventDefault();
				closeHelp();
			}
		});
		new MutationObserver(sync).observe(document.documentElement, { childList: true, subtree: true });
		sync();
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', start);
	} else {
		start();
	}
})();
