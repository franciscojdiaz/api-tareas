import 'dotenv/config';
import { MongoClient } from 'mongodb';

import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();

const client = new MongoClient(config.mongo.url);
await client.connect();
const db = client.db(config.mongo.dbName);
await db.collection('tasks').createIndex({ createdAt: -1 });
console.log(`Conectado a MongoDB (base de datos "${config.mongo.dbName}")`);

const app = createApp({ db, config });
const server = app.listen(config.port, () => {
  console.log(`API de tareas escuchando en http://localhost:${config.port}`);
  console.log(`Documentación Swagger en http://localhost:${config.port}/docs`);
});

// Cierre ordenado: deja de aceptar conexiones y cierra la conexión a Mongo.
function shutdown(signal) {
  console.log(`${signal} recibido, cerrando...`);
  server.close(async () => {
    await client.close();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
