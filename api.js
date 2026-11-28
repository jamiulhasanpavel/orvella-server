import { ObjectId } from "mongodb";
import { Router } from "express";

import { getDatabase } from "./database.js";

const router = Router();
const packageCategories = new Set([
  "Beach",
  "Adventure",
  "Mountain",
  "City",
  "Culture",
  "Wildlife",
]);
const contactTopics = new Set([
  "Planning a trip",
  "Destination information",
  "Booking support",
  "Something else",
]);

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireUser(request, response, next) {
  if (!request.get("x-orvella-user-id")) {
    return response.status(401).json({ error: "Sign in to continue." });
  }

  next();
}

function requireAdmin(request, response, next) {
  if (!request.get("x-orvella-user-id")) {
    return response.status(401).json({ error: "Sign in to continue." });
  }

  if (request.get("x-orvella-admin") !== "true") {
    return response.status(403).json({ error: "Admin access is required." });
  }

  next();
}

function parsePackage(value) {
  if (!isRecord(value)) return null;

  const {
    destinationName,
    country,
    category,
    price,
    duration,
    departureDate,
    imageUrl,
    description,
  } = value;

  if (
    typeof destinationName !== "string" ||
    !destinationName.trim() ||
    destinationName.length > 120 ||
    typeof country !== "string" ||
    !country.trim() ||
    country.length > 120 ||
    typeof category !== "string" ||
    !packageCategories.has(category) ||
    (typeof price !== "string" && typeof price !== "number") ||
    !Number.isFinite(Number(price)) ||
    Number(price) <= 0 ||
    typeof duration !== "string" ||
    !duration.trim() ||
    duration.length > 120 ||
    typeof departureDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(departureDate) ||
    typeof imageUrl !== "string" ||
    typeof description !== "string" ||
    !description.trim() ||
    description.length > 5000
  ) {
    return null;
  }

  const parsedDate = new Date(`${departureDate}T00:00:00.000Z`);
  let parsedImageUrl;
  try {
    parsedImageUrl = new URL(imageUrl);
  } catch {
    return null;
  }

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== departureDate ||
    (parsedImageUrl.protocol !== "http:" &&
      parsedImageUrl.protocol !== "https:")
  ) {
    return null;
  }

  return {
    destinationName: destinationName.trim(),
    country: country.trim(),
    category,
    price: String(price),
    duration: duration.trim(),
    departureDate,
    imageUrl,
    description: description.trim(),
  };
}

function serializePackage(document) {
  return {
    id: document._id.toHexString(),
    destinationName: document.destinationName,
    country: document.country,
    category: document.category,
    price: String(document.price),
    duration: document.duration,
    departureDate: document.departureDate,
    imageUrl: document.imageUrl,
    description: document.description,
  };
}

function readPackageId(request) {
  const id = request.query.id;
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id)
    ? new ObjectId(id)
    : null;
}

function parseBooking(value) {
  if (!isRecord(value) || !isRecord(value.package)) return null;

  const { travelerName, email, phone, travelers, departureDate, specialRequests } =
    value;
  const packageData = value.package;
  const parsedDate =
    typeof departureDate === "string"
      ? new Date(`${departureDate}T00:00:00.000Z`)
      : null;
  const today = new Date().toISOString().slice(0, 10);
  const packageId = packageData.id;
  const validPackageId =
    (typeof packageId === "number" &&
      Number.isInteger(packageId) &&
      packageId > 0) ||
    (typeof packageId === "string" &&
      (/^\d+$/.test(packageId) || /^[a-f\d]{24}$/i.test(packageId)));

  if (
    !validPackageId ||
    typeof travelerName !== "string" ||
    !travelerName.trim() ||
    travelerName.trim().length > 120 ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof phone !== "string" ||
    !phone.trim() ||
    phone.trim().length > 40 ||
    typeof travelers !== "number" ||
    !Number.isInteger(travelers) ||
    travelers < 1 ||
    travelers > 20 ||
    typeof departureDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(departureDate) ||
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== departureDate ||
    departureDate < today ||
    typeof specialRequests !== "string" ||
    specialRequests.length > 2000 ||
    typeof packageData.destinationName !== "string" ||
    !packageData.destinationName.trim() ||
    typeof packageData.country !== "string" ||
    !packageData.country.trim() ||
    typeof packageData.duration !== "string" ||
    typeof packageData.imageUrl !== "string" ||
    typeof packageData.price !== "number" ||
    !Number.isFinite(packageData.price) ||
    packageData.price <= 0
  ) {
    return null;
  }

  return {
    travelerName: travelerName.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    travelers,
    departureDate,
    specialRequests: specialRequests.trim(),
    packageId,
    packageName: packageData.destinationName.trim(),
    country: packageData.country.trim(),
    duration: packageData.duration,
    imageUrl: packageData.imageUrl,
    pricePerPerson: packageData.price,
    totalPrice: packageData.price * travelers,
  };
}

