<?php
// Run: php tests/signature-test.php   (no WordPress needed)
define( 'D2E_TESTING', true );
require __DIR__ . '/../includes/class-d2e-signature.php';

$fail = 0;
function check( $name, $ok ) { global $fail; echo ( $ok ? 'ok   ' : 'FAIL ' ) . $name . "\n"; if ( ! $ok ) { $fail++; } }

// Same vector as app/tests/bridge-sign.test.ts: both sides must produce this exact signature.
$sig = D2E_Signature::sign( 'secret-1234567890', 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '' );
check( 'shared vector', $sig === trim( file_get_contents( __DIR__ . '/vector.txt' ) ) );

$now = 1700000100;
check( 'valid request',      D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now ) );
check( 'wrong secret',      ! D2E_Signature::verify( 'other-secret-00000', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now ) );
check( 'tampered body',     ! D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '{"x":1}', $now ) );
check( 'tampered route',    ! D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/globals', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now ) );
check( 'tampered method',   ! D2E_Signature::verify( 'secret-1234567890', $sig, 'POST', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now ) );
check( 'expired (replay)',  ! D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now + 400 ) );
check( 'from the future',   ! D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now - 500 ) );
check( 'malformed sig',     ! D2E_Signature::verify( 'secret-1234567890', 'ZZ', 'GET', '/d2e/v1/status', '', '1700000000', 'nonce-abcdefghijklmnop', '', $now ) );
check( 'short nonce',       ! D2E_Signature::verify( 'secret-1234567890', $sig, 'GET', '/d2e/v1/status', '', '1700000000', 'short', '', $now ) );
exit( $fail ? 1 : 0 );
