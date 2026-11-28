# Android PBKDF2 Compatibility Fix v1.3.7

## Symptom
The Android Server plugin repeatedly reported `PBKDF2WithHmacSHA256 SecretKeyFactory not available` while synchronizing employee accounts.

## Root cause
Android documents `SecretKeyFactory` PBKDF2-HMAC-SHA256 support from API 26, while the app targets Android API 24+ and some device providers do not expose that factory. The lower-level `Mac` HmacSHA256 primitive is documented from API 1.

## Change
`PosMiniServerPlugin` now delegates PIN derivation to `Pbkdf2Sha256`, an RFC 2898 PBKDF2-HMAC-SHA256 implementation built on `Mac.getInstance("HmacSHA256")`. Existing parameters remain 120,000 iterations, a 16-byte random salt per employee, and a 256-bit result. The output is checked against the standard JCA implementation to preserve existing PIN hashes.

## Validation
- RFC PBKDF2-HMAC-SHA256 known-answer vector.
- JCA compatibility comparisons, including a non-ASCII password.
- Full JavaScript and Python regression suites.
- Native installer copies the helper into the generated Android package.

A real APK build and physical-device test must still be completed through GitHub Actions and the target phone.
