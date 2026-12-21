<?php
/**
 * Plugin Name: Design to Elementor Bridge
 * Description: Lets the Design to Elementor dashboard read this site's Elementor setup over a signed REST API. Reads the Elementor setup and, only when the site administrator allows it, applies global colours and fonts, and creates draft pages, headers and footers, with a backup first.
 * Version:     0.3.0
 * Requires PHP: 7.4
 * License:     GPL-2.0-or-later
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'D2E_BRIDGE_VERSION', '0.3.0' );
require_once __DIR__ . '/includes/class-d2e-signature.php';
require_once __DIR__ . '/includes/class-d2e-auth.php';
require_once __DIR__ . '/includes/class-d2e-kit.php';
require_once __DIR__ . '/includes/class-d2e-doc.php';
require_once __DIR__ . '/includes/class-d2e-store.php';
require_once __DIR__ . '/includes/class-d2e-routes.php';
require_once __DIR__ . '/includes/class-d2e-admin.php';

register_activation_hook( __FILE__, array( 'D2E_Auth', 'ensure_secret' ) );
add_action( 'rest_api_init', array( 'D2E_Routes', 'register' ) );
add_action( 'admin_menu', array( 'D2E_Admin', 'menu' ) );
add_action( 'admin_post_d2e_regenerate', array( 'D2E_Admin', 'regenerate' ) );
add_action( 'admin_post_d2e_writes', array( 'D2E_Admin', 'toggle_writes' ) );
