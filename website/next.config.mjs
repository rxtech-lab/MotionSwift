export default {
  cacheComponents: true,
  partialPrefetching: true,
  // Every report reader, including a browser with scripts disabled, receives blocking metadata.
  htmlLimitedBots: /.*/,
  serverExternalPackages: ['@libsql/client'],
  poweredByHeader: false,
};
