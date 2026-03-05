import mongoose from 'mongoose';

// Pillamos la URL que pusiste en el archivo .env.local
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error('Falta la URL de Mongo en el archivo .env.local');
}

let cached = (global as any).mongoose;
if (!cached) {
  cached = (global as any).mongoose = { conn: null, promise: null };
}

export async function conectarDB() {
  if (cached.conn) {
    return cached.conn;
  }
  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI!).then((mongoose) => {
      console.log("Conexión establecida");
      return mongoose;
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}