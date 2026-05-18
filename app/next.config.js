/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ['@stateset/embedded'],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push({
        '@stateset/embedded': 'commonjs @stateset/embedded',
      });
    }

    return config;
  },
};

module.exports = nextConfig;
