import json
from typing import Any, Dict

from gradio.i18n import I18n, I18nData

from facefusion.filesystem import resolve_relative_path

I18N_MARKER = '__i18n__'
I18N_PROPS = ('label', 'placeholder', 'info', 'title', 'description')


def load_zh_data() -> Dict[str, Dict[str, str]]:
	with open(resolve_relative_path('uis/assets/bilingual_zh.json'), encoding = 'utf-8') as file:
		return json.load(file)


ZH_DATA = load_zh_data()


def get_i18n() -> I18n:
	labels = ZH_DATA.get('labels', {})
	en = {key: key for key in labels}
	zh = dict(labels)
	with open(resolve_relative_path('uis/assets/help_guide.json'), encoding = 'utf-8') as file:
		help_data = json.load(file)
	for section in ('title', 'content'):
		key = 'HELP_' + section.upper()
		en[key] = help_data[section]['en']
		zh[key] = help_data[section]['zh']
	return I18n(en = en, zh = zh, **{ 'zh-CN': zh })


def localize_config(config: Dict[str, Any]) -> Dict[str, Any]:
	labels = ZH_DATA.get('labels', {})
	for component in config.get('components', []):
		props = component.get('props')
		if not isinstance(props, dict):
			continue
		for prop in I18N_PROPS:
			value = props.get(prop)
			if isinstance(value, str) and value in labels and not value.startswith(I18N_MARKER):
				props[prop] = str(I18nData(value))
	return config


def escape_script_json(value: str) -> str:
	return value.replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def get_bilingual_head() -> str:
	with open(resolve_relative_path('uis/assets/bilingual.js'), encoding = 'utf-8') as file:
		script = file.read()
	with open(resolve_relative_path('uis/assets/help_drawer.js'), encoding = 'utf-8') as file:
		drawer_script = file.read()
	with open(resolve_relative_path('uis/assets/help_drawer.css'), encoding = 'utf-8') as file:
		drawer_css = file.read()
	dom_zh = escape_script_json(json.dumps(ZH_DATA.get('dom', {}), ensure_ascii = False))
	return '<script>window.__FF_DOM_ZH__ = ' + dom_zh + ';</script><style>' + drawer_css + '</style><script>' + drawer_script + '\n' + script + '</script>'


class _BlocksProxy:
	def __init__(self, ui: Any, config: Dict[str, Any]) -> None:
		self._ui = ui
		self.config = config

	def __getattr__(self, name: str) -> Any:
		return getattr(self._ui, name)


def configure_bilingual(ui: Any) -> None:
	original_get_config_file = ui.get_config_file
	original_get_api_info = ui.get_api_info
	original_launch = ui.launch

	def get_config_file_localized() -> Dict[str, Any]:
		return localize_config(original_get_config_file())

	def get_api_info_unlocalized(*args: Any, **kwargs: Any) -> Any:
		api_config = original_get_config_file()
		return original_get_api_info.__func__(_BlocksProxy(ui, api_config), *args, **kwargs)

	def launch_with_i18n(*args: Any, **kwargs: Any) -> Any:
		kwargs.setdefault('i18n', get_i18n())
		return original_launch(*args, **kwargs)

	ui.get_config_file = get_config_file_localized
	ui.get_api_info = get_api_info_unlocalized
	ui.launch = launch_with_i18n
