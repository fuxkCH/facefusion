import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from facefusion.uis import i18n


class TestBilingualDictionary(unittest.TestCase):
	def test_labels_cover_all_ui_locales(self) -> None:
		import glob
		import importlib
		from facefusion import locales

		def collect_leaves(value) -> set:
			if isinstance(value, dict):
				result = set()
				for item in value.values():
					result.update(collect_leaves(item))
				return result
			if isinstance(value, str):
				return {value}
			return set()

		expected = collect_leaves(locales.LOCALES['en'].get('uis', {}))
		for path in glob.glob(os.path.join(os.path.dirname(i18n.__file__), '..', 'processors', 'modules', '*', 'locales.py')):
			module_name = 'facefusion.processors.modules.' + os.path.basename(os.path.dirname(path)) + '.locales'
			module_locales = importlib.import_module(module_name).LOCALES['en']
			expected.update(collect_leaves(module_locales.get('uis', {})))
		self.assertEqual(118, len(expected))
		self.assertEqual(set(), expected - set(i18n.ZH_DATA['labels']))
		for english, chinese in i18n.ZH_DATA['labels'].items():
			self.assertTrue(chinese and chinese != english, english)

	def test_localize_config_injects_markers(self) -> None:
		config = {
			'components': [
				{'type': 'dropdown', 'props': {'label': 'FACE SWAPPER MODEL', 'value': 'hyperswap_1a_256'}},
				{'type': 'button', 'props': {'value': 'START'}},
				{'type': 'slider', 'props': {'label': 'UNKNOWN LABEL', 'info': 'FACE ENHANCER BLEND'}},
			]
		}
		result = i18n.localize_config(config)
		props = result['components'][0]['props']
		self.assertTrue(props['label'].startswith('__i18n__'))
		self.assertIn('"key": "FACE SWAPPER MODEL"', props['label'])
		self.assertEqual('hyperswap_1a_256', props['value'])
		self.assertEqual('START', result['components'][1]['props']['value'])
		self.assertTrue(result['components'][2]['props']['info'].startswith('__i18n__'))
		self.assertEqual('UNKNOWN LABEL', result['components'][2]['props']['label'])
		again = i18n.localize_config(result)
		self.assertEqual(result, again)

	def test_i18n_contains_locale_dicts(self) -> None:
		translations = i18n.get_i18n().translations_dict
		self.assertIn('en', translations)
		self.assertIn('zh', translations)
		self.assertIn('zh-CN', translations)
		self.assertEqual('FACE SWAPPER MODEL', translations['en']['FACE SWAPPER MODEL'])
		self.assertEqual('人脸替换模型', translations['zh']['FACE SWAPPER MODEL'])
		self.assertEqual('人脸替换模型', translations['zh-CN']['FACE SWAPPER MODEL'])

	def test_bilingual_head_contains_dictionary_and_script(self) -> None:
		head = i18n.get_bilingual_head()
		self.assertTrue(head.startswith('<script>'))
		self.assertIn('window.__FF_DOM_ZH__', head)
		self.assertIn('ff-lang-switch', head)
		self.assertIn('facefusion_locale', head)
		self.assertEqual(2, head.count('</script>'))

	def test_bilingual_head_escapes_script_json(self) -> None:
		from unittest import mock
		with mock.patch.dict(i18n.ZH_DATA, {'dom': {'</script>': '</script>'}}):
			head = i18n.get_bilingual_head()
		self.assertIn('\\u003c/script>', head)
		self.assertEqual(2, head.count('</script>'))

	def test_configure_bilingual_wraps_blocks(self) -> None:
		class FakeBlocks:
			def __init__(self) -> None:
				self.launch_kwargs = None
				self.config = {'components': [{'type': 'textbox', 'props': {'label': 'SOURCE'}}]}

			def get_config_file(self) -> dict:
				return {'components': [{'type': 'textbox', 'props': {'label': 'SOURCE'}}]}

			def get_api_info(self) -> dict:
				return {'labels': [self.config['components'][0]['props']['label']]}

			def launch(self, **kwargs) -> str:
				self.launch_kwargs = kwargs
				return 'launched'

		ui = FakeBlocks()
		i18n.configure_bilingual(ui)
		props = ui.get_config_file()['components'][0]['props']
		self.assertTrue(props['label'].startswith('__i18n__'))
		self.assertEqual('SOURCE', ui.get_api_info()['labels'][0])
		self.assertEqual('launched', ui.launch(favicon_path = 'facefusion.ico'))
		self.assertIsInstance(ui.launch_kwargs['i18n'], type(i18n.get_i18n()))
		provided = object()
		ui.launch(i18n = provided)
		self.assertIs(provided, ui.launch_kwargs['i18n'])
		self.assertEqual(1, ui.get_config_file()['components'].count({'type': 'textbox', 'props': {'label': props['label']}}))

	def test_api_info_labels_are_not_localized(self) -> None:
		import gradio

		with gradio.Blocks() as ui:
			source = gradio.Textbox(label = 'SOURCE')
			target = gradio.Textbox(label = 'TARGET')
			button = gradio.Button('START')
			button.click(lambda value: value, inputs = source, outputs = target)
		i18n.configure_bilingual(ui)

		localized_labels = [component['props'].get('label') for component in ui.get_config_file()['components']]
		self.assertTrue(any(isinstance(label, str) and label.startswith('__i18n__') for label in localized_labels))

		api_info = ui.get_api_info()
		endpoints = list(api_info['named_endpoints'].values()) + list(api_info['unnamed_endpoints'].values())
		self.assertTrue(endpoints)
		labels = []
		for endpoint in endpoints:
			labels.extend(item['label'] for item in endpoint['parameters'])
			labels.extend(item['label'] for item in endpoint['returns'])
		self.assertIn('SOURCE', labels)
		self.assertIn('TARGET', labels)
		for label in labels:
			self.assertNotIn('__i18n__', label)

	def test_core_launch_wires_bilingual(self) -> None:
		from unittest import mock
		import gradio
		from facefusion import state_manager
		from facefusion.uis import core as ui_core

		class FakeBlocks:
			instances = []

			def __init__(self, **kwargs) -> None:
				self.kwargs = kwargs
				self.launch_kwargs = None
				FakeBlocks.instances.append(self)

			def __enter__(self):
				return self

			def __exit__(self, *args) -> None:
				return None

			def get_config_file(self) -> dict:
				return {'components': [{'type': 'textbox', 'props': {'label': 'SOURCE'}}]}

			def get_api_info(self) -> dict:
				return {'named_endpoints': {}, 'unnamed_endpoints': {}}

			def launch(self, **kwargs) -> str:
				self.launch_kwargs = kwargs
				return 'launched'

		class FakeLayout:
			def render(self) -> None:
				pass

			def listen(self) -> None:
				pass

			def run(self, ui) -> None:
				ui.launch(favicon_path = 'facefusion.ico')

		with mock.patch.object(ui_core.gradio, 'Blocks', FakeBlocks), \
			mock.patch.object(state_manager, 'get_item', return_value = ['default']), \
			mock.patch.object(ui_core, 'load_ui_layout_module', return_value = FakeLayout()):
			ui_core.launch()

		ui = FakeBlocks.instances[0]
		self.assertIn('head', ui.kwargs)
		self.assertIn('ff-lang-switch', ui.kwargs['head'])
		self.assertIn('i18n', ui.launch_kwargs)
		self.assertIsInstance(ui.launch_kwargs['i18n'], gradio.i18n.I18n)


