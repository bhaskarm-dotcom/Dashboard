<?php
/**
 * Request signature shared with the dashboard (app/src/lib/server/bridge-sign.ts).
 * Pure functions, no WordPress calls, so they can be tested with plain PHP.
 *
 * canonical = METHOD \n route \n query \n timestamp \n nonce \n sha256(body)
 * signature = hex(hmac_sha256(secret, canonical))
 */
if ( ! defined( 'ABSPATH' ) && ! defined( 'D2E_TESTING' ) ) {
	exit;
}

class D2E_Signature {
	const WINDOW = 300; // seconds a signed request stays valid

	public static function canonical( $method, $route, $query, $timestamp, $nonce, $body ) {
		return implode( "\n", array( strtoupper( $method ), $route, $query, $timestamp, $nonce, hash( 'sha256', $body ) ) );
	}

	public static function sign( $secret, $method, $route, $query, $timestamp, $nonce, $body ) {
		return hash_hmac( 'sha256', self::canonical( $method, $route, $query, $timestamp, $nonce, $body ), $secret );
	}

	/** Returns true only when the signature matches and the timestamp is inside the window. */
	public static function verify( $secret, $given, $method, $route, $query, $timestamp, $nonce, $body, $now ) {
		if ( ! is_string( $given ) || ! preg_match( '/^[0-9a-f]{64}$/', $given ) ) {
			return false;
		}
		if ( ! ctype_digit( (string) $timestamp ) || abs( $now - (int) $timestamp ) > self::WINDOW ) {
			return false;
		}
		if ( ! preg_match( '/^[A-Za-z0-9_-]{16,64}$/', (string) $nonce ) ) {
			return false;
		}
		return hash_equals( self::sign( $secret, $method, $route, $query, $timestamp, $nonce, $body ), $given );
	}
}
