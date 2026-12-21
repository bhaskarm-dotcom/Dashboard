<?php
/**
 * Kit (global colours + fonts): validation, Elementor item building, merge and diff.
 * Pure functions (no WordPress calls) so they are tested with plain PHP.
 *
 * Input (neutral, from the dashboard):
 *   colors:     [ { id, title, color } ]
 *   typography: [ { id, title, family, weight, size, line_height, letter_spacing, transform } ]
 * ids primary|secondary|text|accent are Elementor's four system slots; any other id is a custom global.
 * Merge rule: items with the same id are updated, new ids are added, nothing is ever deleted.
 */
if ( ! defined( 'ABSPATH' ) && ! defined( 'D2E_TESTING' ) ) {
	exit;
}

class D2E_Kit {
	const SYSTEM     = array( 'primary', 'secondary', 'text', 'accent' );
	const MAX_ITEMS  = 60;
	const TRANSFORMS = array( '', 'uppercase', 'lowercase', 'capitalize' );
	const WEIGHTS    = array( '100', '200', '300', '400', '500', '600', '700', '800', '900' );

	/** @return array{0:bool,1:array} [ok, clean|errors] */
	public static function validate( $in ) {
		$errors = array();
		$clean  = array( 'colors' => array(), 'typography' => array() );
		if ( ! is_array( $in ) ) {
			return array( false, array( 'Body must be a JSON object.' ) );
		}
		$colors = isset( $in['colors'] ) && is_array( $in['colors'] ) ? $in['colors'] : array();
		$typo   = isset( $in['typography'] ) && is_array( $in['typography'] ) ? $in['typography'] : array();
		if ( count( $colors ) + count( $typo ) === 0 ) {
			$errors[] = 'Nothing to apply.';
		}
		if ( count( $colors ) > self::MAX_ITEMS || count( $typo ) > self::MAX_ITEMS ) {
			$errors[] = 'Too many items.';
		}
		$seen = array();
		foreach ( $colors as $i => $c ) {
			$id = isset( $c['id'] ) ? (string) $c['id'] : '';
			if ( ! preg_match( '/^[a-z0-9_-]{1,20}$/', $id ) || isset( $seen[ 'c' . $id ] ) ) {
				$errors[] = "colors[$i]: bad or duplicate id.";
				continue;
			}
			$seen[ 'c' . $id ] = 1;
			$title = isset( $c['title'] ) ? trim( (string) $c['title'] ) : '';
			$color = isset( $c['color'] ) ? (string) $c['color'] : '';
			if ( '' === $title || strlen( $title ) > 60 || $title !== strip_tags( $title ) ) {
				$errors[] = "colors[$i]: bad title.";
			} elseif ( ! preg_match( '/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/', $color ) ) {
				$errors[] = "colors[$i]: color must be #RRGGBB or #RRGGBBAA.";
			} else {
				$clean['colors'][] = array( 'id' => $id, 'title' => $title, 'color' => strtoupper( $color ) );
			}
		}
		foreach ( $typo as $i => $t ) {
			$id = isset( $t['id'] ) ? (string) $t['id'] : '';
			if ( ! preg_match( '/^[a-z0-9_-]{1,20}$/', $id ) || isset( $seen[ 't' . $id ] ) ) {
				$errors[] = "typography[$i]: bad or duplicate id.";
				continue;
			}
			$seen[ 't' . $id ] = 1;
			$title  = isset( $t['title'] ) ? trim( (string) $t['title'] ) : '';
			$family = isset( $t['family'] ) ? trim( (string) $t['family'] ) : '';
			$weight = isset( $t['weight'] ) ? (string) $t['weight'] : '';
			$size   = isset( $t['size'] ) ? $t['size'] : null;
			$lh     = isset( $t['line_height'] ) ? $t['line_height'] : null;
			$ls     = isset( $t['letter_spacing'] ) ? $t['letter_spacing'] : 0;
			$tr     = isset( $t['transform'] ) ? (string) $t['transform'] : '';
			if ( '' === $title || strlen( $title ) > 60 || $title !== strip_tags( $title ) ) {
				$errors[] = "typography[$i]: bad title.";
			} elseif ( ! preg_match( '/^[A-Za-z0-9 ._\'-]{1,80}$/', $family ) ) {
				$errors[] = "typography[$i]: bad font family.";
			} elseif ( ! in_array( $weight, self::WEIGHTS, true ) ) {
				$errors[] = "typography[$i]: weight must be 100-900.";
			} elseif ( ! is_numeric( $size ) || $size < 1 || $size > 400 ) {
				$errors[] = "typography[$i]: size must be 1-400 px.";
			} elseif ( null !== $lh && ( ! is_numeric( $lh ) || $lh < 0.5 || $lh > 5 ) ) {
				$errors[] = "typography[$i]: line_height must be 0.5-5 (a multiplier).";
			} elseif ( ! is_numeric( $ls ) || $ls < -20 || $ls > 50 ) {
				$errors[] = "typography[$i]: letter_spacing must be -20 to 50 px.";
			} elseif ( ! in_array( $tr, self::TRANSFORMS, true ) ) {
				$errors[] = "typography[$i]: bad text transform.";
			} else {
				$clean['typography'][] = array( 'id' => $id, 'title' => $title, 'family' => $family, 'weight' => $weight, 'size' => 0 + $size, 'line_height' => null === $lh ? null : 0 + $lh, 'letter_spacing' => 0 + $ls, 'transform' => $tr );
			}
		}
		return $errors ? array( false, $errors ) : array( true, $clean );
	}

