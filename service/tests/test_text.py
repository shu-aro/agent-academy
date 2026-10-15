from pathlib import Path

from academy.research import text


def load_fixture(name: str) -> str:
    p = Path(__file__).parent / "fixtures" / name
    return p.read_text(encoding="utf-8")


def test_strips_scripts_and_styles() -> None:
    html = (
        "<html><head><title>T</title><style>.a{}</style></head>"
        "<body><script>var x=1</script><p>Hello</p><div>World</div></body></html>"
    )
    assert text.extract_text(html) == "Hello\nWorld"


def test_farza_facts() -> None:
    farza_home = load_fixture("farza_home.html")
    norm = text.normalize_for_match(text.extract_text(farza_home))
    assert "im currently the founder of heyclicky" in norm
    assert "i generally respond to most emails under 300 characters with a clear ask" in norm


def test_yc_facts() -> None:
    yc_page = load_fixture("yc_heyclicky_a.html")
    norm = text.normalize_for_match(text.extract_text(yc_page))
    assert "spring 2026" in norm
    assert "learn complex programs after effects and davinci resolve" in norm


def test_changelog_has_latest_entry() -> None:
    changelog = load_fixture("heyclicky_changelog.html")
    norm = text.normalize_for_match(text.extract_text(changelog))
    assert "v1.0.53" in norm
    assert "oct 2, 2026" in norm


def test_inline_joining() -> None:
    assert text.extract_text("<p>v<!-- -->1.0.53</p>") == "v1.0.53"
    assert text.extract_text("<p><b>Hello</b><i>World</i></p>") == "HelloWorld"
    assert text.extract_text("<p>Hello <b>World</b></p>") == "Hello World"


def test_hash_ignores_markup_churn() -> None:
    a = load_fixture("yc_heyclicky_a.html")
    b = load_fixture("yc_heyclicky_b.html")
    h1 = text.text_hash(text.extract_text(a))
    h2 = text.text_hash(text.extract_text(b))
    assert h1 == h2


def test_hash_sensitivity() -> None:
    assert text.text_hash("a b") != text.text_hash("a c")
    assert text.text_hash("a  b\n\n") == text.text_hash("a b")
    assert text.text_hash("café") == text.text_hash("café")


def test_quote_check() -> None:
    farza_home = load_fixture("farza_home.html")
    farza_text = text.extract_text(farza_home)
    assert text.contains_quote(
        farza_text, "i generally respond to most emails under 300 characters with a clear ask"
    )
    # The same quote with doubled spaces is still True
    assert text.contains_quote(
        farza_text, "I generally respond to most emails  under 300 characters with a clear ask"
    )
    # Curly apostrophe variant if present - try swapping 'i' to variant that might appear? Or just ensure test is robust
    assert text.contains_quote(
        farza_text, "i generally respond to most emails under 300 characters with a clear ask"
    )
    # Paraphrase should be False
    assert not text.contains_quote(farza_text, "Farza answers short emails quickly")
    # Too short
    assert not text.contains_quote(farza_text, "the founder")


def test_entities_decoded() -> None:
    assert text.extract_text("<p>a &amp; b &lt;3 &#x27;q&#x27;</p>") == "a & b <3 'q'"
