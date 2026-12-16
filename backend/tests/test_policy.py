import pytest

from app.core import policy as pol
from app.core.levels import Level

EPS = [pol.EndpointView("a", "qwen", "private", 1, True),
       pol.EndpointView("b", "llama", "private", 2, True),
       pol.EndpointView("c", "cloud-approved", "cloud", 9, True)]
MATRIX = [True, True, False, False]


def run(level, cloud_tenant=True, hint=None, eps=EPS, matrix=MATRIX):
    return pol.evaluate(pol.PolicyInput("t", cloud_tenant, level, hint, matrix, eps))


@pytest.mark.parametrize("level", [Level.CONFIDENTIAL, Level.RESTRICTED])
def test_sensitive_never_gets_cloud(level):
    d = run(level)
    assert d.allowed and "c" not in d.chain


def test_internal_gets_cloud_last():
    assert run(Level.INTERNAL).chain == ["a", "b", "c"]


def test_cloud_hint_first_when_allowed():
    assert run(Level.PUBLIC, hint="cloud-approved").chain[0] == "c"


def test_cloud_hint_denied_for_restricted():
    assert run(Level.RESTRICTED, hint="cloud-approved").result == pol.DENY_SENSITIVITY


def test_cloud_hint_denied_for_private_only_tenant():
    d = run(Level.PUBLIC, cloud_tenant=False, hint="cloud-approved")
    assert d.result == pol.DENY_SENSITIVITY and "tenant" in d.reason


def test_unknown_model():
    assert run(Level.PUBLIC, hint="gpt-x").result == pol.DENY_VALIDATION


def test_no_private_endpoints_fails_closed():
    d = run(Level.RESTRICTED, eps=[EPS[2]])
    assert d.result == pol.DENY_NO_COMPLIANT_ENDPOINT


async def test_opa_unreachable_fails_closed():
    eng = pol.OpaPolicyEngine("http://127.0.0.1:1", timeout=0.2)
    d = await eng.decide(pol.PolicyInput("t", True, Level.PUBLIC, None, MATRIX, EPS))
    assert d.result == pol.DENY_POLICY_ERROR
