import { createApp } from './app';
import { readConfig } from './config';

const config = readConfig(process.env);
const { app } = await createApp(config);
app.enableShutdownHooks();
// Nur vom selben Rechner erreichbar. Davor steht der Webserver, der auch die App ausliefert.
await app.listen(config.PORT, '127.0.0.1');
console.log(`Server bereit: ${await app.getUrl()}/api/health`);
