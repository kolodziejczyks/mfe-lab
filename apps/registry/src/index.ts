import { loadConfig } from './config.js';
import { createApp, listen } from './server.js';

const config = loadConfig();
const app = createApp(config);

await listen(app);
