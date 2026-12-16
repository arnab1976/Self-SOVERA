# SOVERA routing policy (OPA / Rego v1).
# Mirrors backend/app/core/policy.py::evaluate - keep both in sync; CI runs tests for both.
#
# Input (sent by the gateway):
#   tenant: {id, cloud_allowed}
#   sensitivity: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED"
#   model_hint: model name or "auto"
#   cloud_allowed_levels: levels for which the ACTIVE policy version allows cloud
#   endpoints: [{id, model_name, location, priority, healthy}]
package sovera.routing

import rego.v1

cloud_ok if {
	input.sensitivity in input.cloud_allowed_levels
	input.tenant.cloud_allowed
}

hinted := [e | some e in input.endpoints; e.model_name == input.model_hint]

unknown_model if {
	input.model_hint != "auto"
	count(hinted) == 0
}

cloud_only_hint if {
	count(hinted) > 0
	every e in hinted {
		e.location == "cloud"
	}
}

allowed(e) if e.location == "private"

allowed(e) if {
	e.location == "cloud"
	cloud_ok
}

hint_rank(e) := 0 if e.model_name == input.model_hint

else := 1

loc_rank(e) := 0 if e.location == "private"

else := 1

ranked := sort([[hint_rank(e), loc_rank(e), e.priority, e.id] |
	some e in input.endpoints
	allowed(e)
])

chain := [k[3] | some k in ranked]

decision := {"result": "DENY_VALIDATION", "chain": [], "reason": sprintf("unknown model '%s'", [input.model_hint])} if {
	unknown_model
} else := {"result": "DENY_SENSITIVITY", "chain": [], "reason": "cloud model not permitted for this tenant or sensitivity"} if {
	cloud_only_hint
	not cloud_ok
} else := {"result": "DENY_NO_COMPLIANT_ENDPOINT", "chain": [], "reason": "no endpoint satisfies policy"} if {
	count(chain) == 0
} else := {"result": "ALLOW", "chain": chain, "reason": ""}
