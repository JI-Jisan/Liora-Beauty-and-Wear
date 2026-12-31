import mongoose from "mongoose";

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!MONGO_URI) {
  throw new Error("Please define the MONGO_URI environment variable inside .env.local or Vercel Environment Variables");
}

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

export async function connectToDatabase() {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (mongoose.connection.readyState === 0 && cached.conn) {
    cached.conn = null;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      maxPoolSize: 1, // Keep 1 query socket per Vercel Lambda to stay well under Atlas M0 connection limits
      minPoolSize: 0,
      maxConnecting: 1,
      maxIdleTimeMS: 3000, // Release idle connections quickly when serverless containers freeze
      heartbeatFrequencyMS: 60000,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 25000,
      waitQueueTimeoutMS: 5000,
      autoIndex: process.env.NODE_ENV !== "production",
    };

    cached.promise = mongoose.connect(MONGO_URI, opts).then((m) => {
      return m;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    cached.conn = null;
    throw e;
  }

  return cached.conn;
}
