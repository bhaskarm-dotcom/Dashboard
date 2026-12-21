<?php
/**
 * Documents (header, footer, page): validation of the Elementor element tree sent by the dashboard.
 * Pure functions (no WordPress calls) so they are tested with plain PHP.
 *
 * Input: { kind: header|footer|page, key, title, elements: [ element... ] }
 * Element: { id, elType: container|widget, widgetType?, settings{}, elements[] }
 * Only a short list of widgets is accepted; settings keys are plain identifiers and values are scalars or nested arrays of scalars.
 */
if ( ! defined( 'ABSPATH' ) && ! defined( 'D2E_TESTING' ) ) {
	exit;
}

class D2E_Doc {
	const KINDS        = array( 'header', 'footer', 'page' );
	const WIDGETS      = array( 'heading', 'text-editor', 'button', 'spacer', 'divider' );
	const MAX_ELEMENTS = 2000;
	const MAX_DEPTH    = 12;
	const MAX_BYTES    = 1048576;
	/** Settings that hold text shown on the page: these get HTML-cleaned by the caller's $kses. */
	const TEXT_KEYS    = array( 'title', 'editor' );

	/**
	 * @param mixed    $in
	 * @param callable $kses string -> string; wp_kses_post inside WordPress, strip_tags in tests
	 * @return array{0:bool,1:array} [ok, clean|errors]
	 */
	public static function validate( $in, $kses ) {
		if ( ! is_array( $in ) ) {
			return array( false, array( 'Body must be a JSON object.' ) );
		}
		$errors = array();
		$kind   = isset( $in['kind'] ) ? (string) $in['kind'] : '';
		$key    = isset( $in['key'] ) ? (string) $in['key'] : '';
		$title  = isset( $in['title'] ) ? trim( (string) $in['title'] ) : '';
		if ( ! in_array( $kind, self::KINDS, true ) ) {
			$errors[] = 'kind must be header, footer or page.';
		}
		if ( ! preg_match( '/^[A-Za-z0-9:_-]{3,80}$/', $key ) ) {
			$errors[] = 'key must be 3-80 letters, digits, : _ or -.';
		}
		if ( '' === $title || strlen( $title ) > 120 || $title !== strip_tags( $title ) ) {
			$errors[] = 'bad title.';
		}
		$els = isset( $in['elements'] ) && is_array( $in['elements'] ) ? $in['elements'] : null;
		if ( null === $els || ! $els ) {
			$errors[] = 'elements must be a non-empty list.';
		}
		if ( $errors ) {
			return array( false, $errors );
		}
		$count = 0;
		$ids   = array();
		$clean = array();
		foreach ( $els as $i => $el ) {
			$c = self::element( $el, "elements[$i]", 1, $count, $ids, $errors, $kses );
			if ( $c ) {
				$clean[] = $c;
			}
		}
		if ( ! $errors && strlen( json_encode( $clean ) ) > self::MAX_BYTES ) {
			$errors[] = 'Document is too large.';
		}
		return $errors ? array( false, array_slice( $errors, 0, 20 ) ) : array( true, array( 'kind' => $kind, 'key' => $key, 'title' => $title, 'elements' => $clean ) );
	}

	private static function element( $el, $path, $depth, &$count, &$ids, &$errors, $kses ) {
		if ( ! is_array( $el ) ) {
			$errors[] = "$path: not an object.";
			return null;
		}
		if ( ++$count > self::MAX_ELEMENTS || $depth > self::MAX_DEPTH ) {
			$errors[] = 'Too many elements or nested too deep.';
			return null;
		}
		$id   = isset( $el['id'] ) ? (string) $el['id'] : '';
		$type = isset( $el['elType'] ) ? (string) $el['elType'] : '';
		if ( ! preg_match( '/^[a-f0-9]{7,8}$/', $id ) || isset( $ids[ $id ] ) ) {
			$errors[] = "$path: bad or duplicate id.";
			return null;
		}
		$ids[ $id ] = 1;
		$settings   = isset( $el['settings'] ) && is_array( $el['settings'] ) ? $el['settings'] : array();
		$out        = array( 'id' => $id, 'elType' => $type, 'settings' => self::settings( $settings, $path, $errors, $kses, 0 ), 'elements' => array() );
		if ( 'widget' === $type ) {
			$w = isset( $el['widgetType'] ) ? (string) $el['widgetType'] : '';
			if ( ! in_array( $w, self::WIDGETS, true ) ) {
				$errors[] = "$path: widget '$w' is not allowed.";
				return null;
			}
			$out['widgetType'] = $w;
			if ( ! empty( $el['elements'] ) ) {
				$errors[] = "$path: a widget cannot have children.";
			}
		} elseif ( 'container' === $type ) {
			$out['isInner'] = $depth > 1;
			foreach ( isset( $el['elements'] ) && is_array( $el['elements'] ) ? $el['elements'] : array() as $i => $child ) {
				$c = self::element( $child, "$path.elements[$i]", $depth + 1, $count, $ids, $errors, $kses );
				if ( $c ) {
					$out['elements'][] = $c;
				}
			}
		} else {
			$errors[] = "$path: elType must be container or widget.";
			return null;
		}
		return $out;
	}

	private static function settings( $s, $path, &$errors, $kses, $depth ) {
		$out = array();
		foreach ( $s as $k => $v ) {
			if ( ! is_string( $k ) || ! preg_match( '/^[A-Za-z0-9_]{1,60}$/', $k ) || $depth > 4 ) {
				$errors[] = "$path: bad setting key.";
				continue;
			}
			if ( is_array( $v ) ) {
				$out[ $k ] = self::settings( $v, $path, $errors, $kses, $depth + 1 );
			} elseif ( is_string( $v ) ) {
				if ( 'url' === $k && ! preg_match( '#^(https?://|/|\#|mailto:|tel:)#i', $v ) ) {
					$errors[] = "$path: url must start with http(s)://, /, #, mailto: or tel:.";
				} elseif ( strlen( $v ) > 20000 ) {
					$errors[] = "$path: $k is too long.";
				} else {
					$out[ $k ] = in_array( $k, self::TEXT_KEYS, true ) ? call_user_func( $kses, $v ) : strip_tags( $v );
				}
			} elseif ( is_int( $v ) || is_float( $v ) || is_bool( $v ) || null === $v ) {
				$out[ $k ] = $v;
			} else {
				$errors[] = "$path: $k has an unsupported value.";
			}
		}
		return $out;
	}
}
