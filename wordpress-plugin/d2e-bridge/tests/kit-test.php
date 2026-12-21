<?php
// Run: php tests/kit-test.php   (no WordPress needed)
define( 'D2E_TESTING', true );
require __DIR__ . '/../includes/class-d2e-kit.php';
$fail = 0;
function check( $name, $ok ) { global $fail; echo ( $ok ? 'ok   ' : 'FAIL ' ) . $name . "\n"; if ( ! $ok ) { $fail++; } }

$good = array(
	'colors'     => array( array( 'id' => 'primary', 'title' => 'Navy', 'color' => '#192f39' ), array( 'id' => 'd2e1a2b', 'title' => 'Gold', 'color' => '#E9C87A' ) ),
	'typography' => array( array( 'id' => 'text', 'title' => 'Body', 'family' => 'Inter', 'weight' => '400', 'size' => 16, 'line_height' => 1.5, 'letter_spacing' => 0, 'transform' => '' ) ),
);
list( $ok, $clean ) = D2E_Kit::validate( $good );
check( 'valid input passes', $ok );
check( 'colour is upper-cased', $clean['colors'][0]['color'] === '#192F39' );

foreach ( array(
	'bad colour'        => array( 'colors' => array( array( 'id' => 'a', 'title' => 'x', 'color' => 'red' ) ) ),
	'script in title'   => array( 'colors' => array( array( 'id' => 'a', 'title' => '<script>x</script>', 'color' => '#000000' ) ) ),
	'bad id'            => array( 'colors' => array( array( 'id' => 'A B', 'title' => 'x', 'color' => '#000000' ) ) ),
	'duplicate id'      => array( 'colors' => array( array( 'id' => 'a', 'title' => 'x', 'color' => '#000000' ), array( 'id' => 'a', 'title' => 'y', 'color' => '#111111' ) ) ),
	'font injection'    => array( 'typography' => array( array( 'id' => 'a', 'title' => 'x', 'family' => 'Inter;} body{', 'weight' => '400', 'size' => 16, 'line_height' => 1.2, 'letter_spacing' => 0, 'transform' => '' ) ) ),
	'huge size'         => array( 'typography' => array( array( 'id' => 'a', 'title' => 'x', 'family' => 'Inter', 'weight' => '400', 'size' => 9999, 'line_height' => 1.2, 'letter_spacing' => 0, 'transform' => '' ) ) ),
	'bad weight'        => array( 'typography' => array( array( 'id' => 'a', 'title' => 'x', 'family' => 'Inter', 'weight' => 'bold', 'size' => 16, 'line_height' => 1.2, 'letter_spacing' => 0, 'transform' => '' ) ) ),
	'empty'             => array(),
	'not an object'     => 'nope',
) as $name => $bad ) {
	list( $ok2 ) = D2E_Kit::validate( $bad );
	check( "rejects: $name", ! $ok2 );
}

$current = array(
	'system_colors' => array( array( '_id' => 'primary', 'title' => 'Old', 'color' => '#000000' ), array( '_id' => 'accent', 'title' => 'Keep', 'color' => '#FF0000' ) ),
	'custom_colors' => array( array( '_id' => 'mine', 'title' => 'Mine', 'color' => '#123456' ) ),
	'unrelated_setting' => 'stays',
);
list( $next, $changes, $same ) = D2E_Kit::merge( $current, $clean );
check( 'updates existing system colour', $next['system_colors'][0]['color'] === '#192F39' && $next['system_colors'][0]['title'] === 'Navy' );
check( 'keeps untouched system colour', $next['system_colors'][1]['_id'] === 'accent' );
check( 'adds new custom colour, keeps existing', count( $next['custom_colors'] ) === 2 && $next['custom_colors'][0]['_id'] === 'mine' );
check( 'never touches other settings', $next['unrelated_setting'] === 'stays' );
check( 'typography goes to system slot', $next['system_typography'][0]['_id'] === 'text' && $next['system_typography'][0]['typography_font_family'] === 'Inter' );
check( 'line height is a unitless multiplier', $next['system_typography'][0]['typography_line_height']['unit'] === 'custom' );
check( 'three changes reported', count( $changes ) === 3 );
list( , $again, $same2 ) = D2E_Kit::merge( $next, $clean );
check( 'second run changes nothing (idempotent)', count( $again ) === 0 && $same2 === 3 );
exit( $fail ? 1 : 0 );
