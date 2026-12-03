<?php
// Snippet "precio dual" de iterarg.com (plugin Code Snippets).
// Versión con dólar automático: blue venta de dolarapi.com + ajuste, igual que la app ITera.

// 1. Casillas en Ajustes → Generales
add_filter('admin_init', 'itera_ajustes_dolar');
function itera_ajustes_dolar() {
    register_setting('general', 'itera_cotizacion_dolar', 'esc_attr');
    register_setting('general', 'itera_dolar_automatico', 'esc_attr');
    register_setting('general', 'itera_dolar_ajuste', 'esc_attr');
    add_settings_field('itera_cotizacion_dolar', '<strong style="color:#0073aa; font-size:16px;">Cotización Dólar (ITera)</strong>', 'itera_campo_dolar_html', 'general');
}
function itera_campo_dolar_html() {
    $valor      = get_option('itera_cotizacion_dolar', '1000');
    $automatico = get_option('itera_dolar_automatico', '1');
    $ajuste     = get_option('itera_dolar_ajuste', '20');
    echo '<label><input type="checkbox" name="itera_dolar_automatico" value="1" ' . checked($automatico, '1', false) . ' /> Automático: dólar blue (venta) de hoy + ajuste</label><br/><br/>';
    echo 'Ajuste sobre el blue: $ <input type="number" name="itera_dolar_ajuste" value="' . esc_attr($ajuste) . '" style="width: 90px;" /><br/><br/>';
    echo 'Cotización en uso: <input type="number" id="itera_cotizacion_dolar" name="itera_cotizacion_dolar" value="' . esc_attr($valor) . '" style="width: 150px; font-size: 16px; font-weight: bold;" />';
    echo '<p class="description">Con "Automático" marcado se actualiza sola (cada 3 horas). Desmarcalo para cargarla a mano.</p>';
}

// Cotización a usar: si es automática, blue + ajuste (cacheada 3 h); si falla dolarapi, la última conocida.
function itera_cotizacion() {
    $guardada = (float) get_option('itera_cotizacion_dolar', '1000');
    if (get_option('itera_dolar_automatico', '1') !== '1') return $guardada;

    $cache = get_transient('itera_dolar_blue');
    if ($cache !== false) return (float) $cache;

    $resp = wp_remote_get('https://dolarapi.com/v1/dolares/blue', array('timeout' => 5));
    if (!is_wp_error($resp) && wp_remote_retrieve_response_code($resp) === 200) {
        $json = json_decode(wp_remote_retrieve_body($resp), true);
        if (!empty($json['venta'])) {
            $valor = (float) $json['venta'] + (float) get_option('itera_dolar_ajuste', '20');
            update_option('itera_cotizacion_dolar', $valor);
            set_transient('itera_dolar_blue', $valor, 3 * HOUR_IN_SECONDS);
            return $valor;
        }
    }
    // dolarapi no respondió: reintentar en 15 minutos y mientras usar la última conocida.
    set_transient('itera_dolar_blue', $guardada, 15 * MINUTE_IN_SECONDS);
    return $guardada;
}

// Al guardar los ajustes, olvidar la cotización cacheada para recalcular con el ajuste nuevo.
add_action('update_option_itera_dolar_ajuste', function () { delete_transient('itera_dolar_blue'); });
add_action('update_option_itera_dolar_automatico', function () { delete_transient('itera_dolar_blue'); });

// 2. Apagar el precio por defecto de WooCommerce en el catálogo (sin cambios)
remove_action( 'woocommerce_after_shop_loop_item_title', 'woocommerce_template_loop_price', 10 );

// 3. Precio dinámico (dual o solo pesos) — único cambio: usa itera_cotizacion()
add_action( 'woocommerce_after_shop_loop_item_title', 'itera_precio_dual', 10 );
function itera_precio_dual() {
    global $product;

    if ( ! $product->get_price() ) return;

    $precio_base = $product->get_price();
    $cotizacion = itera_cotizacion();

    // Nos fijamos si el producto tiene la etiqueta "pesos"
    $es_solo_pesos = has_term( 'pesos', 'product_tag', $product->get_id() );

    echo '<div style="width: 100%; text-align: left; margin-bottom: 20px; padding-top: 15px; border-top: 1px solid #eaeaea;">';

    if ( $es_solo_pesos ) {
        // SOLO PESOS: el precio en WooCommerce ya está en ARS
        $ars_formateado = number_format($precio_base, 0, ',', '.');

        echo '<div style="font-size: 18px; font-weight: 600; color: #000000; line-height: 1;">$ ' . $ars_formateado . '</div>';

    } else {
        // PRECIO DUAL: el precio en WooCommerce está en USD
        $precio_ars = $precio_base * $cotizacion;
        $usd_formateado = number_format($precio_base, 0, ',', '.');
        $ars_formateado = number_format($precio_ars, 0, ',', '.');

        echo '<div style="font-size: 18px; font-weight: 600; color: #000000; line-height: 1;">USD ' . $usd_formateado . '</div>';
        echo '<div style="font-size: 14px; font-weight: 500; color: #888888; margin-top: 6px;">$ ' . $ars_formateado . '</div>';
    }

    echo '</div>';
}