router.get("/catalog", async (_request, response) => {
  const database = await getDatabase();
  const documents = await database
    .collection("travelPackages")
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  response.json({ packages: documents.map(serializePackage) });
});

router.get("/catalog/:id", async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.id)) {
    return response.status(400).json({ error: "Provide a valid destination id." });
  }

  const database = await getDatabase();
  const document = await database
    .collection("travelPackages")
    .findOne({ _id: new ObjectId(request.params.id) });

  if (!document) {
    return response.status(404).json({ error: "Destination not found." });
  }

  return response.json({ package: serializePackage(document) });
});

router.get("/packages", requireAdmin, async (_request, response) => {
  const database = await getDatabase();
  const documents = await database
    .collection("travelPackages")
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  response.json({ packages: documents.map(serializePackage) });
});

router.post("/packages", requireAdmin, async (request, response) => {
  const packageData = parsePackage(request.body);
  if (!packageData) {
    return response.status(400).json({
      error: "Provide all destination fields with valid values.",
    });
  }

  const database = await getDatabase();
  const _id = new ObjectId();
  await database.collection("travelPackages").insertOne({
    ...packageData,
    _id,
    createdAt: new Date(),
  });

  return response.status(201).json({
    package: { ...packageData, id: _id.toHexString() },
  });
});

router.patch("/packages", requireAdmin, async (request, response) => {
  const id = readPackageId(request);
  if (!id) {
    return response.status(400).json({ error: "Provide a valid destination id." });
  }

  const packageData = parsePackage(request.body);
  if (!packageData) {
    return response.status(400).json({
      error: "Provide all destination fields with valid values.",
    });
  }

  const database = await getDatabase();
  const result = await database
    .collection("travelPackages")
    .updateOne({ _id: id }, { $set: { ...packageData, updatedAt: new Date() } });

  if (result.matchedCount === 0) {
    return response.status(404).json({ error: "Destination not found." });
  }

  return response.json({ package: { ...packageData, id: id.toHexString() } });
});

router.delete("/packages", requireAdmin, async (request, response) => {
  const id = readPackageId(request);
  if (!id) {
    return response.status(400).json({ error: "Provide a valid destination id." });
  }

  const database = await getDatabase();
  const result = await database
    .collection("travelPackages")
    .deleteOne({ _id: id });

  if (result.deletedCount === 0) {
    return response.status(404).json({ error: "Destination not found." });
  }

  return response.json({ deletedId: id.toHexString() });
});

router.post("/bookings", requireUser, async (request, response) => {
  const bookingData = parseBooking(request.body);
  if (!bookingData) {
    return response.status(400).json({
      error: "Check the traveler details, package, and departure date.",
    });
  }

  const database = await getDatabase();
  const _id = new ObjectId();
  const booking = {
    ...bookingData,
    status: "Pending",
    createdAt: new Date().toISOString(),
    userId: request.get("x-orvella-user-id"),
    _id,
  };
  await database.collection("bookings").insertOne(booking);

  const { userId: _userId, _id: bookingId, ...publicBooking } = booking;
  return response.status(201).json({
    booking: { ...publicBooking, id: bookingId.toHexString() },
  });
});

router.get("/bookings", requireUser, async (request, response) => {
  const database = await getDatabase();
  const documents = await database
    .collection("bookings")
    .find({ userId: request.get("x-orvella-user-id") })
    .sort({ createdAt: -1 })
    .toArray();

  const bookings = documents.map((document) => {
    const { _id, userId: _userId, ...booking } = document;
    return { ...booking, id: _id.toHexString() };
  });
  response.json({ bookings });
});

router.patch("/bookings", requireUser, async (request, response) => {
  const id = typeof request.query.id === "string" ? request.query.id : "";
  if (!/^[a-f\d]{24}$/i.test(id)) {
    return response.status(400).json({ error: "Provide a valid booking id." });
  }

  const database = await getDatabase();
  const bookings = database.collection("bookings");
  const userId = request.get("x-orvella-user-id");
  const result = await bookings.updateOne(
    { _id: new ObjectId(id), userId, status: { $ne: "Cancelled" } },
    { $set: { status: "Cancelled" } }
  );

  if (result.matchedCount === 0) {
    const existingBooking = await bookings.findOne({
      _id: new ObjectId(id),
      userId,
    });
    if (!existingBooking) {
      return response.status(404).json({ error: "Booking not found." });
    }

    return response
      .status(409)
      .json({ error: "This booking has already been cancelled." });
  }

  return response.json({ id, status: "Cancelled" });
});

