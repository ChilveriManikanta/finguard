import os
import subprocess
import sys
import unittest


class ProductionConfigTests(unittest.TestCase):
    settings = {
        "FINGUARD_SECRET": "Sufficiently-Long-Value-12345678",
        "FINGUARD_ANALYST_PASSWORD": "AnalystPassword-123",
        "FINGUARD_ADMIN_PASSWORD": "AdminPassword-123",
    }

    def run_config_import(self, settings):
        env = os.environ.copy()
        env["FINGUARD_ENV"] = "production"
        for name in self.settings:
            env.pop(name, None)
        env.update(settings)
        return subprocess.run(
            [sys.executable, "-c", "import app.config"],
            cwd=os.path.dirname(__file__),
            env=env,
            capture_output=True,
            text=True,
        )

    def test_production_requires_all_secrets_and_passwords(self):
        for name in self.settings:
            with self.subTest(name=name):
                settings = self.settings.copy()
                settings.pop(name)
                result = self.run_config_import(settings)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(name, result.stderr)

    def test_production_rejects_short_secrets_and_passwords(self):
        for name in self.settings:
            with self.subTest(name=name):
                settings = self.settings | {name: "short"}
                result = self.run_config_import(settings)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(name, result.stderr)

    def test_production_accepts_long_configured_values(self):
        result = self.run_config_import(self.settings)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
