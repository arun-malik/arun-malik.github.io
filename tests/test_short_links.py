import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "tools" / "short_links.py"
SPEC = importlib.util.spec_from_file_location("short_links", SCRIPT)
short_links = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(short_links)


class ShortLinkTests(unittest.TestCase):
    def test_shared_codes_never_change(self):
        # Already in published captions, and Publisher computes the same ones.
        self.assertEqual(short_links.code("/data-stories/cloud-outages-start-with-a-change/"), "cpjg")
        self.assertEqual(short_links.code("/data-stories/rsa-records-versus-real-risk/"), "2d2s")

    def test_one_page_redirects_with_its_card_and_a_clash_lists_both(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            urls = []
            for name in ("a", "b"):
                (root / name).mkdir()
                (root / name / "index.html").write_text(f'<title>{name} &amp; co</title><meta property="og:title" content="{name}">', encoding="utf-8")
                urls.append(f"https://blog.example/{name}/")
            (root / "sitemap.xml").write_text("".join(f"<loc>{u}</loc>" for u in urls), encoding="utf-8")
            one = short_links.page(root, urls[:1])
            self.assertIn('content="0; url=https://blog.example/a/"', one)
            self.assertIn('<meta property="og:title" content="a">', one)
            with patch.object(short_links, "code", return_value="same"):
                found = short_links.links(root)
            self.assertEqual(found, {"same": urls})
            both = short_links.page(root, found["same"])
            self.assertNotIn("refresh", both)
            for name in ("a", "b"):
                self.assertIn(f'<a href="https://blog.example/{name}/">{name} &amp; co</a>', both)


if __name__ == "__main__":
    unittest.main()
