"""The shipped agent skill exists in the repository and is packaged in the wheel."""

import tomllib
from pathlib import Path

ROOT = Path(__file__).parents[2]
SKILL_PATH = ".agents/skills/jupyterlab-resource-culler-extension/SKILL.md"
SKILL_DIR = ".agents/skills/jupyterlab-resource-culler-extension"
SKILL_NAME = "jupyterlab-resource-culler-extension"
MAX_SKILL_LINES = 20


def test_skill_file_exists_in_repository():
    assert (ROOT / SKILL_PATH).is_file()


def test_skill_frontmatter_name():
    text = (ROOT / SKILL_PATH).read_text()
    frontmatter = text.split("---", 2)[1]
    assert f"name: {SKILL_NAME}" in frontmatter.splitlines()


def test_skill_is_terse():
    lines = (ROOT / SKILL_PATH).read_text().splitlines()
    assert len(lines) <= MAX_SKILL_LINES


def test_skill_points_at_help():
    text = (ROOT / SKILL_PATH).read_text()
    assert "jupyterlab_resource_culler --help" in text
    assert "jupyterlab_resource_culler <command> --help" in text


def test_skill_description_names_cli():
    text = (ROOT / SKILL_PATH).read_text()
    frontmatter = text.split("---", 2)[1]
    descriptions = [line for line in frontmatter.splitlines() if line.startswith("description:")]
    assert len(descriptions) == 1
    assert "`jupyterlab_resource_culler` CLI" in descriptions[0]


def test_wheel_packages_skill():
    pyproject = tomllib.loads((ROOT / "pyproject.toml").read_text())
    shared = pyproject["tool"]["hatch"]["build"]["targets"]["wheel"]["shared-data"]
    assert shared[SKILL_DIR] == f"share/jupyter/agents/skills/{SKILL_NAME}"
