if (!process.env.NPM_AUTHTOKEN || !process.env.NPM_AUTHTOKEN.trim()) {
  console.error('Missing NPM_AUTHTOKEN. Copy .env.example to .env and set it before running npm run release.');
  process.exit(1);
}
