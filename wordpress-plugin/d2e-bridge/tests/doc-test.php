<?php
// Run: php tests/doc-test.php   (no WordPress needed)
define( 'D2E_TESTING', true );
require __DIR__ . '/../includes/class-d2e-doc.php';
$fail = 0;
function check( $name, $ok ) { global $fail; echo ( $ok ? 'ok   ' : 'FAIL ' ) . $name . "\n"; if ( ! $ok ) { $fail++; } }
$k = 'strip_tags';
$w = function ( $id, $type, $settings = array() ) { return array( 'id' => $id, 'elType' => 'widget', 'widgetType' => $type, 'settings' => $settings, 'elements' => array() ); };
$page = function ( $els ) { return array( 'kind' => 'page', 'key' => 'page:abc', 'title' => 'Home', 'elements' => $els ); };
$box = array( 'id' => 'a1b2c3d', 'elType' => 'container', 'settings' => array( 'flex_direction' => 'column', 'padding' => array( 'top' => 10, 'unit' => 'px' ) ), 'elements' => array( $w( 'b1b2c3d', 'heading', array( 'title' => 'Hi <script>x</script>' ) ) ) );

list( $ok, $c ) = D2E_Doc::validate( $page( array( $box ) ), $k );
check( 'valid document passes', $ok );
check( 'text is cleaned by the supplied function', $ok && $c['elements'][0]['elements'][0]['settings']['title'] === 'Hi x' );
check( 'nested container is marked inner', $ok && false === $c['elements'][0]['isInner'] );

$bad = array(
	'unknown widget'  => $page( array( array( 'id' => 'a1b2c3d', 'elType' => 'widget', 'widgetType' => 'html', 'settings' => array( 'html' => '<script>' ) ) ) ),
	'bad id'          => $page( array( array( 'id' => 'ZZ', 'elType' => 'container' ) ) ),
	'duplicate id'    => $page( array( $w( 'a1b2c3d', 'spacer' ), $w( 'a1b2c3d', 'spacer' ) ) ),
	'bad setting key' => $page( array( $w( 'a1b2c3d', 'spacer', array( 'a b' => 1 ) ) ) ),
	'object value'    => $page( array( $w( 'a1b2c3d', 'spacer', array( 'x' => new stdClass() ) ) ) ),
	'widget children' => $page( array( array( 'id' => 'a1b2c3d', 'elType' => 'widget', 'widgetType' => 'spacer', 'elements' => array( $box ) ) ) ),
	'bad kind'        => array( 'kind' => 'post', 'key' => 'page:abc', 'title' => 'x', 'elements' => array( $box ) ),
	'bad key'         => array( 'kind' => 'page', 'key' => '../x', 'title' => 'x', 'elements' => array( $box ) ),
	'tag in title'    => array( 'kind' => 'page', 'key' => 'page:abc', 'title' => '<b>x</b>', 'elements' => array( $box ) ),
	'no elements'     => array( 'kind' => 'page', 'key' => 'page:abc', 'title' => 'x', 'elements' => array() ),
	'not an object'   => 'nope',
);
foreach ( $bad as $name => $input ) {
	list( $ok2 ) = D2E_Doc::validate( $input, $k );
	check( "rejects $name", ! $ok2 );
}
$deep = array( 'id' => 'a000000', 'elType' => 'container', 'elements' => array() );
$cur  = &$deep;
for ( $i = 1; $i < 14; $i++ ) { $cur['elements'][] = array( 'id' => sprintf( 'b%06x', $i ), 'elType' => 'container', 'elements' => array() ); $cur = &$cur['elements'][0]; }
unset( $cur );
list( $ok3 ) = D2E_Doc::validate( $page( array( $deep ) ), $k );
check( 'rejects nesting deeper than 12', ! $ok3 );
exit( $fail ? 1 : 0 );
