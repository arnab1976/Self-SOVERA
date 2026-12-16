package sovera.routing_test

import rego.v1

import data.sovera.routing

eps := [
	{"id": "a", "model_name": "qwen", "location": "private", "priority": 1, "healthy": true},
	{"id": "b", "model_name": "llama", "location": "private", "priority": 2, "healthy": true},
	{"id": "c", "model_name": "cloud-approved", "location": "cloud", "priority": 9, "healthy": true},
]

inp(level, hint, tenant_cloud) := {
	"tenant": {"id": "t", "cloud_allowed": tenant_cloud},
	"sensitivity": level,
	"model_hint": hint,
	"cloud_allowed_levels": ["PUBLIC", "INTERNAL"],
	"endpoints": eps,
}

test_restricted_never_gets_cloud if {
	d := routing.decision with input as inp("RESTRICTED", "auto", true)
	d.result == "ALLOW"
	not "c" in d.chain
}

test_internal_cloud_is_last if {
	d := routing.decision with input as inp("INTERNAL", "auto", true)
	d.chain == ["a", "b", "c"]
}

test_cloud_hint_first_when_allowed if {
	d := routing.decision with input as inp("PUBLIC", "cloud-approved", true)
	d.chain[0] == "c"
}

test_cloud_hint_denied_for_restricted if {
	d := routing.decision with input as inp("RESTRICTED", "cloud-approved", true)
	d.result == "DENY_SENSITIVITY"
}

test_cloud_hint_denied_for_private_tenant if {
	d := routing.decision with input as inp("PUBLIC", "cloud-approved", false)
	d.result == "DENY_SENSITIVITY"
}

test_unknown_model if {
	d := routing.decision with input as inp("PUBLIC", "gpt-x", true)
	d.result == "DENY_VALIDATION"
}

test_no_private_endpoint_fails_closed if {
	i := object.union(inp("RESTRICTED", "auto", true), {"endpoints": [eps[2]]})
	d := routing.decision with input as i
	d.result == "DENY_NO_COMPLIANT_ENDPOINT"
}
