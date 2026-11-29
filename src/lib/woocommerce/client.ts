import "server-only";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WooCommerceRestApiImport = require("@woocommerce/woocommerce-rest-api").default;

export type WcClient = {
  get: (endpoint: string, params?: Record<string, unknown>) => Promise<{ data: unknown }>;
  post: (endpoint: string, data: unknown) => Promise<{ data: unknown }>;
  put: (endpoint: string, data: unknown) => Promise<{ data: unknown }>;
};

type WooCommerceRestApiCtor = new (config: {
  url: string;
  consumerKey: string;
  consumerSecret: string;
  version: string;
}) => WcClient;

const WooCommerceRestApi = WooCommerceRestApiImport as WooCommerceRestApiCtor;

/**
 * Cliente de la API REST de WooCommerce. Requiere WC_URL,
 * WC_CONSUMER_KEY y WC_CONSUMER_SECRET en el entorno (ver .env.example).
 * Las claves se generan en WordPress: WooCommerce → Ajustes → Avanzado →
 * REST API, con permisos Lectura/Escritura.
 */
export function getWooCommerceClient(): WcClient {
  const url = process.env.WC_URL;
  const consumerKey = process.env.WC_CONSUMER_KEY;
  const consumerSecret = process.env.WC_CONSUMER_SECRET;

  if (!url || !consumerKey || !consumerSecret) {
    throw new Error(
      "Faltan WC_URL / WC_CONSUMER_KEY / WC_CONSUMER_SECRET en las variables de entorno"
    );
  }

  return new WooCommerceRestApi({ url, consumerKey, consumerSecret, version: "wc/v3" });
}
