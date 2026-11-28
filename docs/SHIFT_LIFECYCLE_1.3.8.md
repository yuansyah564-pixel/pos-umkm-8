# Shift lifecycle v1.3.8

## Shift close state

The local Server bridge emits `serverShiftChanged` for shift open/close/release. A close or release event now marks the local session as closed, removes the cached cashier token when it belongs to the active local session, clears cart/member/lock state, persists the update, and refreshes the POS page. Remote shifts on other devices continue to update the remote active-cashier list without clearing the Server device's own local cashier session.

The local close form updates the session to `closed` only after the Server confirms the close request. It clears the active session pointer before persisting and rendering the POS page. Deposit insertion remains idempotent by `sessionId`. The close-summary dismiss action refreshes the POS screen once more.

## Shift open responsiveness

Previously, opening a shift in Server mode flushed all master data (including product/catalog data), fetched the employee list again, then performed the Server login and shift-open request. This was unnecessary for PIN authentication.

The v1.3.8 path now synchronizes the employee authentication table only, lets `/api/v1/auth/login` perform authoritative NIK/PIN validation, and then submits `/api/v1/shifts/open`. The UI reports progress, disables the submit button, and rejects duplicate submissions while busy. Existing schedule, attendance, device, and Server checks remain in place.

## Validation boundary

The source-level regression suite and local SQLite tests pass. The APK and Windows installer must be rebuilt from the GitHub workflow. Physical-device latency and remote LAN timing must be verified on the user's Android devices and Windows host.
