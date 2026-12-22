import gradio
from gradio.i18n import I18nData
import json

from facefusion.filesystem import resolve_relative_path


with open(resolve_relative_path('uis/assets/help_guide.json'), encoding = 'utf-8') as file:
	HELP_DATA = json.load(file)


def render() -> None:
	with gradio.Accordion(I18nData('HELP_TITLE'), open = False, elem_id = 'ff-usage-help'):
		gradio.Markdown(HELP_DATA['content']['en'], header_links = True, elem_id = 'ff-help-content-en')
		gradio.Markdown(HELP_DATA['content']['zh'], header_links = True, elem_id = 'ff-help-content-zh')
