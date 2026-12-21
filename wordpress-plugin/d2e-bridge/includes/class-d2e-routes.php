<?php
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class D2E_Routes {
	const NS = 'd2e/v1';

	public static function register() {
		$read = array( 'methods' => 'GET', 'permission_callback' => array( 'D2E_Auth', 'check' ) );
		register_rest_route( self::NS, '/status', $read + array( 'callback' => array( __CLASS__, 'status' ) ) );
		register_rest_route( self::NS, '/globals', $read + array( 'callback' => array( __CLASS__, 'globals' ) ) );
		register_rest_route( self::NS, '/widgets-config', $read + array(
			'callback' => array( __CLASS__, 'widgets' ),
			'args'     => array( 'widget' => array( 'type' => 'string', 'sanitize_callback' => 'sanitize_key', 'validate_callback' => 'rest_validate_request_arg' ) ),
		) );
	}

	private static function elementor() {
		return class_exists( '\Elementor\Plugin' ) ? \Elementor\Plugin::$instance : null;
	}

	public static function status() {
		$theme = wp_get_theme();
		return array(
			'bridge'        => D2E_BRIDGE_VERSION,
			'wordpress'     => get_bloginfo( 'version' ),
			'php'           => PHP_VERSION,
			'site_url'      => home_url(),
			'https'         => is_ssl(),
			'environment'   => wp_get_environment_type(),
			'elementor'     => defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : null,
			'elementor_pro' => defined( 'ELEMENTOR_PRO_VERSION' ) ? ELEMENTOR_PRO_VERSION : null,
			'theme'         => array( 'name' => $theme->get( 'Name' ), 'version' => $theme->get( 'Version' ), 'parent' => $theme->parent() ? $theme->parent()->get( 'Name' ) : null ),
			'experiments'   => self::experiments(),
		);
	}

	private static function experiments() {
		$e = self::elementor();
		if ( ! $e || ! isset( $e->experiments ) ) {
			return null;
		}
		$out = array();
		foreach ( array( 'container', 'e_atomic_elements', 'nested-elements' ) as $name ) {
			$out[ $name ] = $e->experiments->is_feature_active( $name );
		}
		return $out;
	}

	public static function globals() {
		$e = self::elementor();
		if ( ! $e ) {
			return new WP_Error( 'd2e_no_elementor', 'Elementor is not active.', array( 'status' => 409 ) );
		}
		$kit = $e->kits_manager->get_active_kit();
		if ( ! $kit || ! $kit->get_id() ) {
			return new WP_Error( 'd2e_no_kit', 'No active Elementor Kit.', array( 'status' => 409 ) );
		}
		$s = $kit->get_settings();
		return array(
			'kit_id'            => $kit->get_id(),
			'colors'            => array_values( array_merge( (array) ( $s['system_colors'] ?? array() ), (array) ( $s['custom_colors'] ?? array() ) ) ),
			'typography'        => array_values( array_merge( (array) ( $s['system_typography'] ?? array() ), (array) ( $s['custom_typography'] ?? array() ) ) ),
			'container_width'   => $s['container_width'] ?? null,
			'breakpoints'       => $e->breakpoints->get_breakpoints_config(),
		);
	}

	/** Without ?widget=: the list of widget names. With it: that widget's real control keys and types. */
	public static function widgets( WP_REST_Request $request ) {
		$e = self::elementor();
		if ( ! $e ) {
			return new WP_Error( 'd2e_no_elementor', 'Elementor is not active.', array( 'status' => 409 ) );
		}
		$name = (string) $request->get_param( 'widget' );
		if ( '' === $name ) {
			$list = array();
			foreach ( $e->widgets_manager->get_widget_types() as $key => $w ) {
				$list[] = array( 'name' => $key, 'title' => $w->get_title(), 'pro' => 0 === strpos( get_class( $w ), 'ElementorPro' ) );
			}
			return array( 'widgets' => $list );
		}
		$w = $e->widgets_manager->get_widget_types( $name );
		if ( ! $w ) {
			return new WP_Error( 'd2e_unknown_widget', 'Unknown widget.', array( 'status' => 404 ) );
		}
		$controls = array();
		foreach ( $w->get_controls() as $id => $c ) {
			$controls[ $id ] = array( 'type' => $c['type'] ?? null, 'default' => $c['default'] ?? null, 'responsive' => ! empty( $c['responsive'] ) );
		}
		return array( 'name' => $name, 'title' => $w->get_title(), 'controls' => $controls );
	}
}
