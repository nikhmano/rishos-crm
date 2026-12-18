import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const roleValidator = v.union(
  v.literal("owner"),
  v.literal("staff"),
  v.literal("customer"),
);

export const speciesValidator = v.union(
  v.literal("dog"),
  v.literal("cat"),
  v.literal("other"),
);

export const bookingStatusValidator = v.union(
  v.literal("requested"), // customer asked, waiting on the business
  v.literal("approved"), // business accepted, waiting on payment
  v.literal("confirmed"), // paid
  v.literal("checked_in"),
  v.literal("checked_out"),
  v.literal("declined"),
  v.literal("cancelled"),
);

export const careLogKindValidator = v.union(
  v.literal("meal"),
  v.literal("walk"),
  v.literal("medication"),
  v.literal("play"),
  v.literal("grooming"),
  v.literal("note"),
  v.literal("incident"),
);

export default defineSchema({
  users: defineTable({
    // Clerk's tokenIdentifier: issuer + subject. Stable per user.
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    role: roleValidator,
    active: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"])
    .index("by_role", ["role"]),

  staffInvites: defineTable({
    email: v.string(), // lowercased
    role: v.union(v.literal("owner"), v.literal("staff")),
    invitedBy: v.id("users"),
    acceptedAt: v.optional(v.number()),
  }).index("by_email", ["email"]),

  pets: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    species: speciesValidator,
    breed: v.optional(v.string()),
    sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
    birthDate: v.optional(v.string()), // YYYY-MM-DD
    weightKg: v.optional(v.number()),
    neutered: v.optional(v.boolean()),
    vaccinationsUpToDate: v.boolean(),
    vaccinationNotes: v.optional(v.string()),
    feedingNotes: v.optional(v.string()),
    medicalNotes: v.optional(v.string()),
    behaviourNotes: v.optional(v.string()),
    vetName: v.optional(v.string()),
    vetPhone: v.optional(v.string()),
    archived: v.boolean(),
  }).index("by_owner", ["ownerId", "archived"]),

  services: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    // Price per pet per night (boarding) or per day (daycare), in paise.
    pricePaise: v.number(),
    unit: v.union(v.literal("night"), v.literal("day")),
    species: v.array(speciesValidator),
    active: v.boolean(),
    sortOrder: v.number(),
  }).index("by_active", ["active", "sortOrder"]),

  bookings: defineTable({
    customerId: v.id("users"),
    serviceId: v.id("services"),
    petIds: v.array(v.id("pets")),
    checkIn: v.string(), // YYYY-MM-DD
    checkOut: v.string(), // YYYY-MM-DD
    units: v.number(), // nights or days billed
    // Snapshot of the price at booking time so later price edits don't change it.
    unitPricePaise: v.number(),
    totalPaise: v.number(),
    status: bookingStatusValidator,
    customerNotes: v.optional(v.string()),
    internalNotes: v.optional(v.string()),
    declineReason: v.optional(v.string()),
    paidAt: v.optional(v.number()),
    checkedInAt: v.optional(v.number()),
    checkedOutAt: v.optional(v.number()),
  })
    .index("by_customer", ["customerId"])
    .index("by_status_checkIn", ["status", "checkIn"])
    .index("by_checkIn", ["checkIn"])
    .index("by_checkOut", ["checkOut"]),

  payments: defineTable({
    bookingId: v.id("bookings"),
    customerId: v.id("users"),
    razorpayOrderId: v.string(),
    razorpayPaymentId: v.optional(v.string()),
    amountPaise: v.number(),
    currency: v.string(),
    status: v.union(
      v.literal("created"),
      v.literal("paid"),
      v.literal("failed"),
    ),
    paidAt: v.optional(v.number()),
  })
    .index("by_booking", ["bookingId"])
    .index("by_order", ["razorpayOrderId"])
    .index("by_status_paidAt", ["status", "paidAt"]),

  careLogs: defineTable({
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    authorId: v.id("users"),
    kind: careLogKindValidator,
    note: v.string(),
  }).index("by_booking", ["bookingId"]),

  settings: defineTable({
    businessName: v.string(),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    // Max pets on the premises on any one night.
    capacity: v.number(),
    checkInTime: v.string(), // "11:00"
    checkOutTime: v.string(), // "10:00"
  }),
});
