import unittest
from pathlib import Path

from facefusion import config, program, state_manager


class TestOutputDirectory(unittest.TestCase):
	def setUp(self) -> None:
		self.states = {key: value.copy() for key, value in state_manager.STATE_SET.items()}
		state_manager.init_item('config_path', str(Path(__file__).resolve().parents[1] / 'facefusion.ini'))
		config.get_static_config_parser.cache_clear()

	def tearDown(self) -> None:
		state_manager.STATE_SET.update(self.states)
		config.get_static_config_parser.cache_clear()

	def test_default_output_reaches_ui_without_documents_fallback(self) -> None:
		import gradio
		from facefusion.uis.components import output

		args = program.create_output_path_program().parse_args([])
		state_manager.init_item('output_path', args.output_path)
		with gradio.Blocks():
			output.render()
		self.assertEqual(r'G:\Facefusion-output', output.OUTPUT_PATH_TEXTBOX.value)

	def test_help_uses_the_configured_default_output_directory(self) -> None:
		from facefusion.uis.components.usage_help import HELP_DATA

		for language in ('zh', 'en'):
			self.assertIn(r'G:\Facefusion-output', HELP_DATA['content'][language])

	def test_explicit_output_path_overrides_default(self) -> None:
		args = program.create_output_path_program().parse_args(['--output-path', r'G:\FaceFusion\outputs\custom.mp4'])
		self.assertEqual(r'G:\FaceFusion\outputs\custom.mp4', args.output_path)


if __name__ == '__main__':
	unittest.main()
