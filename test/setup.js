// Loaded before every test file (bunfig.toml). Bun reads .env into tests too, and the servers tests
// start inherit it: without this a test server would answer only for the operator's APP_URL and
// announce that address to api.encriva.com.
process.env.APP_URL = '';
process.env.SEND_TELEMETRY = 'false';
