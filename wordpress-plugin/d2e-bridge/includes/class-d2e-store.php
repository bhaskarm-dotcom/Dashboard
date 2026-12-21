<?php
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Backups, audit log, idempotency and the write lock. Everything lives in non-autoloaded options. */
class D2E_Store {
	const BACKUPS     = 'd2e_backups';
	const AUDIT       = 'd2e_audit';
	const ALLOW       = 'd2e_allow_writes';
	const MAX_BACKUPS = 20;
	const MAX_AUDIT   = 200;

	public static function writes_allowed() {
		return 'yes' === get_option( self::ALLOW, 'no' );
	}

	public static function backup( $kind, $ref, $data, $label ) {
		$list = (array) get_option( self::BACKUPS, array() );
		$id   = bin2hex( random_bytes( 8 ) );
		$list[] = array( 'id' => $id, 'time' => time(), 'kind' => $kind, 'ref' => $ref, 'label' => $label, 'data' => $data );
		$list = array_slice( $list, -self::MAX_BACKUPS );
		update_option( self::BACKUPS, $list, false );
		return $id;
	}

	public static function backups( $with_data = false ) {
		$out = array();
		foreach ( array_reverse( (array) get_option( self::BACKUPS, array() ) ) as $b ) {
			if ( ! $with_data ) {
				unset( $b['data'] );
			}
			$out[] = $b;
		}
		return $out;
	}

	public static function backup_by_id( $id ) {
		foreach ( (array) get_option( self::BACKUPS, array() ) as $b ) {
			if ( $b['id'] === $id ) {
				return $b;
			}
		}
		return null;
	}

	public static function audit( $action, $detail ) {
		$list   = (array) get_option( self::AUDIT, array() );
		$list[] = array( 'time' => time(), 'user' => get_current_user_id(), 'action' => $action, 'detail' => $detail );
		update_option( self::AUDIT, array_slice( $list, -self::MAX_AUDIT ), false );
	}

	public static function audit_log() {
		return array_reverse( (array) get_option( self::AUDIT, array() ) );
	}

	/** Same key within 24 h returns the stored answer instead of writing again. */
	public static function idem_get( $key ) {
		return get_transient( 'd2e_idem_' . md5( $key ) );
	}

	public static function idem_set( $key, $result ) {
		set_transient( 'd2e_idem_' . md5( $key ), $result, DAY_IN_SECONDS );
	}

	/** One write at a time per site. */
	public static function lock() {
		if ( get_transient( 'd2e_write_lock' ) ) {
			return false;
		}
		set_transient( 'd2e_write_lock', 1, 60 );
		return true;
	}

	public static function unlock() {
		delete_transient( 'd2e_write_lock' );
	}
}