function parseProfile(value) {
  if (!isRecord(value)) return null;

  const { fullName, phone, country, address, nationality, profileImage } = value;
  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    fullName.trim().length > 120 ||
    typeof phone !== "string" ||
    phone.length > 40 ||
    typeof country !== "string" ||
    country.length > 120 ||
    typeof address !== "string" ||
    address.length > 200 ||
    typeof nationality !== "string" ||
    nationality.length > 120 ||
    typeof profileImage !== "string"
  ) {
    return null;
  }

  if (profileImage) {
    let url;
    try {
      url = new URL(profileImage);
    } catch {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  }

  return {
    fullName: fullName.trim(),
    phone: phone.trim(),
    country: country.trim(),
    address: address.trim(),
    nationality: nationality.trim(),
    profileImage,
  };
}

function getIdentity(request) {
  return {
    userId: request.get("x-orvella-user-id"),
    email: request.get("x-orvella-user-email") || "",
    fullName: decodeURIComponent(request.get("x-orvella-user-name") || ""),
    createdAt: request.get("x-orvella-user-created-at"),
  };
}

router.get("/profile", requireUser, async (request, response) => {
  const database = await getDatabase();
  const identity = getIdentity(request);
  const profileDocument = await database
    .collection("profiles")
    .findOne({ userId: identity.userId });
  const bookingDocuments = await database
    .collection("bookings")
    .find({ userId: identity.userId })
    .toArray();
  const today = new Date().toISOString().slice(0, 10);
  const completedBookings = bookingDocuments.filter(
    (booking) =>
      booking.status === "Confirmed" && booking.departureDate < today
  );
  const upcomingBookings = bookingDocuments.filter(
    (booking) =>
      booking.status === "Confirmed" && booking.departureDate >= today
  );

  const profile = {
    fullName: profileDocument?.fullName ?? identity.fullName,
    email: identity.email,
    phone: profileDocument?.phone ?? "",
    country: profileDocument?.country ?? "",
    address: profileDocument?.address ?? "",
    nationality: profileDocument?.nationality ?? "",
    memberSince: new Date(identity.createdAt || Date.now()).toLocaleDateString(
      "en-US",
      { month: "short", year: "numeric" }
    ),
    profileImage: profileDocument?.profileImage ?? "",
  };
  const statistics = {
    totalBookings: bookingDocuments.length,
    countriesVisited: new Set(completedBookings.map((booking) => booking.country))
      .size,
    upcomingTrips: upcomingBookings.length,
    totalSpent: completedBookings.reduce(
      (total, booking) => total + booking.totalPrice,
      0
    ),
  };

  return response.json({ profile, statistics });
});

router.patch("/profile", requireUser, async (request, response) => {
  const profileData = parseProfile(request.body);
  if (!profileData) {
    return response.status(400).json({ error: "Provide valid profile details." });
  }

  const database = await getDatabase();
  const identity = getIdentity(request);
  await database.collection("profiles").updateOne(
    { userId: identity.userId },
    {
      $set: {
        ...profileData,
        userId: identity.userId,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );

  return response.json({ profile: { ...profileData, email: identity.email } });
});

router.post("/contact", async (request, response) => {
  const { name, email, topic, message } = request.body ?? {};
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 120 ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof topic !== "string" ||
    !contactTopics.has(topic) ||
    typeof message !== "string" ||
    !message.trim() ||
    message.trim().length > 5000
  ) {
    return response.status(400).json({ error: "Provide valid contact details." });
  }

  const database = await getDatabase();
  const result = await database.collection("contactMessages").insertOne({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    topic,
    message: message.trim(),
    status: "New",
    createdAt: new Date(),
  });

  return response.status(201).json({ id: result.insertedId.toHexString() });
});

router.post("/newsletter", async (request, response) => {
  const email =
    isRecord(request.body) && typeof request.body.email === "string"
      ? request.body.email.trim().toLowerCase()
      : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return response.status(400).json({ error: "Provide a valid email address." });
  }

  const database = await getDatabase();
  const subscriptions = database.collection("newsletterSubscriptions");
  await subscriptions.createIndex({ email: 1 }, { unique: true });
  await subscriptions.updateOne(
    { email },
    {
      $set: { status: "Active", updatedAt: new Date() },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );

  return response.status(201).json({ message: "Subscription saved." });
});

router.get("/admin/inbox", requireAdmin, async (request, response) => {
  const kind = request.query.kind;
  if (kind !== "contact" && kind !== "newsletter") {
    return response
      .status(400)
      .json({ error: "Choose contact or newsletter inbox." });
  }

  const database = await getDatabase();
  const collection =
    kind === "contact" ? "contactMessages" : "newsletterSubscriptions";
  const documents = await database
    .collection(collection)
    .find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  const items = documents.map(({ _id, ...item }) => ({
    ...item,
    id: _id.toHexString(),
  }));

  return response.json({ items });
});

export default router;
