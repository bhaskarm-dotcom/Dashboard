<?php
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Every route needs BOTH: a WordPress user with manage_options (Application Password) AND a valid HMAC signature
 * made with this site's connection secret. Either one alone is refused. Failure messages are deliberately generic.
 */
class D2E_Auth {
	const OPTION   = 'd2e_bridge_secret';
	const MAX_FAIL = 20;   // failed attempts per IP...
	const LOCK     = 600;  // ...per this many seconds

	public static function ensure_secret() {
		if ( ! get_option( self::OPTION ) ) {
			add_option( self::OPTION, wp_generate_password( 48, false, false ), '', 'no' ); // autoload off
		}
	}

	public static function secret() {
		self::ensure_secret();
		return (string) get_option( self::OPTION );
	}

	private static function ip_key() {
		$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : 'unknown';
		return 'd2e_fail_' . md5( $ip );
	}

	private static function fail() {
		$key = self::ip_key();
		set_transient( $key, (int) get_transient( $key ) + 1, self::LOCK );
		return new WP_Error( 'd2e_forbidden', 'Not allowed.', array( 'status' => 403 ) );
	}

	/** permission_callback for every route. */
	public static function check( WP_REST_Request $request ) {
		if ( (int) get_transient( self::ip_key() ) >= self::MAX_FAIL ) {
			return new WP_Error( 'd2e_locked', 'Too many failed attempts. Try again later.', array( 'status' => 429 ) );
		}
		if ( ! is_user_logged_in() || ! current_user_can( 'manage_options' ) ) {
			return self::fail();
		}
		$ts    = (string) $request->get_header( 'x-d2e-timestamp' );
		$nonce = (string) $request->get_header( 'x-d2e-nonce' );
		$sig   = (string) $request->get_header( 'x-d2e-signature' );
		$query = isset( $_SERVER['QUERY_STRING'] ) ? (string) wp_unslash( $_SERVER['QUERY_STRING'] ) : '';
		$route = '/d2e/v1' . preg_replace( '#^/d2e/v1#', '', $request->get_route() );

		if ( ! D2E_Signature::verify( self::secret(), $sig, $request->get_method(), $route, $query, $ts, $nonce, (string) $request->get_body(), time() ) ) {
			return self::fail();
		}
		$seen = 'd2e_nonce_' . md5( $nonce );
		if ( get_transient( $seen ) ) { // replay of an already-used request
			return self::fail();
		}
		set_transient( $seen, 1, D2E_Signature::WINDOW * 2 );
		return true;
	}
}
