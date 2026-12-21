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
		$write = array( 'methods' => 'POST', 'permission_callback' => array( 'D2E_Auth', 'check' ) );
		register_rest_route( self::NS, '/kit', $write + array( 'callback' => array( __CLASS__, 'kit' ) ) );
		register_rest_route( self::NS, '/document', $write + array( 'callback' => array( __CLASS__, 'document' ) ) );
		register_rest_route( self::NS, '/rollback/(?P<id>[a-f0-9]{16})', $write + array( 'callback' => array( __CLASS__, 'rollback' ) ) );
		register_rest_route( self::NS, '/backups', $read + array( 'callback' => function () { return array( 'backups' => D2E_Store::backups() ); } ) );
		register_rest_route( self::NS, '/audit', $read + array( 'callback' => function () { return array( 'audit' => array_slice( D2E_Store::audit_log(), 0, 100 ) ); } ) );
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
			'writes_allowed' => D2E_Store::writes_allowed(),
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

	private static function kit_document() {
		$e = self::elementor();
		if ( ! $e ) {
			return new WP_Error( 'd2e_no_elementor', 'Elementor is not active.', array( 'status' => 409 ) );
		}
		$id  = (int) get_option( 'elementor_active_kit' );
		$doc = $id ? $e->documents->get( $id, false ) : null;
		if ( ! $doc ) {
			return new WP_Error( 'd2e_no_kit', 'No active Elementor Kit.', array( 'status' => 409 ) );
		}
		return array( $id, $doc );
	}

	private static function clear_css() {
		$e = self::elementor();
		if ( $e && isset( $e->files_manager ) ) {
			$e->files_manager->clear_cache();
		}
	}

	/** Body: { dry_run, idempotency_key, colors[], typography[] }. dry_run defaults to true: a write must be asked for. */
	public static function kit( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		list( $ok, $clean ) = D2E_Kit::validate( $body );
		if ( ! $ok ) {
			return new WP_Error( 'd2e_invalid', 'Invalid input.', array( 'status' => 422, 'errors' => $clean ) );
		}
		$kit = self::kit_document();
		if ( is_wp_error( $kit ) ) {
			return $kit;
		}
		list( $kit_id, $doc ) = $kit;
		$current = get_post_meta( $kit_id, '_elementor_page_settings', true );
		$current = is_array( $current ) ? $current : array();
		list( $next, $changes, $same ) = D2E_Kit::merge( $current, $clean );
		$dry = ! isset( $body['dry_run'] ) || false !== $body['dry_run'];
		$out = array( 'dry_run' => $dry, 'kit_id' => $kit_id, 'changes' => $changes, 'unchanged' => $same );
		if ( $dry ) {
			D2E_Store::audit( 'kit_preview', array( 'changes' => count( $changes ) ) );
			return $out;
		}
		if ( ! D2E_Store::writes_allowed() ) {
			return new WP_Error( 'd2e_writes_disabled', 'Changes are switched off on this site. Turn them on in WordPress under Settings > D2E Bridge.', array( 'status' => 403 ) );
		}
		$key = isset( $body['idempotency_key'] ) ? (string) $body['idempotency_key'] : '';
		if ( ! preg_match( '/^[A-Za-z0-9_-]{16,64}$/', $key ) ) {
			return new WP_Error( 'd2e_invalid', 'idempotency_key is required to apply.', array( 'status' => 422 ) );
		}
		$prev = D2E_Store::idem_get( $key );
		if ( $prev ) {
			$prev['repeated'] = true;
			return $prev;
		}
		if ( ! $changes ) {
			return $out + array( 'backup_id' => null );
		}
		if ( ! D2E_Store::lock() ) {
			return new WP_Error( 'd2e_busy', 'Another change is in progress.', array( 'status' => 409 ) );
		}
		try {
			$backup_id = D2E_Store::backup( 'kit', $kit_id, $current, 'Before applying ' . count( $changes ) . ' global style change(s)' );
			$saved     = $doc->save( array( 'settings' => $next ) );
			if ( ! $saved ) {
				D2E_Store::audit( 'kit_apply_failed', array( 'backup_id' => $backup_id ) );
				return new WP_Error( 'd2e_save_failed', 'Elementor did not save the Kit. Nothing was changed.', array( 'status' => 500 ) );
			}
			self::clear_css();
			$out['backup_id'] = $backup_id;
			D2E_Store::audit( 'kit_applied', array( 'backup_id' => $backup_id, 'changes' => count( $changes ), 'idempotency_key' => $key ) );
			D2E_Store::idem_set( $key, $out );
		} finally {
			D2E_Store::unlock();
		}
		return $out;
	}

	public static function rollback( WP_REST_Request $request ) {
		if ( ! D2E_Store::writes_allowed() ) {
			return new WP_Error( 'd2e_writes_disabled', 'Changes are switched off on this site.', array( 'status' => 403 ) );
		}
		$b = D2E_Store::backup_by_id( (string) $request['id'] );
		if ( ! $b || ! in_array( $b['kind'], array( 'kit', 'doc' ), true ) ) {
			return new WP_Error( 'd2e_no_backup', 'Backup not found.', array( 'status' => 404 ) );
		}
		if ( 'doc' === $b['kind'] ) {
			return self::rollback_document( $b );
		}
		$kit = self::kit_document();
		if ( is_wp_error( $kit ) ) {
			return $kit;
		}
		list( $kit_id, $doc ) = $kit;
		if ( (int) $b['ref'] !== $kit_id ) {
			return new WP_Error( 'd2e_kit_changed', 'The active Kit is not the one this backup belongs to.', array( 'status' => 409 ) );
		}
		if ( ! D2E_Store::lock() ) {
			return new WP_Error( 'd2e_busy', 'Another change is in progress.', array( 'status' => 409 ) );
		}
		try {
			$current   = get_post_meta( $kit_id, '_elementor_page_settings', true );
			$before_id = D2E_Store::backup( 'kit', $kit_id, is_array( $current ) ? $current : array(), 'Before rolling back to ' . $b['id'] );
			if ( ! $doc->save( array( 'settings' => $b['data'] ) ) ) {
				return new WP_Error( 'd2e_save_failed', 'Elementor did not restore the Kit.', array( 'status' => 500 ) );
			}
			self::clear_css();
			D2E_Store::audit( 'kit_rolled_back', array( 'restored' => $b['id'], 'undo_backup' => $before_id ) );
		} finally {
			D2E_Store::unlock();
		}
		return array( 'restored' => $b['id'], 'undo_backup_id' => $before_id );
	}

	private static function find_document( $key ) {
		$ids = get_posts( array( 'post_type' => 'any', 'post_status' => 'any', 'meta_key' => '_d2e_key', 'meta_value' => $key, 'numberposts' => 1, 'fields' => 'ids' ) );
		return $ids ? (int) $ids[0] : 0;
	}

	private static function doc_state( $post_id ) {
		$raw = get_post_meta( $post_id, '_elementor_data', true );
		return array( 'elementor_data' => is_string( $raw ) ? $raw : '', 'title' => get_the_title( $post_id ) );
	}

	/**
	 * Header, footer or page. Body: { dry_run, idempotency_key, kind, key, title, elements[] }.
	 * Always saved as a draft: it changes nothing visitors see until someone publishes it in WordPress.
	 */
	public static function document( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		list( $ok, $clean ) = D2E_Doc::validate( $body, 'wp_kses_post' );
		if ( ! $ok ) {
			return new WP_Error( 'd2e_invalid', 'Invalid input.', array( 'status' => 422, 'errors' => $clean ) );
		}
		$e = self::elementor();
		if ( ! $e ) {
			return new WP_Error( 'd2e_no_elementor', 'Elementor is not active.', array( 'status' => 409 ) );
		}
		if ( 'page' !== $clean['kind'] && ! defined( 'ELEMENTOR_PRO_VERSION' ) ) {
			return new WP_Error( 'd2e_needs_pro', 'Headers and footers need Elementor Pro.', array( 'status' => 409 ) );
		}
		$post_id = self::find_document( $clean['key'] );
		$same    = $post_id && json_decode( self::doc_state( $post_id )['elementor_data'], true ) == $clean['elements']; // loose: Elementor stores numbers as strings
		$dry     = ! isset( $body['dry_run'] ) || false !== $body['dry_run'];
		$out     = array( 'dry_run' => $dry, 'kind' => $clean['kind'], 'title' => $clean['title'], 'op' => $post_id ? 'update' : 'create', 'post_id' => $post_id ?: null, 'unchanged' => (bool) $same, 'elements' => count( $clean['elements'] ) );
		if ( $dry ) {
			D2E_Store::audit( 'document_preview', array( 'key' => $clean['key'], 'op' => $out['op'] ) );
			return $out;
		}
		if ( ! D2E_Store::writes_allowed() ) {
			return new WP_Error( 'd2e_writes_disabled', 'Changes are switched off on this site. Turn them on in WordPress under Settings > D2E Bridge.', array( 'status' => 403 ) );
		}
		$key = isset( $body['idempotency_key'] ) ? (string) $body['idempotency_key'] : '';
		if ( ! preg_match( '/^[A-Za-z0-9_-]{16,64}$/', $key ) ) {
			return new WP_Error( 'd2e_invalid', 'idempotency_key is required to apply.', array( 'status' => 422 ) );
		}
		$prev = D2E_Store::idem_get( $key );
		if ( $prev ) {
			$prev['repeated'] = true;
			return $prev;
		}
		if ( $same ) {
			return $out + array( 'backup_id' => null, 'edit_url' => admin_url( 'post.php?post=' . $post_id . '&action=elementor' ) );
		}
		if ( ! D2E_Store::lock() ) {
			return new WP_Error( 'd2e_busy', 'Another change is in progress.', array( 'status' => 409 ) );
		}
		try {
			if ( $post_id ) {
				$backup_id = D2E_Store::backup( 'doc', $post_id, self::doc_state( $post_id ), 'Before updating "' . $clean['title'] . '"' );
				$doc       = $e->documents->get( $post_id, false );
				if ( $doc ) {
					wp_update_post( array( 'ID' => $post_id, 'post_title' => $clean['title'] ) );
				}
			} else {
				$type = array( 'page' => 'wp-page', 'header' => 'header', 'footer' => 'footer' )[ $clean['kind'] ];
				$doc  = $e->documents->create( $type, array( 'post_title' => $clean['title'], 'post_status' => 'draft' ) );
				if ( $doc && $doc->get_main_id() ) {
					$post_id = (int) $doc->get_main_id();
					update_post_meta( $post_id, '_d2e_key', $clean['key'] );
					$backup_id = D2E_Store::backup( 'doc', $post_id, array( 'created' => true ), 'Created "' . $clean['title'] . '"' );
				}
			}
			if ( ! $doc || ! $post_id || ! $doc->save( array( 'elements' => $clean['elements'] ) ) ) {
				D2E_Store::audit( 'document_apply_failed', array( 'key' => $clean['key'] ) );
				return new WP_Error( 'd2e_save_failed', 'Elementor did not save the document.', array( 'status' => 500 ) );
			}
			if ( 'page' === $clean['kind'] ) { // theme page titles and sidebars would sit on top of the design; keep a template someone chose
				$tpl = get_post_meta( $post_id, '_wp_page_template', true );
				if ( ! $tpl || 'default' === $tpl ) {
					update_post_meta( $post_id, '_wp_page_template', 'elementor_header_footer' );
				}
			}
			self::clear_css();
			$out['post_id']   = $post_id;
			$out['backup_id'] = $backup_id;
			$out['edit_url']  = admin_url( 'post.php?post=' . $post_id . '&action=elementor' );
			$out['status']    = get_post_status( $post_id );
			D2E_Store::audit( 'document_applied', array( 'key' => $clean['key'], 'post_id' => $post_id, 'backup_id' => $backup_id, 'idempotency_key' => $key ) );
			D2E_Store::idem_set( $key, $out );
		} finally {
			D2E_Store::unlock();
		}
		return $out;
	}

	private static function rollback_document( $b ) {
		$post_id = (int) $b['ref'];
		$e       = self::elementor();
		if ( ! $e || ! get_post( $post_id ) ) {
			return new WP_Error( 'd2e_doc_gone', 'The page or template no longer exists.', array( 'status' => 404 ) );
		}
		if ( ! D2E_Store::lock() ) {
			return new WP_Error( 'd2e_busy', 'Another change is in progress.', array( 'status' => 409 ) );
		}
		try {
			$undo = D2E_Store::backup( 'doc', $post_id, self::doc_state( $post_id ), 'Before rolling back to ' . $b['id'] );
			if ( ! empty( $b['data']['created'] ) ) {
				wp_trash_post( $post_id ); // it did not exist before this change; trashing is recoverable from the WordPress trash
			} else {
				$doc = $e->documents->get( $post_id, false );
				$els = json_decode( (string) $b['data']['elementor_data'], true );
				if ( ! $doc || ! $doc->save( array( 'elements' => is_array( $els ) ? $els : array() ) ) ) {
					return new WP_Error( 'd2e_save_failed', 'Elementor did not restore the document.', array( 'status' => 500 ) );
				}
				wp_update_post( array( 'ID' => $post_id, 'post_title' => (string) $b['data']['title'] ) );
			}
			self::clear_css();
			D2E_Store::audit( 'document_rolled_back', array( 'restored' => $b['id'], 'post_id' => $post_id, 'undo_backup' => $undo ) );
		} finally {
			D2E_Store::unlock();
		}
		return array( 'restored' => $b['id'], 'undo_backup_id' => $undo );
	}
}