	/** Elementor's repeater item for a typography entry (same keys the skill's build-kit.ps1 writes). */
	public static function typography_item( $t ) {
		$item = array(
			'_id'                       => $t['id'],
			'title'                     => $t['title'],
			'typography_typography'     => 'custom',
			'typography_font_family'    => $t['family'],
			'typography_font_weight'    => $t['weight'],
			'typography_font_size'      => array( 'unit' => 'px', 'size' => $t['size'], 'sizes' => array() ),
			'typography_letter_spacing' => array( 'unit' => 'px', 'size' => $t['letter_spacing'], 'sizes' => array() ),
			'typography_text_transform' => $t['transform'],
			'typography_font_style'     => '',
			'typography_text_decoration' => '',
			'typography_word_spacing'   => array( 'unit' => 'px', 'size' => '', 'sizes' => array() ),
		);
		if ( null !== $t['line_height'] ) {
			$item['typography_line_height'] = array( 'unit' => 'custom', 'size' => (string) $t['line_height'], 'sizes' => array() );
		}
		return $item;
	}

	/**
	 * @param array $current the Kit's current settings
	 * @param array $clean   output of validate()
	 * @return array{0:array,1:array,2:int} [next settings, changes, unchanged count]
	 */
	public static function merge( $current, $clean ) {
		$next      = $current;
		$changes   = array();
		$unchanged = 0;
		$lists     = array(
			array( 'colors', 'system_colors', 'custom_colors', function ( $c ) { return array( '_id' => $c['id'], 'title' => $c['title'], 'color' => $c['color'] ); } ),
			array( 'typography', 'system_typography', 'custom_typography', array( __CLASS__, 'typography_item' ) ),
		);
		foreach ( $lists as $l ) {
			list( $in, $sys_key, $cus_key, $build ) = $l;
			foreach ( $clean[ $in ] as $entry ) {
				$key  = in_array( $entry['id'], self::SYSTEM, true ) ? $sys_key : $cus_key;
				$item = call_user_func( $build, $entry );
				$list = isset( $next[ $key ] ) && is_array( $next[ $key ] ) ? $next[ $key ] : array();
				$pos  = null;
				foreach ( $list as $idx => $existing ) {
					if ( isset( $existing['_id'] ) && $existing['_id'] === $entry['id'] ) {
						$pos = $idx;
						break;
					}
				}
				if ( null === $pos ) {
					$list[]  = $item;
					$changes[] = array( 'list' => $key, 'id' => $entry['id'], 'op' => 'add', 'before' => null, 'after' => $item );
				} elseif ( $list[ $pos ] == $item ) { // loose compare: Elementor may store numbers as strings
					$unchanged++;
				} else {
					$changes[] = array( 'list' => $key, 'id' => $entry['id'], 'op' => 'update', 'before' => $list[ $pos ], 'after' => $item );
					$list[ $pos ] = $item;
				}
				$next[ $key ] = array_values( $list );
			}
		}
		return array( $next, $changes, $unchanged );
	}
}
