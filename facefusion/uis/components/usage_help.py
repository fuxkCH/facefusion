import gradio
import json

from facefusion.filesystem import resolve_relative_path


with open(resolve_relative_path('uis/assets/help_guide.json'), encoding = 'utf-8') as file:
	HELP_DATA = json.load(file)


HELP_ENTRY = '''<button type="button" id="ff-help-toggle" aria-controls="ff-usage-help" aria-expanded="false">
<span data-ff-help-lang="zh" hidden>使用帮助</span><span data-ff-help-lang="en">Usage help</span>
</button>'''
HELP_HEADER = '''<div class="ff-help-heading"><div>
<h1 id="ff-help-title"><span data-ff-help-lang="zh" hidden>使用帮助</span><span data-ff-help-lang="en">Usage help</span></h1>
<p id="ff-help-subtitle"><span data-ff-help-lang="zh" hidden>功能与画质设置 · FaceFusion 3.10.1</span><span data-ff-help-lang="en">Capabilities &amp; quality settings · FaceFusion 3.10.1</span></p>
</div><button type="button" id="ff-help-close" aria-label="Close help">×</button></div>'''


def render() -> None:
	with gradio.Column(elem_id = 'ff-help-mount', min_width = 0):
		gradio.HTML(HELP_ENTRY, elem_id = 'ff-help-entry')
		with gradio.Column(elem_id = 'ff-usage-help', min_width = 0):
			gradio.HTML(HELP_HEADER, elem_id = 'ff-help-header')
			with gradio.Column(elem_id = 'ff-help-body', min_width = 0):
				gradio.HTML('', elem_id = 'ff-help-toc')
				gradio.Markdown(HELP_DATA['content']['en'], header_links = True, elem_id = 'ff-help-content-en')
				gradio.Markdown(HELP_DATA['content']['zh'], header_links = True, elem_id = 'ff-help-content-zh')
