# ADR 0004 — Classifier can only raise sensitivity

**Status:** accepted

**Decision.** Final level = max(declared header, detected entities, tenant floor). Ship regex recognisers for Indian BFSI
identifiers (PAN, Aadhaar, card with Luhn check, account number, IFSC, email, phone). Presidio plugs in behind the `Detector`
interface. Detector errors are treated as RESTRICTED. Only entity *types* are stored, never values.

**Consequences.** Callers cannot under-declare their way to a cloud model. False positives cost a private route, not a leak.
