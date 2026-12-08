export default {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {globalNotFound: true},
  serverExternalPackages: ['@libsql/client', '@napi-rs/canvas'],
  poweredByHeader: false,
};
