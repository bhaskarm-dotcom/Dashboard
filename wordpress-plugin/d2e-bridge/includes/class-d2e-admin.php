<?php
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Settings > D2E Bridge: shows the connection secret to administrators only. */
class D2E_Admin {
	public static function menu() {
		add_options_page( 'Design to Elementor Bridge', 'D2E Bridge', 'manage_options', 'd2e-bridge', array( __CLASS__, 'page' ) );
	}

	public static function page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Not allowed.', 'd2e-bridge' ) );
		}
		?>
		<div class="wrap">
			<h1>Design to Elementor Bridge</h1>
			<p>To connect this site to the dashboard, you need three things:</p>
			<ol>
				<li><strong>Site URL:</strong> <code><?php echo esc_html( home_url() ); ?></code></li>
				<li><strong>An Application Password</strong> for an administrator: Users &gt; Profile &gt; Application Passwords.</li>
				<li><strong>This connection secret:</strong><br><input type="text" readonly class="large-text code" style="max-width:36em" value="<?php echo esc_attr( D2E_Auth::secret() ); ?>" onfocus="this.select()"></li>
			</ol>
			<h2>Allow changes</h2>
			<p>By default the dashboard can only <strong>read</strong> this site. Turn this on to let it apply global colours and fonts. A backup is made before every change and you can roll back from the dashboard.</p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="d2e_writes">
				<?php wp_nonce_field( 'd2e_writes' ); ?>
				<label><input type="checkbox" name="allow" value="yes" <?php checked( D2E_Store::writes_allowed() ); ?>> Allow the dashboard to change this site</label>
				<?php submit_button( 'Save', 'secondary', 'submit', false ); ?>
			</form>
			<h2>Connection secret</h2>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="d2e_regenerate">
				<?php wp_nonce_field( 'd2e_regenerate' ); ?>
				<?php submit_button( 'Generate a new secret', 'secondary', 'submit', false ); ?>
				<span class="description">The old secret stops working at once.</span>
			</form>
		</div>
		<?php
	}

	public static function toggle_writes() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Not allowed.', 'd2e-bridge' ) );
		}
		check_admin_referer( 'd2e_writes' );
		$on = isset( $_POST['allow'] ) && 'yes' === $_POST['allow'];
		update_option( D2E_Store::ALLOW, $on ? 'yes' : 'no', false );
		D2E_Store::audit( $on ? 'writes_enabled' : 'writes_disabled', array() );
		wp_safe_redirect( admin_url( 'options-general.php?page=d2e-bridge' ) );
		exit;
	}

	public static function regenerate() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'Not allowed.', 'd2e-bridge' ) );
		}
		check_admin_referer( 'd2e_regenerate' );
		update_option( D2E_Auth::OPTION, wp_generate_password( 48, false, false ), false );
		wp_safe_redirect( admin_url( 'options-general.php?page=d2e-bridge' ) );
		exit;
	}
}
