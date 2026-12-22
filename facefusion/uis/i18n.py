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
	return I18n(en = {key: key for key in labels}, zh = labels, **{ 'zh-CN': labels })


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


def get_bilingual_head() -> str:
	with open(resolve_relative_path('uis/assets/bilingual.js'), encoding = 'utf-8') as file:
		script = file.read()
	dom_zh = json.dumps(ZH_DATA.get('dom', {}), ensure_ascii = False)
	return '<script>window.__FF_DOM_ZH__ = ' + dom_zh + ';</script><script>' + script + '</script>'


def configure_bilingual(ui: Any) -> None:
	original_get_config_file = ui.get_config_file
	original_launch = ui.launch

	def get_config_file_localized() -> Dict[str, Any]:
		return localize_config(original_get_config_file())

	def launch_with_i18n(*args: Any, **kwargs: Any) -> Any:
		kwargs.setdefault('i18n', get_i18n())
		return original_launch(*args, **kwargs)

	ui.get_config_file = get_config_file_localized
	ui.launch = launch_with_i18n
