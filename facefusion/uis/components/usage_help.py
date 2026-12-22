import gradio
from gradio.i18n import I18nData


def render() -> None:
	with gradio.Accordion(I18nData('HELP_TITLE'), open = False, elem_id = 'ff-usage-help'):
		gradio.Markdown(I18nData('HELP_CONTENT'), header_links = True, elem_id = 'ff-help-content')
