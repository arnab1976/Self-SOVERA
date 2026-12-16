from app.core.classifier import RegexDetector, stored_prompt
from app.core.levels import Level

d = RegexDetector()


def test_pan_is_restricted():
    c = d.detect("Customer PAN ABCPK1234F needs KYC")
    assert c.entities == ["IN_PAN"] and c.detected_level == Level.RESTRICTED


def test_aadhaar_and_account():
    c = d.detect("Aadhaar 2345 6789 0123 and a/c no 123456789012")
    assert {"IN_AADHAAR", "BANK_ACCOUNT"} <= set(c.entities)


def test_card_requires_luhn():
    assert "CARD_NUMBER" in d.detect("card 4111 1111 1111 1111").entities
    assert "CARD_NUMBER" not in d.detect("ref 1234 5678 9012 3456").entities


def test_contact_is_confidential():
    c = d.detect("email ravi@example.in phone 9876543210")
    assert c.detected_level == Level.CONFIDENTIAL


def test_clean_text():
    c = d.detect("Write three taglines for a savings account")
    assert c.entities == [] and c.detected_level is None


def test_restricted_prompt_stored_as_hash():
    assert stored_prompt("PAN ABCPK1234F", Level.RESTRICTED).startswith("sha256:")
    assert "<IN_PAN>" in stored_prompt("PAN ABCPK1234F", Level.CONFIDENTIAL)