class TestBilingualHelp(unittest.TestCase):
	def test_help_drawer_contains_both_complete_guides_and_accessible_chrome(self):
		import gradio
		from facefusion.uis.components import usage_help
		with gradio.Blocks() as ui:
			usage_help.render()
		config = ui.get_config_file()
		components = config['components']
		by_elem = {item['props'].get('elem_id'): item for item in components}
		self.assertNotIn('accordion', [item['type'] for item in components])
		chrome = by_elem['ff-help-entry']['props']['value'] + by_elem['ff-help-header']['props']['value']
		for text in ('id="ff-help-toggle"', 'aria-controls="ff-usage-help"', 'aria-expanded="false"', 'id="ff-help-title"', 'id="ff-help-close"', '使用帮助', 'Usage help', '功能与画质设置 · FaceFusion 3.10.1', 'Capabilities &amp; quality settings · FaceFusion 3.10.1'):
			self.assertIn(text, chrome)

		def find_layout(node, target):
			if node.get('id') == target:
				return node
			for child in node.get('children', []):
				found = find_layout(child, target)
				if found:
					return found
			return None

		body = find_layout(config['layout'], by_elem['ff-help-body']['id'])
		body_ids = {child['id'] for child in body['children']}
		for lang in ('en', 'zh'):
			markdown = by_elem['ff-help-content-' + lang]
			self.assertEqual('markdown', markdown['type'])
			self.assertIn(markdown['id'], body_ids)
			self.assertEqual(usage_help.HELP_DATA['content'][lang].strip(), markdown['props']['value'])
			self.assertEqual(7, markdown['props']['value'].count('## '))
			self.assertEqual(2, sum(line.startswith('| --- |') for line in markdown['props']['value'].splitlines()))

	def test_default_layout_places_drawer_after_original_work_area(self):
		from contextlib import ExitStack
		from types import ModuleType
		from unittest import mock
		from facefusion.uis.layouts import default
		with ExitStack() as stack:
			for name, module in vars(default).items():
				if isinstance(module, ModuleType) and module.__name__.startswith('facefusion.uis.components.') and name != 'usage_help':
					stack.enter_context(mock.patch.object(module, 'render'))
			ui = default.render()
		config = ui.get_config_file()
		by_id = {item['id']: item for item in config['components']}
		children = config['layout']['children']
		work = by_id[children[0]['id']]
		self.assertEqual('row', work['type'])
		self.assertEqual('ff-workspace', work['props']['elem_id'])
		self.assertEqual([4, 4, 7], [by_id[child['id']]['props']['scale'] for child in children[0]['children']])
		self.assertEqual('ff-help-mount', by_id[children[1]['id']]['props']['elem_id'])

	def test_head_includes_local_drawer_resources_before_locale_script(self):
		head = i18n.get_bilingual_head()
		self.assertIn('--ff-help-width', head)
		self.assertIn('window.__FF_HELP_DRAWER__ =', head)
		self.assertLess(head.index('window.__FF_HELP_DRAWER__ ='), head.index("var STORAGE_KEY = 'facefusion_locale'"))

	def test_help_translations(self):
		translations = i18n.get_i18n().translations_dict
		for key in ('HELP_TITLE', 'HELP_CONTENT'):
			self.assertIn(key, translations['en'])
			self.assertTrue(translations['en'][key])
			self.assertNotEqual(translations['en'][key], translations['zh'][key])
			self.assertEqual(translations['zh'][key], translations['zh-CN'][key])
		en = translations['en']['HELP_CONTENT']
		zh = translations['zh']['HELP_CONTENT']
		for term in ('hyperswap_1a_256', 'gfpgan_1.4', '256x256', '512x512', 'veryfast', 'medium', 'quality', 'preset', 'FPS', '1080p'):
			self.assertIn(term, en)
		for term in ('hyperswap_1a_256', 'gfpgan_1.4', '256x256', '512x512', '建议', '质量', '预设', '帧率', '1080p'):
			self.assertIn(term, zh)
		from facefusion.processors.modules.face_enhancer import choices as enhancer_choices
		from facefusion.processors.modules.face_swapper import choices as swapper_choices
		self.assertIn('hyperswap_1a_256', swapper_choices.face_swapper_models)
		self.assertIn('gfpgan_1.4', enhancer_choices.face_enhancer_models)


if __name__ == '__main__':
	unittest.main()
