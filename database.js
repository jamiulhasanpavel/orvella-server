import { MongoClient } from "mongodb";

let client;
let clientPromise;
let connectedUri;

export async function getDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    const error = new Error("MONGODB_URI must be configured.");
    error.statusCode = 503;
    throw error;
  }

  if (!clientPromise || connectedUri !== uri) {
    client = new MongoClient(uri);
    connectedUri = uri;
    clientPromise = client.connect();
  }

  try {
    const connectedClient = await clientPromise;
    return connectedClient.db(process.env.MONGODB_DB || "orvella");
  } catch (error) {
    clientPromise = undefined;
    connectedUri = undefined;
    client = undefined;
    throw error;
  }
}
